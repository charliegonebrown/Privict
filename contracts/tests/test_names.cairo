use privict::names::{IPrivictNamesDispatcher, IPrivictNamesDispatcherTrait, Name};
use snforge_std::{ContractClassTrait, DeclareResultTrait, declare, start_cheat_caller_address};
use starknet::ContractAddress;

const ROOM: felt252 = 0x123;
const BIG: u256 = 0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff;

fn addr(name: felt252) -> ContractAddress {
    name.try_into().unwrap()
}

fn deploy() -> IPrivictNamesDispatcher {
    let (contract_address, _) = declare("PrivictNames")
        .unwrap()
        .contract_class()
        .deploy(@array![])
        .unwrap();
    IPrivictNamesDispatcher { contract_address }
}

fn set(app: IPrivictNamesDispatcher, who: felt252, room: felt252, name: u256, memo: u256) {
    start_cheat_caller_address(app.contract_address, addr(who));
    app.set_name(room, Name { name, memo });
}

fn name_of(app: IPrivictNamesDispatcher, room: felt252, who: felt252) -> Name {
    *app.get_names(room, array![addr(who)]).at(0)
}

#[test]
fn names_come_back_in_the_order_asked() {
    let app = deploy();
    set(app, 'ade', ROOM, 1, 2);
    set(app, 'bola', ROOM, BIG, BIG);
    let found = app.get_names(ROOM, array![addr('bola'), addr('nobody'), addr('ade')]);
    let expected = array![
        Name { name: BIG, memo: BIG }, Name { name: 0, memo: 0 }, Name { name: 1, memo: 2 },
    ];
    assert(found == expected, 'order');
    assert(app.get_names(ROOM, array![]).len() == 0, 'nobody asked');
}

#[test]
fn every_room_has_its_own_names() {
    let app = deploy();
    set(app, 'ade', ROOM, 1, 2);
    set(app, 'ade', 0x456, 3, 4);
    assert(name_of(app, ROOM, 'ade') == Name { name: 1, memo: 2 }, 'first room');
    assert(name_of(app, 0x456, 'ade') == Name { name: 3, memo: 4 }, 'second room');
    assert(name_of(app, 0x789, 'ade') == Name { name: 0, memo: 0 }, 'empty room');
}

#[test]
fn people_can_only_change_their_own_name() {
    let app = deploy();
    set(app, 'ade', ROOM, 1, 2);
    set(app, 'bola', ROOM, 5, 6);
    set(app, 'bola', ROOM, 7, 8);
    assert(name_of(app, ROOM, 'ade') == Name { name: 1, memo: 2 }, 'untouched');
    assert(name_of(app, ROOM, 'bola') == Name { name: 7, memo: 8 }, 'changed');
    set(app, 'ade', ROOM, 0, 0);
    assert(name_of(app, ROOM, 'ade') == Name { name: 0, memo: 0 }, 'cleared');
}
