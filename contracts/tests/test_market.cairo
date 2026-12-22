use privict::interfaces::{
    IERC20Dispatcher, IERC20DispatcherTrait, IPrivictMarketDispatcher,
    IPrivictMarketDispatcherTrait, Status,
};
use privict::ownable::{IOwnableDispatcher, IOwnableDispatcherTrait};
use snforge_std::{
    ContractClassTrait, DeclareResultTrait, declare, start_cheat_block_timestamp_global,
    start_cheat_caller_address, stop_cheat_caller_address,
};
use starknet::ContractAddress;
use crate::mock_token::{IMintDispatcher, IMintDispatcherTrait};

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
        self.act('operator').propose_result(1, outcome);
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
    let mut calldata: Array<felt252> = array!['owner', 'operator', 'arbiter', token.into()];
    UNIT.serialize(ref calldata);
    BOND.serialize(ref calldata);
    calldata.append(200);
    let (app, _) = declare("PrivictMarket").unwrap().contract_class().deploy(@calldata).unwrap();
    let mint = IMintDispatcher { contract_address: token };
    for who in array!['alice', 'bob', 'carol', 'dave'] {
        mint.mint(addr(who), FUNDS);
        start_cheat_caller_address(token, addr(who));
        mint.approve(app, FUNDS);
        stop_cheat_caller_address(token);
    }
    let env = Env {
        app: IPrivictMarketDispatcher { contract_address: app },
        token: IERC20Dispatcher { contract_address: token },
    };
    env
        .act('owner')
        .create_market("Will it rain?", "Met office", "tag", CLOSE, DEADLINE, 0, addr(0), false);
    env
}

