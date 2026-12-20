# Contributing to StelPay

We welcome open-source contributors across Rust/Soroban smart contracts, the TypeScript SDK, and the Next.js web application.

## Prerequisites

- **Rust + Soroban:** `rustc >= 1.84`, `wasm32v1-none` target (`rustup target add wasm32v1-none`), and `stellar-cli >= 27.0`
- **Node.js & pnpm:** Node `>= 22`, `pnpm >= 10`

## Local Verification Checklist

Before opening a pull request, verify all three workspaces pass cleanly:

```bash
# 1. Soroban Rust smart contracts
cd contracts && cargo test

# 2. TypeScript SDK
cd ../sdk && pnpm install && pnpm test

# 3. Web app typecheck & production build
cd ../web && pnpm install && pnpm run typecheck && pnpm run build
```

## Commit Convention

StelPay follows **Conventional Commits**:

- `feat(contracts): add batch payee verification`
- `feat(sdk): support SEP-10 web auth challenge builder`
- `feat(web): add escrow dispute button on receipts`
- `fix(web): guard path-payment slippage bounds`
- `docs: update Mainnet contract IDs in README`
- `chore(ci): cache Rust target directory`

## Security Rules for PRs

1. Never commit `.env`, secret keys (`S…`), API keys, or Mainnet deployer credentials.
2. Any change to `SpendPolicyVault` must include unit tests covering authorization (`require_auth`), arithmetic overflow bounds, and failure paths (`should_panic` / `try_*` `VaultError` assertions).
3. Keep the AI boundary strict: LLM/parser code may only propose structured intents; deterministic validation and Soroban contracts enforce limits and execute funds movement.
