use core::poseidon::poseidon_hash_span;
use privict::groups::{GroupStatus, IPrivictGroupsDispatcher, IPrivictGroupsDispatcherTrait};
use privict::interfaces::{
    IERC20Dispatcher, IERC20DispatcherTrait, IPrivictMarketDispatcher,
    IPrivictMarketDispatcherTrait,
};
use snforge_std::signature::KeyPairTrait;
use snforge_std::signature::stark_curve::{StarkCurveKeyPairImpl, StarkCurveSignerImpl};
use snforge_std::{
    ContractClassTrait, DeclareResultTrait, declare, start_cheat_block_timestamp_global,
    start_cheat_caller_address, stop_cheat_caller_address,
};
use starknet::ContractAddress;
use crate::mock_token::{IMintDispatcher, IMintDispatcherTrait};

const START: u64 = 1000;
const CLOSE: u64 = 2000;
const JUDGE_BY: u64 = 500000;
const MARKET_CLOSE: u64 = 3000;
const DAY: u64 = 86400;
const SALT: u256 = 0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef;
const NO_INVITE: (felt252, felt252) = (0, 0);

fn addr(name: felt252) -> ContractAddress {
    name.try_into().unwrap()
}

#[derive(Drop, Copy)]
struct Env {
    app: IPrivictGroupsDispatcher,
    market: IPrivictMarketDispatcher,
    token: IERC20Dispatcher,
}

#[generate_trait]
impl EnvImpl of EnvTrait {
    fn act(self: @Env, who: felt252) -> IPrivictGroupsDispatcher {
        start_cheat_caller_address(*self.app.contract_address, addr(who));
        *self.app
    }
    fn operator(self: @Env) -> IPrivictMarketDispatcher {
        start_cheat_caller_address(*self.market.contract_address, addr('operator'));
        *self.market
    }
    fn seal(self: @Env, who: felt252, pick: bool) -> u256 {
        (*self.app).seal(addr(who), pick, SALT)
    }
    fn judged(self: @Env, outcome: bool) {
        start_cheat_block_timestamp_global(CLOSE);
        self.act('judge').judge(1, outcome);
    }
    fn open(self: @Env, who: felt252, pick: bool) {
        self.act('anyone').open_pick(1, addr(who), pick, SALT);
    }
    fn held(self: @Env) -> u256 {
        (*self.token).balance_of(*self.app.contract_address)
    }
    fn balance(self: @Env, who: felt252) -> u256 {
        (*self.token).balance_of(addr(who))
    }
    /// Alice starts a group that follows market 1. Everyone can see the picks.
    fn follow(self: @Env, invite_key: felt252) {
        self.act('alice').create("Crew", "", addr(0), 1, 100, MARKET_CLOSE, 0, invite_key, true, 0);
    }
    /// The market ends with this result, and nobody disputes it.
    fn finish(self: @Env, outcome: bool) {
        start_cheat_block_timestamp_global(MARKET_CLOSE);
        self.operator().propose_result(1, outcome);
        start_cheat_block_timestamp_global(MARKET_CLOSE + DAY);
        self.operator().finalize(1);
    }
}

fn empty() -> Env {
    start_cheat_block_timestamp_global(START);
    let (token, _) = declare("MockToken").unwrap().contract_class().deploy(@array![]).unwrap();
    let mut calldata: Array<felt252> = array!['owner', 'operator', 'arbiter', token.into()];
    let (unit, bond): (u256, u256) = (10, 50);
    unit.serialize(ref calldata);
    bond.serialize(ref calldata);
    calldata.append(200);
    let (market, _) = declare("PrivictMarket").unwrap().contract_class().deploy(@calldata).unwrap();
    let (app, _) = declare("PrivictGroups")
        .unwrap()
        .contract_class()
        .deploy(@array![token.into(), market.into()])
        .unwrap();
    let mint = IMintDispatcher { contract_address: token };
    for who in array!['alice', 'bob', 'carol', 'judge'] {
        mint.mint(addr(who), 1000);
        start_cheat_caller_address(token, addr(who));
        mint.approve(app, 1000);
        mint.approve(market, 1000);
        stop_cheat_caller_address(token);
    }
    let env = Env {
        app: IPrivictGroupsDispatcher { contract_address: app },
        market: IPrivictMarketDispatcher { contract_address: market },
        token: IERC20Dispatcher { contract_address: token },
    };
    env
        .operator()
        .create_market("Will it rain?", "Met office", "", MARKET_CLOSE, 500000, 0, addr(0), false);
    // Someone has to bet, because a market without bets is called off instead of settled.
    start_cheat_caller_address(market, addr('judge'));
    env.market.bet(1, true, 10);
    env
}

