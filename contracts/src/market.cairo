/// Shared-pool YES/NO markets. Winners split the whole pool, minus a fee.
///
/// This version is NOT private: bettor addresses are public on-chain.
#[starknet::contract]
pub mod PrivictMarket {
    use core::num::traits::Zero;
    use starknet::storage::{
        Map, StoragePathEntry, StoragePointerReadAccess, StoragePointerWriteAccess,
    };
    use starknet::{ContractAddress, get_block_timestamp, get_caller_address, get_contract_address};
    use crate::interfaces::{
        IERC20Dispatcher, IERC20DispatcherTrait, IPrivictMarket, Market, Position, Status,
    };

    const BPS: u256 = 10000;
    const MAX_FEE_BPS: u16 = 500;
    const DISPUTE_WINDOW: u64 = 86400; // 24 hours
    const RULING_WINDOW: u64 = 604800; // 7 days

    #[storage]
    struct Storage {
        owner: ContractAddress,
        resolver: ContractAddress,
        arbiter: ContractAddress,
        token: ContractAddress,
        stake_unit: u256,
        dispute_bond: u256,
        fee_bps: u16,
        fees: u256,
        count: u64,
        markets: Map<u64, Market>,
        questions: Map<u64, ByteArray>,
        sources: Map<u64, ByteArray>,
        stakes: Map<u64, Map<ContractAddress, Map<bool, u256>>>,
        claimed: Map<u64, Map<ContractAddress, bool>>,
    }

    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        MarketCreated: MarketCreated,
        BetPlaced: BetPlaced,
        ResultProposed: ResultProposed,
        ResultDisputed: ResultDisputed,
        MarketSettled: MarketSettled,
        MarketCancelled: MarketCancelled,
        Claimed: Claimed,
        FeesWithdrawn: FeesWithdrawn,
    }

    #[derive(Drop, starknet::Event)]
    pub struct MarketCreated {
        #[key]
        pub market_id: u64,
        pub question: ByteArray,
        pub close_time: u64,
        pub resolve_by: u64,
    }

    #[derive(Drop, starknet::Event)]
    pub struct BetPlaced {
        #[key]
        pub market_id: u64,
        #[key]
        pub account: ContractAddress,
        pub yes: bool,
        pub amount: u256,
    }

    #[derive(Drop, starknet::Event)]
    pub struct ResultProposed {
        #[key]
        pub market_id: u64,
        pub outcome: bool,
    }

    #[derive(Drop, starknet::Event)]
    pub struct ResultDisputed {
        #[key]
        pub market_id: u64,
        pub account: ContractAddress,
        pub bond: u256,
    }

    #[derive(Drop, starknet::Event)]
    pub struct MarketSettled {
        #[key]
        pub market_id: u64,
        pub outcome: bool,
        pub fee: u256,
    }

    #[derive(Drop, starknet::Event)]
    pub struct MarketCancelled {
        #[key]
        pub market_id: u64,
    }

    #[derive(Drop, starknet::Event)]
    pub struct Claimed {
        #[key]
        pub market_id: u64,
        #[key]
        pub account: ContractAddress,
        pub amount: u256,
    }

    #[derive(Drop, starknet::Event)]
    pub struct FeesWithdrawn {
        pub recipient: ContractAddress,
        pub amount: u256,
    }

    #[constructor]
    fn constructor(
        ref self: ContractState,
        owner: ContractAddress,
        resolver: ContractAddress,
        arbiter: ContractAddress,
        token: ContractAddress,
        stake_unit: u256,
        dispute_bond: u256,
        fee_bps: u16,
    ) {
        assert(owner.is_non_zero(), 'ZERO_OWNER');
        assert(resolver.is_non_zero(), 'ZERO_RESOLVER');
        assert(arbiter.is_non_zero(), 'ZERO_ARBITER');
        assert(token.is_non_zero(), 'ZERO_TOKEN');
        // Whoever proposes a result must not also judge disputes about it.
        assert(resolver != arbiter, 'ARBITER_IS_RESOLVER');
        assert(stake_unit > 0, 'ZERO_STAKE_UNIT');
        assert(dispute_bond > 0, 'ZERO_BOND');
        assert(fee_bps <= MAX_FEE_BPS, 'FEE_TOO_HIGH');
        self.owner.write(owner);
        self.resolver.write(resolver);
        self.arbiter.write(arbiter);
        self.token.write(token);
        self.stake_unit.write(stake_unit);
        self.dispute_bond.write(dispute_bond);
        self.fee_bps.write(fee_bps);
    }

    #[abi(embed_v0)]
    impl PrivictMarketImpl of IPrivictMarket<ContractState> {
        fn create_market(
            ref self: ContractState,
            question: ByteArray,
            source: ByteArray,
            close_time: u64,
            resolve_by: u64,
        ) -> u64 {
            assert(get_caller_address() == self.owner.read(), 'NOT_OWNER');
            assert(question.len() > 0, 'EMPTY_QUESTION');
            assert(source.len() > 0, 'EMPTY_SOURCE');
            assert(close_time > get_block_timestamp(), 'CLOSE_IN_PAST');
            assert(resolve_by > close_time, 'BAD_DEADLINE');

            let market_id = self.count.read() + 1;
            self.count.write(market_id);
            self
                .markets
                .entry(market_id)
                .write(
                    Market {
                        close_time,
                        resolve_by,
                        stage_at: 0,
                        yes_pool: 0,
                        no_pool: 0,
                        status: Status::Open,
                        outcome: false,
                        disputer: Zero::zero(),
                        bond: 0,
                        bond_returned: false,
                    },
                );
            self.questions.entry(market_id).write(question.clone());
            self.sources.entry(market_id).write(source);
            self.emit(MarketCreated { market_id, question, close_time, resolve_by });
            market_id
        }

        /// Stakes come in three sizes (1x, 2x and 10x the unit) so amounts reveal less.
        fn bet(ref self: ContractState, market_id: u64, yes: bool, amount: u256) {
            let mut market = self.load(market_id);
            assert(market.status == Status::Open, 'NOT_OPEN');
            assert(get_block_timestamp() < market.close_time, 'BETTING_CLOSED');
            let unit = self.stake_unit.read();
            assert(amount == unit || amount == unit * 2 || amount == unit * 10, 'BAD_STAKE');

            let account = get_caller_address();
            if yes {
                market.yes_pool += amount;
            } else {
                market.no_pool += amount;
            }
            self.markets.entry(market_id).write(market);
            let stake = self.stakes.entry(market_id).entry(account).entry(yes);
            stake.write(stake.read() + amount);
            self.emit(BetPlaced { market_id, account, yes, amount });

            let paid = self.erc20().transfer_from(account, get_contract_address(), amount);
            assert(paid, 'TRANSFER_FAILED');
        }

        /// Stops betting early, for when the answer is known before the closing time.
        fn close_betting(ref self: ContractState, market_id: u64) {
            assert(get_caller_address() == self.resolver.read(), 'NOT_RESOLVER');
            let mut market = self.load(market_id);
            let now = get_block_timestamp();
            assert(market.status == Status::Open, 'NOT_OPEN');
            assert(now < market.close_time, 'BETTING_CLOSED');
            market.close_time = now;
            self.markets.entry(market_id).write(market);
        }

        fn propose_result(ref self: ContractState, market_id: u64, outcome: bool) {
            assert(get_caller_address() == self.resolver.read(), 'NOT_RESOLVER');
            let mut market = self.load(market_id);
            let now = get_block_timestamp();
            assert(market.status == Status::Open, 'NOT_OPEN');
            assert(now >= market.close_time, 'STILL_BETTING');
            assert(now <= market.resolve_by, 'TOO_LATE');
            market.status = Status::Proposed;
            market.outcome = outcome;
            market.stage_at = now;
            self.markets.entry(market_id).write(market);
            self.emit(ResultProposed { market_id, outcome });
        }

        /// Anyone with a stake can send the result to the arbiter within 24 hours by
        /// paying a deposit. They get it back if the result changes or the market is
        /// called off. Otherwise it is shared between the winners.
        fn dispute(ref self: ContractState, market_id: u64) {
            let mut market = self.load(market_id);
            let now = get_block_timestamp();
            let account = get_caller_address();
            assert(market.status == Status::Proposed, 'NOT_PROPOSED');
            assert(now < market.stage_at + DISPUTE_WINDOW, 'WINDOW_CLOSED');
            let stakes = self.stakes.entry(market_id).entry(account);
            assert(stakes.entry(true).read() + stakes.entry(false).read() > 0, 'NO_STAKE');
            let bond = self.dispute_bond.read();
            market.status = Status::Disputed;
            market.stage_at = now;
            market.disputer = account;
            market.bond = bond;
            self.markets.entry(market_id).write(market);
            self.emit(ResultDisputed { market_id, account, bond });

            let paid = self.erc20().transfer_from(account, get_contract_address(), bond);
            assert(paid, 'TRANSFER_FAILED');
        }

        /// The arbiter's decision on a disputed result is final.
        fn rule(ref self: ContractState, market_id: u64, outcome: bool) {
            assert(get_caller_address() == self.arbiter.read(), 'NOT_ARBITER');
            let mut market = self.load(market_id);
            assert(market.status == Status::Disputed, 'NOT_DISPUTED');
            assert(get_block_timestamp() <= market.stage_at + RULING_WINDOW, 'TOO_LATE');
            market.bond_returned = outcome != market.outcome;
            market.outcome = outcome;
            self.settle(market_id, market);
        }

        /// Anyone can finalize an undisputed result once the window has passed.
        fn finalize(ref self: ContractState, market_id: u64) {
            let market = self.load(market_id);
            assert(market.status == Status::Proposed, 'NOT_PROPOSED');
            assert(get_block_timestamp() >= market.stage_at + DISPUTE_WINDOW, 'WINDOW_OPEN');
            self.settle(market_id, market);
        }

        /// The owner can call off a market until a result is proposed. The arbiter can
        /// call off a disputed one. Everyone is refunded.
        fn cancel(ref self: ContractState, market_id: u64) {
            let market = self.load(market_id);
            let caller = get_caller_address();
            if market.status == Status::Disputed {
                assert(caller == self.arbiter.read(), 'NOT_ARBITER');
            } else {
                assert(caller == self.owner.read(), 'NOT_OWNER');
                assert(market.status == Status::Open, 'NOT_OPEN');
            }
            self.void(market_id, market);
        }

        /// Lets anyone unlock refunds if the resolver or the arbiter never shows up.
        fn expire(ref self: ContractState, market_id: u64) {
            let market = self.load(market_id);
            let now = get_block_timestamp();
            let unresolved = market.status == Status::Open && now > market.resolve_by;
            let unruled = market.status == Status::Disputed && now > market.stage_at
                + RULING_WINDOW;
            assert(unresolved || unruled, 'NOT_EXPIRED');
            self.void(market_id, market);
        }

        fn claim(ref self: ContractState, market_id: u64) -> u256 {
            let account = get_caller_address();
            let amount = self.claimable(market_id, account);
            assert(amount > 0, 'NOTHING_TO_CLAIM');
            self.claimed.entry(market_id).entry(account).write(true);
            self.emit(Claimed { market_id, account, amount });
            assert(self.erc20().transfer(account, amount), 'TRANSFER_FAILED');
            amount
        }

        fn withdraw_fees(ref self: ContractState, recipient: ContractAddress) -> u256 {
            assert(get_caller_address() == self.owner.read(), 'NOT_OWNER');
            assert(recipient.is_non_zero(), 'ZERO_RECIPIENT');
            let amount = self.fees.read();
            assert(amount > 0, 'NO_FEES');
            self.fees.write(0);
            self.emit(FeesWithdrawn { recipient, amount });
            assert(self.erc20().transfer(recipient, amount), 'TRANSFER_FAILED');
            amount
        }

        fn get_market(self: @ContractState, market_id: u64) -> Market {
            self.load(market_id)
        }

        fn get_markets(self: @ContractState, first: u64, count: u64) -> Array<Market> {
            let mut list = array![];
            let mut market_id = first;
            while market_id < first + count && market_id <= self.count.read() {
                list.append(self.load(market_id));
                market_id += 1;
            }
            list
        }

        fn get_positions(
            self: @ContractState, account: ContractAddress, first: u64, count: u64,
        ) -> Array<Position> {
            let mut list = array![];
            let mut market_id = first;
            while market_id < first + count && market_id <= self.count.read() {
                let stakes = self.stakes.entry(market_id).entry(account);
                list
                    .append(
                        Position {
                            yes: stakes.entry(true).read(),
                            no: stakes.entry(false).read(),
                            claimable: self.claimable(market_id, account),
                            claimed: self.claimed.entry(market_id).entry(account).read(),
                        },
                    );
                market_id += 1;
            }
            list
        }

        fn get_question(self: @ContractState, market_id: u64) -> (ByteArray, ByteArray) {
            (self.questions.entry(market_id).read(), self.sources.entry(market_id).read())
        }

        fn get_stake(
            self: @ContractState, market_id: u64, account: ContractAddress, yes: bool,
        ) -> u256 {
            self.stakes.entry(market_id).entry(account).entry(yes).read()
        }

        fn claimable(self: @ContractState, market_id: u64, account: ContractAddress) -> u256 {
            let market = self.load(market_id);
            if self.claimed.entry(market_id).entry(account).read() {
                return 0;
            }
            let stakes = self.stakes.entry(market_id).entry(account);
            let own_bond = if market.bond_returned && account == market.disputer {
                market.bond
            } else {
                0
            };
            if market.status == Status::Cancelled {
                return stakes.entry(true).read() + stakes.entry(false).read() + own_bond;
            }
            if market.status != Status::Settled {
                return 0;
            }
            let lost_bond = if market.bond_returned {
                0
            } else {
                market.bond
            };
            let pot = market.yes_pool + market.no_pool;
            let winning_pool = if market.outcome {
                market.yes_pool
            } else {
                market.no_pool
            };
            // Rounds down, so claims can never add up to more than the prize.
            let prize = pot - self.fee_on(pot) + lost_bond;
            stakes.entry(market.outcome).read() * prize / winning_pool + own_bond
        }

        fn market_count(self: @ContractState) -> u64 {
            self.count.read()
        }

        fn fees_accrued(self: @ContractState) -> u256 {
            self.fees.read()
        }

        fn dispute_bond(self: @ContractState) -> u256 {
            self.dispute_bond.read()
        }
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        fn load(self: @ContractState, market_id: u64) -> Market {
            assert(market_id > 0 && market_id <= self.count.read(), 'NO_MARKET');
            self.markets.entry(market_id).read()
        }

        fn erc20(self: @ContractState) -> IERC20Dispatcher {
            IERC20Dispatcher { contract_address: self.token.read() }
        }

        fn fee_on(self: @ContractState, pot: u256) -> u256 {
            pot * self.fee_bps.read().into() / BPS
        }

        fn settle(ref self: ContractState, market_id: u64, mut market: Market) {
            // With nobody on one side there is nothing to win, so refund instead.
            if market.yes_pool == 0 || market.no_pool == 0 {
                self.void(market_id, market);
                return;
            }
            let fee = self.fee_on(market.yes_pool + market.no_pool);
            market.status = Status::Settled;
            self.markets.entry(market_id).write(market);
            self.fees.write(self.fees.read() + fee);
            self.emit(MarketSettled { market_id, outcome: market.outcome, fee });
        }

        fn void(ref self: ContractState, market_id: u64, mut market: Market) {
            market.status = Status::Cancelled;
            market.bond_returned = true;
            self.markets.entry(market_id).write(market);
            self.emit(MarketCancelled { market_id });
        }
    }
}
