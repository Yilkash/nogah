# Nogah (`nogah.xyz`)

**Live Production App:** [https://nogah.up.railway.app](https://nogah.up.railway.app)  
**On-Chain Proof Ledger:** [https://nogah.up.railway.app/proof](https://nogah.up.railway.app/proof)

**Zero-XLM African Bank & Mobile Money Rails, Editorial Storefronts, and Guardrailed AI Payments on Stellar Mainnet.**

Nogah connects everyday African fiat payments (live bank transfers in Nigeria starting from **$1**, plus live Mobile Money in Ghana, Tanzania, and Rwanda, and instant payouts to **367 Nigerian banks**) directly to **native Circle USDC on Stellar Mainnet**. New users sign in with Email or Google and receive a **zero-XLM sponsored Stellar Mainnet wallet** (CAP-33 account & Circle USDC trustline sponsorship + CAP-15 gasless fee-bump withdrawals) — moving real Naira into Stellar USDC and back to a Nigerian bank account while holding `0.0000 XLM`.

> **Core Security Rule:** *The AI understands and proposes; Soroban smart contracts and deterministic code verify payees and move the money.*

---

## Why Nogah Exists

Stellar already has ~5-second finality, native Circle USDC, built-in DEX auto-FX, SEP-2 human-readable federation, SEP-7 payment QR URIs, CAP-33 reserve sponsorship, and CAP-15 Fee-Bump gas sponsorship. Yet everyday users and SMEs across Africa still hit four practical walls:

1. **The XLM Reserve & Gas Wall:** New users who receive USDC cannot even activate a wallet or withdraw without first hunting down XLM on an exchange.
2. **Fiat-to-Stellar Friction:** Moving Naira, Cedis, Shillings, or Francs into Stellar USDC usually requires risky P2P middlemen or multi-chain bridge hops.
3. **Irreversible Address Errors:** Raw 56-character `G…` keys offer zero recipient verification before funds leave the wallet.
4. **Unsafe AI Payments & Heavy Merchant Setup:** Giving unrestricted wallet keys to an LLM turns a prompt injection into a wallet drain, while small shops need a visual storefront, product photo uploads, and a printable counter QR Till — not a custom blockchain backend.

---

## What Nogah Delivers

| Pillar | Live Implementation |
| --- | --- |
| **Zero-XLM Onboarding (CAP-33 + CAP-15)** | 1-click Email & Google sign-in via `@privy-io/react-auth/extended-chains` (`chainType: 'stellar'`) provisions a non-custodial Ed25519 Stellar Mainnet wallet (alongside Freighter/Varial extension support). Nogah sponsors both the account + Circle USDC trustline (CAP-33) and outbound transfer fees (CAP-15 `FeeBumpTransaction`) so users deposit and cash out with `0.0000 XLM`. |
| **Live African Fiat ↔ Stellar Mainnet USDC** | Live Switch + 1Click Intent settlement across **4 live-verified markets**: **Nigeria** (Bank Transfer from **$1**, plus 1-click payouts to **367 Nigerian banks** with live NUBAN verification), **Ghana** (MTN MoMo), **Tanzania** (Airtel Money), and **Rwanda** (MTN MoMo), with strict per-country phone validation and automatic 3-step deposit tracking. |
| **Send to People & Verified Shops (SEP-2)** | Live `/.well-known/stellar.toml` + `/api/federation` resolving emails, `@tag` handles (`name*nogah.xyz`), and `G…` public keys with **Confirmation of Payee** badges backed by our Mainnet `PayeeRegistry` contract, plus pop-up printable **Transaction receipts** on every activity row. |
| **Editorial Storefronts, Product Uploads & QR Tills** | Merchants manage shops at `/shops` with real **product photo uploads** (auto-cropped 4:3 studio previews), printable SEP-7 Counter QR Tills, and 2-line `/checkout.js` embeds. Buyers browse a visual catalog + live basket at `/pay/[slug]` and pay via a clean **Nogah Checkout** modal (`Bank & MoMo` or `Stellar Wallet`, zero signup required). |
| **Ask Nogah AI (OpenServ Reasoning + Nogah Protect)** | Conversational Generative UI assistant at `/ai` with inline deposits, 367-bank NUBAN withdrawals, live FX quotes, invoice photo/PDF scanning (`/api/ai/read-file`) with hidden-text prompt-injection defense, and **Nogah Protect** backed by deterministic Soroban guardrails. |
| **Soroban Smart Contracts (Rust / SDK 27)** | `PayeeRegistry` (**live on Mainnet & Testnet**) stores verified payee handles on-chain; `SpendPolicyVault` (**live on Testnet**, 11/11 Rust unit tests) enforces per-tx caps (`Error #11`), rolling 24h caps (`Error #12`), cross-contract payee verification (`Error #15`), 60-minute buyer-protected escrow, and atomic split-pay. |
| **Cross-Chain `x402` v2 Agent Rail** | Implements `x402` (`exact` + `transaction-proof` + `near-intents` `upfront`) at `/api/x402/supported` and `/api/x402/pay` so AI agents holding Stellar USDC/XLM, Base, Arbitrum, Solana, or NEAR USDC can settle verified Nigerian bank payouts via `HTTP 402` with RFC 8785 JCS replay protection. |

---

## Verified On-Chain Proofs (Transparent Mainnet vs. Testnet Status)

### Stellar Mainnet (`Public Global Stellar Network ; September 2015` — LIVE)

Real Mainnet Soroban deployment, zero-XLM CAP-33 sponsored activation, and a real CAP-15 gasless Circle USDC → Nigerian bank (Opay) withdrawal executed live from a `0.0000 XLM` Privy wallet:

- **Mainnet `PayeeRegistry` Contract** (`8,992 bytes` WASM, hash `93b9d0a2b656c583cb13d4ebf1222ccef8413447d93a26b5d7783453e0e74037`):  
  [`CAGWGTZZ6O4JOFUVQ5C6SYHAAEBIQWHE3T4SUFFUFOYBN4RHCOWANZQK`](https://stellar.expert/explorer/public/contract/CAGWGTZZ6O4JOFUVQ5C6SYHAAEBIQWHE3T4SUFFUFOYBN4RHCOWANZQK)
- **Mainnet Circle USDC SAC:** [`CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75`](https://stellar.expert/explorer/public/contract/CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75)
- **Mainnet Sponsor Account:** [`GCOUUDANYMEJXLAFHWZ4EREBQPBDB3O6SHZDJOA5FMGMWOCLYXSDBB6V`](https://stellar.expert/explorer/public/account/GCOUUDANYMEJXLAFHWZ4EREBQPBDB3O6SHZDJOA5FMGMWOCLYXSDBB6V)

| Mainnet Operation | Protocol / Contract | Stellar.Expert Mainnet Link |
| --- | --- | --- |
| Upload `PayeeRegistry` WASM (`8,992 B`) | Soroban Mainnet | [`e596f4ad…6d47`](https://stellar.expert/explorer/public/tx/e596f4ad54e8ecf583a3d81e7eb15c004b5e690fd54ae9cc37171f1392b16d47) |
| Deploy `PayeeRegistry` (`CAGW…NZQK`) | `PayeeRegistry` | [`27ca68c9…937`](https://stellar.expert/explorer/public/tx/27ca68c9890a153a7014990943aaaed7a153b5a13c2b6afeb97586a0f9c4f937) |
| Initialize `PayeeRegistry` Admin | `PayeeRegistry` | [`a984d65a…344`](https://stellar.expert/explorer/public/tx/a984d65a80722f193767200703f0341875e34738396657faef3cc9321385c344) |
| CAP-33 Zero-XLM Wallet + Circle USDC Trustline | Stellar CAP-33 | [`7717b720…44b`](https://stellar.expert/explorer/public/tx/7717b720e9acc7ea18e2be414391d6c7a9b0da70e4687b29821768beea49d44b) |
| CAP-15 Gasless `1.0431442 USDC` → `₦1,514` Opay Payout | Stellar CAP-15 | [`5a1d6f5e…ee4`](https://stellar.expert/explorer/public/tx/5a1d6f5e03bb0077748cba5e898a0cd38b2109e267bbd94e76c67a74425b8ee4) |

> **Full transparency:** `PayeeRegistry`, zero-XLM CAP-33 activation, CAP-15 gasless withdrawals, live Naira/MoMo on-ramp/off-ramp, Circle USDC transfers, and SEP-2 federation are all **live on Stellar Mainnet**. `SpendPolicyVault` (AI spend caps, 60-min escrow, and atomic split-pay) is **live and verified on Stellar Testnet** (`CDFE…XQWZ`) and ready for guarded Mainnet deployment via `CONFIRM_MAINNET=YES ./scripts/deploy-mainnet.sh`.

### Stellar Testnet (`Test SDF Network ; September 2015`, Protocol 30 — LIVE)

Both Soroban Rust smart contracts are compiled to optimized `wasm32v1-none` binaries, verified with **11/11 Rust unit tests**, and deployed live on Stellar Testnet:

- **`PayeeRegistry`** (`8,842 bytes`): [`CB36TAAHRX6E32LWSXY2H54F5JTVEPDBM3KIIK7Z5N4NLKZMRLQ3SQ37`](https://stellar.expert/explorer/testnet/contract/CB36TAAHRX6E32LWSXY2H54F5JTVEPDBM3KIIK7Z5N4NLKZMRLQ3SQ37)
- **`SpendPolicyVault`** (`23,014 bytes`): [`CDFE4P6TZ6UZDOOB5LM5FZQVFK6MREBVNQEAD4ZAQQDO64S2AD76XQWZ`](https://stellar.expert/explorer/testnet/contract/CDFE4P6TZ6UZDOOB5LM5FZQVFK6MREBVNQEAD4ZAQQDO64S2AD76XQWZ)

| Testnet Operation | Contract | Stellar.Expert Testnet Link |
| --- | --- | --- |
| Deploy `PayeeRegistry` | `PayeeRegistry` | [`a0a8c8ab…3faa0c2b`](https://stellar.expert/explorer/testnet/tx/a0a8c8ab51d407a18df5d26d2b6e63c892085e1e3ccd789aefb0d28d3faa0c2b) |
| Deploy `SpendPolicyVault` | `SpendPolicyVault` | [`af346590…f86ebefa`](https://stellar.expert/explorer/testnet/tx/af3465903de7594060f8e573bcfdf4ec7441502ed00e321d8a653bb9f86ebefa) |
| Register & Verify `@kola_shop` | `PayeeRegistry` | [`5e52c308…da54df7d`](https://stellar.expert/explorer/testnet/tx/5e52c308854b81f8e8bb06215d10e4aa3016ccc9f6658416b8409ee3da54df7d) |
| Register & Verify `@mama_put` | `PayeeRegistry` | [`8bb1c90b…ba2ce7f3`](https://stellar.expert/explorer/testnet/tx/8bb1c90b4ce020f323d425e19c7ffeb3bb762f6ef21b7aea709adea9ba2ce7f3) |
| Register Unverified `@shady_fx` | `PayeeRegistry` | [`8435bf1f…0708866d`](https://stellar.expert/explorer/testnet/tx/8435bf1f48a5602b9aa337d781f9d39a5cdd886bf8fd65bd674d803e0708866d) |
| Deposit 100 XLM to Vault | `SpendPolicyVault` | [`2e01b6c4…0bf5546`](https://stellar.expert/explorer/testnet/tx/2e01b6c47f712f15ede0c430c529c9a31f983cacf32aab808a9bc8b770bf5546) |
| Set AI Spend Policy (25/tx, 50/day) | `SpendPolicyVault` | [`0776bb44…0335101`](https://stellar.expert/explorer/testnet/tx/0776bb44fd01f78cb945a4fd2ea1d87bca2429aa6f84edef194fb509f0335101) |
| Guardrailed AI Pay (10 XLM → `@kola_shop`) | `SpendPolicyVault` | [`efbf5f0b…594013b`](https://stellar.expert/explorer/testnet/tx/efbf5f0b3947cfa9496947d968028cc8b9b43ba7f47dbf1924315815a594013b) |
| Lock 60-Min Escrow #1 (15 XLM → `@mama_put`) | `SpendPolicyVault` | [`3ad404fd…1a2227`](https://stellar.expert/explorer/testnet/tx/3ad404fd9b5f69bf8281032fc369ac28ac161e03ba417ed225349773f51a2227) |
| Release Escrow #1 to `@mama_put` | `SpendPolicyVault` | [`d2a50aff…500dbc93`](https://stellar.expert/explorer/testnet/tx/d2a50aff1384a630b4c7950b4086ec6a0b48d026335cd72b62f32f56500dbc93) |
| Atomic Split-Pay (6 XLM → 2 recipients) | `SpendPolicyVault` | [`d2bd1ae0…22ce5169`](https://stellar.expert/explorer/testnet/tx/d2bd1ae0e839fcee911923bb2fd59b676f1e2f08d99456fa26a94a5122ce5169) |

---

## 2-Minute Judge Demo Flow

1. **Zero-XLM Sign-In (`/app`):** Sign in with Email or Google — Nogah provisions an embedded Stellar Mainnet wallet, sponsors activation + Circle USDC trustline (CAP-33), and auto-registers your `@tag*nogah.xyz` handle.
2. **Deposit & Withdraw (`/app?tab=deposit` & `/app?tab=withdraw`):** Enter a Naira amount (starting from **$1**) for a dedicated bank transfer account with auto-polling, or verify any of 367 Nigerian banks via NUBAN and withdraw Circle USDC with **0 XLM** (CAP-15 fee-bump). Click **View details** on any activity row to inspect and print a payment receipt.
3. **Visual Storefront & Checkout (`/shops` → `/pay/kola-provisions`):** Upload or swap product photos in **My Shops**, open the live storefront, add items to the basket, and click **Checkout with Nogah** to pay by local bank transfer or Stellar wallet without creating an account.
4. **Ask Nogah AI (`/ai`):** Ask in plain English (*"Convert ₦50,000 to USDC"*, *"Withdraw $10 to Opay"*, or upload an invoice photo) and test live Soroban guardrail simulations (`Error #11` / `Error #15`).
5. **Verify Live Proofs (`/proof`):** Inspect every Mainnet and Testnet contract ID and transaction hash directly on Stellar.Expert.

---

## Repository Structure

```text
nogah/
├── contracts/                  # Soroban Rust workspace (soroban-sdk 27.0.6)
│   ├── payee-registry/         # On-chain Confirmation of Payee & verified handles (Mainnet + Testnet)
│   └── spend-policy-vault/     # AI Spend Cards, 60-min Escrow, Atomic Split-Pay, Subscriptions
├── sdk/                        # @nogah/sdk TypeScript SDK (SEP-2, SEP-7, Checkout, Guardrails)
├── web/                        # Next.js 15 App Router app (Wallet, Ask Nogah, My Shops, Checkout, Proof)
│   ├── public/.well-known/     # SEP-1 stellar.toml
│   ├── public/shop/            # Studio product photography for seeded storefronts
│   └── public/checkout.js      # Zero-dependency 2-line merchant checkout widget
├── deployments/                # Verified on-chain manifests (mainnet.json & testnet.json)
├── scripts/                    # Automated deploy-testnet.sh & guarded deploy-mainnet.sh
├── ARCHITECTURE.md             # Deep technical architecture & threat model
└── CONTRIBUTING.md             # Contributor setup & Conventional Commits guide
```

---

## Quickstart

### 1. Run Soroban Rust Smart Contract Tests
```bash
cd contracts
cargo test
```

### 2. Run TypeScript SDK Tests
```bash
cd sdk
pnpm install && pnpm test
```

### 3. Run the Web Application
```bash
cd web
cp .env.example .env.local
pnpm install
pnpm dev
```
Open [http://localhost:3000](http://localhost:3000) to explore the landing page, `/app` Wallet & Settings, `/ai` Ask Nogah, `/shops` Merchant Studio, `/pay/kola-provisions` Editorial Storefront & Checkout, and `/proof` On-Chain Proof Ledger.

---

## License

MIT © Nogah Contributors
