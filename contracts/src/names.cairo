use starknet::ContractAddress;

/// Both parts are scrambled before they get here.
#[derive(Drop, Copy, PartialEq, Debug, Serde, starknet::Store)]
pub struct Name {
    /// What this person is called. Readable with the group's invite code.
    pub name: u256,
    /// The invite code itself. Readable with this person's own key, so they have it on every
    /// device.
    pub memo: u256,
}

#[starknet::interface]
pub trait IPrivictNames<T> {
    /// Saves what the caller is called in a room, in place of anything they saved there before.
    fn set_name(ref self: T, room: felt252, name: Name);
    fn get_names(self: @T, room: felt252, accounts: Array<ContractAddress>) -> Array<Name>;
}

/// What people call themselves in group bets. A room is the public half of a group's invite key.
///
/// It holds no money and no other contract uses it. A group works the same without it.
#[starknet::contract]
pub mod PrivictNames {
    use starknet::storage::{
        Map, StoragePathEntry, StoragePointerReadAccess, StoragePointerWriteAccess,
    };
    use starknet::{ContractAddress, get_caller_address};
    use super::{IPrivictNames, Name};

    #[storage]
    struct Storage {
        names: Map<felt252, Map<ContractAddress, Name>>,
    }

    #[abi(embed_v0)]
    impl PrivictNamesImpl of IPrivictNames<ContractState> {
        fn set_name(ref self: ContractState, room: felt252, name: Name) {
            self.names.entry(room).entry(get_caller_address()).write(name);
        }

        fn get_names(
            self: @ContractState, room: felt252, accounts: Array<ContractAddress>,
        ) -> Array<Name> {
            let mut found: Array<Name> = array![];
            for account in accounts {
                found.append(self.names.entry(room).entry(account).read());
            }
            found
        }
    }
}
