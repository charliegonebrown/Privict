use starknet::ContractAddress;

#[derive(Drop, Copy, Serde, PartialEq, Debug, starknet::Store)]
pub enum GroupStatus {
    #[default]
    Open,
    /// The judge has entered a result.
    Judged,
    /// Everyone can take their stake back.
    Refunded,
}

#[derive(Drop, Serde, starknet::Store)]
pub struct Group {
    pub name: ByteArray,
    pub question: ByteArray,
    pub creator: ContractAddress,
    pub judge: ContractAddress,
    pub stake: u256,
    pub close_time: u64,
    pub judge_by: u64,
    pub judged_at: u64,
    pub members: u32,
    pub disputes: u32,
    /// Picks opened so far, and how many of them were YES.
    pub opened: u32,
    pub opened_yes: u32,
    pub status: GroupStatus,
    pub outcome: bool,
}

/// What one account has done in a group.
#[derive(Drop, Copy, Serde, starknet::Store)]
pub struct Member {
    pub joined: bool,
    pub opened: bool,
    pub pick: bool,
    pub disputed: bool,
    pub claimed: bool,
    pub sealed_pick: u256,
}

#[starknet::interface]
pub trait IPrivictGroups<T> {
    fn create(
        ref self: T,
        name: ByteArray,
        question: ByteArray,
        judge: ContractAddress,
        stake: u256,
        close_time: u64,
        judge_by: u64,
        sealed_pick: u256,
    ) -> u64;
    fn join(ref self: T, group_id: u64, sealed_pick: u256);
    fn judge(ref self: T, group_id: u64, outcome: bool);
    fn dispute(ref self: T, group_id: u64);
    fn open_pick(ref self: T, group_id: u64, pick: bool, salt: u256);
    fn refund(ref self: T, group_id: u64);
    fn claim(ref self: T, group_id: u64) -> u256;

    fn get_group(self: @T, group_id: u64) -> Group;
    fn get_member(self: @T, group_id: u64, account: ContractAddress) -> Member;
    fn claimable(self: @T, group_id: u64, account: ContractAddress) -> u256;
    /// Groups the account created, joined or judges.
    fn groups_of(self: @T, account: ContractAddress) -> Array<u64>;
    fn seal(self: @T, account: ContractAddress, pick: bool, salt: u256) -> u256;
    fn group_count(self: @T) -> u64;
}

/// Equal-stake bets between friends. Each pick is stored as a hash until its owner
/// opens it, so nobody can see sides while betting is open.
#[starknet::contract]
pub mod PrivictGroups {
    use core::num::traits::Zero;
    use core::sha256::compute_sha256_u32_array;
    use starknet::storage::{
        Map, StoragePathEntry, StoragePointerReadAccess, StoragePointerWriteAccess,
    };
    use starknet::{ContractAddress, get_block_timestamp, get_caller_address, get_contract_address};
    use crate::interfaces::{IERC20Dispatcher, IERC20DispatcherTrait};
    use super::{Group, GroupStatus, IPrivictGroups, Member};

    const MAX_MEMBERS: u32 = 50;
    const MAX_WAIT: u64 = 15552000; // 180 days
    const DISPUTE_WINDOW: u64 = 86400; // 24 hours
    const OPEN_WINDOW: u64 = 259200; // 3 days

    #[storage]
    struct Storage {
        token: ContractAddress,
        count: u64,
        groups: Map<u64, Group>,
        members: Map<u64, Map<ContractAddress, Member>>,
        own_count: Map<ContractAddress, u32>,
        own: Map<ContractAddress, Map<u32, u64>>,
    }

    #[constructor]
    fn constructor(ref self: ContractState, token: ContractAddress) {
        assert(token.is_non_zero(), 'ZERO_TOKEN');
        self.token.write(token);
    }

