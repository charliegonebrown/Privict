/// Shared-pool YES/NO markets. Winners split the whole pool, minus a fee that never eats into
/// their stake. If everyone was wrong, the platform keeps the pool.
///
/// The owner is a person. The operator is the automatic updater: it can list markets,
/// post results and call markets off, but it can't take fees or change who is in charge.
/// Nobody can move stakes except by settling or refunding a market.
///
/// On markets with open results, anyone but the arbiter can post the result by paying a
/// deposit. If it stands, they get the deposit back and a quarter of the fee. If the
/// arbiter overturns it, both go to the person who disputed it. Whoever pitched a market
/// earns half of its fee.
///
/// Every bet is kept in order, so apps can show how the odds moved, and anyone can trigger the
/// payouts of a finished market. Money only ever goes to the person it belongs to.
///
/// Bettor addresses are public on-chain.
#[starknet::contract]
pub mod PrivictMarket {
    use core::num::traits::Zero;
    use starknet::storage::{
        Map, StoragePathEntry, StoragePointerReadAccess, StoragePointerWriteAccess,
    };
    use starknet::{ContractAddress, get_block_timestamp, get_caller_address, get_contract_address};
    use crate::interfaces::{
        Bet, Details, IERC20Dispatcher, IERC20DispatcherTrait, IPrivictMarket, Market, Position,
        Status,
    };
    use crate::ownable::OwnableComponent;

    component!(path: OwnableComponent, storage: ownable, event: OwnableEvent);

    #[abi(embed_v0)]
    impl OwnableImpl = OwnableComponent::OwnableImpl<ContractState>;
    impl OwnableInternal = OwnableComponent::InternalImpl<ContractState>;

    const BPS: u256 = 10000;
    const MAX_FEE_BPS: u16 = 500;
    const DISPUTE_WINDOW: u64 = 86400; // 24 hours
    const RULING_WINDOW: u64 = 604800; // 7 days
    const CREATOR_PART: u256 = 2; // half of the fee
    const POSTER_PART: u256 = 4; // a quarter of the fee
    const MAX_UNITS: u256 = 10000; // the biggest single bet, in stake units
    const TWO_64: u128 = 0x10000000000000000;
    const TWO_128: felt252 = 0x100000000000000000000000000000000;

    /// A bet in two storage slots: who, then the amount, time and side together.
    #[derive(Drop, Copy, starknet::Store)]
    struct SavedBet {
        account: ContractAddress,
        rest: felt252,
    }

    #[storage]
    struct Storage {
        #[substorage(v0)]
        ownable: OwnableComponent::Storage,
        operator: ContractAddress,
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
        tags: Map<u64, ByteArray>,
        stakes: Map<u64, Map<ContractAddress, Map<bool, u256>>>,
        claimed: Map<u64, Map<ContractAddress, bool>>,
        bets: Map<u64, Map<u32, SavedBet>>,
    }

    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        #[flat]
        OwnableEvent: OwnableComponent::Event,
        MarketCreated: MarketCreated,
        BetPlaced: BetPlaced,
        ResultProposed: ResultProposed,
        ResultDisputed: ResultDisputed,
        MarketSettled: MarketSettled,
        MarketCancelled: MarketCancelled,
        Paid: Paid,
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

    /// Money sent to a market's creator, or to the person who was right about its result.
    #[derive(Drop, starknet::Event)]
    pub struct Paid {
        #[key]
        pub market_id: u64,
        #[key]
        pub account: ContractAddress,
        pub amount: u256,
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
        operator: ContractAddress,
        arbiter: ContractAddress,
        token: ContractAddress,
        stake_unit: u256,
        dispute_bond: u256,
        fee_bps: u16,
    ) {
        assert(token.is_non_zero(), 'ZERO_TOKEN');
        assert(stake_unit > 0, 'ZERO_STAKE_UNIT');
        assert(dispute_bond > 0, 'ZERO_BOND');
        assert(fee_bps <= MAX_FEE_BPS, 'FEE_TOO_HIGH');
        self.ownable.initialize(owner);
        self.write_roles(operator, arbiter);
        self.token.write(token);
        self.stake_unit.write(stake_unit);
        self.dispute_bond.write(dispute_bond);
        self.fee_bps.write(fee_bps);
    }