/// Alice and Bob pick YES, Carol picks NO. Stake 100 each, all sealed.
fn setup() -> Env {
    let env = empty();
    let pick = env.seal('alice', true);
    env
        .act('alice')
        .create("Crew", "Will we win?", addr('judge'), 0, 100, CLOSE, JUDGE_BY, 0, false, pick);
    let pick = env.seal('bob', true);
    env.act('bob').join(1, false, pick, NO_INVITE);
    let pick = env.seal('carol', false);
    env.act('carol').join(1, false, pick, NO_INVITE);
    env
}

#[test]
fn winners_split_the_pot() {
    let env = setup();
    assert!(env.held() == 300);
    env.judged(true);
    env.open('alice', true);
    env.open('bob', true);
    // Carol hasn't opened, so winners wait for the full 3 days.
    start_cheat_block_timestamp_global(CLOSE + DAY);
    assert!(env.app.claimable(1, addr('alice')) == 0);
    start_cheat_block_timestamp_global(CLOSE + 3 * DAY);
    assert!(env.act('alice').claim(1) == 150);
    assert!(env.act('bob').claim(1) == 150);
    assert!(env.app.claimable(1, addr('carol')) == 0);
    assert!(env.held() == 0);
}

#[test]
fn pays_after_a_day_if_all_opened() {
    let env = setup();
    env.judged(false);
    env.open('alice', true);
    env.open('bob', true);
    env.open('carol', false);
    start_cheat_block_timestamp_global(CLOSE + DAY);
    assert!(env.act('carol').claim(1) == 300);
}

#[test]
fn no_winner_means_refunds() {
    let env = setup();
    env.judged(true);
    start_cheat_block_timestamp_global(CLOSE + 3 * DAY);
    assert!(env.act('carol').claim(1) == 100);
    assert!(env.act('alice').claim(1) == 100);
    assert!(env.act('bob').claim(1) == 100);
}

#[test]
fn two_thirds_can_overturn_the_judge() {
    let env = setup();
    env.judged(false);
    env.act('alice').dispute(1);
    assert!(env.app.get_group(1).status == GroupStatus::Judged);
    env.act('bob').dispute(1);
    assert!(env.app.get_group(1).status == GroupStatus::Refunded);
    assert!(env.act('carol').claim(1) == 100);
}

#[test]
fn missing_judge_unlocks_refunds() {
    let env = setup();
    start_cheat_block_timestamp_global(JUDGE_BY + 1);
    env.act('anyone').refund(1);
    assert!(env.act('bob').claim(1) == 100);
}

#[test]
fn lists_groups_for_members_and_judges() {
    let env = setup();
    assert!(env.app.groups_of(addr('bob')) == array![1]);
    assert!(env.app.groups_of(addr('judge')) == array![1]);
    assert!(env.app.groups_of(addr('anyone')).len() == 0);
}

/// The app computes the same value in JavaScript. See scripts/app.test.mjs.
#[test]
fn seal_matches_the_app() {
    let env = setup();
    let expected: u256 = 0x5df70bfe96c39c03abbb9dc935760948ef3503a9a26be8d72f4348a754b3c7d8;
    assert!(env.app.seal(0x123.try_into().unwrap(), true, SALT) == expected);
}

