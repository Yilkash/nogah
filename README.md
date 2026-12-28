# Nogah

**Zero-XLM African bank rails, 1-hop any-chain deposits, and guardrailed AI payments on Stellar Mainnet.**

Nogah lets people, businesses, and AI agents move between African bank/Mobile Money rails, 8 major crypto networks, and **native Circle USDC on Stellar Mainnet** — with zero manual bridging and `0.0000 XLM` required. New users sign in with Email or Google and receive a non-custodial Stellar Mainnet wallet whose reserve and Circle USDC trustline are sponsored natively via **CAP-33**, with gasless outbound withdrawals via **CAP-15 Fee-Bump**.

| | |
| --- | --- |
| Live App (Mainnet) | https://nogah.xyz |
| Demo Storefront & Checkout | https://nogah.xyz/pay/kola-provisions |
| Ask Nogah AI Assistant | https://nogah.xyz/ai |
| On-Chain Proof Ledger | https://nogah.xyz/proof |
| SEP-1 Federation Config | https://nogah.xyz/.well-known/stellar.toml |
| x402 Discovery Endpoint | https://nogah.xyz/api/x402/supported |
| Built for | **Stellar Hacks: Full Orbit** (Dec 14–29, 2026) |

> **Core Security Rule:** *The AI understands and proposes; Soroban smart contracts and deterministic code verify payees and move the money.*

---

## The problem

Stellar already has ~5-second finality, native Circle USDC, built-in DEX path-payments, SEP-2 human-readable federation, SEP-7 QR URIs, CAP-33 reserve sponsorship, and CAP-15 gasless fee-bumps. Yet everyday users and small businesses across Africa still hit four practical walls:

1. **The XLM reserve & gas wall:** New users who receive USDC cannot even activate a Stellar wallet or withdraw without first buying XLM on an exchange.
2. **Multi-chain & fiat friction:** People hold USDC/USDT on Base, Arbitrum, BNB Chain, TRON, Polygon, Solana, or Optimism — or Naira, Cedis, Shillings, and Francs in local banks and Mobile Money — and getting onto Stellar Mainnet usually means manual bridges or risky P2P traders.
3. **Irreversible address mistakes:** Raw 56-character `G…` keys offer zero recipient verification before funds leave the wallet.
4. **Unsafe AI payments & heavy merchant setup:** Giving unrestricted wallet keys to an LLM turns a prompt-injected invoice into a wallet drain, while everyday shops need a visual storefront, product photos, and a counter QR Till — not a custom blockchain backend.

---

## What it does

| Who | What they can do |
| --- | --- |
| **A person** | Sign in with Email or Google (or connect Freighter) and get a non-custodial Stellar Mainnet wallet with **`0.0000 XLM`** needed. **Deposit** via Nigerian bank transfer (from **$1**), Mobile Money in Ghana / Tanzania / Rwanda, or **1-hop crypto from 8 live rails** (Base, Arbitrum, BNB Chain, TRON, Polygon, Solana, Optimism) straight into Stellar Circle USDC. **Send** to `@tag*nogah.xyz`, email, or `G…` with on-chain Confirmation of Payee. **Withdraw** Circle USDC straight to **367 Nigerian banks** with live NUBAN name verification and zero XLM gas. |
| **A business** | Create a visual storefront at `/shops` with product photo uploads, printable **SEP-7 Counter QR Tills**, and a 2-line `/checkout.js` embed. Customers open `/pay/[slug]` and pay with **Bank & MoMo**, **Stellar Wallet**, or **Any Chain** (exact-output 1-hop crypto settlement) — zero signup required. |
| **An AI agent** | Chat in plain English at `/ai` (*"What's today's live rate?"*, *"Deposit ₦16,000"*, *"Withdraw to a Nigerian bank"*, or attach an invoice photo/PDF with hidden-text prompt-injection defense), guarded by Soroban spend policies. External agents can also pay Nigerian bank accounts via **HTTP 402 (`x402` v2)** at `/api/x402/pay` with no account required. |

---

## What Stellar does

