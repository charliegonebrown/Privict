use core::poseidon::poseidon_hash_span;
use privict::groups::{GroupStatus, IPrivictGroupsDispatcher, IPrivictGroupsDispatcherTrait};
use privict::judges::{IPrivictJudgesDispatcher, IPrivictJudgesDispatcherTrait};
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
const DAY: u64 = 86400;

fn addr(name: felt252) -> ContractAddress {
    name.try_into().unwrap()
}
/// What the app does with the key inside a link.
fn sign(secret: felt252, group_id: u64, who: felt252) -> (felt252, felt252) {
    let message = poseidon_hash_span(array![group_id.into(), who].span());
    KeyPairTrait::<felt252, felt252>::from_secret_key(secret).sign(message).unwrap()
}
fn open_half(secret: felt252) -> felt252 {
    KeyPairTrait::<felt252, felt252>::from_secret_key(secret).public_key
}

#[derive(Drop, Copy)]
struct Env {
    groups: IPrivictGroupsDispatcher,
    judges: IPrivictJudgesDispatcher,
}

#[generate_trait]
impl EnvImpl of EnvTrait {
    /// Starts a group with its own question, and this contract as its judge.
    fn start(self: @Env, who: felt252, room: felt252) {
        let groups = *self.groups;
        start_cheat_caller_address(groups.contract_address, addr(who));
        groups
            .create(
                "Crew",
                "Will we win?",
                *self.judges.contract_address,
                0,
                100,
                CLOSE,
                JUDGE_BY,
                room,
                true,
                0,
            );
        stop_cheat_caller_address(groups.contract_address);
    }
    fn join(self: @Env, who: felt252) {
        let groups = *self.groups;
        start_cheat_caller_address(groups.contract_address, addr(who));
        groups.join(1, false, 0, sign('party', 1, who));
        stop_cheat_caller_address(groups.contract_address);
    }
    fn by(self: @Env, who: felt252) -> IPrivictJudgesDispatcher {
        start_cheat_caller_address(*self.judges.contract_address, addr(who));
        *self.judges
    }
    fn judge(self: @Env) -> ContractAddress {
        *(*self.judges).get_judges(array![1]).at(0)
    }
}

/// Alice's group is number 1. Bob has joined it. The judge's link holds the key 'gavel'.
fn setup() -> Env {
    start_cheat_block_timestamp_global(START);
    let (token, _) = declare("MockToken").unwrap().contract_class().deploy(@array![]).unwrap();
    let (groups, _) = declare("PrivictGroups")
        .unwrap()
        .contract_class()
        .deploy(@array![token.into(), 'market'])
        .unwrap();
    let (judges, _) = declare("PrivictJudges")
        .unwrap()
        .contract_class()
        .deploy(@array![groups.into()])
        .unwrap();
    let mint = IMintDispatcher { contract_address: token };
    for who in array!['alice', 'bob', 'tunde'] {
        mint.mint(addr(who), 1000);
        start_cheat_caller_address(token, addr(who));
        mint.approve(groups, 1000);
        stop_cheat_caller_address(token);
    }
    let env = Env {
        groups: IPrivictGroupsDispatcher { contract_address: groups },
        judges: IPrivictJudgesDispatcher { contract_address: judges },
    };
    env.by('alice').ask(open_half('party'), open_half('gavel'));
    env.start('alice', open_half('party'));
    env.join('bob');
    env
}

#[test]
fn the_link_makes_a_judge_who_can_rule() {
    let env = setup();
    assert!(env.judge() == addr(0));
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
    assert!(env.judge() == addr('tunde'));
    assert!(env.judges.judged_by(addr('tunde')) == array![1]);
    start_cheat_block_timestamp_global(CLOSE);
    env.by('tunde').rule(1, false);
    let group = env.groups.get_group(1);
    assert!(group.status == GroupStatus::Judged && !group.outcome && group.judged_at == CLOSE);
    start_cheat_block_timestamp_global(CLOSE + DAY);
    assert!(env.groups.claimable(1, addr('bob')) == 200);
}

#[test]
fn a_judge_can_still_accept_after_betting() {
    let env = setup();
    start_cheat_block_timestamp_global(JUDGE_BY);
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
    env.by('tunde').rule(1, true);
    assert!(env.groups.get_group(1).outcome);
}

#[test]
fn a_judge_can_step_down_and_come_back() {
    let env = setup();
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
    env.by('tunde').step_down(1);
    assert!(env.judge() == addr(0));
    assert!(env.judges.judged_by(addr('tunde')).len() == 0);
    env.by('ngozi').accept(1, sign('gavel', 1, 'ngozi'));
    env.by('ngozi').step_down(1);
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
    assert!(env.judges.judged_by(addr('tunde')) == array![1]);
    assert!(env.judges.judged_by(addr('ngozi')).len() == 0);
}

#[test]
fn a_new_link_replaces_the_old_one() {
    let env = setup();
    assert!(env.judges.key_of(addr('alice'), open_half('party')) == open_half('gavel'));
    env.by('alice').ask(open_half('party'), open_half('gavel two'));
    assert!(env.judges.key_of(addr('alice'), open_half('party')) == open_half('gavel two'));
    assert!(env.judges.key_of(addr('bob'), open_half('party')) == 0);
    env.by('tunde').accept(1, sign('gavel two', 1, 'tunde'));
    assert!(env.judge() == addr('tunde'));
}

