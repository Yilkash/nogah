import { explorerContractUrl, explorerTxUrl, STELLAR_NETWORKS } from './stellar';

export interface VerifiedProofTx {
  id: string;
  label: string;
  contract: 'PayeeRegistry' | 'SpendPolicyVault' | 'Stellar CAP-33' | 'Stellar CAP-15';
  hash: string;
  detail: string;
  explorerUrl: string;
}

const RAW_MAINNET_TXS: Array<Omit<VerifiedProofTx, 'explorerUrl'>> = [
  {
    id: 'mainnet-deploy-registry',
    label: 'Deploy PayeeRegistry on Mainnet',
    contract: 'PayeeRegistry',
    hash: '27ca68c9890a153a7014990943aaaed7a153b5a13c2b6afeb97586a0f9c4f937',
    detail: '8,992-byte optimized Soroban WASM deployed to CAGW…NZQK on Stellar Mainnet',
  },
  {
    id: 'mainnet-init-registry',
    label: 'Initialize Mainnet PayeeRegistry',
    contract: 'PayeeRegistry',
    hash: 'a984d65a80722f193767200703f0341875e34738396657faef3cc9321385c344',
    detail: 'Admin initialized on Stellar Mainnet PayeeRegistry (CAGW…NZQK)',
  },
  {
    id: 'mainnet-cap33-sponsor',
    label: 'CAP-33 Zero-XLM Account + Circle USDC Activation',
    contract: 'Stellar CAP-33',
    hash: '7717b720e9acc7ea18e2be414391d6c7a9b0da70e4687b29821768beea49d44b',
    detail: 'Atomic sponsored createAccount(0 XLM) + Circle USDC trustline for Privy user',
  },
  {
    id: 'mainnet-cap15-withdraw',
    label: 'CAP-15 Gasless USDC → Nigerian Bank Payout',
    contract: 'Stellar CAP-15',
    hash: '5a1d6f5e03bb0077748cba5e898a0cd38b2109e267bbd94e76c67a74425b8ee4',
    detail: 'Fee-bumped 1.0431442 Circle USDC withdrawal from 0-XLM wallet → ₦1,514 delivered to Opay',
  },
];

export const VERIFIED_MAINNET_PROOFS: VerifiedProofTx[] = RAW_MAINNET_TXS.map((tx) => ({
  ...tx,
  explorerUrl: explorerTxUrl(tx.hash, 'mainnet'),
}));

const RAW_TESTNET_TXS: Array<Omit<VerifiedProofTx, 'explorerUrl'>> = [
  {
    id: 'deploy-registry',
    label: 'Deploy PayeeRegistry Contract',
    contract: 'PayeeRegistry',
    hash: 'a0a8c8ab51d407a18df5d26d2b6e63c892085e1e3ccd789aefb0d28d3faa0c2b',
    detail: '8,842-byte optimized Soroban WASM deployed to CB36…SQ37',
  },
  {
    id: 'deploy-vault',
    label: 'Deploy SpendPolicyVault Contract',
    contract: 'SpendPolicyVault',
    hash: 'af3465903de7594060f8e573bcfdf4ec7441502ed00e321d8a653bb9f86ebefa',
    detail: '23,014-byte optimized Soroban WASM deployed to CDFE…XQWZ',
  },
  {
    id: 'verify-kola',
    label: 'Verify Merchant @kola_shop',
    contract: 'PayeeRegistry',
    hash: '5e52c308854b81f8e8bb06215d10e4aa3016ccc9f6658416b8409ee3da54df7d',
    detail: 'Kola Provisions Lagos verified on-chain (GBA4…BJBU)',
  },
  {
    id: 'verify-mamaput',
    label: 'Verify Merchant @mama_put',
    contract: 'PayeeRegistry',
    hash: '8bb1c90b4ce020f323d425e19c7ffeb3bb762f6ef21b7aea709adea9ba2ce7f3',
    detail: 'Mama Put Kitchen verified on-chain',
  },
  {
    id: 'register-shady',
    label: 'Register Unverified @shady_fx',
    contract: 'PayeeRegistry',
    hash: '8435bf1f48a5602b9aa337d781f9d39a5cdd886bf8fd65bd674d803e0708866d',
    detail: 'Unverified control payee (verified: false) for live guardrail proof',
  },
  {
    id: 'vault-deposit',
    label: 'Vault Deposit (100 XLM)',
    contract: 'SpendPolicyVault',
    hash: '2e01b6c47f712f15ede0c430c529c9a31f983cacf32aab808a9bc8b770bf5546',
    detail: 'Non-custodial vault funded with 100 XLM for AI spending card',
  },
  {
    id: 'set-policy',
    label: 'Set AI Spend Policy (25/tx · 50/day)',
    contract: 'SpendPolicyVault',
    hash: '0776bb44fd01f78cb945a4fd2ea1d87bca2429aa6f84edef194fb509f0335101',
    detail: 'max_per_tx=25 XLM, daily_cap=50 XLM, require_verified_payee=true',
  },
  {
    id: 'agent-pay',
    label: 'Guardrailed AI Pay (10 XLM → @kola_shop)',
    contract: 'SpendPolicyVault',
    hash: 'efbf5f0b3947cfa9496947d968028cc8b9b43ba7f47dbf1924315815a594013b',
    detail: 'Cross-contract verified @kola_shop and settled 10 XLM within cap',
  },
  {
    id: 'escrow-create',
    label: 'Lock 60-Min Escrow #1 (15 XLM → @mama_put)',
    contract: 'SpendPolicyVault',
    hash: '3ad404fd9b5f69bf8281032fc369ac28ac161e03ba417ed225349773f51a2227',
    detail: 'Buyer locked 15 XLM with 3,600s protection window',
  },
  {
    id: 'escrow-release',
    label: 'Release Escrow #1 to @mama_put',
    contract: 'SpendPolicyVault',
    hash: 'd2a50aff1384a630b4c7950b4086ec6a0b48d026335cd72b62f32f56500dbc93',
    detail: 'Buyer confirmed delivery and released 15 XLM on-chain',
  },
  {
    id: 'split-pay',
    label: 'Atomic Split-Pay (6 XLM → 2 recipients)',
    contract: 'SpendPolicyVault',
    hash: 'd2bd1ae0e839fcee911923bb2fd59b676f1e2f08d99456fa26a94a5122ce5169',
    detail: 'Atomically routed 4 XLM + 2 XLM in one ledger tx',
  },
];

export const VERIFIED_TESTNET_PROOFS: VerifiedProofTx[] = RAW_TESTNET_TXS.map((tx) => ({
  ...tx,
  explorerUrl: explorerTxUrl(tx.hash, 'testnet'),
}));

export const TESTNET_CONTRACTS_SUMMARY = {
  payeeRegistry: {
    id: STELLAR_NETWORKS.testnet.registryContractId,
    wasmHash: 'd33ea37ce1a713657c14ed70d805c08214736172004030017dd5ea5bbf96acba',
    wasmSizeBytes: 8842,
    explorerUrl: explorerContractUrl(STELLAR_NETWORKS.testnet.registryContractId, 'testnet'),
  },
  spendPolicyVault: {
    id: STELLAR_NETWORKS.testnet.vaultContractId,
    wasmHash: '481452f16a9c926d7b1314d3cd4f9103e7e12fadf69c3b5a6a2eb3f5774809cf',
    wasmSizeBytes: 23014,
    explorerUrl: explorerContractUrl(STELLAR_NETWORKS.testnet.vaultContractId, 'testnet'),
  },
};
