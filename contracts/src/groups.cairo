use starknet::ContractAddress;

#[derive(Drop, Copy, Serde, PartialEq, Debug, starknet::Store)]
pub enum GroupStatus {
    #[default]
    Open,
    /// The result is in.
    Judged,
    /// Everyone gets their stake back.
    Refunded,
}

#[derive(Drop, Serde, starknet::Store)]
pub struct Group {
    pub name: ByteArray,
    /// Empty when the group follows a market, because the market has the question.
    pub question: ByteArray,
    pub creator: ContractAddress,
    /// Who enters the result, or zero when the group follows a market.
    pub judge: ContractAddress,
    /// The market whose result decides this bet, or zero.
    pub market_id: u64,
    pub stake: u256,
    pub close_time: u64,
    /// Zero when the group follows a market.
    pub judge_by: u64,
    pub judged_at: u64,
    pub members: u32,
    pub disputes: u32,
    /// Picks opened so far, and how many of them were YES.
    pub opened: u32,
    pub opened_yes: u32,
    pub status: GroupStatus,
    pub outcome: bool,
    /// True if picks stay sealed until betting closes.
    pub secret: bool,
    /// Joining needs a signature from this key. The invite link holds its private half.
    /// Zero lets anyone join.
    pub invite_key: felt252,
    /// True once `pay_out` has paid everyone.
    pub paid: bool,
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

/// A member as everyone can see them.
#[derive(Drop, Copy, Serde)]
pub struct Seat {
    pub account: ContractAddress,
    pub opened: bool,
    pub pick: bool,
    pub claimed: bool,
}

/// A group together with what one account has done in it.
#[derive(Drop, Serde)]
pub struct OwnGroup {
    pub id: u64,
    pub group: Group,
    pub member: Member,
    pub claimable: u256,
}

#[starknet::interface]
pub trait IPrivictGroups<T> {
    /// A pick is either shown (`yes`, with `sealed_pick` zero) or sealed (only `sealed_pick`).
    /// The first pick decides which kind the group uses.
    fn create(
        ref self: T,
        name: ByteArray,
        question: ByteArray,
        judge: ContractAddress,
        market_id: u64,
        stake: u256,
        close_time: u64,
        judge_by: u64,
        invite_key: felt252,
        yes: bool,
        sealed_pick: u256,
    ) -> u64;
    /// `invite` signs the group's number and the caller's address with the invite key.
    fn join(ref self: T, group_id: u64, yes: bool, sealed_pick: u256, invite: (felt252, felt252));
    fn judge(ref self: T, group_id: u64, outcome: bool);
    /// Anyone can copy the result from the market that a group follows.
    fn settle(ref self: T, group_id: u64);
    fn dispute(ref self: T, group_id: u64);
    fn open_pick(ref self: T, group_id: u64, account: ContractAddress, pick: bool, salt: u256);
    fn refund(ref self: T, group_id: u64);
    fn claim(ref self: T, group_id: u64) -> u256;
    /// Pays every member what they are owed. Anyone can call it once payouts are ready.
    fn pay_out(ref self: T, group_id: u64);

    fn get_group(self: @T, group_id: u64) -> Group;
    fn get_groups(self: @T, first: u64, count: u64) -> Array<Group>;
    fn get_member(self: @T, group_id: u64, account: ContractAddress) -> Member;
    fn get_seats(self: @T, group_id: u64) -> Array<Seat>;
    fn claimable(self: @T, group_id: u64, account: ContractAddress) -> u256;
    /// Groups the account created, joined or judges.
    fn groups_of(self: @T, account: ContractAddress) -> Array<u64>;
    /// The same groups in full, newest first, so apps can show them with one request.
    fn get_groups_of(self: @T, account: ContractAddress, skip: u32, count: u32) -> Array<OwnGroup>;
    fn seal(self: @T, account: ContractAddress, pick: bool, salt: u256) -> u256;
    fn group_count(self: @T) -> u64;
}

/// Equal-stake bets between friends. A group either follows a public market, which settles it
/// without anyone's help, or has a judge who isn't betting.
///
/// Sealed picks are stored as a hash until their owner opens them, so nobody can see sides
/// while betting is open.
#[starknet::contract]
pub mod PrivictGroups {
    use core::ecdsa::check_ecdsa_signature;
    use core::num::traits::Zero;
    use core::poseidon::poseidon_hash_span;
    use core::sha256::compute_sha256_u32_array;
    use starknet::storage::{
        Map, StoragePathEntry, StoragePointerReadAccess, StoragePointerWriteAccess,
    };
    use starknet::{ContractAddress, get_block_timestamp, get_caller_address, get_contract_address};
    use crate::interfaces::{
        IERC20Dispatcher, IERC20DispatcherTrait, IPrivictMarketDispatcher,
        IPrivictMarketDispatcherTrait, Status,
    };
    use super::{Group, GroupStatus, IPrivictGroups, Member, OwnGroup, Seat};

