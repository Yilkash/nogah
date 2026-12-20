# StelPay Drips Wave — Open-Source Contributor Roadmap

Curated, modular issues across `contracts/`, `sdk/`, and `web/` structured for Stellar Drips Wave contributors. Each task is self-contained, testable, and maps cleanly to a PR.

---

## Tier 1 — Trivial / Good First Issues (100 pts)

1. **`feat(sdk): add Stellar account & contract ID validation helpers`**
   - Export `isValidStellarPublicKey` and `isValidContractId` from `sdk/src/networks.ts` with full unit tests in `sdk/src/sdk.test.ts`.
2. **`feat(web): add CSV export for Horizon transaction history on /app`**
   - Let users export recent Horizon ledger transactions from the Activity tab as a clean RFC-4180 CSV file.
3. **`feat(web): add copy-to-clipboard buttons for contract IDs & WASM hashes on /proof`**
   - Add accessible copy triggers with transient "Copied" confirmation on `/proof`.
4. **`feat(sdk): add SEP-7 URI parser (`parseSep7Uri`)`**
   - Parse incoming `web+stellar:pay?...` links into typed destination, amount, asset, issuer, and memo fields with unit tests.
5. **`docs: add Freighter Mainnet & Testnet onboarding screenshots guide`**
   - Document step-by-step USDC trustline activation and SEP-2 tag setup for first-time Stellar merchants.
6. **`feat(web): add printable receipt QR verification link on /pay/[id]`**
   - Embed a QR code linking directly to the Stellar.Expert transaction receipt in the printable checkout summary.

---

## Tier 2 — Medium Scope (150 pts)

7. **`feat(contracts): add batch merchant verification in PayeeRegistry`**
   - Add `batch_set_verified(admin, handles: Vec<Symbol>, verified: bool)` with admin auth, TTL bumps, and event emission per handle.
8. **`feat(contracts): emit structured dispute events in SpendPolicyVault::dispute_escrow`**
   - Add a `#[contractevent] EscrowDisputed` event carrying `escrow_id`, `buyer`, and `timestamp` plus Rust test coverage.
9. **`feat(contracts): add partial vault withdrawal & emergency pause toggle`**
   - Add an owner-controlled emergency circuit breaker (`pause_all_policies`) to halt all delegated AI agents in one ledger call.
10. **`feat(web): wire Freighter Soroban contract invocation for SpendPolicyVault::set_spend_policy`**
    - Allow connected users on `/app` to create, update, and revoke live Soroban AI spending cards directly via Freighter signing.
11. **`feat(web): build interactive 60-minute Escrow management drawer on /app`**
    - List active buyer/merchant escrows from `SpendPolicyVault::get_escrow` with Release, Dispute, and Refund triggers.
12. **`feat(web): build interactive multi-recipient Atomic Split-Pay UI on /app`**
    - Allow users to split a single XLM/USDC payment across up to 20 `@handles` with percentage presets and live `split_pay` submission.
13. **`feat(sdk): publish Soroban typed client wrapper for PayeeRegistry & SpendPolicyVault`**
    - Generate and export ergonomic TypeScript builders for `resolve_handle`, `set_spend_policy`, `create_escrow`, and `split_pay`.
14. **`feat(web): add live Switch webhook persistence & automatic order settlement`**
    - Verify `x-switch-signature` HMAC payloads in `/api/switch/webhook` and transition matching deposits/orders to `settled`.

---

## Tier 3 — High Complexity (200 pts)

15. **`feat(contracts): add multi-sig guardian recovery for SpendPolicyVault admin & disputes`**
    - Implement an `M-of-N` guardian threshold for resolving disputed escrows without single-admin trust.
16. **`feat(contracts): support Stellar SEP-41 multi-asset spending baskets in SpendPolicyVault`**
    - Allow one AI spending card policy to enforce a unified USD-equivalent daily cap across USDC and EURC.
17. **`feat(web): integrate Passkey (WebAuthn / Soroban secp256r1) smart wallet onboarding`**
    - Leverage Stellar Protocol 22+ `secp256r1` host functions so users sign Stellar transactions using Face ID / Touch ID without extensions.
18. **`feat(web): integrate Soroswap / Aquarius multi-hop path quoting alongside Horizon DEX`**
    - Compare classic Horizon DEX path quotes with Soroban AMM pools and route checkout Auto-FX through the best net rate.
19. **`feat(web): migrate JSON file store (`store.ts`) to PostgreSQL / Prisma with migrations`**
    - Replace `data/stelpay-db.json` with a relational schema for merchants, handles, orders, and Switch webhook idempotency keys.
20. **`feat(sdk): build React & Vue drop-in `<StelPayButton />` component packages`**
    - Wrap `/checkout.js` and `@stelpay/sdk` into tree-shakeable React/Vue components with TypeScript event callbacks (`onSettled`, `onEscrowed`).