#[test]
#[should_panic(expected: 'WRONG_PICK')]
fn cannot_change_pick_later() {
    let env = setup();
    env.judged(true);
    env.open('carol', true);
}

#[test]
#[should_panic(expected: 'STILL_BETTING')]
fn cannot_open_before_close() {
    setup().open('alice', true);
}

#[test]
#[should_panic(expected: 'JUDGE_IS_BETTING')]
fn judge_cannot_join() {
    setup().act('judge').join(1, false, 1, NO_INVITE);
}

#[test]
#[should_panic(expected: 'ALREADY_JOINED')]
fn cannot_join_twice() {
    setup().act('alice').join(1, false, 1, NO_INVITE);
}

#[test]
#[should_panic(expected: 'BETTING_CLOSED')]
fn cannot_join_late() {
    let env = setup();
    start_cheat_block_timestamp_global(CLOSE);
    env.act('judge').join(1, false, 1, NO_INVITE);
}

#[test]
#[should_panic(expected: 'NOT_JUDGE')]
fn only_the_judge_decides() {
    let env = setup();
    start_cheat_block_timestamp_global(CLOSE);
    env.act('alice').judge(1, true);
}

#[test]
#[should_panic(expected: 'NOTHING_TO_CLAIM')]
fn cannot_claim_twice() {
    let env = setup();
    env.judged(true);
    env.open('alice', true);
    start_cheat_block_timestamp_global(CLOSE + 3 * DAY);
    env.act('alice').claim(1);
    env.act('alice').claim(1);
}

#[test]
fn pay_out_pays_every_winner() {
    let env = setup();
    env.judged(true);
    env.open('alice', true);
    env.open('bob', true);
    env.open('carol', false);
    start_cheat_block_timestamp_global(CLOSE + DAY);
    env.act('anyone').pay_out(1);
    assert!(env.balance('alice') == 1050 && env.balance('bob') == 1050);
    assert!(env.balance('carol') == 900 && env.held() == 0);
    assert!(env.app.get_group(1).paid);
    let seats = env.app.get_seats(1);
    assert!(seats.len() == 3 && *seats.at(0).account == addr('alice') && *seats.at(0).claimed);
}

#[test]
#[should_panic(expected: 'NOT_READY')]
fn pay_out_waits_for_disputes() {
    let env = setup();
    env.judged(true);
    env.act('anyone').pay_out(1);
}

#[test]
#[should_panic(expected: 'ALREADY_PAID')]
fn pay_out_runs_once() {
    let env = setup();
    env.judged(true);
    start_cheat_block_timestamp_global(CLOSE + 3 * DAY);
    env.act('anyone').pay_out(1);
    env.act('anyone').pay_out(1);
}

#[test]
fn a_group_can_follow_a_market() {
    let env = empty();
    env.follow(0);
    env.act('bob').join(1, false, 0, NO_INVITE);
    env.finish(false);
    env.act('anyone').settle(1);
    // Picks were visible, so nobody has to open anything and there is nothing to wait for.
    env.act('anyone').pay_out(1);
    assert!(env.balance('bob') == 1100 && env.balance('alice') == 900 && env.held() == 0);
    assert!(env.app.get_groups(1, 5).len() == 1 && env.app.groups_of(addr('bob')) == array![1]);
}

#[test]
fn sealed_picks_work_on_a_market_too() {
    let env = empty();
    let pick = env.seal('alice', true);
    env.act('alice').create("Crew", "", addr(0), 1, 100, CLOSE, 0, 0, false, pick);
    let pick = env.seal('bob', false);
    env.act('bob').join(1, false, pick, NO_INVITE);
    start_cheat_block_timestamp_global(CLOSE);
    env.open('alice', true);
    env.finish(true);
    env.act('anyone').settle(1);
    // Bob never opened, so Alice waits 3 days.
    assert!(env.app.claimable(1, addr('alice')) == 0);
    start_cheat_block_timestamp_global(MARKET_CLOSE + 4 * DAY);
    assert!(env.app.claimable(1, addr('alice')) == 200);
}