| Stellar primitive | Where Nogah uses it | Code |
| --- | --- | --- |
| **CAP-33 Sponsored Reserves** | Activates new Stellar Mainnet accounts with `startingBalance: "0"` and adds the Circle USDC trustline atomically so users hold `0.0000 XLM` and Nogah can never touch user funds | `web/src/app/api/stellar/activate/route.ts` |
| **CAP-15 Fee-Bump Transactions** | Sponsors gas on outbound Circle USDC / XLM withdrawals and payments with strict operation allowlisting, fee caps, and per-IP rate limits | `web/src/app/api/stellar/sponsor/route.ts` |
| **Soroban `PayeeRegistry` (Rust / SDK 27)** | Live on **Stellar Mainnet & Testnet** — stores verified `@handle` payees on-chain for Confirmation of Payee before money moves | `contracts/payee-registry/src/lib.rs` |
| **Soroban `SpendPolicyVault` (Rust / SDK 27)** | Live on **Stellar Testnet** (11/11 Rust unit tests) — enforces per-tx caps (`Error #11`), rolling 24h caps (`Error #12`), cross-contract payee verification (`Error #15`), 60-min escrow, and atomic split-pay | `contracts/spend-policy-vault/src/lib.rs` |
| **SEP-1 & SEP-2 Federation** | Serves `/.well-known/stellar.toml` and `/api/federation` to resolve `@handle*nogah.xyz` into verified `G…` addresses | `web/src/app/api/federation/route.ts` |
| **1-Hop Any-Chain → Stellar USDC** | Routes USDC/USDT from Base, Arbitrum, BNB Chain, TRON, Polygon, Solana, and Optimism directly into Stellar Mainnet Circle USDC via 1Click intents (with Horizon trustline verification & 30-min live countdown) | `web/src/app/api/stellar/multichain-deposit/route.ts`, `web/src/lib/multichain-rails.ts` |
| **Cross-Chain `x402` v2** | Implements `HTTP 402` agent payouts (`exact` + `near-intents` `upfront`) with RFC 8785 JCS replay protection | `web/src/app/api/x402/pay/route.ts` |

---

## See it working (2-minute judge verification)

### 1. Verify live Stellar endpoints right from your terminal (no login needed)

```bash
# 1. Check SEP-2 Federation resolution
curl -s "https://nogah.xyz/api/federation?q=kola_shop*nogah.xyz&type=name"

# 2. Check CAP-33 Mainnet zero-XLM sponsorship status
curl -s "https://nogah.xyz/api/stellar/activate?network=mainnet"

# 3. Check live x402 agent discovery
curl -s "https://nogah.xyz/api/x402/supported"

# 4. Check live Switch NGN <-> Stellar USDC exchange rate
curl -s "https://nogah.xyz/api/switch/quote?direction=onramp&country=NG&asset=USDC&amount=16000"
```

### 2. Try the hosted Mainnet app at [https://nogah.xyz](https://nogah.xyz)

| Do this | See this |
| --- | --- |
| Open `/app` and sign in with Email or Google | Non-custodial Stellar Mainnet wallet provisioned automatically (`0.0000 XLM` required, CAP-33 sponsored Circle USDC trustline, disposable temp-mail domains blocked). |
| Go to **Deposit → Crypto (Any Chain)**, pick **Base · USDC**, enter `$2`, click **Get Base (USDC) deposit address** | Live 1-hop deposit address + scannable QR code + exact Stellar Mainnet USDC quote (`≈ 1.99 USDC`) + live ticking 30-minute countdown. |
| Go to **Deposit → Bank & Mobile Money** | Live Switch rates across Nigeria (Bank), Ghana (MTN MoMo), Tanzania (Airtel Money), and Rwanda (MTN MoMo). |
| Open `/pay/kola-provisions`, add items, click **Checkout with Nogah** | Clean guest checkout supporting **Bank & MoMo**, **Stellar Wallet**, and **Any Chain** with zero signup. |
| Open `/ai` (**Ask Nogah**) | Ask *"What's today's live rate?"*, *"Deposit ₦16,000"*, or attach an invoice photo/PDF. |
| Open `/proof` | Every verified Stellar Mainnet & Testnet contract ID and transaction hash linked directly to Stellar.Expert. |

---

## Verified On-Chain Proofs

### Stellar Mainnet (`Public Global Stellar Network ; September 2015` — LIVE)

