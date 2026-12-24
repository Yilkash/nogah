# Nogah (`nogah.xyz`)

**Live Production App:** [https://nogah.up.railway.app](https://nogah.up.railway.app)

**African Bank & Mobile Money Rails + Guardrailed AI Payments on Stellar.**

Nogah connects everyday African fiat payments (bank transfers and mobile money across 10 countries) to **Circle USDC and XLM on Stellar Mainnet** via **Switch + 1Click Intent settlement** (one transfer in, one Privy or Freighter signature out to 367 Nigerian banks), while enforcing **Confirmation of Payee**, **60-minute buyer-protected escrow**, **Horizon DEX XLM → USDC auto-FX**, and **Soroban smart-contract AI spending limits** written in Rust.

> **Core Security Rule:** *The AI understands and proposes; Soroban smart contracts and deterministic code verify payees and move the money.*

---

## Why Nogah Exists

Stellar already has ~5-second finality, native Circle USDC, a built-in decentralized orderbook (Horizon DEX), SEP-2 human-readable federation, SEP-7 payment QR URIs, and native Fee-Bump gas sponsorship. Yet everyday users and SMEs across Africa still hit four practical walls:

1. **Fiat-to-Stellar Friction:** Moving Naira, Cedis, Shillings, or CFA into Stellar USDC usually requires risky P2P middlemen or multi-chain bridge hops.
2. **Irreversible Address Errors:** Raw 56-character `G…` keys offer zero recipient verification before funds leave the wallet.
3. **Unsafe AI Payments:** Handing unrestricted wallet keys to an LLM turns a single prompt injection into a total wallet drain.
4. **Heavy Merchant Integration:** Small shops need a printable counter QR Till or a 2-line HTML checkout widget—not a custom blockchain backend.

---

## What Nogah Delivers

| Pillar | Native Stellar Implementation |
| --- | --- |
| **Privy Embedded Stellar Wallets + Freighter** | 1-click Email & Google sign-in via `@privy-io/react-auth/extended-chains` (`chainType: 'stellar'`) provisions a non-custodial Ed25519 Stellar wallet and signs transactions via `useSignRawHash` + `tx.addSignature` on Mainnet & Testnet, alongside Freighter/Varial browser extension support. |
| **African Fiat ↔ Stellar USDC & XLM** | Integrates Switch (`onswitch.xyz`, `base:usdc`) + NEAR Intents 1Click (`Base USDC ↔ Stellar Mainnet USDC/XLM`) across **10 African countries** (NG, KE, GH, UG, TZ, RW, ZM, CI, SN, BJ) plus 1-click payouts to **367 Nigerian banks** with live NUBAN verification and dual-stage status tracking. |
| **Ask Nogah AI (OpenServ Reasoning + Nogah Protect)** | Conversational Generative UI assistant at `/ai` powered by **OpenServ Reasoning** (`gpt-5.4-mini`) with inline 10-country deposits, 367-bank withdrawals, live FX calculator, photo/PDF invoice scanner (`/api/ai/read-file`) with hidden-text scam detection, and **Nogah Protect** (`serv_prompt_guard` + `serv_shadow_agent`) backed by deterministic Soroban guardrails. |
| **Soroban AI Spending Cards** | `SpendPolicyVault` (Rust / Soroban SDK 27) holds non-custodial vault deposits and enforces per-tx caps (`Error #11`), rolling 24h caps (`Error #12`), expiry, and live cross-contract `PayeeRegistry` verification (`Error #15`). |
| **SEP-2 Confirmation of Payee** | Live `/.well-known/stellar.toml` + `/api/federation` resolving `name*nogah.xyz` tags backed by on-chain `PayeeRegistry` verification badges. |
| **Horizon DEX Auto-FX & Gasless UX** | Customers holding XLM pay USDC invoices atomically via `pathPaymentStrictReceive` (`/api/stellar/path-quote`), wrapped with native Stellar `FeeBumpTransaction` gas sponsorship (`/api/stellar/sponsor`). |
| **60-Min Escrow, Split-Pay & Subscriptions** | On-chain buyer-protected checkout escrow (`create_escrow`, `release_escrow`, `dispute_escrow`, `refund_escrow`), up to 20-way atomic `split_pay`, and capped recurring subscriptions. |
| **2-Line Checkout & Printable QR Tills** | Merchants publish shops at `/shops`, embed `/checkout.js` in two lines of HTML, print SEP-7 Counter QR Tills, and share guest checkout links (`/pay/[slug]`) requiring zero customer signup. |
| **Cross-Chain `x402` v2 Agent Rail** | Implements the merged `x402-foundation/x402#3370` (`exact` + `transaction-proof` `instrument` + `near-intents` `upfront`) spec at `/api/x402/supported` and `/api/x402/pay` so AI agents holding Stellar USDC/XLM (`depositMemo`), Arbitrum, Base, Solana, or NEAR USDC can pay any verified Nigerian bank via `HTTP 402` with RFC 8785 JCS `operationToken` replay protection. |

---

## Verified On-Chain Proofs (Transparent Mainnet vs. Testnet Status)

### Stellar Testnet (`Test SDF Network ; September 2015`, Protocol 30 — LIVE)

Both Soroban Rust smart contracts are compiled to optimized `wasm32v1-none` binaries, verified with **11/11 Rust unit tests**, and deployed live on Stellar Testnet:

- **`PayeeRegistry`** (`8,842 bytes` WASM, hash `d33ea37ce1a713657c14ed70d805c08214736172004030017dd5ea5bbf96acba`):
  [`CB36TAAHRX6E32LWSXY2H54F5JTVEPDBM3KIIK7Z5N4NLKZMRLQ3SQ37`](https://stellar.expert/explorer/testnet/contract/CB36TAAHRX6E32LWSXY2H54F5JTVEPDBM3KIIK7Z5N4NLKZMRLQ3SQ37)
- **`SpendPolicyVault`** (`23,014 bytes` WASM, hash `481452f16a9c926d7b1314d3cd4f9103e7e12fadf69c3b5a6a2eb3f5774809cf`):
  [`CDFE4P6TZ6UZDOOB5LM5FZQVFK6MREBVNQEAD4ZAQQDO64S2AD76XQWZ`](https://stellar.expert/explorer/testnet/contract/CDFE4P6TZ6UZDOOB5LM5FZQVFK6MREBVNQEAD4ZAQQDO64S2AD76XQWZ)

#### Live Executed Testnet Transactions (11 Verified Proofs)

| Operation | Contract | Stellar.Expert Link |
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

And on `/ai`, clicking **Simulate** triggers live Soroban RPC `simulateTransaction` calls proving on-chain rejection of rogue over-cap transfers (`Error(Contract, #11)`) and unverified payee redirects (`Error(Contract, #15)`).

### Stellar Mainnet (`Public Global Stellar Network ; September 2015`)

- **Live today:** Mainnet Horizon balances & tx history, Circle Mainnet USDC (`GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` / SAC `CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75`), live Mainnet Horizon DEX `XLM → USDC` strict-receive path quotes, Freighter Mainnet signing, SEP-2 Federation, and live 1-click Switch (`base:usdc`) + 1Click Intent settlement to/from Stellar Mainnet USDC & XLM across 10 African countries and 367 Nigerian banks.
- **Guarded Mainnet Contract Deployment:** Run `CONFIRM_MAINNET=YES ./scripts/deploy-mainnet.sh` with a funded Mainnet identity (~10–15 XLM) and set `NEXT_PUBLIC_MAINNET_REGISTRY_CONTRACT` + `NEXT_PUBLIC_MAINNET_VAULT_CONTRACT` in `web/.env`.

---

## Repository Structure

```text
nogah/
├── contracts/                  # Soroban Rust workspace (soroban-sdk 27.0.6)
│   ├── payee-registry/         # On-chain Confirmation of Payee & verified merchant handles
│   └── spend-policy-vault/     # AI Spend Cards, 60-min Escrow, Atomic Split-Pay, Subscriptions
├── sdk/                        # @nogah/sdk TypeScript SDK (SEP-2, SEP-7, Checkout, Guardrails)
├── web/                        # Next.js 15 App Router web wallet, AI Guard Lab, Merchant Studio, Proof
│   ├── public/.well-known/     # SEP-1 stellar.toml
│   └── public/checkout.js      # Zero-dependency 2-line merchant checkout widget
├── deployments/                # Verified on-chain deployment manifests (testnet.json)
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
Open [http://localhost:3000](http://localhost:3000) to explore the landing page, `/app` Wallet, `/ai` Live Soroban Attack Lab, `/shops` Merchant Studio, `/pay/kola-provisions` Guest Checkout, and `/proof` On-Chain Proof Ledger.

---

## License

MIT © Nogah Contributors