#[test]
fn a_called_off_market_refunds_the_group() {
    let env = empty();
    env.follow(0);
    env.act('bob').join(1, false, 0, NO_INVITE);
    env.operator().cancel(1);
    env.act('anyone').settle(1);
    env.act('anyone').pay_out(1);
    assert!(env.balance('alice') == 1000 && env.balance('bob') == 1000);
}

#[test]
#[should_panic(expected: 'BETTING_CLOSED')]
fn cannot_join_after_the_market_stops_early() {
    let env = empty();
    env.follow(0);
    start_cheat_block_timestamp_global(START + 10);
    env.operator().close_betting(1);
    env.act('bob').join(1, false, 0, NO_INVITE);
}

#[test]
#[should_panic(expected: 'CLOSES_TOO_LATE')]
fn cannot_stay_open_longer_than_the_market() {
    empty().act('alice').create("Crew", "", addr(0), 1, 100, MARKET_CLOSE + 1, 0, 0, true, 0);
}

#[test]
#[should_panic(expected: 'NO_JUDGE_NEEDED')]
fn a_market_group_has_no_judge() {
    empty().act('alice').create("Crew", "", addr('judge'), 1, 100, CLOSE, 0, 0, true, 0);
}

#[test]
#[should_panic(expected: 'NOT_FINISHED')]
fn cannot_settle_before_the_market() {
    let env = empty();
    env.follow(0);
    env.act('anyone').settle(1);
}

#[test]
#[should_panic(expected: 'HAS_A_JUDGE')]
fn a_judged_group_cannot_be_settled() {
    setup().act('anyone').settle(1);
}

#[test]
#[should_panic(expected: 'PICK_SHOWN')]
fn a_sealed_pick_cannot_show_its_side() {
    let env = setup();
    env.act('dave').join(1, true, 5, NO_INVITE);
}

#[test]
#[should_panic(expected: 'WRONG_KIND_OF_PICK')]
fn everyone_uses_the_same_kind_of_pick() {
    setup().act('dave').join(1, true, 0, NO_INVITE);
}

/// What the app does with the key inside an invite link.
fn invite(group_id: u64, who: felt252) -> (felt252, felt252) {
    let key = KeyPairTrait::<felt252, felt252>::from_secret_key('party');
    let message = poseidon_hash_span(array![group_id.into(), who].span());
    key.sign(message).unwrap()
}
fn invite_key() -> felt252 {
    KeyPairTrait::<felt252, felt252>::from_secret_key('party').public_key
}

#[test]
fn invited_people_can_join() {
    let env = empty();
    env.follow(invite_key());
    env.act('bob').join(1, true, 0, invite(1, 'bob'));
    assert!(env.app.get_group(1).members == 2);
}

#[test]
#[should_panic(expected: 'NOT_INVITED')]
fn strangers_cannot_join() {
    let env = empty();
    env.follow(invite_key());
    env.act('bob').join(1, true, 0, NO_INVITE);
}

#[test]
#[should_panic(expected: 'NOT_INVITED')]
fn an_invite_cannot_be_reused_by_someone_else() {
    let env = empty();
    env.follow(invite_key());
    env.act('carol').join(1, true, 0, invite(1, 'bob'));
}

#[test]
fn shows_an_account_its_groups_newest_first() {
    let env = setup();
    env.act('bob').create("Second", "", addr(0), 1, 50, CLOSE, 0, 0, true, 0);
    let own = env.app.get_groups_of(addr('bob'), 0, 10);
    assert!(own.len() == 2 && *own.at(0).id == 2 && *own.at(1).id == 1);
    assert!(*own.at(0).member.opened && !*own.at(1).member.opened);
    assert!(*own.at(0).group.market_id == 1 && *own.at(1).claimable == 0);
    assert!(env.app.get_groups_of(addr('bob'), 1, 10).len() == 1);
    assert!(env.app.get_groups_of(addr('bob'), 0, 1).len() == 1);
    assert!(env.app.get_groups_of(addr('bob'), 5, 10).len() == 0);
}
