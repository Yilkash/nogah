# Nogah Architecture

## System Overview

Nogah is organized as a modular three-layer monorepo designed natively for Stellar Protocol 30:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│  Clients & Integrations                                                 │
│  • Next.js 15 App (/app, /ai, /shops, /pay/[id], /proof)                │
│  • 2-Line Embed Widget (public/checkout.js)                             │
│  • TypeScript SDK (@nogah/sdk)                                        │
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
│  • /api/switch/*            → Switch + 1Click African bank/MoMo ↔ Stellar │
│  • /api/x402/*              → x402 v2 PR #3370 cross-chain agent payouts  │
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

1. **Non-Custodial Client Signing:** Freighter manages real Stellar Mainnet keys. The ephemeral browser demo wallet is stored strictly in `sessionStorage` inside a private ref closure (never React context or `localStorage`) and is restricted to Stellar Testnet.
2. **Untrusted AI Input:** Natural-language input is stripped of `@handles` before numeric parsing and screened for prompt-injection and urgency-redirect patterns before ever rendering a confirmation card.
3. **On-Chain Enforcement (`SpendPolicyVault`):** Even if an AI agent key is compromised, `execute_agent_payment` enforces:
   - Active, non-expired policy owned by `owner` for `agent` and `token`.
   - `amount <= max_per_tx` (`VaultError::ExceedsPerTxCap = 11`).
   - 24-hour fixed-window spending budget (`window_spent + amount <= daily_cap`, `VaultError::ExceedsDailyCap = 12`).
   - Optional pinned merchant handle (`VaultError::PayeeNotAllowed = 16`).
   - Live cross-contract `PayeeRegistry::resolve_handle` check rejecting paused (`#14`) or unverified (`#15`) payees and resolving the canonical on-chain `payout_address`. Rotating a verified payout address resets `verified = false` until re-verified by admin, and non-owner payout addresses must `require_auth()`.
4. **Escrow & Subscription State Machines:** `create_escrow` locks buyer tokens in `SpendPolicyVault` with symmetrical dispute resolution (buyer can release anytime; merchant after `unlock_at` if undisputed; admin can either `refund_escrow` or `release_escrow` on disputed orders). `charge_subscription` dynamically authorizes against the latest `PayeeRegistry` payout address so payout rotation never bricks active subscriptions.
5. **Fee-Bump Sponsorship Guard:** `/api/stellar/sponsor` validates that incoming XDR is an inner `Transaction` containing 1–5 allowlisted operations (`payment` for XLM/Circle USDC, `pathPaymentStrictReceive` for Circle USDC, or `changeTrust` for Circle USDC), enforces per-IP and per-account rate limits, and caps the per-operation `baseFee` so total sponsored fees remain bounded (`<= 0.006 XLM`).
6. **Cross-Chain `x402` Replay & Quote Protection:** `/api/x402/pay` enforces pilot caps (`₦2,000–₦50,000`), live Switch NUBAN payee verification, per-IP quote rate limiting, RFC 8785 JCS canonical `operationToken` verification (`timingSafeEqual` + `expiry` bound), destination-term matching against 1Click's recorded `quoteRequest`, and atomic consumption-key claims (`<network>:<payTo>[:<depositMemo>]`) via serialized store mutations (`duplicate_settlement`).

## Soroban Storage & TTL Lifecycle

Both contracts explicitly extend instance (`bump_instance`) and persistent (`bump_persistent`) storage TTLs on state mutations so user vaults, spend policies, active escrows, and registered payee handles remain durable across Stellar ledger archival windows.
