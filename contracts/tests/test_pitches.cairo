use privict::pitches::{IPrivictPitchesDispatcher, IPrivictPitchesDispatcherTrait, PitchStatus};
use snforge_std::{
    ContractClassTrait, DeclareResultTrait, declare, start_cheat_block_timestamp_global,
    start_cheat_caller_address,
};
use starknet::ContractAddress;

const START: u64 = 1000;
const WEEK: u64 = 604800;

fn addr(name: felt252) -> ContractAddress {
    name.try_into().unwrap()
}

fn act(app: IPrivictPitchesDispatcher, who: felt252) -> IPrivictPitchesDispatcher {
    start_cheat_caller_address(app.contract_address, addr(who));
    app
}

fn setup() -> IPrivictPitchesDispatcher {
    start_cheat_block_timestamp_global(START);
    let (address, _) = declare("PrivictPitches")
        .unwrap()
        .contract_class()
        .deploy(@array!['owner', 'ai', 2])
        .unwrap();
    let app = IPrivictPitchesDispatcher { contract_address: address };
    act(app, 'alice').pitch("Will it snow in June?", "Met office", 'World', START + 2 * WEEK);
    app
}

#[test]
fn votes_then_becomes_a_market() {
    let app = setup();
    act(app, 'bob').vote(1);
    act(app, 'owner').approve(1, 7, "Clear");
    let pitches = app.get_pitches(1, 5);
    let pitch = pitches.at(0);
    assert!(pitches.len() == 1 && *pitch.votes == 2 && *pitch.market_id == 7);
    assert!(*pitch.status == PitchStatus::Approved);
    assert!(app.get_votes(addr('bob'), 1, 5) == array![true]);
}

#[test]
fn vote_can_be_removed() {
    let app = setup();
    act(app, 'bob').vote(1);
    act(app, 'bob').unvote(1);
    assert!(*app.get_pitches(1, 1).at(0).votes == 1);
}

#[test]
#[should_panic(expected: 'ALREADY_VOTED')]
fn author_vote_already_counts() {
    act(setup(), 'alice').vote(1);
}

#[test]
#[should_panic(expected: 'NOT_ENOUGH_VOTES')]
fn needs_enough_votes() {
    act(setup(), 'owner').approve(1, 7, "Clear");
}

#[test]
#[should_panic(expected: 'NOT_REVIEWER')]
fn strangers_cannot_review() {
    act(setup(), 'alice').reject(1, "");
}

#[test]
#[should_panic(expected: 'VOTING_CLOSED')]
fn voting_ends_after_a_week() {
    let app = setup();
    start_cheat_block_timestamp_global(START + WEEK);
    act(app, 'bob').vote(1);
}

#[test]
#[should_panic(expected: 'ALREADY_REVIEWED')]
fn rejected_pitch_takes_no_votes() {
    let app = setup();
    act(app, 'owner').reject(1, "");
    act(app, 'bob').vote(1);
}

#[test]
fn reviewer_lists_and_rejects_with_a_reason() {
    let app = setup();
    act(app, 'bob').pitch("Will it rain in June?", "Met office", 'World', START + 2 * WEEK);
    act(app, 'bob').vote(1);
    act(app, 'alice').vote(2);
    act(app, 'ai').approve(1, 7, "Clear");
    act(app, 'ai').reject(2, "Already known");
    let pitches = app.get_pitches(1, 5);
    assert!(*pitches.at(0).status == PitchStatus::Approved && *pitches.at(0).market_id == 7);
    assert!(*pitches.at(1).status == PitchStatus::Rejected);
    let reviews = app.get_reviews(1, 5);
    assert!(reviews.len() == 2 && *reviews.at(1).by_reviewer && !*reviews.at(1).referred);
    assert!(reviews.at(1).note == @"Already known");
}

#[test]
#[should_panic(expected: 'NOT_ENOUGH_VOTES')]
fn reviewer_waits_for_votes() {
    act(setup(), 'ai').reject(1, "No");
}

#[test]
fn owner_decides_what_the_reviewer_refers() {
    let app = setup();
    act(app, 'bob').vote(1);
    act(app, 'ai').refer(1, "Unclear source");
    assert!(*app.get_reviews(1, 1).at(0).referred);
    assert!(*app.get_pitches(1, 1).at(0).status == PitchStatus::Voting);
    act(app, 'owner').approve(1, 3, "");
    assert!(!*app.get_reviews(1, 1).at(0).by_reviewer);
}

#[test]
#[should_panic(expected: 'REFERRED')]
fn reviewer_cannot_change_its_mind() {
    let app = setup();
    act(app, 'bob').vote(1);
    act(app, 'ai').refer(1, "Unclear source");
    act(app, 'ai').approve(1, 3, "");
}

#[test]
#[should_panic(expected: 'NOT_REVIEWER')]
fn owner_can_switch_the_reviewer_off() {
    let app = setup();
    act(app, 'bob').vote(1);
    act(app, 'owner').set_reviewer(addr(0));
    assert!(app.get_reviewer() == addr(0));
    act(app, 'ai').approve(1, 3, "");
}

#[test]
fn owner_can_change_the_vote_target() {
    let app = setup();
    act(app, 'owner').set_vote_target(1);
    act(app, 'ai').approve(1, 3, "");
    assert!(app.vote_target() == 1);
}

#[test]
#[should_panic(expected: 'NOT_OWNER')]
fn reviewer_cannot_change_settings() {
    act(setup(), 'ai').set_vote_target(1);
}
