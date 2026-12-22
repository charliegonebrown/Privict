use starknet::ContractAddress;

#[derive(Drop, Copy, Serde, PartialEq, Debug, starknet::Store)]
pub enum Status {
    #[default]
    Open,
    Proposed,
    Disputed,
    Settled,
    Cancelled,
}

#[derive(Drop, Copy, Serde, starknet::Store)]
pub struct Market {
    pub close_time: u64,
    pub resolve_by: u64,
    /// When the current Proposed or Disputed stage started.
    pub stage_at: u64,
    pub yes_pool: u256,
    pub no_pool: u256,
    pub status: Status,
    /// Proposed result until settled, then the final one. True means YES.
    pub outcome: bool,
    /// Who posted the result. They can't also rule on a dispute about it.
    pub proposer: ContractAddress,
    /// Who disputed the result, or zero.
    pub disputer: ContractAddress,
    pub bond: u256,
    /// True if the dispute succeeded or the market was called off.
    pub bond_returned: bool,
    /// Who pitched the market, or zero. They earn half of the fee.
    pub creator: ContractAddress,
    /// True once the creator has bet, so everyone can see it.
    pub creator_has_bet: bool,
    /// True if anyone can post the result by paying a deposit.
    pub open_results: bool,
    /// What the person who posted the result paid.
    pub deposit: u256,
    /// How many people and bets there are. The starting stake counts as one person.
    pub people: u32,
    pub bets: u32,
    /// How many of those bets have been paid out or checked by `pay_out`.
    pub paid: u32,
}

/// One bet, in the order it was placed.
#[derive(Drop, Copy, Serde)]
pub struct Bet {
    pub account: ContractAddress,
    pub yes: bool,
    pub amount: u256,
    pub at: u64,
}

/// The words that go with a market. They never change after listing.
#[derive(Drop, Serde)]
pub struct Details {
    pub question: ByteArray,
    pub source: ByteArray,
    /// Category and other labels for apps.
    pub tag: ByteArray,
}

#[derive(Drop, Copy, Serde)]
pub struct Position {
    pub yes: u256,
    pub no: u256,
    pub claimable: u256,
    pub claimed: bool,
}

#[starknet::interface]
pub trait IERC20<T> {
    fn transfer(ref self: T, recipient: ContractAddress, amount: u256) -> bool;
    fn transfer_from(
        ref self: T, sender: ContractAddress, recipient: ContractAddress, amount: u256,
    ) -> bool;
    fn balance_of(self: @T, account: ContractAddress) -> u256;
}

#[starknet::interface]
pub trait IPrivictMarket<T> {
    fn create_market(
        ref self: T,
        question: ByteArray,
        source: ByteArray,
        tag: ByteArray,
        close_time: u64,
        resolve_by: u64,
        expected_id: u64,
        creator: ContractAddress,
        open_results: bool,
    ) -> u64;
    fn bet(ref self: T, market_id: u64, yes: bool, amount: u256);
    fn close_betting(ref self: T, market_id: u64);
    fn propose_result(ref self: T, market_id: u64, outcome: bool);
    fn dispute(ref self: T, market_id: u64);
    fn rule(ref self: T, market_id: u64, outcome: bool);
    fn finalize(ref self: T, market_id: u64);
    fn cancel(ref self: T, market_id: u64);
    fn expire(ref self: T, market_id: u64);
    fn claim(ref self: T, market_id: u64) -> u256;
    /// Pays the next `count` bets of a finished market. Returns how many are left to check.
    fn pay_out(ref self: T, market_id: u64, count: u32) -> u32;
    fn set_operator(ref self: T, operator: ContractAddress);
    fn set_arbiter(ref self: T, arbiter: ContractAddress);
    fn withdraw_fees(ref self: T, recipient: ContractAddress) -> u256;

    fn get_market(self: @T, market_id: u64) -> Market;
    fn get_markets(self: @T, first: u64, count: u64) -> Array<Market>;
    fn get_positions(self: @T, account: ContractAddress, first: u64, count: u64) -> Array<Position>;
    fn get_details(self: @T, first: u64, count: u64) -> Array<Details>;
    /// Bets on a market, oldest first. The first bet is number 1.
    fn get_bets(self: @T, market_id: u64, first: u32, count: u32) -> Array<Bet>;
    fn get_stake(self: @T, market_id: u64, account: ContractAddress, yes: bool) -> u256;
    fn claimable(self: @T, market_id: u64, account: ContractAddress) -> u256;
    fn market_count(self: @T) -> u64;
    fn fees_accrued(self: @T) -> u256;
    fn dispute_bond(self: @T) -> u256;
    /// The operator and the arbiter.
    fn get_roles(self: @T) -> (ContractAddress, ContractAddress);
}
