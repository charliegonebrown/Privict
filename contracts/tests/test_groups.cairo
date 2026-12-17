use privict::groups::{GroupStatus, IPrivictGroupsDispatcher, IPrivictGroupsDispatcherTrait};
use privict::interfaces::{IERC20Dispatcher, IERC20DispatcherTrait};
use snforge_std::{
    ContractClassTrait, DeclareResultTrait, declare, start_cheat_block_timestamp_global,
    start_cheat_caller_address, stop_cheat_caller_address,
};
use starknet::ContractAddress;
use crate::mock_token::{IMintDispatcher, IMintDispatcherTrait};

const START: u64 = 1000;
const CLOSE: u64 = 2000;
const JUDGE_BY: u64 = 500000;
const DAY: u64 = 86400;
const SALT: u256 = 0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef;

fn addr(name: felt252) -> ContractAddress {
    name.try_into().unwrap()
}

#[derive(Drop, Copy)]
struct Env {
    app: IPrivictGroupsDispatcher,
    token: IERC20Dispatcher,
}

#[generate_trait]
impl EnvImpl of EnvTrait {
    fn act(self: @Env, who: felt252) -> IPrivictGroupsDispatcher {
        start_cheat_caller_address(*self.app.contract_address, addr(who));
        *self.app
    }
    fn seal(self: @Env, who: felt252, pick: bool) -> u256 {
        (*self.app).seal(addr(who), pick, SALT)
    }
    fn judged(self: @Env, outcome: bool) {
        start_cheat_block_timestamp_global(CLOSE);
        self.act('judge').judge(1, outcome);
    }
    fn held(self: @Env) -> u256 {
        (*self.token).balance_of(*self.app.contract_address)
    }
}

/// Alice and Bob pick YES, Carol picks NO. Stake 100 each.
fn setup() -> Env {
    start_cheat_block_timestamp_global(START);
    let (token, _) = declare("MockToken").unwrap().contract_class().deploy(@array![]).unwrap();
    let (app, _) = declare("PrivictGroups")
        .unwrap()
        .contract_class()
        .deploy(@array![token.into()])
        .unwrap();
    let mint = IMintDispatcher { contract_address: token };
    for who in array!['alice', 'bob', 'carol', 'judge'] {
        mint.mint(addr(who), 1000);
        start_cheat_caller_address(token, addr(who));
        mint.approve(app, 1000);
        stop_cheat_caller_address(token);
    }
    let env = Env {
        app: IPrivictGroupsDispatcher { contract_address: app },
        token: IERC20Dispatcher { contract_address: token },
    };
    let pick = env.seal('alice', true);
    env.act('alice').create("Crew", "Will we win?", addr('judge'), 100, CLOSE, JUDGE_BY, pick);
    let pick = env.seal('bob', true);
    env.act('bob').join(1, pick);
    let pick = env.seal('carol', false);
    env.act('carol').join(1, pick);
    env
}

#[test]
fn winners_split_the_pot() {
    let env = setup();
    assert!(env.held() == 300);
    env.judged(true);
    env.act('alice').open_pick(1, true, SALT);
    env.act('bob').open_pick(1, true, SALT);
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
    env.act('alice').open_pick(1, true, SALT);
    env.act('bob').open_pick(1, true, SALT);
    env.act('carol').open_pick(1, false, SALT);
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
    env.act('carol').open_pick(1, true, SALT);
}

#[test]
#[should_panic(expected: 'STILL_BETTING')]
fn cannot_open_before_close() {
    setup().act('alice').open_pick(1, true, SALT);
}

#[test]
#[should_panic(expected: 'JUDGE_IS_BETTING')]
fn judge_cannot_join() {
    setup().act('judge').join(1, 1);
}

#[test]
#[should_panic(expected: 'ALREADY_JOINED')]
fn cannot_join_twice() {
    setup().act('alice').join(1, 1);
}

#[test]
#[should_panic(expected: 'BETTING_CLOSED')]
fn cannot_join_late() {
    let env = setup();
    start_cheat_block_timestamp_global(CLOSE);
    env.act('judge').join(1, 1);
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
    env.act('alice').open_pick(1, true, SALT);
    start_cheat_block_timestamp_global(CLOSE + 3 * DAY);
    env.act('alice').claim(1);
    env.act('alice').claim(1);
}