    #[abi(embed_v0)]
    impl PrivictMarketImpl of IPrivictMarket<ContractState> {
        /// `expected_id` makes the call fail if another market took that number first.
        /// Use zero to accept any number.
        fn create_market(
            ref self: ContractState,
            question: ByteArray,
            source: ByteArray,
            tag: ByteArray,
            close_time: u64,
            resolve_by: u64,
            expected_id: u64,
            creator: ContractAddress,
            open_results: bool,
        ) -> u64 {
            self.assert_operator();
            assert(question.len() > 0, 'EMPTY_QUESTION');
            assert(source.len() > 0, 'EMPTY_SOURCE');
            assert(close_time > get_block_timestamp(), 'CLOSE_IN_PAST');
            assert(resolve_by > close_time, 'BAD_DEADLINE');

            let market_id = self.count.read() + 1;
            assert(expected_id == 0 || expected_id == market_id, 'ID_TAKEN');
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
                        proposer: Zero::zero(),
                        disputer: Zero::zero(),
                        bond: 0,
                        bond_returned: false,
                        creator,
                        creator_has_bet: false,
                        open_results,
                        deposit: 0,
                        people: 0,
                        bets: 0,
                        paid: 0,
                    },
                );
            self.questions.entry(market_id).write(question.clone());
            self.sources.entry(market_id).write(source);
            self.tags.entry(market_id).write(tag);
            self.emit(MarketCreated { market_id, question, close_time, resolve_by });
            market_id
        }

        /// Stakes are whole units, because round amounts say less about who placed a bet.
        fn bet(ref self: ContractState, market_id: u64, yes: bool, amount: u256) {
            self.assert_exists(market_id);
            // Only the parts that change are written, which keeps the network fee low.
            let market = self.markets.entry(market_id);
            let now = get_block_timestamp();
            assert(market.status.read() == Status::Open, 'NOT_OPEN');
            assert(now < market.close_time.read(), 'BETTING_CLOSED');
            let unit = self.stake_unit.read();
            assert(amount >= unit && amount % unit == 0, 'BAD_STAKE');
            assert(amount <= unit * MAX_UNITS, 'STAKE_TOO_BIG');

            let account = get_caller_address();
            if yes {
                market.yes_pool.write(market.yes_pool.read() + amount);
            } else {
                market.no_pool.write(market.no_pool.read() + amount);
            }
            if account == market.creator.read() {
                market.creator_has_bet.write(true);
            }
            let stakes = self.stakes.entry(market_id).entry(account);
            let before = stakes.entry(yes).read();
            if before == 0 && stakes.entry(!yes).read() == 0 {
                market.people.write(market.people.read() + 1);
            }
            stakes.entry(yes).write(before + amount);
            let number = market.bets.read() + 1;
            market.bets.write(number);
            self
                .bets
                .entry(market_id)
                .entry(number)
                .write(SavedBet { account, rest: pack(yes, amount, now) });
            self.emit(BetPlaced { market_id, account, yes, amount });

            let paid = self.erc20().transfer_from(account, get_contract_address(), amount);
            assert(paid, 'TRANSFER_FAILED');
        }

        /// Stops betting early, for when the answer is known before the closing time.
        fn close_betting(ref self: ContractState, market_id: u64) {
            self.assert_operator();
            let mut market = self.load(market_id);
            let now = get_block_timestamp();
            assert(market.status == Status::Open, 'NOT_OPEN');
            assert(now < market.close_time, 'BETTING_CLOSED');
            market.close_time = now;
            self.markets.entry(market_id).write(market);
        }

        fn propose_result(ref self: ContractState, market_id: u64, outcome: bool) {
            let mut market = self.load(market_id);
            let caller = get_caller_address();
            if market.open_results {
                // The arbiter has to stay free to rule on a dispute.
                assert(caller != self.arbiter.read(), 'ARBITER_CANNOT_POST');
                market.deposit = self.dispute_bond.read();
            } else {
                self.assert_operator();
            }
            let now = get_block_timestamp();
            assert(market.status == Status::Open, 'NOT_OPEN');
            assert(now >= market.close_time, 'STILL_BETTING');
            assert(now <= market.resolve_by, 'TOO_LATE');
            market.status = Status::Proposed;
            market.outcome = outcome;
            market.proposer = caller;
            market.stage_at = now;
            self.markets.entry(market_id).write(market);
            self.emit(ResultProposed { market_id, outcome });

            if market.deposit > 0 {
                let paid = self
                    .erc20()
                    .transfer_from(caller, get_contract_address(), market.deposit);
                assert(paid, 'TRANSFER_FAILED');
            }
        }

        /// Anyone with a stake can send the result to the arbiter within 24 hours by
        /// paying a deposit. They get it back if the result changes or the market is
        /// called off. Otherwise it goes to whoever posted the result with a deposit, or is
        /// shared between the winners.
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
            let caller = get_caller_address();
            assert(caller == self.arbiter.read(), 'NOT_ARBITER');
            let mut market = self.load(market_id);
            assert(market.status == Status::Disputed, 'NOT_DISPUTED');
            assert(caller != market.proposer, 'OWN_RESULT');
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

        /// The owner or operator can call off a market until a result is posted. The
        /// arbiter can call off a disputed one. Everyone is refunded.
        fn cancel(ref self: ContractState, market_id: u64) {
            let market = self.load(market_id);
            if market.status == Status::Disputed {
                assert(get_caller_address() == self.arbiter.read(), 'NOT_ARBITER');
            } else {
                self.assert_operator();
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
            let amount = self.give(market_id, self.load(market_id), get_caller_address());
            assert(amount > 0, 'NOTHING_TO_CLAIM');
            amount
        }

        /// Anyone can call this, so winners don't have to come back to collect. Each payout goes
        /// to the account that placed the bet, and accounts that already collected are skipped.
        fn pay_out(ref self: ContractState, market_id: u64, count: u32) -> u32 {
            let market = self.load(market_id);
            assert(
                market.status == Status::Settled || market.status == Status::Cancelled,
                'NOT_FINISHED',
            );
            let end = if count < market.bets - market.paid {
                market.paid + count
            } else {
                market.bets
            };
            // Written first, so nothing can be paid twice.
            self.markets.entry(market_id).paid.write(end);
            let mut number = market.paid + 1;
            while number <= end {
                let account = self.bets.entry(market_id).entry(number).account.read();
                self.give(market_id, market, account);
                number += 1;
            }
            market.bets - end
        }

        fn set_operator(ref self: ContractState, operator: ContractAddress) {
            self.ownable.assert_owner();
            self.write_roles(operator, self.arbiter.read());
        }

        fn set_arbiter(ref self: ContractState, arbiter: ContractAddress) {
            self.ownable.assert_owner();
            self.write_roles(self.operator.read(), arbiter);
        }

        fn withdraw_fees(ref self: ContractState, recipient: ContractAddress) -> u256 {
            self.ownable.assert_owner();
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

        fn get_details(self: @ContractState, first: u64, count: u64) -> Array<Details> {
            let mut list = array![];
            let mut market_id = first;
            while market_id < first + count && market_id <= self.count.read() {
                list
                    .append(
                        Details {
                            question: self.questions.entry(market_id).read(),
                            source: self.sources.entry(market_id).read(),
                            tag: self.tags.entry(market_id).read(),
                        },
                    );
                market_id += 1;
            }
            list
        }

        fn get_bets(self: @ContractState, market_id: u64, first: u32, count: u32) -> Array<Bet> {
            self.assert_exists(market_id);
            let mut list = array![];
            let total = self.markets.entry(market_id).bets.read();
            let mut number = first;
            while number > 0 && number < first + count && number <= total {
                let saved = self.bets.entry(market_id).entry(number).read();
                list.append(unpack(saved));
                number += 1;
            }
            list
        }

        fn get_stake(
            self: @ContractState, market_id: u64, account: ContractAddress, yes: bool,
        ) -> u256 {
            self.stakes.entry(market_id).entry(account).entry(yes).read()
        }

        fn claimable(self: @ContractState, market_id: u64, account: ContractAddress) -> u256 {
            self.owed(market_id, self.load(market_id), account)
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

        fn get_roles(self: @ContractState) -> (ContractAddress, ContractAddress) {
            (self.operator.read(), self.arbiter.read())
        }
    }

    /// The amount fits in 128 bits, because a bet is at most 10,000 units.
    fn pack(yes: bool, amount: u256, at: u64) -> felt252 {
        let side: u128 = if yes {
            TWO_64
        } else {
            0
        };
        let time: u128 = at.into();
        let low: felt252 = amount.low.into();
        let high: felt252 = (time + side).into();
        low + high * TWO_128
    }

    fn unpack(saved: SavedBet) -> Bet {
        let rest: u256 = saved.rest.into();
        Bet {
            account: saved.account,
            yes: rest.high >= TWO_64,
            amount: rest.low.into(),
            at: (rest.high % TWO_64).try_into().unwrap(),
        }
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        fn assert_operator(self: @ContractState) {
            let caller = get_caller_address();
            assert(caller == self.operator.read() || self.ownable.is_owner(caller), 'NOT_OPERATOR');
        }

        /// Sends one account everything it is owed from a finished market, once.
        fn give(
            ref self: ContractState, market_id: u64, market: Market, account: ContractAddress,
        ) -> u256 {
            let amount = self.owed(market_id, market, account);
            if amount > 0 {
                self.claimed.entry(market_id).entry(account).write(true);
                self.emit(Claimed { market_id, account, amount });
                assert(self.erc20().transfer(account, amount), 'TRANSFER_FAILED');
            }
            amount
        }

        fn owed(
            self: @ContractState, market_id: u64, market: Market, account: ContractAddress,
        ) -> u256 {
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
            if winning_pool == 0 {
                return own_bond;
            }
            let prize = pot - self.fee_for(market) + lost_bond;
            stakes.entry(market.outcome).read() * prize / winning_pool + own_bond
        }

        fn write_roles(
            ref self: ContractState, operator: ContractAddress, arbiter: ContractAddress,
        ) {
            assert(operator.is_non_zero(), 'ZERO_OPERATOR');
            assert(arbiter.is_non_zero(), 'ZERO_ARBITER');
            assert(operator != arbiter, 'ARBITER_IS_OPERATOR');
            self.operator.write(operator);
            self.arbiter.write(arbiter);
        }

        fn assert_exists(self: @ContractState, market_id: u64) {
            assert(market_id > 0 && market_id <= self.count.read(), 'NO_MARKET');
        }

        fn load(self: @ContractState, market_id: u64) -> Market {
            self.assert_exists(market_id);
            self.markets.entry(market_id).read()
        }

        fn erc20(self: @ContractState) -> IERC20Dispatcher {
            IERC20Dispatcher { contract_address: self.token.read() }
        }

        /// The fee, taken only from what the losing side staked, so winners keep their stake.
        fn fee_for(self: @ContractState, market: Market) -> u256 {
            let fee = (market.yes_pool + market.no_pool) * self.fee_bps.read().into() / BPS;
            let lost = if market.outcome {
                market.no_pool
            } else {
                market.yes_pool
            };
            if fee < lost {
                fee
            } else {
                lost
            }
        }

        fn settle(ref self: ContractState, market_id: u64, mut market: Market) {
            let pot = market.yes_pool + market.no_pool;
            if pot == 0 {
                self.void(market_id, market);
                return;
            }
            let fee = self.fee_for(market);
            let to_creator = if market.creator.is_non_zero() {
                fee / CREATOR_PART
            } else {
                0
            };
            let reward = if market.open_results {
                fee / POSTER_PART
            } else {
                0
            };
            // The disputer was right if their bond is coming back.
            let overturned = market.disputer.is_non_zero() && market.bond_returned;
            let mut to_right = 0;
            if market.open_results {
                to_right = reward + market.deposit;
                if market.disputer.is_non_zero() && !overturned {
                    // The lost bond goes to the poster, not into the prize.
                    to_right += market.bond;
                    market.bond = 0;
                }
            }
            let winning_pool = if market.outcome {
                market.yes_pool
            } else {
                market.no_pool
            };
            let mut taken = fee;
            if winning_pool == 0 {
                // Everyone was wrong, so the platform keeps the pool and any lost bond.
                taken = pot;
                if !market.bond_returned {
                    taken += market.bond;
                    market.bond = 0;
                }
            }
            market.status = Status::Settled;
            self.markets.entry(market_id).write(market);
            self.fees.write(self.fees.read() + taken - to_creator - reward);
            self.emit(MarketSettled { market_id, outcome: market.outcome, fee: taken });
            self.pay(market_id, market.creator, to_creator);
            let right = if overturned {
                market.disputer
            } else {
                market.proposer
            };
            self.pay(market_id, right, to_right);
        }

        fn void(ref self: ContractState, market_id: u64, mut market: Market) {
            market.status = Status::Cancelled;
            market.bond_returned = true;
            self.markets.entry(market_id).write(market);
            self.emit(MarketCancelled { market_id });
            self.pay(market_id, market.proposer, market.deposit);
        }

        fn pay(ref self: ContractState, market_id: u64, account: ContractAddress, amount: u256) {
            if amount == 0 {
                return;
            }
            self.emit(Paid { market_id, account, amount });
            assert(self.erc20().transfer(account, amount), 'TRANSFER_FAILED');
        }
    }
}