#[test]
fn creates_market() {
    let env = setup();
    assert!(env.app.market_count() == 1);
    let details = env.app.get_details(1, 5);
    let first = details.at(0);
    assert!(details.len() == 1 && first.tag == @"tag");
    assert!(first.question == @"Will it rain?" && first.source == @"Met office");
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
fn everyone_right_gets_the_stake_back() {
    let env = setup();
    env.act('alice').bet(1, true, 1000);
    env.settle(true);
    assert!(env.app.get_market(1).status == Status::Settled);
    assert!(env.act('alice').claim(1) == 1000);
    assert!(env.app.fees_accrued() == 0);
}

#[test]
fn everyone_wrong_loses_the_pool_to_the_platform() {
    let env = setup();
    env.act('alice').bet(1, true, 1000);
    env.act('bob').bet(1, true, 500);
    env.settle(false);
    assert!(env.app.get_market(1).status == Status::Settled);
    assert!(env.app.claimable(1, addr('alice')) == 0);
    assert!(env.app.claimable(1, addr('bob')) == 0);
    assert!(env.act('owner').withdraw_fees(addr('owner')) == 1500);
    assert!(env.balance(env.app.contract_address) == 0);
}

#[test]
fn everyone_wrong_also_loses_a_failed_dispute_bond() {
    let env = setup();
    env.act('alice').bet(1, true, 1000);
    env.propose(false);
    env.act('alice').dispute(1);
    env.act('arbiter').rule(1, false);
    assert!(env.app.claimable(1, addr('alice')) == 0);
    assert!(env.act('owner').withdraw_fees(addr('owner')) == 1000 + BOND);
    assert!(env.balance(env.app.contract_address) == 0);
}

#[test]
fn a_dispute_saves_stakes_from_a_wrong_result() {
    let env = setup();
    env.act('alice').bet(1, true, 1000);
    env.propose(false);
    env.act('alice').dispute(1);
    env.act('arbiter').rule(1, true);
    assert!(env.act('alice').claim(1) == 1000 + BOND);
    assert!(env.balance(env.app.contract_address) == 0);
}

#[test]
fn a_market_without_bets_is_called_off() {
    let env = setup();
    env.settle(true);
    assert!(env.app.get_market(1).status == Status::Cancelled);
    assert!(env.app.fees_accrued() == 0);
}

#[test]
fn winners_never_get_less_than_their_stake() {
    let env = setup();
    // 30,000 on YES against 500 on NO.
    for _ in 0..3_u8 {
        env.act('alice').bet(1, true, 5000);
        env.act('bob').bet(1, true, 5000);
    }
    env.act('carol').bet(1, false, 500);
    env.settle(true);
    // 2% of the pool would be 610, but only 500 was lost.
    assert!(env.app.fees_accrued() == 500);
    assert!(env.act('alice').claim(1) == 15000);
    assert!(env.act('bob').claim(1) == 15000);
    env.act('owner').withdraw_fees(addr('owner'));
    assert!(env.balance(env.app.contract_address) == 0);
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
fn missing_operator_unlocks_refunds() {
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
#[should_panic(expected: 'NOT_OPERATOR')]
fn strangers_cannot_create() {
    setup().act('alice').create_market("Mine?", "Me", "tag", CLOSE, DEADLINE, 0, addr(0), false);
}

#[test]
#[should_panic(expected: 'NOT_OPERATOR')]
fn only_operator_proposes() {
    let env = setup();
    start_cheat_block_timestamp_global(CLOSE);
    env.act('alice').propose_result(1, true);
}

#[test]
#[should_panic(expected: 'STILL_BETTING')]
fn cannot_propose_early() {
    setup().act('operator').propose_result(1, true);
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

#[test]
fn lists_markets_and_positions() {
    let env = setup();
    env
        .act('owner')
        .create_market("Second market?", "Source", "tag", CLOSE, DEADLINE, 0, addr(0), false);
    env.fill();
    let markets = env.app.get_markets(1, 10);
    assert!(markets.len() == 2);
    assert!(*markets.at(0).yes_pool == 1500 && *markets.at(1).yes_pool == 0);
    let positions = env.app.get_positions(addr('alice'), 1, 10);
    assert!(positions.len() == 2);
    assert!(*positions.at(0).yes == 1000 && *positions.at(0).no == 0);
}

#[test]
fn operator_can_stop_betting_early() {
    let env = setup();
    env.fill();
    start_cheat_block_timestamp_global(START + 10);
    env.act('operator').close_betting(1);
    env.act('operator').propose_result(1, true);
    assert!(env.app.get_market(1).status == Status::Proposed);
}

#[test]
#[should_panic(expected: 'BETTING_CLOSED')]
fn cannot_bet_after_early_close() {
    let env = setup();
    env.act('operator').close_betting(1);
    env.act('alice').bet(1, true, 500);
}

#[test]
#[should_panic(expected: 'NOT_OPERATOR')]
fn only_operator_stops_betting() {
    setup().act('alice').close_betting(1);
}

fn owners(env: @Env) -> IOwnableDispatcher {
    IOwnableDispatcher { contract_address: *env.app.contract_address }
}

#[test]
fn ownership_moves_in_two_steps() {
    let env = setup();
    env.act('owner');
    owners(@env).propose_owner(addr('admin'));
    assert!(owners(@env).get_owners() == (addr('owner'), addr('admin')));
    env.act('admin');
    owners(@env).accept_owner();
    assert!(owners(@env).get_owners() == (addr('admin'), addr(0)));
    env.act('admin').set_arbiter(addr('judge'));
    assert!(env.app.get_roles() == (addr('operator'), addr('judge')));
}

#[test]
#[should_panic(expected: 'NOT_INVITED')]
fn strangers_cannot_accept() {
    let env = setup();
    env.act('owner');
    owners(@env).propose_owner(addr('admin'));
    env.act('alice');
    owners(@env).accept_owner();
}

#[test]
#[should_panic(expected: 'NOT_INVITED')]
fn invitation_can_be_withdrawn() {
    let env = setup();
    env.act('owner');
    owners(@env).propose_owner(addr('admin'));
    owners(@env).propose_owner(addr(0));
    env.act('admin');
    owners(@env).accept_owner();
}

#[test]
#[should_panic(expected: 'NOT_OWNER')]
fn operator_cannot_invite_an_owner() {
    let env = setup();
    env.act('operator');
    owners(@env).propose_owner(addr('operator'));
}

#[test]
#[should_panic(expected: 'NOT_OWNER')]
fn operator_cannot_take_fees() {
    let env = setup();
    env.fill();
    env.settle(true);
    env.act('operator').withdraw_fees(addr('operator'));
}

#[test]
#[should_panic(expected: 'NOT_OWNER')]
fn operator_cannot_choose_the_arbiter() {
    setup().act('operator').set_arbiter(addr('alice'));
}

#[test]
#[should_panic(expected: 'ARBITER_IS_OPERATOR')]
fn arbiter_cannot_be_the_operator() {
    setup().act('owner').set_arbiter(addr('operator'));
}

#[test]
#[should_panic(expected: 'OWN_RESULT')]
fn nobody_rules_on_their_own_result() {
    let env = setup();
    env.fill();
    env.act('owner').set_arbiter(addr('owner'));
    start_cheat_block_timestamp_global(CLOSE);
    env.act('owner').propose_result(1, true);
    env.act('carol').dispute(1);
    env.act('owner').rule(1, true);
}

#[test]
#[should_panic(expected: 'ID_TAKEN')]
fn expected_number_must_match() {
    setup()
        .act('operator')
        .create_market("Another?", "Source", "tag", CLOSE, DEADLINE, 5, addr(0), false);
}

/// Market 2 was pitched by Dave, and anyone can post its result. Pot 6,500, fee 130:
/// 65 for Dave, 32 for whoever is right about the result and 33 for Privict.
fn pitched() -> Env {
    let env = setup();
    env
        .act('owner')
        .create_market("Pitched?", "Source", "tag", CLOSE, DEADLINE, 2, addr('dave'), true);
    env.act('alice').bet(2, true, 1000);
    env.act('bob').bet(2, true, 500);
    env.act('carol').bet(2, false, 5000);
    start_cheat_block_timestamp_global(CLOSE);
    env
}

#[test]
fn right_poster_and_creator_are_paid() {
    let env = pitched();
    env.act('bob').propose_result(2, true);
    assert!(env.balance(addr('bob')) == FUNDS - 500 - BOND);
    start_cheat_block_timestamp_global(CLOSE + DAY);
    env.act('anyone').finalize(2);
    assert!(env.balance(addr('bob')) == FUNDS - 500 + 32);
    assert!(env.balance(addr('dave')) == FUNDS + 65);
    assert!(env.app.fees_accrued() == 33);
    assert!(env.act('alice').claim(2) == 4246);
    assert!(env.act('bob').claim(2) == 2123);
    env.act('owner').withdraw_fees(addr('owner'));
    assert!(env.balance(env.app.contract_address) == 1);
}

#[test]
fn wrong_poster_pays_the_disputer() {
    let env = pitched();
    env.act('dave').propose_result(2, false);
    env.act('alice').dispute(2);
    env.act('arbiter').rule(2, true);
    // Dave loses his deposit but still earns the creator's part.
    assert!(env.balance(addr('dave')) == FUNDS - BOND + 65);
    assert!(env.balance(addr('alice')) == FUNDS - 1000 - BOND + BOND + 32);
    assert!(env.act('alice').claim(2) == 4246 + BOND);
    assert!(env.act('bob').claim(2) == 2123);
    env.act('owner').withdraw_fees(addr('owner'));
    assert!(env.balance(env.app.contract_address) == 1);
}

#[test]
fn failed_dispute_pays_the_poster() {
    let env = pitched();
    env.act('bob').propose_result(2, true);
    env.act('carol').dispute(2);
    env.act('arbiter').rule(2, true);
    assert!(env.balance(addr('bob')) == FUNDS - 500 + BOND + 32);
    assert!(env.app.claimable(2, addr('carol')) == 0);
    assert!(env.act('alice').claim(2) == 4246);
    assert!(env.act('bob').claim(2) == 2123);
    env.act('owner').withdraw_fees(addr('owner'));
    assert!(env.balance(env.app.contract_address) == 1);
}

#[test]
fn unruled_dispute_returns_everything() {
    let env = pitched();
    env.act('bob').propose_result(2, true);
    env.act('carol').dispute(2);
    start_cheat_block_timestamp_global(CLOSE + 7 * DAY + 1);
    env.act('anyone').expire(2);
    assert!(env.balance(addr('bob')) == FUNDS - 500);
    assert!(env.act('carol').claim(2) == 5000 + BOND);
    assert!(env.act('alice').claim(2) == 1000);
    assert!(env.act('bob').claim(2) == 500);
    assert!(env.balance(addr('dave')) == FUNDS);
    assert!(env.balance(env.app.contract_address) == 0);
}

#[test]
fn one_sided_pitch_returns_the_deposit() {
    let env = setup();
    env
        .act('owner')
        .create_market("Pitched?", "Source", "tag", CLOSE, DEADLINE, 2, addr('dave'), true);
    assert!(!env.app.get_market(2).creator_has_bet);
    env.act('dave').bet(2, true, 1000);
    assert!(env.app.get_market(2).creator_has_bet);
    start_cheat_block_timestamp_global(CLOSE);
    env.act('dave').propose_result(2, true);
    start_cheat_block_timestamp_global(CLOSE + DAY);
    env.act('anyone').finalize(2);
    assert!(env.act('dave').claim(2) == 1000);
    assert!(env.balance(addr('dave')) == FUNDS);
    assert!(env.balance(env.app.contract_address) == 0);
}

#[test]
fn creator_earns_when_the_updater_posts() {
    let env = setup();
    env
        .act('operator')
        .create_market("Matched?", "Source", "tag", CLOSE, DEADLINE, 2, addr('dave'), false);
    env.act('alice').bet(2, true, 1000);
    env.act('carol').bet(2, false, 1000);
    start_cheat_block_timestamp_global(CLOSE);
    env.act('operator').propose_result(2, true);
    start_cheat_block_timestamp_global(CLOSE + DAY);
    env.act('anyone').finalize(2);
    // Fee 40: half for Dave, half for Privict. The updater pays no deposit.
    assert!(env.balance(addr('dave')) == FUNDS + 20 && env.app.fees_accrued() == 20);
    assert!(env.act('alice').claim(2) == 1960);
}

#[test]
#[should_panic(expected: 'ARBITER_CANNOT_POST')]
fn arbiter_cannot_post_a_result() {
    pitched().act('arbiter').propose_result(2, true);
}

#[test]
#[should_panic(expected: 'LOW_ALLOWANCE')]
fn posting_needs_a_deposit() {
    pitched().act('anyone').propose_result(2, true);
}

#[test]
fn everyone_wrong_still_pays_the_creator_and_poster() {
    let env = setup();
    env
        .act('owner')
        .create_market("Pitched?", "Source", "tag", CLOSE, DEADLINE, 2, addr('dave'), true);
    env.act('alice').bet(2, true, 5000);
    start_cheat_block_timestamp_global(CLOSE);
    env.act('bob').propose_result(2, false);
    env.act('alice').dispute(2);
    env.act('arbiter').rule(2, false);
    // 2% is 100: 50 for Dave and 25 for Bob, who also gets his deposit and Alice's bond.
    assert!(env.balance(addr('dave')) == FUNDS + 50);
    assert!(env.balance(addr('bob')) == FUNDS + BOND + 25);
    assert!(env.act('owner').withdraw_fees(addr('owner')) == 4925);
    assert!(env.balance(env.app.contract_address) == 0);
}

#[test]
fn takes_any_whole_number_of_units() {
    let env = setup();
    env.act('alice').bet(1, true, UNIT * 7);
    env.act('alice').bet(1, false, UNIT * 25);
    let market = env.app.get_market(1);
    assert!(market.yes_pool == UNIT * 7 && market.no_pool == UNIT * 25);
    assert!(market.people == 1 && market.bets == 2);
}

#[test]
#[should_panic(expected: 'STAKE_TOO_BIG')]
fn rejects_huge_stakes() {
    setup().act('alice').bet(1, true, UNIT * 10001);
}

#[test]
#[should_panic(expected: 'BAD_STAKE')]
fn rejects_zero_stake() {
    setup().act('alice').bet(1, true, 0);
}

#[test]
fn keeps_every_bet_in_order() {
    let env = setup();
    env.act('alice').bet(1, true, 1000);
    start_cheat_block_timestamp_global(START + 5);
    env.act('bob').bet(1, false, 50000);
    env.act('alice').bet(1, true, 500);
    let market = env.app.get_market(1);
    assert!(market.people == 2 && market.bets == 3);
    let bets = env.app.get_bets(1, 1, 10);
    assert!(bets.len() == 3);
    let (first, second) = (*bets.at(0), *bets.at(1));
    assert!(first.account == addr('alice') && first.yes && first.amount == 1000);
    assert!(first.at == START && second.at == START + 5);
    assert!(second.account == addr('bob') && !second.yes && second.amount == 50000);
    assert!(env.app.get_bets(1, 3, 1).len() == 1);
    assert!(env.app.get_bets(1, 0, 5).len() == 0 && env.app.get_bets(1, 4, 5).len() == 0);
}

#[test]
fn anyone_can_trigger_the_payouts() {
    let env = setup();
    env.fill();
    env.settle(true);
    let before = env.balance(addr('alice'));
    // In parts, so a market with many bets can be paid over several transactions.
    assert!(env.act('anyone').pay_out(1, 1) == 2);
    assert!(env.balance(addr('alice')) == before + 4246);
    assert!(env.act('anyone').pay_out(1, 50) == 0);
    assert!(env.balance(addr('bob')) == FUNDS - 500 + 2123);
    assert!(env.balance(addr('carol')) == FUNDS - 5000);
    assert!(env.app.claimable(1, addr('alice')) == 0);
    assert!(env.app.get_market(1).paid == 3);
    assert!(env.act('anyone').pay_out(1, 50) == 0);
    assert!(env.balance(addr('alice')) == before + 4246);
}

#[test]
fn payouts_skip_people_who_already_collected() {
    let env = setup();
    env.act('alice').bet(1, true, 1000);
    env.act('alice').bet(1, true, 1000);
    env.act('carol').bet(1, false, 2000);
    env.settle(true);
    let paid = env.act('alice').claim(1);
    let held = env.balance(env.app.contract_address);
    env.act('anyone').pay_out(1, 10);
    assert!(paid == 3920 && env.balance(env.app.contract_address) == held);
}

#[test]
fn payouts_refund_everyone_when_called_off() {
    let env = setup();
    env.fill();
    env.act('operator').cancel(1);
    env.act('anyone').pay_out(1, 10);
    for who in array!['alice', 'bob', 'carol'] {
        assert!(env.balance(addr(who)) == FUNDS);
    }
    assert!(env.balance(env.app.contract_address) == 0);
}

#[test]
fn payouts_include_a_returned_bond() {
    let env = setup();
    env.fill();
    env.propose(true);
    env.act('carol').dispute(1);
    env.act('arbiter').rule(1, false);
    env.act('anyone').pay_out(1, 10);
    assert!(env.balance(addr('carol')) == FUNDS - 5000 + 6370);
}

#[test]
#[should_panic(expected: 'NOT_FINISHED')]
fn no_payouts_before_the_result_is_final() {
    let env = setup();
    env.fill();
    env.propose(true);
    env.act('anyone').pay_out(1, 10);
}
