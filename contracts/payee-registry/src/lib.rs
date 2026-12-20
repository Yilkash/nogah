#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address, Env, String,
    Symbol,
};

const INSTANCE_TTL_THRESHOLD: u32 = 17_280; // ~1 day of ledgers
const INSTANCE_TTL_BUMP: u32 = 518_400; // ~30 days
const PERSISTENT_TTL_THRESHOLD: u32 = 17_280;
const PERSISTENT_TTL_BUMP: u32 = 1_036_800; // ~60 days

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RegistryError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    Unauthorized = 3,
    HandleAlreadyTaken = 4,
    HandleNotFound = 5,
    InvalidDisplayName = 6,
    InvalidCategory = 7,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayeeRecord {
    pub handle: Symbol,
    pub owner: Address,
    pub payout_address: Address,
    pub display_name: String,
    pub category: String,
    pub verified: bool,
    pub paused: bool,
    pub registered_at: u64,
    pub updated_at: u64,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Admin,
    TotalPayees,
    ByHandle(Symbol),
    PrimaryHandle(Address),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayeeRegistered {
    #[topic]
    pub handle: Symbol,
    pub owner: Address,
    pub payout_address: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayoutUpdated {
    #[topic]
    pub handle: Symbol,
    pub new_payout: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayeeVerificationChanged {
    #[topic]
    pub handle: Symbol,
    pub verified: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayeePauseChanged {
    #[topic]
    pub handle: Symbol,
    pub paused: bool,
}

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_BUMP);
}

fn bump_persistent(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_BUMP);
}

fn require_admin(env: &Env) -> Result<Address, RegistryError> {
    let admin: Address = env
        .storage()
        .instance()
        .get(&DataKey::Admin)
        .ok_or(RegistryError::NotInitialized)?;
    admin.require_auth();
    Ok(admin)
}

#[contract]
pub struct PayeeRegistry;

#[contractimpl]
impl PayeeRegistry {
    /// Initialize the registry with an administrator address.
    pub fn init(env: Env, admin: Address) -> Result<(), RegistryError> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(RegistryError::AlreadyInitialized);
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::TotalPayees, &0u64);
        bump_instance(&env);
        Ok(())
    }

    /// Register a new human-readable merchant or user handle for on-chain Confirmation of Payee.
    pub fn register_handle(
        env: Env,
        owner: Address,
        handle: Symbol,
        display_name: String,
        category: String,
        payout_address: Address,
    ) -> Result<PayeeRecord, RegistryError> {
        if !env.storage().instance().has(&DataKey::Admin) {
            return Err(RegistryError::NotInitialized);
        }
        owner.require_auth();
        if payout_address != owner {
            payout_address.require_auth();
        }

        let name_len = display_name.len();
        if name_len < 2 || name_len > 64 {
            return Err(RegistryError::InvalidDisplayName);
        }
        let cat_len = category.len();
        if cat_len < 2 || cat_len > 32 {
            return Err(RegistryError::InvalidCategory);
        }

        let handle_key = DataKey::ByHandle(handle.clone());
        if env.storage().persistent().has(&handle_key) {
            return Err(RegistryError::HandleAlreadyTaken);
        }

        let now = env.ledger().timestamp();
        let record = PayeeRecord {
            handle: handle.clone(),
            owner: owner.clone(),
            payout_address: payout_address.clone(),
            display_name,
            category,
            verified: false,
            paused: false,
            registered_at: now,
            updated_at: now,
        };

        env.storage().persistent().set(&handle_key, &record);
        bump_persistent(&env, &handle_key);

        let addr_key = DataKey::PrimaryHandle(payout_address.clone());
        if !env.storage().persistent().has(&addr_key) {
            env.storage().persistent().set(&addr_key, &handle);
            bump_persistent(&env, &addr_key);
        }

        let total: u64 = env
            .storage()
            .instance()
            .get(&DataKey::TotalPayees)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&DataKey::TotalPayees, &(total.saturating_add(1)));
        bump_instance(&env);

        PayeeRegistered {
            handle,
            owner,
            payout_address,
        }
        .publish(&env);

        Ok(record)
    }

    /// Rotate the payout address for an existing handle (owner-only).
    pub fn update_payout(
        env: Env,
        owner: Address,
        handle: Symbol,
        new_payout: Address,
    ) -> Result<PayeeRecord, RegistryError> {
        owner.require_auth();
        let handle_key = DataKey::ByHandle(handle.clone());
        let mut record: PayeeRecord = env
            .storage()
            .persistent()
            .get(&handle_key)
            .ok_or(RegistryError::HandleNotFound)?;

        if record.owner != owner {
            return Err(RegistryError::Unauthorized);
        }
        if new_payout != owner {
            new_payout.require_auth();
        }

        let old_addr_key = DataKey::PrimaryHandle(record.payout_address.clone());
        if let Some(existing) = env.storage().persistent().get::<DataKey, Symbol>(&old_addr_key) {
            if existing == handle {
                env.storage().persistent().remove(&old_addr_key);
            }
        }

        let payout_changed = record.payout_address != new_payout;
        let was_verified = record.verified;
        record.payout_address = new_payout.clone();
        if payout_changed && was_verified {
            // Rotating a verified payout address requires fresh admin verification
            // so a compromised owner key cannot silently divert AI vault payouts.
            record.verified = false;
        }
        record.updated_at = env.ledger().timestamp();
        env.storage().persistent().set(&handle_key, &record);
        bump_persistent(&env, &handle_key);

        let new_addr_key = DataKey::PrimaryHandle(new_payout.clone());
        if !env.storage().persistent().has(&new_addr_key) {
            env.storage().persistent().set(&new_addr_key, &handle);
            bump_persistent(&env, &new_addr_key);
        }
        bump_instance(&env);

        if payout_changed && was_verified {
            PayeeVerificationChanged {
                handle: handle.clone(),
                verified: false,
            }
            .publish(&env);
        }
        PayoutUpdated { handle, new_payout }.publish(&env);
        Ok(record)
    }

    /// Pause or unpause a handle to stop incoming guarded payments immediately (owner-only).
    pub fn set_paused(
        env: Env,
        owner: Address,
        handle: Symbol,
        paused: bool,
    ) -> Result<PayeeRecord, RegistryError> {
        owner.require_auth();
        let handle_key = DataKey::ByHandle(handle.clone());
        let mut record: PayeeRecord = env
            .storage()
            .persistent()
            .get(&handle_key)
            .ok_or(RegistryError::HandleNotFound)?;

        if record.owner != owner {
            return Err(RegistryError::Unauthorized);
        }

        record.paused = paused;
        record.updated_at = env.ledger().timestamp();
        env.storage().persistent().set(&handle_key, &record);
        bump_persistent(&env, &handle_key);
        bump_instance(&env);

        PayeePauseChanged { handle, paused }.publish(&env);
        Ok(record)
    }

    /// Set or revoke verified merchant/KYC badge (admin-only).
    pub fn set_verified(
        env: Env,
        handle: Symbol,
        verified: bool,
    ) -> Result<PayeeRecord, RegistryError> {
        require_admin(&env)?;
        let handle_key = DataKey::ByHandle(handle.clone());
        let mut record: PayeeRecord = env
            .storage()
            .persistent()
            .get(&handle_key)
            .ok_or(RegistryError::HandleNotFound)?;

        record.verified = verified;
        record.updated_at = env.ledger().timestamp();
        env.storage().persistent().set(&handle_key, &record);
        bump_persistent(&env, &handle_key);
        bump_instance(&env);

        PayeeVerificationChanged { handle, verified }.publish(&env);
        Ok(record)
    }

    /// Transfer registry administration to a new address (requires mutual consent from both admins).
    pub fn transfer_admin(env: Env, new_admin: Address) -> Result<(), RegistryError> {
        require_admin(&env)?;
        new_admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &new_admin);
        bump_instance(&env);
        Ok(())
    }

    /// Resolve a handle to its on-chain PayeeRecord for Confirmation of Payee.
    pub fn resolve_handle(env: Env, handle: Symbol) -> Result<PayeeRecord, RegistryError> {
        let handle_key = DataKey::ByHandle(handle);
        env.storage()
            .persistent()
            .get(&handle_key)
            .ok_or(RegistryError::HandleNotFound)
    }

    /// Reverse-lookup a Stellar address to its primary registered PayeeRecord.
    pub fn resolve_address(env: Env, address: Address) -> Option<PayeeRecord> {
        let addr_key = DataKey::PrimaryHandle(address);
        let handle: Symbol = env.storage().persistent().get(&addr_key)?;
        env.storage().persistent().get(&DataKey::ByHandle(handle))
    }

    /// Return the total count of registered payees.
    pub fn total_payees(env: Env) -> u64 {
        env.storage()
            .instance()
            .get(&DataKey::TotalPayees)
            .unwrap_or(0)
    }

    /// Return the current admin address.
    pub fn admin(env: Env) -> Result<Address, RegistryError> {
        env.storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(RegistryError::NotInitialized)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::{symbol_short, testutils::Address as _};

    fn setup() -> (Env, PayeeRegistryClient<'static>, Address) {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(PayeeRegistry, ());
        let client = PayeeRegistryClient::new(&env, &contract_id);
        let admin = Address::generate(&env);
        client.init(&admin);
        (env, client, admin)
    }

    #[test]
    fn register_verify_and_resolve_payee() {
        let (env, client, _admin) = setup();
        let owner = Address::generate(&env);
        let payout = Address::generate(&env);
        let handle = symbol_short!("mama_put");

        let rec = client.register_handle(
            &owner,
            &handle,
            &String::from_str(&env, "Mama Put Kitchen"),
            &String::from_str(&env, "Food"),
            &payout,
        );
        assert_eq!(rec.payout_address, payout);
        assert!(!rec.verified);
        assert!(!rec.paused);
        assert_eq!(client.total_payees(), 1);

        let verified = client.set_verified(&handle, &true);
        assert!(verified.verified);

        let resolved = client.resolve_handle(&handle);
        assert_eq!(resolved.display_name, String::from_str(&env, "Mama Put Kitchen"));
        assert!(resolved.verified);

        let by_addr = client.resolve_address(&payout).unwrap();
        assert_eq!(by_addr.handle, handle);
    }

    #[test]
    fn rejects_duplicate_handles_and_unauthorized_updates() {
        let (env, client, _admin) = setup();
        let owner = Address::generate(&env);
        let attacker = Address::generate(&env);
        let payout = Address::generate(&env);
        let handle = symbol_short!("lagos_fx");

        client.register_handle(
            &owner,
            &handle,
            &String::from_str(&env, "Lagos Coffee Roasters"),
            &String::from_str(&env, "Retail"),
            &payout,
        );

        let dup = client.try_register_handle(
            &attacker,
            &handle,
            &String::from_str(&env, "Fake Shop"),
            &String::from_str(&env, "Retail"),
            &attacker,
        );
        assert_eq!(dup, Err(Ok(RegistryError::HandleAlreadyTaken)));

        let unauth_rotate = client.try_update_payout(&attacker, &handle, &attacker);
        assert_eq!(unauth_rotate, Err(Ok(RegistryError::Unauthorized)));

        let unauth_pause = client.try_set_paused(&attacker, &handle, &true);
        assert_eq!(unauth_pause, Err(Ok(RegistryError::Unauthorized)));
    }

    #[test]
    fn owner_can_rotate_payout_and_pause_handle() {
        let (env, client, _admin) = setup();
        let owner = Address::generate(&env);
        let payout1 = Address::generate(&env);
        let payout2 = Address::generate(&env);
        let handle = symbol_short!("jos_tech");

        client.register_handle(
            &owner,
            &handle,
            &String::from_str(&env, "Jos Tech Store"),
            &String::from_str(&env, "Electronics"),
            &payout1,
        );
        let rotated = client.update_payout(&owner, &handle, &payout2);
        assert_eq!(rotated.payout_address, payout2);
        assert!(client.resolve_address(&payout1).is_none());
        assert_eq!(client.resolve_address(&payout2).unwrap().handle, handle);

        let paused = client.set_paused(&owner, &handle, &true);
        assert!(paused.paused);
    }

    #[test]
    fn payout_rotation_resets_verified_and_admin_transfer_requires_consent() {
        let (env, client, _admin) = setup();
        let owner = Address::generate(&env);
        let payout1 = Address::generate(&env);
        let payout2 = Address::generate(&env);
        let next_admin = Address::generate(&env);
        let handle = symbol_short!("abuja_pay");

        client.register_handle(
            &owner,
            &handle,
            &String::from_str(&env, "Abuja Verified Merchant"),
            &String::from_str(&env, "Retail"),
            &payout1,
        );
        let ver = client.set_verified(&handle, &true);
        assert!(ver.verified);

        let rotated = client.update_payout(&owner, &handle, &payout2);
        assert_eq!(rotated.payout_address, payout2);
        assert!(!rotated.verified);

        client.transfer_admin(&next_admin);
        assert_eq!(client.admin(), next_admin);
    }

    #[test]
    fn rejects_empty_display_name_and_double_init() {
        let (env, client, admin) = setup();
        assert_eq!(
            client.try_init(&admin),
            Err(Ok(RegistryError::AlreadyInitialized))
        );

        let owner = Address::generate(&env);
        let bad_name = client.try_register_handle(
            &owner,
            &symbol_short!("a1"),
            &String::from_str(&env, "X"),
            &String::from_str(&env, "Shop"),
            &owner,
        );
        assert_eq!(bad_name, Err(Ok(RegistryError::InvalidDisplayName)));
    }
}
