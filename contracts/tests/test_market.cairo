use privict::interfaces::{
    IERC20Dispatcher, IERC20DispatcherTrait, IPrivictMarketDispatcher,
    IPrivictMarketDispatcherTrait, Status,
};
use snforge_std::{
    ContractClassTrait, DeclareResultTrait, declare, start_cheat_block_timestamp_global,
    start_cheat_caller_address, stop_cheat_caller_address,
};
use starknet::ContractAddress;

#[starknet::interface]
trait IMint<T> {
    fn mint(ref self: T, to: ContractAddress, amount: u256);
    fn approve(ref self: T, spender: ContractAddress, amount: u256) -> bool;
}

#[starknet::contract]
mod MockToken {
    use starknet::storage::{Map, StorageMapReadAccess, StorageMapWriteAccess};
    use starknet::{ContractAddress, get_caller_address};

    #[storage]
    struct Storage {
        balances: Map<ContractAddress, u256>,
        allowances: Map<(ContractAddress, ContractAddress), u256>,
    }

    #[abi(embed_v0)]
    impl Mint of super::IMint<ContractState> {
        fn mint(ref self: ContractState, to: ContractAddress, amount: u256) {
            self.balances.write(to, self.balances.read(to) + amount);
        }
        fn approve(ref self: ContractState, spender: ContractAddress, amount: u256) -> bool {
            self.allowances.write((get_caller_address(), spender), amount);
            true
        }
    }

    #[abi(embed_v0)]
    impl Token of privict::interfaces::IERC20<ContractState> {
        fn transfer(ref self: ContractState, recipient: ContractAddress, amount: u256) -> bool {
            self.move_tokens(get_caller_address(), recipient, amount);
            true
        }
        fn transfer_from(
            ref self: ContractState,
            sender: ContractAddress,
            recipient: ContractAddress,
            amount: u256,
        ) -> bool {
            let key = (sender, get_caller_address());
            let allowed = self.allowances.read(key);
            assert(allowed >= amount, 'LOW_ALLOWANCE');
            self.allowances.write(key, allowed - amount);
            self.move_tokens(sender, recipient, amount);
            true
        }
        fn balance_of(self: @ContractState, account: ContractAddress) -> u256 {
            self.balances.read(account)
        }
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        fn move_tokens(
            ref self: ContractState, from: ContractAddress, to: ContractAddress, amount: u256,
        ) {
            let balance = self.balances.read(from);
            assert(balance >= amount, 'LOW_BALANCE');
            self.balances.write(from, balance - amount);
            self.balances.write(to, self.balances.read(to) + amount);
        }
    }
}

const START: u64 = 1000;
const CLOSE: u64 = 2000;
const DEADLINE: u64 = 500000;
const DAY: u64 = 86400;
const UNIT: u256 = 500;
const BOND: u256 = 600;
const FUNDS: u256 = 100000;

fn addr(name: felt252) -> ContractAddress {
    name.try_into().unwrap()
}

#[derive(Drop, Copy)]
struct Env {
    app: IPrivictMarketDispatcher,
    token: IERC20Dispatcher,
}

#[generate_trait]
impl EnvImpl of EnvTrait {
    fn act(self: @Env, who: felt252) -> IPrivictMarketDispatcher {
        start_cheat_caller_address(*self.app.contract_address, addr(who));
        *self.app
    }
    fn balance(self: @Env, who: ContractAddress) -> u256 {
        (*self.token).balance_of(who)
    }
    /// Alice 1,000 on YES, Bob 500 on YES, Carol 5,000 on NO. Pot 6,500, fee 130.
    fn fill(self: @Env) {
        self.act('alice').bet(1, true, 1000);
        self.act('bob').bet(1, true, 500);
        self.act('carol').bet(1, false, 5000);
    }
    fn propose(self: @Env, outcome: bool) {
        start_cheat_block_timestamp_global(CLOSE);
        self.act('resolver').propose_result(1, outcome);
    }
    fn settle(self: @Env, outcome: bool) {
        self.propose(outcome);
        start_cheat_block_timestamp_global(CLOSE + DAY);
        self.act('anyone').finalize(1);
    }
}