    const MAX_MEMBERS: u32 = 50;
    const MAX_WAIT: u64 = 15552000; // 180 days
    const DISPUTE_WINDOW: u64 = 86400; // 24 hours
    const OPEN_WINDOW: u64 = 259200; // 3 days

    #[storage]
    struct Storage {
        token: ContractAddress,
        market: ContractAddress,
        count: u64,
        groups: Map<u64, Group>,
        members: Map<u64, Map<ContractAddress, Member>>,
        seats: Map<u64, Map<u32, ContractAddress>>,
        own_count: Map<ContractAddress, u32>,
        own: Map<ContractAddress, Map<u32, u64>>,
    }

    #[constructor]
    fn constructor(ref self: ContractState, token: ContractAddress, market: ContractAddress) {
        assert(token.is_non_zero(), 'ZERO_TOKEN');
        assert(market.is_non_zero(), 'ZERO_MARKET');
        self.token.write(token);
        self.market.write(market);
    }

    #[abi(embed_v0)]
    impl PrivictGroupsImpl of IPrivictGroups<ContractState> {
        fn create(
            ref self: ContractState,
            name: ByteArray,
            question: ByteArray,
            judge: ContractAddress,
            market_id: u64,
            stake: u256,
            close_time: u64,
            judge_by: u64,
            invite_key: felt252,
            yes: bool,
            sealed_pick: u256,
        ) -> u64 {
            let creator = get_caller_address();
            let now = get_block_timestamp();
            assert(name.len() > 0 && name.len() <= 40, 'BAD_NAME');
            assert(stake > 0, 'ZERO_STAKE');
            assert(close_time > now, 'CLOSE_IN_PAST');
            if market_id == 0 {
                assert(question.len() >= 5 && question.len() <= 140, 'BAD_QUESTION');
                assert(judge.is_non_zero(), 'ZERO_JUDGE');
                assert(judge != creator, 'JUDGE_IS_BETTING');
                assert(judge_by > close_time && judge_by <= now + MAX_WAIT, 'BAD_DEADLINE');
            } else {
                assert(question.len() == 0, 'MARKET_HAS_QUESTION');
                assert(judge.is_zero() && judge_by == 0, 'NO_JUDGE_NEEDED');
                assert(close_time <= self.betting_ends(market_id), 'CLOSES_TOO_LATE');
            }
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
                        market_id,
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
                        secret: sealed_pick != 0,
                        invite_key,
                        paid: false,
                    },
                );
            if judge.is_non_zero() {
                self.remember(judge, group_id);
            }
            self.add_member(group_id, creator, yes, sealed_pick);
            group_id
        }

