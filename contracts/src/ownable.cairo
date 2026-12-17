use starknet::ContractAddress;

#[starknet::interface]
pub trait IOwnable<T> {
    fn propose_owner(ref self: T, new_owner: ContractAddress);
    fn accept_owner(ref self: T);
    /// The owner, and the wallet invited to take over (or zero).
    fn get_owners(self: @T) -> (ContractAddress, ContractAddress);
}

/// Ownership moves in two steps: the owner invites a wallet, and that wallet accepts.
/// A mistyped address can never end up in control.
#[starknet::component]
pub mod OwnableComponent {
    use core::num::traits::Zero;
    use starknet::storage::{StoragePointerReadAccess, StoragePointerWriteAccess};
    use starknet::{ContractAddress, get_caller_address};

    #[storage]
    pub struct Storage {
        owner: ContractAddress,
        pending_owner: ContractAddress,
    }

    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        OwnerProposed: OwnerProposed,
        OwnerChanged: OwnerChanged,
    }

    #[derive(Drop, starknet::Event)]
    pub struct OwnerProposed {
        pub new_owner: ContractAddress,
    }

    #[derive(Drop, starknet::Event)]
    pub struct OwnerChanged {
        pub old_owner: ContractAddress,
        pub new_owner: ContractAddress,
    }

    #[embeddable_as(OwnableImpl)]
    impl Ownable<
        TContractState, +HasComponent<TContractState>,
    > of super::IOwnable<ComponentState<TContractState>> {
        /// Use zero to withdraw an invitation.
        fn propose_owner(ref self: ComponentState<TContractState>, new_owner: ContractAddress) {
            self.assert_owner();
            self.pending_owner.write(new_owner);
            self.emit(OwnerProposed { new_owner });
        }

        fn accept_owner(ref self: ComponentState<TContractState>) {
            let new_owner = get_caller_address();
            assert(new_owner == self.pending_owner.read(), 'NOT_INVITED');
            let old_owner = self.owner.read();
            self.owner.write(new_owner);
            self.pending_owner.write(Zero::zero());
            self.emit(OwnerChanged { old_owner, new_owner });
        }

        fn get_owners(self: @ComponentState<TContractState>) -> (ContractAddress, ContractAddress) {
            (self.owner.read(), self.pending_owner.read())
        }
    }

    #[generate_trait]
    pub impl InternalImpl<
        TContractState, +HasComponent<TContractState>,
    > of InternalTrait<TContractState> {
        fn initialize(ref self: ComponentState<TContractState>, owner: ContractAddress) {
            assert(owner.is_non_zero(), 'ZERO_OWNER');
            self.owner.write(owner);
        }

        fn is_owner(self: @ComponentState<TContractState>, account: ContractAddress) -> bool {
            account == self.owner.read()
        }

        fn assert_owner(self: @ComponentState<TContractState>) {
            assert(self.is_owner(get_caller_address()), 'NOT_OWNER');
        }
    }
}