    #[abi(embed_v0)]
    impl PrivictGroupsImpl of IPrivictGroups<ContractState> {
        fn create(
            ref self: ContractState,
            name: ByteArray,
            question: ByteArray,
            judge: ContractAddress,
            stake: u256,
            close_time: u64,
            judge_by: u64,
            sealed_pick: u256,
        ) -> u64 {
            let creator = get_caller_address();
            let now = get_block_timestamp();
            assert(name.len() > 0 && name.len() <= 40, 'BAD_NAME');
            assert(question.len() >= 5 && question.len() <= 140, 'BAD_QUESTION');
            assert(judge.is_non_zero(), 'ZERO_JUDGE');
            assert(judge != creator, 'JUDGE_IS_BETTING');
            assert(stake > 0, 'ZERO_STAKE');
            assert(close_time > now, 'CLOSE_IN_PAST');
            assert(judge_by > close_time && judge_by <= now + MAX_WAIT, 'BAD_DEADLINE');
            let group_id = self.count.read() + 1;
            self.count.write(group_id);
            self
                .groups
                .entry(group_id)
                .write(
                    Group {
                        name,
                        question,
                        creator,
                        judge,
                        stake,
                        close_time,
                        judge_by,
                        judged_at: 0,
                        members: 0,
                        disputes: 0,
                        opened: 0,
                        opened_yes: 0,
                        status: GroupStatus::Open,
                        outcome: false,
                    },
                );
            self.remember(judge, group_id);
            self.add_member(group_id, creator, sealed_pick);
            group_id
        }

        fn join(ref self: ContractState, group_id: u64, sealed_pick: u256) {
            self.assert_exists(group_id);
            let group = self.groups.entry(group_id);
            assert(get_block_timestamp() < group.close_time.read(), 'BETTING_CLOSED');
            assert(group.members.read() < MAX_MEMBERS, 'GROUP_FULL');
            let account = get_caller_address();
            assert(account != group.judge.read(), 'JUDGE_IS_BETTING');
            assert(!self.members.entry(group_id).entry(account).read().joined, 'ALREADY_JOINED');
            self.add_member(group_id, account, sealed_pick);
        }

        fn judge(ref self: ContractState, group_id: u64, outcome: bool) {
            self.assert_exists(group_id);
            let group = self.groups.entry(group_id);
            let now = get_block_timestamp();
            assert(get_caller_address() == group.judge.read(), 'NOT_JUDGE');
            assert(group.status.read() == GroupStatus::Open, 'NOT_OPEN');
            assert(now >= group.close_time.read(), 'STILL_BETTING');
            assert(now <= group.judge_by.read(), 'TOO_LATE');
            group.status.write(GroupStatus::Judged);
            group.outcome.write(outcome);
            group.judged_at.write(now);
        }

        /// If two thirds of the members dispute within 24 hours, everyone is refunded.
        /// One unhappy loser can't block the payout.
        fn dispute(ref self: ContractState, group_id: u64) {
            self.assert_exists(group_id);
            let group = self.groups.entry(group_id);
            assert(group.status.read() == GroupStatus::Judged, 'NOT_JUDGED');
            assert(
                get_block_timestamp() < group.judged_at.read() + DISPUTE_WINDOW, 'WINDOW_CLOSED',
            );
            let entry = self.members.entry(group_id).entry(get_caller_address());
            let mut member = entry.read();
            assert(member.joined, 'NOT_MEMBER');
            assert(!member.disputed, 'ALREADY_DISPUTED');
            member.disputed = true;
            entry.write(member);
            let disputes = group.disputes.read() + 1;
            group.disputes.write(disputes);
            if disputes * 3 >= group.members.read() * 2 {
                group.status.write(GroupStatus::Refunded);
            }
        }

        /// Shows your sealed pick after betting closes. You must do this within 3 days of
        /// the result to win. Losers don't need to.
        fn open_pick(ref self: ContractState, group_id: u64, pick: bool, salt: u256) {
            self.assert_exists(group_id);
            let group = self.groups.entry(group_id);
            let now = get_block_timestamp();
            let status = group.status.read();
            assert(now >= group.close_time.read(), 'STILL_BETTING');
            assert(status != GroupStatus::Refunded, 'REFUNDED');
            assert(
                status == GroupStatus::Open || now < group.judged_at.read() + OPEN_WINDOW,
                'TOO_LATE',
            );
            let account = get_caller_address();
            let entry = self.members.entry(group_id).entry(account);
            let mut member = entry.read();
            assert(member.joined, 'NOT_MEMBER');
            assert(!member.opened, 'ALREADY_OPENED');
            assert(self.seal(account, pick, salt) == member.sealed_pick, 'WRONG_PICK');
            member.opened = true;
            member.pick = pick;
            entry.write(member);
            group.opened.write(group.opened.read() + 1);
            if pick {
                group.opened_yes.write(group.opened_yes.read() + 1);
            }
        }

        /// Anyone can unlock refunds if the judge never enters a result.
        fn refund(ref self: ContractState, group_id: u64) {
            self.assert_exists(group_id);
            let group = self.groups.entry(group_id);
            assert(group.status.read() == GroupStatus::Open, 'NOT_OPEN');
            assert(get_block_timestamp() > group.judge_by.read(), 'NOT_EXPIRED');
            group.status.write(GroupStatus::Refunded);
        }

