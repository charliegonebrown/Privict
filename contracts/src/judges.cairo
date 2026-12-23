use starknet::ContractAddress;

#[starknet::interface]
pub trait IPrivictJudges<T> {
    /// Saves the public half of the key inside a judge's link. `room` is the invite key of a group
    /// that the caller starts, with this contract as its judge. Asking again replaces the link.
    fn ask(ref self: T, room: felt252, key: felt252);
    /// Makes the caller the judge. `proof` signs the group's number and the caller's address with
    /// the key from the link.
    fn accept(ref self: T, group_id: u64, proof: (felt252, felt252));
    /// The caller stops being the judge, so someone else can accept.
    fn step_down(ref self: T, group_id: u64);
    /// The judge says how it ended.
    fn rule(ref self: T, group_id: u64, outcome: bool);

    /// What `ask` saved, so an app can tell that a link is wrong before anybody uses it.
    fn key_of(self: @T, creator: ContractAddress, room: felt252) -> felt252;
    /// Who judges each of these groups. Zero while nobody has accepted.
    fn get_judges(self: @T, group_ids: Array<u64>) -> Array<ContractAddress>;
    /// The groups an account judges now, oldest first.
    fn judged_by(self: @T, account: ContractAddress) -> Array<u64>;
}

/// Lets a group find its judge with a link. The group names this contract as its judge, and this
/// contract only passes on what the person who accepted says.
///
/// It holds no money. The groups contract still checks the deadlines, lets members dispute the
/// result, and refunds everyone if there never is one.
#[starknet::contract]
pub mod PrivictJudges {
    use core::ecdsa::check_ecdsa_signature;
    use core::num::traits::Zero;
    use core::poseidon::poseidon_hash_span;
    use starknet::storage::{
        Map, StoragePathEntry, StoragePointerReadAccess, StoragePointerWriteAccess,
    };
    use starknet::{ContractAddress, get_block_timestamp, get_caller_address, get_contract_address};
    use crate::groups::{GroupStatus, IPrivictGroupsDispatcher, IPrivictGroupsDispatcherTrait};
    use super::IPrivictJudges;

    #[storage]
    struct Storage {
        groups: ContractAddress,
        /// By who asked, and then by room, so nobody can change the link of someone else's group.
        keys: Map<ContractAddress, Map<felt252, felt252>>,
        judges: Map<u64, ContractAddress>,
        own_count: Map<ContractAddress, u32>,
        own: Map<ContractAddress, Map<u32, u64>>,
    }

    #[constructor]
    fn constructor(ref self: ContractState, groups: ContractAddress) {
        assert(groups.is_non_zero(), 'ZERO_GROUPS');
        self.groups.write(groups);
    }

    #[abi(embed_v0)]
    impl PrivictJudgesImpl of IPrivictJudges<ContractState> {
        fn ask(ref self: ContractState, room: felt252, key: felt252) {
            assert(key != 0, 'ZERO_KEY');
            // Everyone in the group has the invite key, and none of them may be the judge.
            assert(key != room, 'SAME_KEY');
            self.keys.entry(get_caller_address()).entry(room).write(key);
        }

        fn accept(ref self: ContractState, group_id: u64, proof: (felt252, felt252)) {
            let group = self.app().get_group(group_id);
            assert(group.judge == get_contract_address(), 'NO_JUDGE_LINK');
            assert(self.judges.entry(group_id).read().is_zero(), 'JUDGE_TAKEN');
            assert(group.status == GroupStatus::Open, 'NOT_OPEN');
            assert(get_block_timestamp() <= group.judge_by, 'TOO_LATE');
            let key = self.keys.entry(group.creator).entry(group.invite_key).read();
            assert(key != 0, 'NO_JUDGE_LINK');
            let account = get_caller_address();
            let (r, s) = proof;
            // Signing the address means a proof seen on-chain is useless to anyone else.
            let message = poseidon_hash_span(array![group_id.into(), account.into()].span());
            assert(check_ecdsa_signature(message, key, r, s), 'NOT_INVITED');
            self.assert_not_betting(group_id, account);
            self.judges.entry(group_id).write(account);
            self.remember(account, group_id);
        }

        fn step_down(ref self: ContractState, group_id: u64) {
            self.assert_judge(group_id);
            self.judges.entry(group_id).write(Zero::zero());
        }

        fn rule(ref self: ContractState, group_id: u64, outcome: bool) {
            self.assert_judge(group_id);
            // They could have joined after they accepted.
            self.assert_not_betting(group_id, get_caller_address());
            self.app().judge(group_id, outcome);
        }

        fn key_of(self: @ContractState, creator: ContractAddress, room: felt252) -> felt252 {
            self.keys.entry(creator).entry(room).read()
        }

        fn get_judges(self: @ContractState, group_ids: Array<u64>) -> Array<ContractAddress> {
            let mut found: Array<ContractAddress> = array![];
            for group_id in group_ids {
                found.append(self.judges.entry(group_id).read());
            }
            found
        }

        fn judged_by(self: @ContractState, account: ContractAddress) -> Array<u64> {
            let mut list = array![];
            let total = self.own_count.entry(account).read();
            let mut index = 0;
            while index != total {
                let group_id = self.own.entry(account).entry(index).read();
                if self.judges.entry(group_id).read() == account {
                    list.append(group_id);
                }
                index += 1;
            }
            list
        }
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        fn app(self: @ContractState) -> IPrivictGroupsDispatcher {
            IPrivictGroupsDispatcher { contract_address: self.groups.read() }
        }

        fn assert_judge(self: @ContractState, group_id: u64) {
            assert(self.judges.entry(group_id).read() == get_caller_address(), 'NOT_JUDGE');
        }

        fn assert_not_betting(self: @ContractState, group_id: u64, account: ContractAddress) {
            assert(!self.app().get_member(group_id, account).joined, 'JUDGE_IS_BETTING');
        }

        /// Someone who stepped down and came back is only listed once.
        fn remember(ref self: ContractState, account: ContractAddress, group_id: u64) {
            let own = self.own.entry(account);
            let total = self.own_count.entry(account).read();
            let mut index = 0;
            while index != total {
                if own.entry(index).read() == group_id {
                    return;
                }
                index += 1;
            }
            own.entry(total).write(group_id);
            self.own_count.entry(account).write(total + 1);
        }
    }
}
