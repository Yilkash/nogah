# Nogah

**Money from any chain. Straight to Stellar. Out to any Nigerian bank.**

Nogah turns **Stellar Mainnet** into an everyday payment account for people, shops, and AI agents. Deposit USDC or USDT straight from **Base, Arbitrum, BNB Chain, TRON, Polygon, Solana, or Optimism**, or fund via Nigerian bank transfers and Mobile Money across Ghana, Tanzania, and Rwanda. Funds land directly as native **Circle USDC on Stellar Mainnet** with no manual bridging.

Sign in with Email or Google to get a self-custodial Stellar wallet that activates and withdraws to **367 Nigerian banks** while holding **`0.0000 XLM`**, powered natively by Stellar **CAP-33** and **CAP-15**.

<br />

| | |
| --- | --- |
| Live App (Mainnet) | https://nogah.xyz |
| Demo Storefront & Checkout | https://nogah.xyz/pay/kola-provisions |
| Ask Nogah AI | https://nogah.xyz/ai |
| On-Chain Proof Ledger | https://nogah.xyz/proof |
| SEP-1 Federation Config | https://nogah.xyz/.well-known/stellar.toml |
| x402 Discovery | https://nogah.xyz/api/x402/supported |
| Built for | **Stellar Hacks: Full Orbit** (Dec 14–29, 2026) |

<br />

The AI only reads and proposes payments. Soroban smart contracts and deterministic backend checks verify recipients and move the money.

<br />

---

## The problem

Stellar already settles in five seconds, carries native Circle USDC, swaps on a built-in DEX, and supports human-readable `@tag` handles. Even with all of that, everyday people and small businesses across Africa still run into real friction:

- **You cannot start without XLM.**
  Receive USDC on a fresh Stellar wallet and you are immediately stuck. You cannot activate the account or withdraw a dollar until you go buy XLM on an exchange.

- **Money lives on other chains and in local banks.**
  Freelancers and shops hold USDC or USDT on Base, Arbitrum, BNB Chain, TRON, Polygon, Solana, or Optimism, and pay rent, suppliers, and bills in Naira, Cedis, Shillings, or Francs. Moving onto Stellar usually means manual bridges or trusting a P2P trader.

- **One mistyped character is permanent.**
  Raw 56-character `G…` keys do not show who you are paying before the transfer leaves your wallet.

- **AI payments need hard limits, and small shops need simple checkout.**
  Giving raw wallet keys to an LLM turns a rigged invoice into a drained account, and a neighborhood shop should not need a developer just to list products or print a counter QR code.

<br />

---

## What it does

### For people

Sign in with Email or Google (or connect Freighter) and get a self-custodial Stellar Mainnet wallet with **`0.0000 XLM`** needed.

- **Deposit from 7 chains or local fiat:** Send USDC/USDT in one hop from **Base, Arbitrum, BNB Chain, TRON, Polygon, Solana, or Optimism** straight into Stellar Circle USDC, or fund via Nigerian bank transfer (from **$1**) and Mobile Money in Ghana, Tanzania, or Rwanda.

- **Send with payee verification:** Pay `@tag*nogah.xyz`, email, or `G…` with on-chain payee confirmation backed by our Mainnet **`PayeeRegistry`** contract.

- **Withdraw to 367 Nigerian banks:** Every withdrawal verifies the real account holder's name via live **NUBAN** lookup before moving a kobo, with zero XLM gas needed.

<br />

### For shops & businesses

Open a visual storefront at `/shops` with product photos, a printable **SEP-7 Counter QR Till**, and a 2-line `/checkout.js` embed. Customers check out at `/pay/[slug]` with **Bank & MoMo**, **Stellar Wallet**, or **Any Chain** with no account required.

<br />

### For AI agents

Pay in plain English at `/ai` (*"What's today's live rate?"*, *"Deposit ₦16,000"*, *"Withdraw to a Nigerian bank"*, or drop in an invoice photo/PDF with hidden-text prompt-injection checks), bounded by Soroban spend policies.

External agents can also pay Nigerian bank accounts over **HTTP 402 (`x402` v2)** at `/api/x402/pay` with no sign-up.

<br />

---

## What Stellar does

| Stellar piece | Where Nogah uses it | Code |
| --- | --- | --- |
| **CAP-33 Sponsored Reserves** | Activates new Stellar Mainnet wallets with `startingBalance: "0"` and opens the Circle USDC trustline in one atomic transaction. Users hold `0.0000 XLM` and Nogah can never touch their funds. | `web/src/app/api/stellar/activate/route.ts` |
| **CAP-15 Fee-Bump Transactions** | Sponsors gas on outbound USDC/XLM withdrawals and transfers, locked down by operation allowlists, fee caps, and rate limits. | `web/src/app/api/stellar/sponsor/route.ts` |
| **Soroban `PayeeRegistry` (Rust / SDK 27)** | Live on **Mainnet & Testnet**. Stores verified `@handle` payees on-chain for Confirmation of Payee before signing. | `contracts/payee-registry/src/lib.rs` |
| **Soroban `SpendPolicyVault` (Rust / SDK 27)** | Live on **Testnet** (11/11 Rust unit tests). Enforces per-tx caps (`Error #11`), 24h caps (`Error #12`), verified-payee checks (`Error #15`), 60-min buyer escrow, and atomic split-pay. | `contracts/spend-policy-vault/src/lib.rs` |
| **SEP-1 & SEP-2 Federation** | Serves `/.well-known/stellar.toml` and `/api/federation` so anyone can pay `name*nogah.xyz` instead of copying 56-character keys. | `web/src/app/api/federation/route.ts` |
| **1-Hop Any-Chain → Stellar USDC** | Quotes and settles USDC/USDT from **Base, Arbitrum, BNB Chain, TRON, Polygon, Solana, and Optimism** directly into Stellar Mainnet Circle USDC via 1Click intents, verifying the Horizon USDC trustline first. | `web/src/app/api/stellar/multichain-deposit/route.ts`, `web/src/lib/multichain-rails.ts` |
| **Cross-Chain `x402` v2** | Answers `402 Payment Required` at `/api/x402/pay` (`exact` + `near-intents` `upfront`) with RFC 8785 JCS replay protection. | `web/src/app/api/x402/pay/route.ts` |