        fn join(
            ref self: ContractState,
            group_id: u64,
            yes: bool,
            sealed_pick: u256,
            invite: (felt252, felt252),
        ) {
            self.assert_exists(group_id);
            let group = self.groups.entry(group_id);
            assert(group.status.read() == GroupStatus::Open, 'NOT_OPEN');
            assert(!self.is_closed(group_id), 'BETTING_CLOSED');
            assert(group.members.read() < MAX_MEMBERS, 'GROUP_FULL');
            let account = get_caller_address();
            assert(account != group.judge.read(), 'JUDGE_IS_BETTING');
            assert(!self.members.entry(group_id).entry(account).joined.read(), 'ALREADY_JOINED');
            let key = group.invite_key.read();
            if key != 0 {
                let (r, s) = invite;
                // Signing the address means an invite seen on-chain is useless to anyone else.
                let message = poseidon_hash_span(array![group_id.into(), account.into()].span());
                assert(check_ecdsa_signature(message, key, r, s), 'NOT_INVITED');
            }
            self.add_member(group_id, account, yes, sealed_pick);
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

        fn settle(ref self: ContractState, group_id: u64) {
            self.assert_exists(group_id);
            let group = self.groups.entry(group_id);
            assert(group.status.read() == GroupStatus::Open, 'NOT_OPEN');
            let market_id = group.market_id.read();
            assert(market_id != 0, 'HAS_A_JUDGE');
            let market = self.markets().get_market(market_id);
            if market.status == Status::Cancelled {
                group.status.write(GroupStatus::Refunded);
                return;
            }
            assert(market.status == Status::Settled, 'NOT_FINISHED');
            group.status.write(GroupStatus::Judged);
            group.outcome.write(market.outcome);
            group.judged_at.write(get_block_timestamp());
        }

        /// If two thirds of the members dispute the judge within 24 hours, everyone is
        /// refunded. One unhappy loser can't block the payout. A group that follows a market
        /// has no judge, because disputes happen on the market.
        fn dispute(ref self: ContractState, group_id: u64) {
            self.assert_exists(group_id);
            let group = self.groups.entry(group_id);
            assert(group.market_id.read() == 0, 'NO_JUDGE');
            assert(group.status.read() == GroupStatus::Judged, 'NOT_JUDGED');
            assert(
                get_block_timestamp() < group.judged_at.read() + DISPUTE_WINDOW, 'WINDOW_CLOSED',
            );
            let member = self.members.entry(group_id).entry(get_caller_address());
            assert(member.joined.read(), 'NOT_MEMBER');
            assert(!member.disputed.read(), 'ALREADY_DISPUTED');
            member.disputed.write(true);
            let disputes = group.disputes.read() + 1;
            group.disputes.write(disputes);
            if disputes * 3 >= group.members.read() * 2 {
                group.status.write(GroupStatus::Refunded);
            }
        }

        /// Shows a sealed pick after betting closes. It must happen within 3 days of the
        /// result to win. Losers don't need to. Anyone who has the salt can do it, so an app
        /// or a friend can help.
        fn open_pick(
            ref self: ContractState,
            group_id: u64,
            account: ContractAddress,
            pick: bool,
            salt: u256,
        ) {
            self.assert_exists(group_id);
            let group = self.groups.entry(group_id);
            let status = group.status.read();
            assert(status != GroupStatus::Refunded, 'REFUNDED');
            if status == GroupStatus::Judged {
                assert(get_block_timestamp() < group.judged_at.read() + OPEN_WINDOW, 'TOO_LATE');
            } else {
                assert(self.is_closed(group_id), 'STILL_BETTING');
            }
            let member = self.members.entry(group_id).entry(account);
            assert(member.joined.read(), 'NOT_MEMBER');
            assert(!member.opened.read(), 'ALREADY_OPENED');
            assert(self.seal(account, pick, salt) == member.sealed_pick.read(), 'WRONG_PICK');
            member.opened.write(true);
            member.pick.write(pick);
            self.count_open(group_id, pick);
        }

        /// Anyone can unlock refunds if the judge never enters a result.
        fn refund(ref self: ContractState, group_id: u64) {
            self.assert_exists(group_id);
            let group = self.groups.entry(group_id);
            assert(group.market_id.read() == 0, 'NO_JUDGE');
            assert(group.status.read() == GroupStatus::Open, 'NOT_OPEN');
            assert(get_block_timestamp() > group.judge_by.read(), 'NOT_EXPIRED');
            group.status.write(GroupStatus::Refunded);
        }

        fn claim(ref self: ContractState, group_id: u64) -> u256 {
            let amount = self.give(group_id, @self.get_group(group_id), get_caller_address());
            assert(amount > 0, 'NOTHING_TO_CLAIM');
            amount
        }

        fn pay_out(ref self: ContractState, group_id: u64) {
            let group = self.get_group(group_id);
            assert(!group.paid, 'ALREADY_PAID');
            assert(ready(@group), 'NOT_READY');
            // Written first, so nothing can be paid twice.
            self.groups.entry(group_id).paid.write(true);
            let mut number = 1;
            while number <= group.members {
                self.give(group_id, @group, self.seats.entry(group_id).entry(number).read());
                number += 1;
            }
        }

        fn get_group(self: @ContractState, group_id: u64) -> Group {
            self.assert_exists(group_id);
            self.groups.entry(group_id).read()
        }

        fn get_groups(self: @ContractState, first: u64, count: u64) -> Array<Group> {
            let mut list = array![];
            let total = self.count.read();
            let mut group_id = first;
            while group_id > 0 && group_id < first + count && group_id <= total {
                list.append(self.groups.entry(group_id).read());
                group_id += 1;
            }
            list
        }

        fn get_member(self: @ContractState, group_id: u64, account: ContractAddress) -> Member {
            self.members.entry(group_id).entry(account).read()
        }

        fn get_seats(self: @ContractState, group_id: u64) -> Array<Seat> {
            self.assert_exists(group_id);
            let mut list = array![];
            let total = self.groups.entry(group_id).members.read();
            let mut number = 1;
            while number <= total {
                let account = self.seats.entry(group_id).entry(number).read();
                let member = self.get_member(group_id, account);
                list
                    .append(
                        Seat {
                            account,
                            opened: member.opened,
                            pick: member.pick,
                            claimed: member.claimed,
                        },
                    );
                number += 1;
            }
            list
        }

        fn claimable(self: @ContractState, group_id: u64, account: ContractAddress) -> u256 {
            self.owed(group_id, @self.get_group(group_id), account)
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

        fn get_groups_of(
            self: @ContractState, account: ContractAddress, skip: u32, count: u32,
        ) -> Array<OwnGroup> {
            let mut list = array![];
            let total = self.own_count.entry(account).read();
            let mut left = if skip < total {
                total - skip
            } else {
                0
            };
            while left > 0 && list.len() < count {
                left -= 1;
                let id = self.own.entry(account).entry(left).read();
                let group = self.groups.entry(id).read();
                let claimable = self.owed(id, @group, account);
                let member = self.get_member(id, account);
                list.append(OwnGroup { id, group, member, claimable });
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

    /// True once nobody can dispute the result and every winner has had time to open.
    fn ready(group: @Group) -> bool {
        if *group.status != GroupStatus::Judged {
            return *group.status == GroupStatus::Refunded;
        }
        let now = get_block_timestamp();
        let can_dispute = *group.market_id == 0 && now < *group.judged_at + DISPUTE_WINDOW;
        let can_open = *group.opened != *group.members && now < *group.judged_at + OPEN_WINDOW;
        !can_dispute && !can_open
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        fn assert_exists(self: @ContractState, group_id: u64) {
            assert(group_id > 0 && group_id <= self.count.read(), 'NO_GROUP');
        }

        fn markets(self: @ContractState) -> IPrivictMarketDispatcher {
            IPrivictMarketDispatcher { contract_address: self.market.read() }
        }

        /// When betting on a market ends, or zero if it already has. A market can stop early
        /// when its answer comes out, so this is asked each time.
        fn betting_ends(self: @ContractState, market_id: u64) -> u64 {
            let market = self.markets().get_market(market_id);
            if market.status == Status::Open {
                market.close_time
            } else {
                0
            }
        }

        fn is_closed(self: @ContractState, group_id: u64) -> bool {
            let group = self.groups.entry(group_id);
            let now = get_block_timestamp();
            if now >= group.close_time.read() {
                return true;
            }
            let market_id = group.market_id.read();
            market_id != 0 && now >= self.betting_ends(market_id)
        }

        fn remember(ref self: ContractState, account: ContractAddress, group_id: u64) {
            let total = self.own_count.entry(account);
            let index = total.read();
            self.own.entry(account).entry(index).write(group_id);
            total.write(index + 1);
        }

        fn count_open(ref self: ContractState, group_id: u64, pick: bool) {
            let group = self.groups.entry(group_id);
            group.opened.write(group.opened.read() + 1);
            if pick {
                group.opened_yes.write(group.opened_yes.read() + 1);
            }
        }

        fn add_member(
            ref self: ContractState,
            group_id: u64,
            account: ContractAddress,
            yes: bool,
            sealed_pick: u256,
        ) {
            let group = self.groups.entry(group_id);
            let secret = group.secret.read();
            assert(secret == (sealed_pick != 0), 'WRONG_KIND_OF_PICK');
            // A sealed pick must not give its side away.
            assert(!secret || !yes, 'PICK_SHOWN');
            self
                .members
                .entry(group_id)
                .entry(account)
                .write(
                    Member {
                        joined: true,
                        opened: !secret,
                        pick: yes,
                        disputed: false,
                        claimed: false,
                        sealed_pick,
                    },
                );
            let number = group.members.read() + 1;
            group.members.write(number);
            self.seats.entry(group_id).entry(number).write(account);
            if !secret {
                self.count_open(group_id, yes);
            }
            self.remember(account, group_id);
            let token = IERC20Dispatcher { contract_address: self.token.read() };
            let stake = group.stake.read();
            assert(token.transfer_from(account, get_contract_address(), stake), 'TRANSFER_FAILED');
        }

        /// Sends one member what they are owed, once.
        fn give(
            ref self: ContractState, group_id: u64, group: @Group, account: ContractAddress,
        ) -> u256 {
            let amount = self.owed(group_id, group, account);
            if amount > 0 {
                self.members.entry(group_id).entry(account).claimed.write(true);
                let token = IERC20Dispatcher { contract_address: self.token.read() };
                assert(token.transfer(account, amount), 'TRANSFER_FAILED');
            }
            amount
        }

        fn owed(
            self: @ContractState, group_id: u64, group: @Group, account: ContractAddress,
        ) -> u256 {
            let member = self.members.entry(group_id).entry(account).read();
            if !member.joined || member.claimed || !ready(group) {
                return 0;
            }
            if *group.status == GroupStatus::Refunded {
                return *group.stake;
            }
            let winners = if *group.outcome {
                *group.opened_yes
            } else {
                *group.opened - *group.opened_yes
            };
            if winners == 0 {
                return *group.stake;
            }
            if member.opened && member.pick == *group.outcome {
                *group.stake * (*group.members).into() / winners.into()
            } else {
                0
            }
        }
    }
}