        fn claim(ref self: ContractState, group_id: u64) -> u256 {
            let account = get_caller_address();
            let amount = self.claimable(group_id, account);
            assert(amount > 0, 'NOTHING_TO_CLAIM');
            let entry = self.members.entry(group_id).entry(account);
            let mut member = entry.read();
            member.claimed = true;
            entry.write(member);
            let token = IERC20Dispatcher { contract_address: self.token.read() };
            assert(token.transfer(account, amount), 'TRANSFER_FAILED');
            amount
        }

        fn get_group(self: @ContractState, group_id: u64) -> Group {
            self.assert_exists(group_id);
            self.groups.entry(group_id).read()
        }

        fn get_member(self: @ContractState, group_id: u64, account: ContractAddress) -> Member {
            self.members.entry(group_id).entry(account).read()
        }

        fn claimable(self: @ContractState, group_id: u64, account: ContractAddress) -> u256 {
            let group = self.get_group(group_id);
            let member = self.get_member(group_id, account);
            if !member.joined || member.claimed {
                return 0;
            }
            if group.status == GroupStatus::Refunded {
                return group.stake;
            }
            if group.status != GroupStatus::Judged {
                return 0;
            }
            // Wait until nobody can dispute, and every winner has had time to open.
            let now = get_block_timestamp();
            let everyone_opened = group.opened == group.members;
            let can_dispute = now < group.judged_at + DISPUTE_WINDOW;
            let can_open = !everyone_opened && now < group.judged_at + OPEN_WINDOW;
            if can_dispute || can_open {
                return 0;
            }
            let winners = if group.outcome {
                group.opened_yes
            } else {
                group.opened - group.opened_yes
            };
            if winners == 0 {
                return group.stake;
            }
            if member.opened && member.pick == group.outcome {
                group.stake * group.members.into() / winners.into()
            } else {
                0
            }
        }

        fn groups_of(self: @ContractState, account: ContractAddress) -> Array<u64> {
            let mut list = array![];
            let total = self.own_count.entry(account).read();
            let mut index = 0;
            while index != total {
                list.append(self.own.entry(account).entry(index).read());
                index += 1;
            }
            list
        }

        /// SHA-256 of the salt, the account and the pick, so apps can compute it offline.
        /// Don't call this through a public node with a live pick.
        fn seal(self: @ContractState, account: ContractAddress, pick: bool, salt: u256) -> u256 {
            let mut words: Array<u32> = array![];
            push_words(ref words, salt);
            let account_felt: felt252 = account.into();
            push_words(ref words, account_felt.into());
            words.append(if pick {
                1
            } else {
                0
            });
            let mut hash: u256 = 0;
            for word in compute_sha256_u32_array(words, 0, 0).span() {
                hash = hash * 0x100000000 + (*word).into();
            }
            hash
        }

        fn group_count(self: @ContractState) -> u64 {
            self.count.read()
        }
    }

    /// Splits a number into eight 32-bit words, biggest first.
    fn push_words(ref words: Array<u32>, value: u256) {
        let mut divisor: u256 = 0x100000000000000000000000000000000000000000000000000000000;
        let mut rest = value;
        while divisor != 0 {
            words.append((rest / divisor).try_into().unwrap());
            rest = rest % divisor;
            divisor = divisor / 0x100000000;
        }
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        fn assert_exists(self: @ContractState, group_id: u64) {
            assert(group_id > 0 && group_id <= self.count.read(), 'NO_GROUP');
        }

        fn remember(ref self: ContractState, account: ContractAddress, group_id: u64) {
            let total = self.own_count.entry(account);
            let index = total.read();
            self.own.entry(account).entry(index).write(group_id);
            total.write(index + 1);
        }

        fn add_member(
            ref self: ContractState, group_id: u64, account: ContractAddress, sealed_pick: u256,
        ) {
            assert(sealed_pick != 0, 'EMPTY_PICK');
            self
                .members
                .entry(group_id)
                .entry(account)
                .write(
                    Member {
                        joined: true,
                        opened: false,
                        pick: false,
                        disputed: false,
                        claimed: false,
                        sealed_pick,
                    },
                );
            let group = self.groups.entry(group_id);
            group.members.write(group.members.read() + 1);
            self.remember(account, group_id);
            let token = IERC20Dispatcher { contract_address: self.token.read() };
            let stake = group.stake.read();
            assert(token.transfer_from(account, get_contract_address(), stake), 'TRANSFER_FAILED');
        }
    }
}
