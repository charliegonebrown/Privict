use privict::pitches::{
    IPrivictPitchesDispatcher, IPrivictPitchesDispatcherTrait, PitchStatus,
};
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
        .deploy(@array!['owner', 2])
        .unwrap();
    let app = IPrivictPitchesDispatcher { contract_address: address };
    act(app, 'alice').pitch("Will it snow in June?", "Met office", 'World', START + 2 * WEEK);
    app
}

#[test]
fn votes_then_becomes_a_market() {
    let app = setup();
    act(app, 'bob').vote(1);
    act(app, 'owner').approve(1, 7);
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
    act(setup(), 'owner').approve(1, 7);
}

#[test]
#[should_panic(expected: 'NOT_OWNER')]
fn only_owner_reviews() {
    act(setup(), 'alice').reject(1);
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
    act(app, 'owner').reject(1);
    act(app, 'bob').vote(1);
}