<br />

---

## See it working

### 1. Test live Mainnet endpoints in 5 seconds (no login needed)

```bash
# Resolve a SEP-2 handle
curl -s "https://nogah.xyz/api/federation?q=kola_shop*nogah.xyz&type=name"

# Check CAP-33 Mainnet zero-XLM sponsorship
curl -s "https://nogah.xyz/api/stellar/activate?network=mainnet"

# Inspect live x402 agent discovery
curl -s "https://nogah.xyz/api/x402/supported"

# Fetch a live NGN <-> Stellar USDC quote
curl -s "https://nogah.xyz/api/switch/quote?direction=onramp&country=NG&asset=USDC&amount=16000"
```

<br />

### 2. Walk through the live app at [https://nogah.xyz](https://nogah.xyz)

| Do this | What you will see |
| --- | --- |
| Open `/app` and sign in with Email or Google | Self-custodial Stellar Mainnet wallet created automatically (`0.0000 XLM` needed, CAP-33 sponsored USDC trustline, disposable temp-mail domains blocked). |
| Open **Deposit → Crypto (Any Chain)**, choose **Base · USDC**, enter `$2`, click **Get Base (USDC) deposit address** | One-time Base deposit address, scannable QR code, live Stellar Mainnet USDC quote (`≈ 1.99 USDC`), and a ticking 30-minute countdown. |
| Open **Deposit → Bank & Mobile Money** | Live bank transfer and Mobile Money quotes across Nigeria, Ghana, Tanzania, and Rwanda. |
| Open `/pay/kola-provisions`, add items, click **Checkout with Nogah** | Clean guest checkout supporting **Bank & MoMo**, **Stellar Wallet**, and **Any Chain** with zero signup. |
| Open `/ai` (**Ask Nogah**) | Click *"What's today's live rate?"* or *"Deposit ₦16,000"*, or attach an invoice photo/PDF. |
| Open `/proof` | Every verified Mainnet and Testnet contract ID and transaction hash linked directly to Stellar.Expert. |

<br />

---

## Proof

### Stellar Mainnet (`Public Global Stellar Network ; September 2015`, LIVE)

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

<br />

### Stellar Testnet (`Test SDF Network ; September 2015`, Protocol 30, LIVE)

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

<br />

---

## What is real, and what is not yet

- **Live on Stellar Mainnet (`https://nogah.xyz`):**
  Self-custodial Privy Ed25519 Stellar wallets + Freighter, CAP-33 zero-XLM account & Circle USDC trustline sponsorship, CAP-15 gasless withdrawals, live Nigerian bank deposits (from `$1`) & 367-bank NUBAN payouts, live Ghana / Tanzania / Rwanda Mobile Money rails, 1-hop Any-Chain crypto deposits & checkout (Base, Arbitrum, BNB Chain, TRON, Polygon, Solana, Optimism → Stellar USDC), Mainnet `PayeeRegistry` (`CAGW…NZQK`), SEP-2 federation, storefronts with photo uploads, and disposable-email / sponsor-wallet abuse guards.

- **Live on Stellar Testnet (not on Mainnet yet):**
  `SpendPolicyVault` (`CDFE…XQWZ`, covering AI spend caps, 60-min buyer escrow, and atomic split-pay) passes 11/11 Rust unit tests and runs live on Testnet. It is ready for guarded Mainnet deploy via `CONFIRM_MAINNET=YES ./scripts/deploy-mainnet.sh`.

- **Provider limits:**
  TRON USDT via 1Click currently carries a `$100` temporary minimum set by the provider. Base, Arbitrum, BNB Chain, Polygon, Solana, and Optimism start at `$2`.

- **A hackathon pilot, not audited.**
  Fiat payouts move through our licensed African payment partner (Switch).

<br />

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

<br />

---

## Run it locally

### 1. Soroban Rust smart contract tests

```bash
cd contracts
cargo test
```

### 2. TypeScript SDK tests

```bash
cd sdk
pnpm install && pnpm test
```

### 3. Next.js web app

```bash
cd web
cp .env.example .env.local
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). You can browse `/proof`, `/pay/kola-provisions`, `/shops`, and `/ai` with zero API keys; add `NEXT_PUBLIC_PRIVY_APP_ID`, `STELLAR_SPONSOR_SECRET`, `SWITCH_API_KEY`, and `ONECLICK_JWT` in `.env.local` (see `web/.env.example`) for live Mainnet sponsorship and fiat rails.

<br />

---

## License

MIT © Nogah Contributors
