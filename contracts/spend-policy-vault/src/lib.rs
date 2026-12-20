#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, token,
    Address, Env, String, Symbol, Vec,
};

const INSTANCE_TTL_THRESHOLD: u32 = 17_280;
const INSTANCE_TTL_BUMP: u32 = 518_400;
const PERSISTENT_TTL_THRESHOLD: u32 = 17_280;
const PERSISTENT_TTL_BUMP: u32 = 1_036_800;

const WINDOW_SECS: u64 = 86_400; // Rolling 24-hour spending window
const MIN_ESCROW_SECS: u64 = 300; // 5 minutes
const MAX_ESCROW_SECS: u64 = 2_592_000; // 30 days
const MIN_SUB_INTERVAL_SECS: u64 = 86_400; // 1 day
const MAX_SPLIT_RECIPIENTS: u32 = 20;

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

#[contractclient(name = "PayeeRegistryClient")]
pub trait PayeeRegistryInterface {
    fn resolve_handle(env: Env, handle: Symbol) -> PayeeRecord;
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    Unauthorized = 3,
    InvalidAmount = 4,
    InvalidPolicy = 5,
    Overflow = 6,
    InsufficientVaultBalance = 7,
    PolicyNotFound = 8,
    PolicyInactive = 9,
    PolicyExpired = 10,
    ExceedsPerTxCap = 11,
    ExceedsDailyCap = 12,
    PayeeNotFound = 13,
    PayeePaused = 14,
    PayeeNotVerified = 15,
    PayeeNotAllowed = 16,
    InvalidDuration = 17,
    EscrowNotFound = 18,
    EscrowNotLocked = 19,
    EscrowStillProtected = 20,
    EscrowDisputed = 21,
    EscrowExpired = 22,
    InvalidRecipients = 23,
    SubscriptionNotFound = 24,
    SubscriptionInactive = 25,
    SubscriptionNotDue = 26,
    ExceedsSubscriptionCap = 27,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SpendPolicy {
    pub owner: Address,
    pub agent: Address,
    pub token: Address,
    pub max_per_tx: i128,
    pub daily_cap: i128,
    pub window_start: u64,
    pub window_spent: i128,
    pub require_verified_payee: bool,
    pub allowed_handle: Option<Symbol>,
    pub expires_at: u64,
    pub active: bool,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum EscrowStatus {
    Locked = 0,
    Released = 1,
    Refunded = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowOrder {
    pub id: u64,
    pub buyer: Address,
    pub payee_handle: Symbol,
    pub payee_payout: Address,
    pub token: Address,
    pub amount: i128,
    pub created_at: u64,
    pub unlock_at: u64,
    pub disputed: bool,
    pub status: EscrowStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SplitRecipient {
    pub destination: Address,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Subscription {
    pub id: u64,
    pub subscriber: Address,
    pub payee_handle: Symbol,
    pub payee_payout: Address,
    pub token: Address,
    pub max_amount: i128,
    pub interval_secs: u64,
    pub next_charge_at: u64,
    pub active: bool,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Admin,
    Registry,
    EscrowSeq,
    SubSeq,
    VaultBalance(Address, Address), // (owner, token)
    Policy(Address, Address, Address), // (owner, agent, token)
    Escrow(u64),
    Sub(u64),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultDeposited {
    #[topic]
    pub owner: Address,
    #[topic]
    pub token: Address,
    pub amount: i128,
    pub new_balance: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultWithdrawn {
    #[topic]
    pub owner: Address,
    #[topic]
    pub token: Address,
    pub amount: i128,
    pub new_balance: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SpendPolicyUpdated {
    #[topic]
    pub owner: Address,
    #[topic]
    pub agent: Address,
    pub token: Address,
    pub max_per_tx: i128,
    pub daily_cap: i128,
    pub active: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentPaymentExecuted {
    #[topic]
    pub owner: Address,
    #[topic]
    pub agent: Address,
    pub payee_handle: Symbol,
    pub payout_address: Address,
    pub token: Address,
    pub amount: i128,
    pub memo: String,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowCreated {
    #[topic]
    pub escrow_id: u64,
    pub buyer: Address,
    pub payee_handle: Symbol,
    pub amount: i128,
    pub unlock_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowDisputed {
    #[topic]
    pub escrow_id: u64,
    pub buyer: Address,
    pub disputed_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowSettled {
    #[topic]
    pub escrow_id: u64,
    pub status: EscrowStatus,
    pub recipient: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SplitPaid {
    #[topic]
    pub payer: Address,
    pub token: Address,
    pub recipient_count: u32,
    pub total_amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SubscriptionCharged {
    #[topic]
    pub sub_id: u64,
    pub subscriber: Address,
    pub payee_handle: Symbol,
    pub amount: i128,
    pub next_charge_at: u64,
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

fn get_registry(env: &Env) -> Result<Address, VaultError> {
    env.storage()
        .instance()
        .get(&DataKey::Registry)
        .ok_or(VaultError::NotInitialized)
}

fn get_admin(env: &Env) -> Result<Address, VaultError> {
    env.storage()
        .instance()
        .get(&DataKey::Admin)
        .ok_or(VaultError::NotInitialized)
}

fn resolve_active_payee(env: &Env, handle: &Symbol) -> Result<PayeeRecord, VaultError> {
    let registry_id = get_registry(env)?;
    let client = PayeeRegistryClient::new(env, &registry_id);
    let record = client
        .try_resolve_handle(handle)
        .map_err(|_| VaultError::PayeeNotFound)?
        .map_err(|_| VaultError::PayeeNotFound)?;
    if record.paused {
        return Err(VaultError::PayeePaused);
    }
    Ok(record)
}

#[contract]
pub struct SpendPolicyVault;

#[contractimpl]
impl SpendPolicyVault {
    /// Initialize the vault with an admin and the on-chain PayeeRegistry contract ID.
    pub fn init(env: Env, admin: Address, registry: Address) -> Result<(), VaultError> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(VaultError::AlreadyInitialized);
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Registry, &registry);
        env.storage().instance().set(&DataKey::EscrowSeq, &0u64);
        env.storage().instance().set(&DataKey::SubSeq, &0u64);
        bump_instance(&env);
        Ok(())
    }

    /// Transfer vault dispute-arbiter administration with mutual consent from both admins.
    pub fn transfer_admin(env: Env, new_admin: Address) -> Result<(), VaultError> {
        let admin = get_admin(&env)?;
        admin.require_auth();
        new_admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &new_admin);
        bump_instance(&env);
        Ok(())
    }

    /// Deposit tokens (e.g. Stellar USDC) into the owner's spend-policy vault.
    pub fn deposit_vault(
        env: Env,
        owner: Address,
        token: Address,
        amount: i128,
    ) -> Result<i128, VaultError> {
        let _ = get_registry(&env)?;
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        owner.require_auth();

        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&owner, &env.current_contract_address(), &amount);

        let key = DataKey::VaultBalance(owner.clone(), token.clone());
        let current: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        let new_balance = current.checked_add(amount).ok_or(VaultError::Overflow)?;
        env.storage().persistent().set(&key, &new_balance);
        bump_persistent(&env, &key);
        bump_instance(&env);

        VaultDeposited {
            owner,
            token,
            amount,
            new_balance,
        }
        .publish(&env);

        Ok(new_balance)
    }

    /// Withdraw unspent tokens from the owner's vault back to the owner.
    pub fn withdraw_vault(
        env: Env,
        owner: Address,
        token: Address,
        amount: i128,
    ) -> Result<i128, VaultError> {
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        owner.require_auth();

        let key = DataKey::VaultBalance(owner.clone(), token.clone());
        let current: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        if current < amount {
            return Err(VaultError::InsufficientVaultBalance);
        }
        let new_balance = current.checked_sub(amount).ok_or(VaultError::Overflow)?;
        env.storage().persistent().set(&key, &new_balance);
        bump_persistent(&env, &key);
        bump_instance(&env);

        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&env.current_contract_address(), &owner, &amount);

        VaultWithdrawn {
            owner,
            token,
            amount,
            new_balance,
        }
        .publish(&env);

        Ok(new_balance)
    }

    /// Create or update an on-chain AI agent spending card policy.
    #[allow(clippy::too_many_arguments)]
    pub fn set_spend_policy(
        env: Env,
        owner: Address,
        agent: Address,
        token: Address,
        max_per_tx: i128,
        daily_cap: i128,
        require_verified_payee: bool,
        allowed_handle: Option<Symbol>,
        expires_at: u64,
    ) -> Result<SpendPolicy, VaultError> {
        let _ = get_registry(&env)?;
        owner.require_auth();

        if max_per_tx <= 0 || daily_cap < max_per_tx {
            return Err(VaultError::InvalidPolicy);
        }
        let now = env.ledger().timestamp();
        if expires_at != 0 && expires_at <= now {
            return Err(VaultError::PolicyExpired);
        }

        let key = DataKey::Policy(owner.clone(), agent.clone(), token.clone());
        let (window_start, window_spent) = match env.storage().persistent().get::<DataKey, SpendPolicy>(&key) {
            Some(prev) if now < prev.window_start.saturating_add(WINDOW_SECS) => {
                (prev.window_start, prev.window_spent)
            }
            _ => (now, 0),
        };

        let policy = SpendPolicy {
            owner: owner.clone(),
            agent: agent.clone(),
            token: token.clone(),
            max_per_tx,
            daily_cap,
            window_start,
            window_spent,
            require_verified_payee,
            allowed_handle,
            expires_at,
            active: true,
        };

        env.storage().persistent().set(&key, &policy);
        bump_persistent(&env, &key);
        bump_instance(&env);

        SpendPolicyUpdated {
            owner,
            agent,
            token,
            max_per_tx,
            daily_cap,
            active: true,
        }
        .publish(&env);

        Ok(policy)
    }

    /// Immediately pause/revoke an AI agent's spending card.
    pub fn revoke_spend_policy(
        env: Env,
        owner: Address,
        agent: Address,
        token: Address,
    ) -> Result<(), VaultError> {
        owner.require_auth();
        let key = DataKey::Policy(owner.clone(), agent.clone(), token.clone());
        let mut policy: SpendPolicy = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(VaultError::PolicyNotFound)?;

        policy.active = false;
        env.storage().persistent().set(&key, &policy);
        bump_persistent(&env, &key);
        bump_instance(&env);

        SpendPolicyUpdated {
            owner,
            agent,
            token,
            max_per_tx: policy.max_per_tx,
            daily_cap: policy.daily_cap,
            active: false,
        }
        .publish(&env);

        Ok(())
    }

    /// Execute a guardrailed AI agent payment strictly through PayeeRegistry Confirmation of Payee.
    pub fn execute_agent_payment(
        env: Env,
        owner: Address,
        agent: Address,
        token: Address,
        payee_handle: Symbol,
        amount: i128,
        memo: String,
    ) -> Result<Address, VaultError> {
        agent.require_auth();
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }

        let policy_key = DataKey::Policy(owner.clone(), agent.clone(), token.clone());
        let mut policy: SpendPolicy = env
            .storage()
            .persistent()
            .get(&policy_key)
            .ok_or(VaultError::PolicyNotFound)?;

        if !policy.active {
            return Err(VaultError::PolicyInactive);
        }

        let now = env.ledger().timestamp();
        if policy.expires_at != 0 && now > policy.expires_at {
            return Err(VaultError::PolicyExpired);
        }

        if amount > policy.max_per_tx {
            return Err(VaultError::ExceedsPerTxCap);
        }

        if let Some(ref pinned) = policy.allowed_handle {
            if *pinned != payee_handle {
                return Err(VaultError::PayeeNotAllowed);
            }
        }

        if now >= policy.window_start.saturating_add(WINDOW_SECS) {
            policy.window_start = now;
            policy.window_spent = 0;
        }
        let next_spent = policy
            .window_spent
            .checked_add(amount)
            .ok_or(VaultError::Overflow)?;
        if next_spent > policy.daily_cap {
            return Err(VaultError::ExceedsDailyCap);
        }

        // Cross-contract Confirmation of Payee check: agent cannot supply an arbitrary address.
        let payee = resolve_active_payee(&env, &payee_handle)?;
        if policy.require_verified_payee && !payee.verified {
            return Err(VaultError::PayeeNotVerified);
        }

        let bal_key = DataKey::VaultBalance(owner.clone(), token.clone());
        let bal: i128 = env.storage().persistent().get(&bal_key).unwrap_or(0);
        if bal < amount {
            return Err(VaultError::InsufficientVaultBalance);
        }
        let next_bal = bal.checked_sub(amount).ok_or(VaultError::Overflow)?;

        // Effects before interaction (CEI)
        policy.window_spent = next_spent;
        env.storage().persistent().set(&policy_key, &policy);
        bump_persistent(&env, &policy_key);

        env.storage().persistent().set(&bal_key, &next_bal);
        bump_persistent(&env, &bal_key);
        bump_instance(&env);

        let token_client = token::Client::new(&env, &token);
        token_client.transfer(
            &env.current_contract_address(),
            &payee.payout_address,
            &amount,
        );

        AgentPaymentExecuted {
            owner,
            agent,
            payee_handle,
            payout_address: payee.payout_address.clone(),
            token,
            amount,
            memo,
        }
        .publish(&env);

        Ok(payee.payout_address)
    }

    /// Lock buyer-protected escrow funds for a registered merchant handle (default 60 min).
    pub fn create_escrow(
        env: Env,
        buyer: Address,
        token: Address,
        payee_handle: Symbol,
        amount: i128,
        duration_secs: u64,
    ) -> Result<u64, VaultError> {
        buyer.require_auth();
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        if !(MIN_ESCROW_SECS..=MAX_ESCROW_SECS).contains(&duration_secs) {
            return Err(VaultError::InvalidDuration);
        }

        let payee = resolve_active_payee(&env, &payee_handle)?;

        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&buyer, &env.current_contract_address(), &amount);

        let prev_seq: u64 = env
            .storage()
            .instance()
            .get(&DataKey::EscrowSeq)
            .unwrap_or(0u64);
        let seq = prev_seq.checked_add(1).ok_or(VaultError::Overflow)?;
        env.storage().instance().set(&DataKey::EscrowSeq, &seq);

        let now = env.ledger().timestamp();
        let unlock_at = now.checked_add(duration_secs).ok_or(VaultError::Overflow)?;

        let order = EscrowOrder {
            id: seq,
            buyer: buyer.clone(),
            payee_handle: payee_handle.clone(),
            payee_payout: payee.payout_address,
            token,
            amount,
            created_at: now,
            unlock_at,
            disputed: false,
            status: EscrowStatus::Locked,
        };

        let key = DataKey::Escrow(seq);
        env.storage().persistent().set(&key, &order);
        bump_persistent(&env, &key);
        bump_instance(&env);

        EscrowCreated {
            escrow_id: seq,
            buyer,
            payee_handle,
            amount,
            unlock_at,
        }
        .publish(&env);

        Ok(seq)
    }

    /// Release escrow funds to the merchant (buyer anytime; merchant after unlock_at if undisputed; admin on disputed orders).
    pub fn release_escrow(env: Env, caller: Address, escrow_id: u64) -> Result<(), VaultError> {
        caller.require_auth();
        let key = DataKey::Escrow(escrow_id);
        let mut order: EscrowOrder = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(VaultError::EscrowNotFound)?;

        if order.status != EscrowStatus::Locked {
            return Err(VaultError::EscrowNotLocked);
        }

        let admin = get_admin(&env)?;
        if caller == order.buyer {
            // Buyer can confirm delivery and release immediately.
        } else if caller == order.payee_payout {
            if order.disputed {
                return Err(VaultError::EscrowDisputed);
            }
            if env.ledger().timestamp() < order.unlock_at {
                return Err(VaultError::EscrowStillProtected);
            }
        } else if caller == admin && order.disputed {
            // Symmetrical dispute arbitration: admin can resolve a disputed order in the merchant's favour.
        } else {
            return Err(VaultError::Unauthorized);
        }

        order.status = EscrowStatus::Released;
        env.storage().persistent().set(&key, &order);
        bump_persistent(&env, &key);
        bump_instance(&env);

        let token_client = token::Client::new(&env, &order.token);
        token_client.transfer(
            &env.current_contract_address(),
            &order.payee_payout,
            &order.amount,
        );

        EscrowSettled {
            escrow_id,
            status: EscrowStatus::Released,
            recipient: order.payee_payout,
            amount: order.amount,
        }
        .publish(&env);

        Ok(())
    }

    /// Flag an escrow as disputed during its protection window to prevent automatic merchant claim.
    pub fn dispute_escrow(env: Env, buyer: Address, escrow_id: u64) -> Result<(), VaultError> {
        buyer.require_auth();
        let key = DataKey::Escrow(escrow_id);
        let mut order: EscrowOrder = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(VaultError::EscrowNotFound)?;

        if order.status != EscrowStatus::Locked {
            return Err(VaultError::EscrowNotLocked);
        }
        if order.buyer != buyer {
            return Err(VaultError::Unauthorized);
        }
        if env.ledger().timestamp() >= order.unlock_at {
            return Err(VaultError::EscrowExpired);
        }

        order.disputed = true;
        env.storage().persistent().set(&key, &order);
        bump_persistent(&env, &key);
        bump_instance(&env);

        EscrowDisputed {
            escrow_id,
            buyer,
            disputed_at: env.ledger().timestamp(),
        }
        .publish(&env);

        Ok(())
    }

    /// Refund an escrow back to the buyer (merchant voluntary refund anytime, or admin on a disputed escrow).
    pub fn refund_escrow(env: Env, caller: Address, escrow_id: u64) -> Result<(), VaultError> {
        caller.require_auth();
        let key = DataKey::Escrow(escrow_id);
        let mut order: EscrowOrder = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(VaultError::EscrowNotFound)?;

        if order.status != EscrowStatus::Locked {
            return Err(VaultError::EscrowNotLocked);
        }

        let admin = get_admin(&env)?;
        let allowed = caller == order.payee_payout || (order.disputed && caller == admin);
        if !allowed {
            return Err(VaultError::Unauthorized);
        }

        order.status = EscrowStatus::Refunded;
        env.storage().persistent().set(&key, &order);
        bump_persistent(&env, &key);
        bump_instance(&env);

        let token_client = token::Client::new(&env, &order.token);
        token_client.transfer(&env.current_contract_address(), &order.buyer, &order.amount);

        EscrowSettled {
            escrow_id,
            status: EscrowStatus::Refunded,
            recipient: order.buyer,
            amount: order.amount,
        }
        .publish(&env);

        Ok(())
    }

    /// Atomically split a payment across up to 20 recipients in one Stellar ledger transaction.
    pub fn split_pay(
        env: Env,
        payer: Address,
        token: Address,
        recipients: Vec<SplitRecipient>,
    ) -> Result<i128, VaultError> {
        let _ = get_registry(&env)?;
        payer.require_auth();
        let count = recipients.len();
        if count == 0 || count > MAX_SPLIT_RECIPIENTS {
            return Err(VaultError::InvalidRecipients);
        }

        let mut total: i128 = 0;
        for item in recipients.iter() {
            if item.amount <= 0 {
                return Err(VaultError::InvalidAmount);
            }
            total = total.checked_add(item.amount).ok_or(VaultError::Overflow)?;
        }

        let token_client = token::Client::new(&env, &token);
        for item in recipients.iter() {
            token_client.transfer(&payer, &item.destination, &item.amount);
        }

        bump_instance(&env);

        SplitPaid {
            payer,
            token,
            recipient_count: count,
            total_amount: total,
        }
        .publish(&env);

        Ok(total)
    }

    /// Authorize a capped recurring subscription payable from the subscriber's vault balance.
    pub fn create_subscription(
        env: Env,
        subscriber: Address,
        token: Address,
        payee_handle: Symbol,
        max_amount: i128,
        interval_secs: u64,
    ) -> Result<u64, VaultError> {
        subscriber.require_auth();
        if max_amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        if interval_secs < MIN_SUB_INTERVAL_SECS {
            return Err(VaultError::InvalidDuration);
        }

        let payee = resolve_active_payee(&env, &payee_handle)?;

        let prev_seq: u64 = env
            .storage()
            .instance()
            .get(&DataKey::SubSeq)
            .unwrap_or(0u64);
        let seq = prev_seq.checked_add(1).ok_or(VaultError::Overflow)?;
        env.storage().instance().set(&DataKey::SubSeq, &seq);

        let now = env.ledger().timestamp();
        let sub = Subscription {
            id: seq,
            subscriber,
            payee_handle,
            payee_payout: payee.payout_address,
            token,
            max_amount,
            interval_secs,
            next_charge_at: now,
            active: true,
        };

        let key = DataKey::Sub(seq);
        env.storage().persistent().set(&key, &sub);
        bump_persistent(&env, &key);
        bump_instance(&env);
        Ok(seq)
    }

    /// Charge a due recurring subscription (up to max_amount, once per interval) from subscriber's vault.
    pub fn charge_subscription(
        env: Env,
        caller: Address,
        sub_id: u64,
        amount: i128,
    ) -> Result<(), VaultError> {
        caller.require_auth();
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }

        let key = DataKey::Sub(sub_id);
        let mut sub: Subscription = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(VaultError::SubscriptionNotFound)?;

        if !sub.active {
            return Err(VaultError::SubscriptionInactive);
        }
        // Re-verify payee is not paused and authorize against the latest registered payout address.
        let payee = resolve_active_payee(&env, &sub.payee_handle)?;
        if caller != payee.payout_address {
            return Err(VaultError::Unauthorized);
        }
        if amount > sub.max_amount {
            return Err(VaultError::ExceedsSubscriptionCap);
        }

        let now = env.ledger().timestamp();
        if now < sub.next_charge_at {
            return Err(VaultError::SubscriptionNotDue);
        }

        let bal_key = DataKey::VaultBalance(sub.subscriber.clone(), sub.token.clone());
        let bal: i128 = env.storage().persistent().get(&bal_key).unwrap_or(0);
        if bal < amount {
            return Err(VaultError::InsufficientVaultBalance);
        }
        let next_bal = bal.checked_sub(amount).ok_or(VaultError::Overflow)?;
        let next_charge_at = now
            .checked_add(sub.interval_secs)
            .ok_or(VaultError::Overflow)?;

        sub.payee_payout = payee.payout_address.clone();
        sub.next_charge_at = next_charge_at;
        env.storage().persistent().set(&key, &sub);
        bump_persistent(&env, &key);

        env.storage().persistent().set(&bal_key, &next_bal);
        bump_persistent(&env, &bal_key);
        bump_instance(&env);

        let token_client = token::Client::new(&env, &sub.token);
        token_client.transfer(&env.current_contract_address(), &payee.payout_address, &amount);

        SubscriptionCharged {
            sub_id,
            subscriber: sub.subscriber,
            payee_handle: sub.payee_handle,
            amount,
            next_charge_at,
        }
        .publish(&env);

        Ok(())
    }

    /// Cancel an active recurring subscription immediately (subscriber-only).
    pub fn cancel_subscription(
        env: Env,
        subscriber: Address,
        sub_id: u64,
    ) -> Result<(), VaultError> {
        subscriber.require_auth();
        let key = DataKey::Sub(sub_id);
        let mut sub: Subscription = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(VaultError::SubscriptionNotFound)?;

        if sub.subscriber != subscriber {
            return Err(VaultError::Unauthorized);
        }
        sub.active = false;
        env.storage().persistent().set(&key, &sub);
        bump_persistent(&env, &key);
        bump_instance(&env);
        Ok(())
    }

    // ---- Read Views ----

    pub fn vault_balance(env: Env, owner: Address, token: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&DataKey::VaultBalance(owner, token))
            .unwrap_or(0)
    }

    pub fn get_spend_policy(
        env: Env,
        owner: Address,
        agent: Address,
        token: Address,
    ) -> Option<SpendPolicy> {
        env.storage()
            .persistent()
            .get(&DataKey::Policy(owner, agent, token))
    }

    pub fn get_escrow(env: Env, escrow_id: u64) -> Option<EscrowOrder> {
        env.storage().persistent().get(&DataKey::Escrow(escrow_id))
    }

    pub fn get_subscription(env: Env, sub_id: u64) -> Option<Subscription> {
        env.storage().persistent().get(&DataKey::Sub(sub_id))
    }

    pub fn registry(env: Env) -> Result<Address, VaultError> {
        get_registry(&env)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::{
        symbol_short,
        testutils::{Address as _, Ledger as _},
        token::{Client as TokenClient, StellarAssetClient},
    };
    use stelpay_payee_registry::{PayeeRegistry, PayeeRegistryClient as RealRegistryClient};

    struct Harness<'a> {
        env: Env,
        admin: Address,
        owner: Address,
        agent: Address,
        merchant: Address,
        merchant_payout: Address,
        token_id: Address,
        token: TokenClient<'a>,
        registry: RealRegistryClient<'a>,
        vault: SpendPolicyVaultClient<'a>,
    }

    fn setup() -> Harness<'static> {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().with_mut(|l| l.timestamp = 1_700_000_000);

        let admin = Address::generate(&env);
        let owner = Address::generate(&env);
        let agent = Address::generate(&env);
        let merchant = Address::generate(&env);
        let merchant_payout = Address::generate(&env);

        let issuer = Address::generate(&env);
        let sac = env.register_stellar_asset_contract_v2(issuer);
        let token_id = sac.address();
        let sac_admin = StellarAssetClient::new(&env, &token_id);
        let token = TokenClient::new(&env, &token_id);
        sac_admin.mint(&owner, &1_000_0000000); // 1,000 USDC (7 decimals on Stellar)

        let reg_id = env.register(PayeeRegistry, ());
        let registry = RealRegistryClient::new(&env, &reg_id);
        registry.init(&admin);

        let vault_id = env.register(SpendPolicyVault, ());
        let vault = SpendPolicyVaultClient::new(&env, &vault_id);
        vault.init(&admin, &reg_id);

        Harness {
            env,
            admin,
            owner,
            agent,
            merchant,
            merchant_payout,
            token_id,
            token,
            registry,
            vault,
        }
    }

    #[test]
    fn guardrailed_ai_payment_enforces_caps_and_verification() {
        let h = setup();
        let shop = symbol_short!("kola_shop");
        let unverified = symbol_short!("shady_fx");

        h.registry.register_handle(
            &h.merchant,
            &shop,
            &String::from_str(&h.env, "Kola Provisions"),
            &String::from_str(&h.env, "Grocery"),
            &h.merchant_payout,
        );
        h.registry.set_verified(&shop, &true);

        let rogue_payout = Address::generate(&h.env);
        h.registry.register_handle(
            &h.merchant,
            &unverified,
            &String::from_str(&h.env, "Unverified Vendor"),
            &String::from_str(&h.env, "Other"),
            &rogue_payout,
        );

        // Deposit 200 USDC into vault
        h.vault.deposit_vault(&h.owner, &h.token_id, &200_0000000);
        assert_eq!(h.vault.vault_balance(&h.owner, &h.token_id), 200_0000000);

        // Policy: max 25 USDC/tx, 40 USDC/day, verified payees only
        h.vault.set_spend_policy(
            &h.owner,
            &h.agent,
            &h.token_id,
            &25_0000000,
            &40_0000000,
            &true,
            &None,
            &0,
        );

        // 1. Valid 20 USDC payment succeeds & routes to PayeeRegistry payout address
        let paid_to = h.vault.execute_agent_payment(
            &h.owner,
            &h.agent,
            &h.token_id,
            &shop,
            &20_0000000,
            &String::from_str(&h.env, "Order #101"),
        );
        assert_eq!(paid_to, h.merchant_payout);
        assert_eq!(h.token.balance(&h.merchant_payout), 20_0000000);

        // 2. Exceeds single-tx cap (30 > 25) -> blocked
        let over_tx = h.vault.try_execute_agent_payment(
            &h.owner,
            &h.agent,
            &h.token_id,
            &shop,
            &30_0000000,
            &String::from_str(&h.env, "Rogue overspend"),
        );
        assert_eq!(over_tx, Err(Ok(VaultError::ExceedsPerTxCap)));

        // 3. Unverified payee -> blocked
        let bad_payee = h.vault.try_execute_agent_payment(
            &h.owner,
            &h.agent,
            &h.token_id,
            &unverified,
            &10_0000000,
            &String::from_str(&h.env, "Spoof attempt"),
        );
        assert_eq!(bad_payee, Err(Ok(VaultError::PayeeNotVerified)));

        // 4. Exceeds rolling 24h cap (20 + 25 = 45 > 40) -> blocked
        let over_daily = h.vault.try_execute_agent_payment(
            &h.owner,
            &h.agent,
            &h.token_id,
            &shop,
            &25_0000000,
            &String::from_str(&h.env, "Second big charge"),
        );
        assert_eq!(over_daily, Err(Ok(VaultError::ExceedsDailyCap)));

        // 5. Advance 24h -> daily window resets cleanly
        h.env.ledger().with_mut(|l| l.timestamp += 86_401);
        h.vault.execute_agent_payment(
            &h.owner,
            &h.agent,
            &h.token_id,
            &shop,
            &25_0000000,
            &String::from_str(&h.env, "Next day order"),
        );
        assert_eq!(h.token.balance(&h.merchant_payout), 45_0000000);

        // 6. Owner revokes card -> immediately blocked
        h.vault.revoke_spend_policy(&h.owner, &h.agent, &h.token_id);
        let after_revoke = h.vault.try_execute_agent_payment(
            &h.owner,
            &h.agent,
            &h.token_id,
            &shop,
            &5_0000000,
            &String::from_str(&h.env, "Post revoke"),
        );
        assert_eq!(after_revoke, Err(Ok(VaultError::PolicyInactive)));
    }

    #[test]
    fn pinned_handle_and_expiry_enforced() {
        let h = setup();
        let shop_a = symbol_short!("shop_a");
        let shop_b = symbol_short!("shop_b");

        h.registry.register_handle(
            &h.merchant,
            &shop_a,
            &String::from_str(&h.env, "Shop Alpha"),
            &String::from_str(&h.env, "Retail"),
            &h.merchant_payout,
        );
        h.registry.register_handle(
            &h.merchant,
            &shop_b,
            &String::from_str(&h.env, "Shop Beta"),
            &String::from_str(&h.env, "Retail"),
            &h.merchant_payout,
        );

        h.vault.deposit_vault(&h.owner, &h.token_id, &50_0000000);
        let exp = h.env.ledger().timestamp() + 3600;
        h.vault.set_spend_policy(
            &h.owner,
            &h.agent,
            &h.token_id,
            &20_0000000,
            &20_0000000,
            &false,
            &Some(shop_a.clone()),
            &exp,
        );

        // Wrong shop rejected
        let wrong_shop = h.vault.try_execute_agent_payment(
            &h.owner,
            &h.agent,
            &h.token_id,
            &shop_b,
            &10_0000000,
            &String::from_str(&h.env, "Redirect"),
        );
        assert_eq!(wrong_shop, Err(Ok(VaultError::PayeeNotAllowed)));

        // Expired card rejected
        h.env.ledger().with_mut(|l| l.timestamp = exp + 1);
        let expired = h.vault.try_execute_agent_payment(
            &h.owner,
            &h.agent,
            &h.token_id,
            &shop_a,
            &10_0000000,
            &String::from_str(&h.env, "Too late"),
        );
        assert_eq!(expired, Err(Ok(VaultError::PolicyExpired)));
    }

    #[test]
    fn escrow_buyer_release_merchant_claim_and_dispute_refund() {
        let h = setup();
        let shop = symbol_short!("abuja_mkt");
        h.registry.register_handle(
            &h.merchant,
            &shop,
            &String::from_str(&h.env, "Abuja Market"),
            &String::from_str(&h.env, "Commerce"),
            &h.merchant_payout,
        );

        // Flow A: Buyer releases early
        let e1 = h
            .vault
            .create_escrow(&h.owner, &h.token_id, &shop, &30_0000000, &3600);
        // Merchant cannot claim before 60-min window
        assert_eq!(
            h.vault.try_release_escrow(&h.merchant_payout, &e1),
            Err(Ok(VaultError::EscrowStillProtected))
        );
        // Buyer confirms delivery early
        h.vault.release_escrow(&h.owner, &e1);
        assert_eq!(h.token.balance(&h.merchant_payout), 30_0000000);

        // Flow B: Buyer disputes -> merchant blocked -> admin refunds buyer
        let e2 = h
            .vault
            .create_escrow(&h.owner, &h.token_id, &shop, &15_0000000, &3600);
        let bal_before = h.token.balance(&h.owner);
        h.vault.dispute_escrow(&h.owner, &e2);
        h.env.ledger().with_mut(|l| l.timestamp += 4000);
        assert_eq!(
            h.vault.try_release_escrow(&h.merchant_payout, &e2),
            Err(Ok(VaultError::EscrowDisputed))
        );
        h.vault.refund_escrow(&h.admin, &e2);
        assert_eq!(h.token.balance(&h.owner), bal_before + 15_0000000);
    }

    #[test]
    fn atomic_split_pay_and_capped_recurring_subscription() {
        let h = setup();
        let r1 = Address::generate(&h.env);
        let r2 = Address::generate(&h.env);
        let mut splits = Vec::new(&h.env);
        splits.push_back(SplitRecipient {
            destination: r1.clone(),
            amount: 12_5000000,
        });
        splits.push_back(SplitRecipient {
            destination: r2.clone(),
            amount: 7_5000000,
        });

        let total = h.vault.split_pay(&h.owner, &h.token_id, &splits);
        assert_eq!(total, 20_0000000);
        assert_eq!(h.token.balance(&r1), 12_5000000);
        assert_eq!(h.token.balance(&r2), 7_5000000);

        // Capped recurring subscription
        let isp = symbol_short!("fiber_ng");
        h.registry.register_handle(
            &h.merchant,
            &isp,
            &String::from_str(&h.env, "Fiber NG"),
            &String::from_str(&h.env, "Utilities"),
            &h.merchant_payout,
        );
        h.vault.deposit_vault(&h.owner, &h.token_id, &50_0000000);
        let sub_id = h.vault.create_subscription(
            &h.owner,
            &h.token_id,
            &isp,
            &15_0000000,
            &2_419_200, // 28 days
        );

        // Over-cap charge rejected
        assert_eq!(
            h.vault
                .try_charge_subscription(&h.merchant_payout, &sub_id, &20_0000000),
            Err(Ok(VaultError::ExceedsSubscriptionCap))
        );

        // First cycle succeeds
        h.vault
            .charge_subscription(&h.merchant_payout, &sub_id, &15_0000000);
        assert_eq!(h.token.balance(&h.merchant_payout), 15_0000000);

        // Charging again before 28 days rejected
        assert_eq!(
            h.vault
                .try_charge_subscription(&h.merchant_payout, &sub_id, &15_0000000),
            Err(Ok(VaultError::SubscriptionNotDue))
        );

        // Subscriber cancels -> future charge blocked
        h.vault.cancel_subscription(&h.owner, &sub_id);
        h.env.ledger().with_mut(|l| l.timestamp += 2_500_000);
        assert_eq!(
            h.vault
                .try_charge_subscription(&h.merchant_payout, &sub_id, &15_0000000),
            Err(Ok(VaultError::SubscriptionInactive))
        );
    }

    #[test]
    fn withdraw_vault_respects_balance() {
        let h = setup();
        h.vault.deposit_vault(&h.owner, &h.token_id, &40_0000000);
        let rem = h.vault.withdraw_vault(&h.owner, &h.token_id, &15_0000000);
        assert_eq!(rem, 25_0000000);
        assert_eq!(
            h.vault.try_withdraw_vault(&h.owner, &h.token_id, &30_0000000),
            Err(Ok(VaultError::InsufficientVaultBalance))
        );
    }

    #[test]
    fn admin_can_release_disputed_escrow_and_rotated_subscription_still_charges() {
        let h = setup();
        let shop = symbol_short!("kaduna_hq");
        h.registry.register_handle(
            &h.merchant,
            &shop,
            &String::from_str(&h.env, "Kaduna HQ"),
            &String::from_str(&h.env, "Services"),
            &h.merchant_payout,
        );

        // Symmetrical dispute arbitration: admin releases disputed escrow to merchant
        let eid = h
            .vault
            .create_escrow(&h.owner, &h.token_id, &shop, &20_0000000, &3600);
        // Non-disputed escrow cannot be released by admin
        assert_eq!(
            h.vault.try_release_escrow(&h.admin, &eid),
            Err(Ok(VaultError::Unauthorized))
        );
        h.vault.dispute_escrow(&h.owner, &eid);
        h.vault.release_escrow(&h.admin, &eid);
        assert_eq!(h.token.balance(&h.merchant_payout), 20_0000000);

        // Payout rotation does not brick recurring subscriptions
        h.vault.deposit_vault(&h.owner, &h.token_id, &40_0000000);
        let sub_id = h.vault.create_subscription(
            &h.owner,
            &h.token_id,
            &shop,
            &10_0000000,
            &86_400,
        );
        let new_payout = Address::generate(&h.env);
        h.registry.update_payout(&h.merchant, &shop, &new_payout);

        // Old payout address is rejected; new payout address succeeds seamlessly
        assert_eq!(
            h.vault
                .try_charge_subscription(&h.merchant_payout, &sub_id, &10_0000000),
            Err(Ok(VaultError::Unauthorized))
        );
        h.vault
            .charge_subscription(&new_payout, &sub_id, &10_0000000);
        assert_eq!(h.token.balance(&new_payout), 10_0000000);
    }
}