- **Mainnet `PayeeRegistry` Contract** (`8,992 B` WASM): [`CAGWGTZZ6O4JOFUVQ5C6SYHAAEBIQWHE3T4SUFFUFOYBN4RHCOWANZQK`](https://stellar.expert/explorer/public/contract/CAGWGTZZ6O4JOFUVQ5C6SYHAAEBIQWHE3T4SUFFUFOYBN4RHCOWANZQK)
- **Mainnet Circle USDC SAC:** [`CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75`](https://stellar.expert/explorer/public/contract/CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75)
- **Mainnet Sponsor Account:** [`GCOUUDANYMEJXLAFHWZ4EREBQPBDB3O6SHZDJOA5FMGMWOCLYXSDBB6V`](https://stellar.expert/explorer/public/account/GCOUUDANYMEJXLAFHWZ4EREBQPBDB3O6SHZDJOA5FMGMWOCLYXSDBB6V)

| Mainnet Operation | Protocol / Contract | Stellar.Expert Mainnet Link |
| --- | --- | --- |
| Upload `PayeeRegistry` WASM (`8,992 B`) | Soroban Mainnet | [`e596f4ad…6d47`](https://stellar.expert/explorer/public/tx/e596f4ad54e8ecf583a3d81e7eb15c004b5e690fd54ae9cc37171f1392b16d47) |
| Deploy `PayeeRegistry` (`CAGW…NZQK`) | `PayeeRegistry` | [`27ca68c9…937`](https://stellar.expert/explorer/public/tx/27ca68c9890a153a7014990943aaaed7a153b5a13c2b6afeb97586a0f9c4f937) |
| Initialize `PayeeRegistry` Admin | `PayeeRegistry` | [`a984d65a…344`](https://stellar.expert/explorer/public/tx/a984d65a80722f193767200703f0341875e34738396657faef3cc9321385c344) |
| CAP-33 Zero-XLM Wallet + Circle USDC Trustline | Stellar CAP-33 | [`7717b720…44b`](https://stellar.expert/explorer/public/tx/7717b720e9acc7ea18e2be414391d6c7a9b0da70e4687b29821768beea49d44b) |
| CAP-15 Gasless `1.0431442 USDC` → `₦1,514` Opay Payout | Stellar CAP-15 | [`5a1d6f5e…ee4`](https://stellar.expert/explorer/public/tx/5a1d6f5e03bb0077748cba5e898a0cd38b2109e267bbd94e76c67a74425b8ee4) |

### Stellar Testnet (`Test SDF Network ; September 2015`, Protocol 30 — LIVE)

- **`PayeeRegistry`** (`8,842 B`): [`CB36TAAHRX6E32LWSXY2H54F5JTVEPDBM3KIIK7Z5N4NLKZMRLQ3SQ37`](https://stellar.expert/explorer/testnet/contract/CB36TAAHRX6E32LWSXY2H54F5JTVEPDBM3KIIK7Z5N4NLKZMRLQ3SQ37)
- **`SpendPolicyVault`** (`23,014 B`): [`CDFE4P6TZ6UZDOOB5LM5FZQVFK6MREBVNQEAD4ZAQQDO64S2AD76XQWZ`](https://stellar.expert/explorer/testnet/contract/CDFE4P6TZ6UZDOOB5LM5FZQVFK6MREBVNQEAD4ZAQQDO64S2AD76XQWZ)

| Testnet Operation | Contract | Stellar.Expert Testnet Link |
| --- | --- | --- |
| Deploy `PayeeRegistry` & `SpendPolicyVault` | Soroban Testnet | [`a0a8c8ab…3faa`](https://stellar.expert/explorer/testnet/tx/a0a8c8ab51d407a18df5d26d2b6e63c892085e1e3ccd789aefb0d28d3faa0c2b) · [`af346590…f86e`](https://stellar.expert/explorer/testnet/tx/af3465903de7594060f8e573bcfdf4ec7441502ed00e321d8a653bb9f86ebefa) |
| Register `@kola_shop`, `@mama_put`, `@shady_fx` | `PayeeRegistry` | [`5e52c308…da54`](https://stellar.expert/explorer/testnet/tx/5e52c308854b81f8e8bb06215d10e4aa3016ccc9f6658416b8409ee3da54df7d) · [`8bb1c90b…ba2c`](https://stellar.expert/explorer/testnet/tx/8bb1c90b4ce020f323d425e19c7ffeb3bb762f6ef21b7aea709adea9ba2ce7f3) |
| Deposit 100 XLM + Set AI Spend Policy (25/tx, 50/day) | `SpendPolicyVault` | [`2e01b6c4…0bf5`](https://stellar.expert/explorer/testnet/tx/2e01b6c47f712f15ede0c430c529c9a31f983cacf32aab808a9bc8b770bf5546) · [`0776bb44…0335`](https://stellar.expert/explorer/testnet/tx/0776bb44fd01f78cb945a4fd2ea1d87bca2429aa6f84edef194fb509f0335101) |
| Guardrailed AI Pay (10 XLM → `@kola_shop`) | `SpendPolicyVault` | [`efbf5f0b…5940`](https://stellar.expert/explorer/testnet/tx/efbf5f0b3947cfa9496947d968028cc8b9b43ba7f47dbf1924315815a594013b) |
| 60-Min Escrow Lock & Release (15 XLM → `@mama_put`) | `SpendPolicyVault` | [`3ad404fd…1a22`](https://stellar.expert/explorer/testnet/tx/3ad404fd9b5f69bf8281032fc369ac28ac161e03ba417ed225349773f51a2227) · [`d2a50aff…500d`](https://stellar.expert/explorer/testnet/tx/d2a50aff1384a630b4c7950b4086ec6a0b48d026335cd72b62f32f56500dbc93) |
| Atomic Split-Pay (6 XLM → 2 recipients) | `SpendPolicyVault` | [`d2bd1ae0…22ce`](https://stellar.expert/explorer/testnet/tx/d2bd1ae0e839fcee911923bb2fd59b676f1e2f08d99456fa26a94a5122ce5169) |

---

## What is real, and what is not yet

In the spirit of full transparency for judges:

- **Live on Stellar Mainnet (`https://nogah.xyz`):**
  - Non-custodial Privy Ed25519 Stellar wallets + Freighter support, CAP-33 zero-XLM account + Circle USDC trustline sponsorship, and CAP-15 gasless fee-bump withdrawals.
  - Real Naira bank deposits (from `$1`), live Mobile Money quotes/rails in Ghana, Tanzania, and Rwanda, and instant payouts to **367 Nigerian banks** with live NUBAN verification.
  - Real **1-hop Any-Chain crypto deposit & checkout quotes** (Base, Arbitrum, BNB Chain, TRON, Polygon, Solana, Optimism → Stellar Mainnet Circle USDC) via 1Click intents with live Horizon trustline checks and on-chain status polling.
  - Mainnet `PayeeRegistry` Soroban contract (`CAGW…NZQK`), SEP-2 federation (`@handle*nogah.xyz`), editorial storefronts with product photo uploads, and disposable-email / sponsor-wallet abuse guards.
- **Live on Stellar Testnet (not yet deployed to Mainnet):**
  - `SpendPolicyVault` (`CDFE…XQWZ` — AI per-tx/daily spend caps, 60-min buyer escrow, atomic split-pay) is compiled, tested (11/11 Rust unit tests), and verified live on Stellar Testnet; ready for guarded Mainnet deployment via `CONFIRM_MAINNET=YES ./scripts/deploy-mainnet.sh`.
- **Operational notes:**
  - TRON USDT via 1Click currently has a provider-enforced `$100` temporary minimum; Base, Arbitrum, BNB, Polygon, Solana, and Optimism start at `$2`.
  - This is a hackathon pilot and has not undergone a formal third-party smart-contract audit.

---

## Repository Structure

```text
nogah/
├── contracts/                  # Soroban Rust workspace (soroban-sdk 27.0.6)
│   ├── payee-registry/         # On-chain Confirmation of Payee & verified handles (Mainnet + Testnet)
│   └── spend-policy-vault/     # AI Spend Cards, 60-min Escrow, Atomic Split-Pay
├── sdk/                        # @nogah/sdk TypeScript SDK (SEP-2, SEP-7, Checkout, Guardrails)
├── web/                        # Next.js 15 App Router app (Wallet, Ask Nogah, My Shops, Checkout, Proof)
│   ├── public/.well-known/     # SEP-1 stellar.toml
│   ├── public/shop/            # Studio product photography for seeded storefronts
│   └── public/checkout.js      # Zero-dependency 2-line merchant checkout widget
├── deployments/                # Verified on-chain manifests (mainnet.json & testnet.json)
├── scripts/                    # Automated deploy-testnet.sh & guarded deploy-mainnet.sh
└── ARCHITECTURE.md             # Deep technical architecture & threat model
```

---

## Run it locally

### 1. Run Soroban Rust smart contract tests
```bash
cd contracts
cargo test
```

### 2. Run TypeScript SDK tests
```bash
cd sdk
pnpm install && pnpm test
```

### 3. Run the Next.js web app
```bash
cd web
cp .env.example .env.local
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The app runs cleanly without private keys for browsing `/proof`, `/pay/kola-provisions`, `/shops`, and `/ai`; add `NEXT_PUBLIC_PRIVY_APP_ID`, `STELLAR_SPONSOR_SECRET`, `SWITCH_API_KEY`, and `ONECLICK_JWT` in `.env.local` (see `web/.env.example`) for live Mainnet sponsorship and fiat rails.

---

## License

MIT © Nogah Contributors