#[test]
fn judges_come_back_in_the_order_asked() {
    let env = setup();
    env.by('bob').ask(open_half('other'), open_half('gavel'));
    env.start('bob', open_half('other'));
    env.by('tunde').accept(2, sign('gavel', 2, 'tunde'));
    assert!(env.judges.get_judges(array![2, 1, 9]) == array![addr('tunde'), addr(0), addr(0)]);
    assert!(env.judges.get_judges(array![]).len() == 0);
}

#[test]
fn nobody_accepting_means_refunds() {
    let env = setup();
    start_cheat_block_timestamp_global(JUDGE_BY + 1);
    env.groups.refund(1);
    assert!(env.groups.claimable(1, addr('alice')) == 100);
    assert!(env.groups.claimable(1, addr('bob')) == 100);
}

#[test]
#[should_panic(expected: 'NOT_INVITED')]
fn the_old_link_stops_working() {
    let env = setup();
    env.by('alice').ask(open_half('party'), open_half('gavel two'));
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
}

#[test]
#[should_panic(expected: 'NOT_INVITED')]
fn a_stranger_cannot_change_the_link() {
    let env = setup();
    env.by('mallory').ask(open_half('party'), open_half('hammer'));
    env.by('mallory').accept(1, sign('hammer', 1, 'mallory'));
}

#[test]
#[should_panic(expected: 'NOT_INVITED')]
fn the_invite_link_does_not_make_a_judge() {
    let env = setup();
    env.by('tunde').accept(1, sign('party', 1, 'tunde'));
}

#[test]
#[should_panic(expected: 'NOT_INVITED')]
fn a_proof_cannot_be_copied() {
    let env = setup();
    env.by('mallory').accept(1, sign('gavel', 1, 'tunde'));
}

#[test]
#[should_panic(expected: 'NOT_INVITED')]
fn a_proof_is_for_one_group() {
    let env = setup();
    env.by('bob').ask(open_half('other'), open_half('gavel'));
    env.start('bob', open_half('other'));
    env.by('tunde').accept(2, sign('gavel', 1, 'tunde'));
}

#[test]
#[should_panic(expected: 'SAME_KEY')]
fn the_two_links_must_differ() {
    setup().by('alice').ask(open_half('party'), open_half('party'));
}

#[test]
#[should_panic(expected: 'JUDGE_TAKEN')]
fn there_is_only_one_judge() {
    let env = setup();
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
    env.by('ngozi').accept(1, sign('gavel', 1, 'ngozi'));
}

#[test]
#[should_panic(expected: 'JUDGE_IS_BETTING')]
fn someone_betting_cannot_accept() {
    let env = setup();
    env.by('bob').accept(1, sign('gavel', 1, 'bob'));
}

#[test]
#[should_panic(expected: 'JUDGE_IS_BETTING')]
fn the_starter_cannot_accept() {
    let env = setup();
    env.by('alice').accept(1, sign('gavel', 1, 'alice'));
}

#[test]
#[should_panic(expected: 'JUDGE_IS_BETTING')]
fn a_judge_who_joins_cannot_rule() {
    let env = setup();
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
    env.join('tunde');
    start_cheat_block_timestamp_global(CLOSE);
    env.by('tunde').rule(1, false);
}

#[test]
#[should_panic(expected: 'NOT_JUDGE')]
fn only_the_judge_rules() {
    let env = setup();
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
    start_cheat_block_timestamp_global(CLOSE);
    env.by('bob').rule(1, false);
}

#[test]
#[should_panic(expected: 'NOT_JUDGE')]
fn nobody_rules_before_someone_accepts() {
    let env = setup();
    start_cheat_block_timestamp_global(CLOSE);
    env.by('tunde').rule(1, false);
}

#[test]
#[should_panic(expected: 'NOT_JUDGE')]
fn only_the_judge_steps_down() {
    let env = setup();
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
    env.by('bob').step_down(1);
}

#[test]
#[should_panic(expected: 'TOO_LATE')]
fn cannot_accept_after_the_deadline() {
    let env = setup();
    start_cheat_block_timestamp_global(JUDGE_BY + 1);
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
}

#[test]
#[should_panic(expected: 'NOT_OPEN')]
fn cannot_accept_a_refunded_group() {
    let env = setup();
    start_cheat_block_timestamp_global(JUDGE_BY + 1);
    env.groups.refund(1);
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
}

#[test]
#[should_panic(expected: 'NO_JUDGE_LINK')]
fn a_group_with_another_judge_is_left_alone() {
    let env = setup();
    let groups = env.groups;
    start_cheat_caller_address(groups.contract_address, addr('alice'));
    groups
        .create(
            "Crew",
            "Will we win?",
            addr('judy'),
            0,
            100,
            CLOSE,
            JUDGE_BY,
            open_half('party'),
            true,
            0,
        );
    env.by('tunde').accept(2, sign('gavel', 2, 'tunde'));
}

#[test]
#[should_panic(expected: ('STILL_BETTING', 'ENTRYPOINT_FAILED', 'ENTRYPOINT_FAILED'))]
fn cannot_rule_while_people_can_bet() {
    let env = setup();
    env.by('tunde').accept(1, sign('gavel', 1, 'tunde'));
    env.by('tunde').rule(1, true);
}
