use starknet::ContractAddress;

#[derive(Drop, Copy, Serde, PartialEq, Debug, starknet::Store)]
pub enum PitchStatus {
    #[default]
    Voting,
    Approved,
    Rejected,
}

#[derive(Drop, Serde, starknet::Store)]
pub struct Pitch {
    pub author: ContractAddress,
    pub question: ByteArray,
    pub source: ByteArray,
    pub category: felt252,
    /// When betting would close if the pitch becomes a market.
    pub close_time: u64,
    pub vote_by: u64,
    pub votes: u32,
    pub status: PitchStatus,
    /// The market it became, or zero.
    pub market_id: u64,
}

#[starknet::interface]
pub trait IPrivictPitches<T> {
    fn pitch(
        ref self: T, question: ByteArray, source: ByteArray, category: felt252, close_time: u64,
    ) -> u64;
    fn vote(ref self: T, pitch_id: u64);
    fn unvote(ref self: T, pitch_id: u64);
    fn approve(ref self: T, pitch_id: u64, market_id: u64);
    fn reject(ref self: T, pitch_id: u64);

    fn get_pitches(self: @T, first: u64, count: u64) -> Array<Pitch>;
    fn get_votes(self: @T, account: ContractAddress, first: u64, count: u64) -> Array<bool>;
    fn pitch_count(self: @T) -> u64;
    fn vote_target(self: @T) -> u32;
}

/// Anyone can pitch a market. With enough votes, the owner can list it.
#[starknet::contract]
pub mod PrivictPitches {
    use starknet::storage::{
        Map, StoragePathEntry, StoragePointerReadAccess, StoragePointerWriteAccess,
    };
    use starknet::{ContractAddress, get_block_timestamp, get_caller_address};
    use crate::ownable::OwnableComponent;
    use super::{IPrivictPitches, Pitch, PitchStatus};

    component!(path: OwnableComponent, storage: ownable, event: OwnableEvent);

    #[abi(embed_v0)]
    impl OwnableImpl = OwnableComponent::OwnableImpl<ContractState>;
    impl OwnableInternal = OwnableComponent::InternalImpl<ContractState>;

    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        #[flat]
        OwnableEvent: OwnableComponent::Event,
    }

    const VOTE_PERIOD: u64 = 604800; // 7 days
    const MAX_DAYS: u64 = 15552000; // 180 days

    #[storage]
    struct Storage {
        #[substorage(v0)]
        ownable: OwnableComponent::Storage,
        vote_target: u32,
        count: u64,
        pitches: Map<u64, Pitch>,
        voted: Map<u64, Map<ContractAddress, bool>>,
    }

    #[constructor]
    fn constructor(ref self: ContractState, owner: ContractAddress, vote_target: u32) {
        assert(vote_target > 0, 'ZERO_TARGET');
        self.ownable.initialize(owner);
        self.vote_target.write(vote_target);
    }

    #[abi(embed_v0)]
    impl PrivictPitchesImpl of IPrivictPitches<ContractState> {
        /// The author's own vote is counted.
        fn pitch(
            ref self: ContractState,
            question: ByteArray,
            source: ByteArray,
            category: felt252,
            close_time: u64,
        ) -> u64 {
            let now = get_block_timestamp();
            assert(question.len() >= 10 && question.len() <= 140, 'BAD_QUESTION');
            assert(source.len() >= 3 && source.len() <= 80, 'BAD_SOURCE');
            assert(close_time > now && close_time <= now + MAX_DAYS, 'BAD_CLOSE');
            let author = get_caller_address();
            let pitch_id = self.count.read() + 1;
            self.count.write(pitch_id);
            self
                .pitches
                .entry(pitch_id)
                .write(
                    Pitch {
                        author,
                        question,
                        source,
                        category,
                        close_time,
                        vote_by: now + VOTE_PERIOD,
                        votes: 1,
                        status: PitchStatus::Voting,
                        market_id: 0,
                    },
                );
            self.voted.entry(pitch_id).entry(author).write(true);
            pitch_id
        }

        fn vote(ref self: ContractState, pitch_id: u64) {
            self.assert_voting(pitch_id);
            let voted = self.voted.entry(pitch_id).entry(get_caller_address());
            assert(!voted.read(), 'ALREADY_VOTED');
            voted.write(true);
            let votes = self.pitches.entry(pitch_id).votes;
            votes.write(votes.read() + 1);
        }

        fn unvote(ref self: ContractState, pitch_id: u64) {
            self.assert_voting(pitch_id);
            let voted = self.voted.entry(pitch_id).entry(get_caller_address());
            assert(voted.read(), 'NOT_VOTED');
            voted.write(false);
            let votes = self.pitches.entry(pitch_id).votes;
            votes.write(votes.read() - 1);
        }

        fn approve(ref self: ContractState, pitch_id: u64, market_id: u64) {
            self.assert_owner_can_review(pitch_id);
            assert(market_id > 0, 'ZERO_MARKET');
            let pitch = self.pitches.entry(pitch_id);
            assert(pitch.votes.read() >= self.vote_target.read(), 'NOT_ENOUGH_VOTES');
            pitch.status.write(PitchStatus::Approved);
            pitch.market_id.write(market_id);
        }

        fn reject(ref self: ContractState, pitch_id: u64) {
            self.assert_owner_can_review(pitch_id);
            self.pitches.entry(pitch_id).status.write(PitchStatus::Rejected);
        }

        fn get_pitches(self: @ContractState, first: u64, count: u64) -> Array<Pitch> {
            let mut list = array![];
            let mut pitch_id = first;
            while pitch_id < first + count && pitch_id <= self.count.read() {
                list.append(self.pitches.entry(pitch_id).read());
                pitch_id += 1;
            }
            list
        }

        fn get_votes(
            self: @ContractState, account: ContractAddress, first: u64, count: u64,
        ) -> Array<bool> {
            let mut list = array![];
            let mut pitch_id = first;
            while pitch_id < first + count && pitch_id <= self.count.read() {
                list.append(self.voted.entry(pitch_id).entry(account).read());
                pitch_id += 1;
            }
            list
        }

        fn pitch_count(self: @ContractState) -> u64 {
            self.count.read()
        }

        fn vote_target(self: @ContractState) -> u32 {
            self.vote_target.read()
        }
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        fn assert_exists(self: @ContractState, pitch_id: u64) {
            assert(pitch_id > 0 && pitch_id <= self.count.read(), 'NO_PITCH');
            assert(
                self.pitches.entry(pitch_id).status.read() == PitchStatus::Voting,
                'ALREADY_REVIEWED',
            );
        }

        fn assert_voting(self: @ContractState, pitch_id: u64) {
            self.assert_exists(pitch_id);
            let vote_by = self.pitches.entry(pitch_id).vote_by.read();
            assert(get_block_timestamp() < vote_by, 'VOTING_CLOSED');
        }

        fn assert_owner_can_review(self: @ContractState, pitch_id: u64) {
            self.ownable.assert_owner();
            self.assert_exists(pitch_id);
        }
    }
}
