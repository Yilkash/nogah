# StelPay Architecture

## System Overview

StelPay is organized as a modular three-layer monorepo designed natively for Stellar Protocol 30:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│  Clients & Integrations                                                 │
│  • Next.js 15 App (/app, /ai, /shops, /pay/[id], /proof)                │
│  • 2-Line Embed Widget (public/checkout.js)                             │
│  • TypeScript SDK (@stelpay/sdk)                                        │
│  • External Wallets (Freighter, Lobstr via SEP-2 & SEP-7)               │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────────┐
│  Deterministic Next.js API Layer (web/src/app/api/)                     │
│  • /api/federation          → SEP-2 name/id resolver                    │
│  • /api/stellar/account     → Horizon balances, tx history, Friendbot   │
│  • /api/stellar/path-quote  → Horizon DEX strict-receive XLM→USDC quote │
│  • /api/stellar/sponsor     → Native Stellar FeeBumpTransaction wrapper │
│  • /api/stellar/simulate-attack → Live Soroban RPC guardrail simulation │
│  • /api/stellar/proof       → Dual-network RPC ledger & contract health │
│  • /api/ai/parse            → Untrusted prompt parser & anti-scam check │
│  • /api/switch/*            → 10-country African bank/MoMo ↔ stellar:usdc│
└───────────────────────────────┬─────────────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────────┐
│  Stellar Ledger & Soroban VM (Protocol 30)                              │
│  • Native Circle USDC SAC & XLM SAC                                     │
│  • Horizon Classic DEX + Native Fee-Bump Transactions                   │
│  • PayeeRegistry (Soroban Rust)  ◄── cross-contract verification ───┐   │
│  • SpendPolicyVault (Soroban Rust) ─────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────┘
```

## Security & Trust Boundary

1. **Non-Custodial Client Signing:** Freighter or client-side browser wallets hold signing keys strictly in the browser. The server never stores user secret keys.
2. **Untrusted AI Input:** Natural-language input is parsed into structured intent proposals and screened for prompt-injection and urgency-redirect patterns before ever rendering a confirmation card.
3. **On-Chain Enforcement (`SpendPolicyVault`):** Even if an AI agent key is compromised, `execute_agent_payment` enforces:
   - Active, non-expired policy owned by `owner` for `agent` and `token`.
   - `amount <= max_per_tx` (`VaultError::ExceedsPerTxCap = 11`).
   - Rolling 24-hour `window_spent + amount <= daily_cap` (`VaultError::ExceedsDailyCap = 12`).
   - Optional pinned merchant handle (`VaultError::PayeeNotAllowed = 16`).
   - Live cross-contract `PayeeRegistry::resolve_handle` check rejecting paused (`#14`) or unverified (`#15`) payees and resolving the canonical on-chain `payout_address`.
4. **Escrow State Machine:** `create_escrow` locks buyer tokens in `SpendPolicyVault` until either the buyer calls `release_escrow`, the protection window expires (if undisputed), or a disputed order is resolved via `refund_escrow`.
5. **Fee-Bump Sponsorship Guard:** `/api/stellar/sponsor` validates that the incoming XDR is an inner `Transaction` containing 1–5 operations and caps the sponsored outer fee at `0.1 XLM` (`1,000,000` stroops).

## Soroban Storage & TTL Lifecycle

Both contracts explicitly extend instance (`bump_instance`) and persistent (`bump_persistent`) storage TTLs on state mutations so user vaults, spend policies, active escrows, and registered payee handles remain durable across Stellar ledger archival windows.