fn setup() -> Env {
    start_cheat_block_timestamp_global(START);
    let (token, _) = declare("MockToken").unwrap().contract_class().deploy(@array![]).unwrap();
    let mut calldata: Array<felt252> = array!['owner', 'resolver', 'arbiter', token.into()];
    UNIT.serialize(ref calldata);
    BOND.serialize(ref calldata);
    calldata.append(200);
    let (app, _) = declare("PrivictMarket").unwrap().contract_class().deploy(@calldata).unwrap();
    let mint = IMintDispatcher { contract_address: token };
    for who in array!['alice', 'bob', 'carol'] {
        mint.mint(addr(who), FUNDS);
        start_cheat_caller_address(token, addr(who));
        mint.approve(app, FUNDS);
        stop_cheat_caller_address(token);
    }
    let env = Env {
        app: IPrivictMarketDispatcher { contract_address: app },
        token: IERC20Dispatcher { contract_address: token },
    };
    env.act('owner').create_market("Will it rain?", "Met office", CLOSE, DEADLINE);
    env
}

#[test]
fn creates_market() {
    let env = setup();
    assert!(env.app.market_count() == 1);
    let (question, source) = env.app.get_question(1);
    assert!(question == "Will it rain?" && source == "Met office");
    assert!(env.app.get_market(1).status == Status::Open);
}

#[test]
fn winners_split_pot_after_fee() {
    let env = setup();
    env.fill();
    assert!(env.balance(env.app.contract_address) == 6500);
    env.settle(true);
    // 6,370 left after the fee: Alice gets 2/3, Bob 1/3, both rounded down.
    assert!(env.act('alice').claim(1) == 4246);
    assert!(env.act('bob').claim(1) == 2123);
    assert!(env.app.claimable(1, addr('carol')) == 0);
    assert!(env.balance(addr('alice')) == FUNDS - 1000 + 4246);
    assert!(env.act('owner').withdraw_fees(addr('owner')) == 130);
    // Only the 1 unit of rounding dust is left.
    assert!(env.balance(env.app.contract_address) == 1);
}

#[test]
fn no_side_can_win() {
    let env = setup();
    env.fill();
    env.settle(false);
    assert!(env.act('carol').claim(1) == 6370);
    assert!(env.app.claimable(1, addr('alice')) == 0);
}

#[test]
fn one_sided_market_refunds_without_fee() {
    let env = setup();
    env.act('alice').bet(1, true, 1000);
    env.settle(true);
    assert!(env.app.get_market(1).status == Status::Cancelled);
    assert!(env.act('alice').claim(1) == 1000);
    assert!(env.app.fees_accrued() == 0);
}

#[test]
fn owner_cancel_refunds_both_sides() {
    let env = setup();
    env.fill();
    env.act('alice').bet(1, false, 500);
    env.act('owner').cancel(1);
    assert!(env.act('alice').claim(1) == 1500);
    assert!(env.act('bob').claim(1) == 500);
    assert!(env.act('carol').claim(1) == 5000);
    assert!(env.balance(env.app.contract_address) == 0);
}

#[test]
fn arbiter_can_overturn_result() {
    let env = setup();
    env.fill();
    env.propose(false);
    env.act('alice').dispute(1);
    assert!(env.balance(env.app.contract_address) == 6500 + BOND);
    env.act('arbiter').rule(1, true);
    // Alice was right, so her deposit comes back with her winnings.
    assert!(env.act('alice').claim(1) == 4246 + BOND);
    assert!(env.app.claimable(1, addr('carol')) == 0);
}

#[test]
fn missing_resolver_unlocks_refunds() {
    let env = setup();
    env.fill();
    start_cheat_block_timestamp_global(DEADLINE + 1);
    env.act('anyone').expire(1);
    assert!(env.act('carol').claim(1) == 5000);
}

#[test]
fn missing_arbiter_unlocks_refunds() {
    let env = setup();
    env.fill();
    env.propose(true);
    env.act('carol').dispute(1);
    start_cheat_block_timestamp_global(CLOSE + 7 * DAY + 1);
    env.act('anyone').expire(1);
    assert!(env.act('carol').claim(1) == 5000 + BOND);
}

#[test]
fn failed_dispute_pays_the_winners() {
    let env = setup();
    env.fill();
    env.propose(true);
    env.act('carol').dispute(1);
    env.act('arbiter').rule(1, true);
    assert!(env.app.claimable(1, addr('carol')) == 0);
    // Prize is 6,370 plus the lost 600.
    assert!(env.act('alice').claim(1) == 4646);
    assert!(env.act('bob').claim(1) == 2323);
    env.act('owner').withdraw_fees(addr('owner'));
    assert!(env.balance(env.app.contract_address) == 1);
}

#[test]
fn other_bettors_do_not_share_the_returned_bond() {
    let env = setup();
    env.fill();
    env.act('carol').bet(1, true, 500);
    env.propose(false);
    env.act('bob').dispute(1);
    env.act('arbiter').rule(1, true);
    // Pot 7,000, fee 140, YES pool 2,000.
    assert!(env.act('bob').claim(1) == 1715 + BOND);
    assert!(env.act('carol').claim(1) == 1715);
    assert!(env.act('alice').claim(1) == 3430);
    assert!(env.balance(env.app.contract_address) == 140);
}

#[test]
fn calling_off_a_dispute_returns_the_bond() {
    let env = setup();
    env.fill();
    env.propose(true);
    env.act('carol').dispute(1);
    env.act('arbiter').cancel(1);
    assert!(env.act('carol').claim(1) == 5000 + BOND);
    assert!(env.act('alice').claim(1) == 1000);
    assert!(env.act('bob').claim(1) == 500);
    assert!(env.balance(env.app.contract_address) == 0);
}

#[test]
fn one_sided_dispute_returns_the_bond() {
    let env = setup();
    env.act('alice').bet(1, true, 1000);
    env.propose(true);
    env.act('alice').dispute(1);
    env.act('arbiter').rule(1, true);
    assert!(env.act('alice').claim(1) == 1000 + BOND);
}

#[test]
#[should_panic(expected: 'NOT_PROPOSED')]
fn cannot_dispute_twice() {
    let env = setup();
    env.fill();
    env.propose(true);
    env.act('carol').dispute(1);
    env.act('carol').dispute(1);
}

#[test]
#[should_panic(expected: 'NOTHING_TO_CLAIM')]
fn cannot_claim_twice() {
    let env = setup();
    env.fill();
    env.settle(true);
    env.act('alice').claim(1);
    env.act('alice').claim(1);
}

#[test]
#[should_panic(expected: 'NOTHING_TO_CLAIM')]
fn loser_cannot_claim() {
    let env = setup();
    env.fill();
    env.settle(true);
    env.act('carol').claim(1);
}

#[test]
#[should_panic(expected: 'NOTHING_TO_CLAIM')]
fn cannot_claim_before_settlement() {
    let env = setup();
    env.fill();
    env.propose(true);
    env.act('alice').claim(1);
}

#[test]
#[should_panic(expected: 'BETTING_CLOSED')]
fn cannot_bet_after_close() {
    let env = setup();
    start_cheat_block_timestamp_global(CLOSE);
    env.act('alice').bet(1, true, 500);
}

#[test]
#[should_panic(expected: 'BAD_STAKE')]
fn rejects_odd_stake() {
    setup().act('alice').bet(1, true, 777);
}

#[test]
#[should_panic(expected: 'NO_MARKET')]
fn rejects_unknown_market() {
    setup().act('alice').bet(2, true, 500);
}

#[test]
#[should_panic(expected: 'NOT_OWNER')]
fn only_owner_creates() {
    setup().act('alice').create_market("Mine?", "Me", CLOSE, DEADLINE);
}

#[test]
#[should_panic(expected: 'NOT_RESOLVER')]
fn only_resolver_proposes() {
    let env = setup();
    start_cheat_block_timestamp_global(CLOSE);
    env.act('owner').propose_result(1, true);
}

#[test]
#[should_panic(expected: 'STILL_BETTING')]
fn cannot_propose_early() {
    setup().act('resolver').propose_result(1, true);
}

#[test]
#[should_panic(expected: 'NO_STAKE')]
fn outsider_cannot_dispute() {
    let env = setup();
    env.fill();
    env.propose(true);
    env.act('anyone').dispute(1);
}

#[test]
#[should_panic(expected: 'WINDOW_CLOSED')]
fn cannot_dispute_late() {
    let env = setup();
    env.fill();
    env.propose(true);
    start_cheat_block_timestamp_global(CLOSE + DAY);
    env.act('carol').dispute(1);
}

#[test]
#[should_panic(expected: 'WINDOW_OPEN')]
fn cannot_finalize_early() {
    let env = setup();
    env.fill();
    env.propose(true);
    env.act('anyone').finalize(1);
}

#[test]
#[should_panic(expected: 'NOT_OPEN')]
fn owner_cannot_cancel_after_result() {
    let env = setup();
    env.fill();
    env.propose(true);
    env.act('owner').cancel(1);
}
