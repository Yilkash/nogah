export type StellarNetworkKey = 'mainnet' | 'testnet';

export interface StellarNetworkSpec {
  key: StellarNetworkKey;
  label: string;
  shortLabel: string;
  networkPassphrase: string;
  horizonUrl: string;
  sorobanRpcUrl: string;
  explorerBaseUrl: string;
  usdcAssetCode: 'USDC';
  usdcIssuer: string;
  usdcSacId: string;
  xlmSacId: string;
  registryContractId: string;
  vaultContractId: string;
}

export const STELLAR_FEDERATION_DOMAIN = 'nogah.xyz';

// Live deployed Soroban contracts:
// - Mainnet PayeeRegistry deployed & initialized (CAGW…NZQK); SpendPolicyVault via NEXT_PUBLIC_MAINNET_VAULT_CONTRACT
// - Testnet PayeeRegistry & SpendPolicyVault verified on Stellar.Expert
const DEFAULT_TESTNET_REGISTRY =
  process.env.NEXT_PUBLIC_TESTNET_REGISTRY_CONTRACT?.trim() ||
  'CB36TAAHRX6E32LWSXY2H54F5JTVEPDBM3KIIK7Z5N4NLKZMRLQ3SQ37';
const DEFAULT_TESTNET_VAULT =
  process.env.NEXT_PUBLIC_TESTNET_VAULT_CONTRACT?.trim() ||
  'CDFE4P6TZ6UZDOOB5LM5FZQVFK6MREBVNQEAD4ZAQQDO64S2AD76XQWZ';
const DEFAULT_MAINNET_REGISTRY =
  process.env.NEXT_PUBLIC_MAINNET_REGISTRY_CONTRACT?.trim() ||
  'CAGWGTZZ6O4JOFUVQ5C6SYHAAEBIQWHE3T4SUFFUFOYBN4RHCOWANZQK';
const DEFAULT_MAINNET_VAULT =
  process.env.NEXT_PUBLIC_MAINNET_VAULT_CONTRACT?.trim() || '';

export const TESTNET_DEMO_ACCOUNTS = {
  owner: 'GBNYBOHANBEPFPXCPK2WDP4I6BV5XHIS5XNAQDCMRMO72B52V4MYJSED',
  agent: 'GBBMAQGMVWRAT3AMMWXGWRN43DTOT7GS72SERPMC77OCECT3JAWI3AHA',
  merchant: 'GBA4KE5JI3UHNZX64UWFX2NHYM7ICFI4CDRXQ7VHB3GDFW6L7IXOBJBU',
} as const;

export const STELLAR_NETWORKS: Record<StellarNetworkKey, StellarNetworkSpec> = {
  mainnet: {
    key: 'mainnet',
    label: 'Stellar Mainnet',
    shortLabel: 'Mainnet',
    networkPassphrase: 'Public Global Stellar Network ; September 2015',
    horizonUrl: 'https://horizon.stellar.org',
    sorobanRpcUrl: 'https://mainnet.sorobanrpc.com',
    explorerBaseUrl: 'https://stellar.expert/explorer/public',
    usdcAssetCode: 'USDC',
    usdcIssuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    usdcSacId: 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75',
    xlmSacId: 'CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA',
    registryContractId: DEFAULT_MAINNET_REGISTRY,
    vaultContractId: DEFAULT_MAINNET_VAULT,
  },
  testnet: {
    key: 'testnet',
    label: 'Stellar Testnet',
    shortLabel: 'Testnet',
    networkPassphrase: 'Test SDF Network ; September 2015',
    horizonUrl: 'https://horizon-testnet.stellar.org',
    sorobanRpcUrl: 'https://soroban-testnet.stellar.org',
    explorerBaseUrl: 'https://stellar.expert/explorer/testnet',
    usdcAssetCode: 'USDC',
    usdcIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
    usdcSacId: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
    xlmSacId: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
    registryContractId: DEFAULT_TESTNET_REGISTRY,
    vaultContractId: DEFAULT_TESTNET_VAULT,
  },
};

export function explorerTxUrl(txHash: string, network: StellarNetworkKey = 'mainnet'): string {
  return `${STELLAR_NETWORKS[network].explorerBaseUrl}/tx/${encodeURIComponent(txHash)}`;
}

export function explorerAccountUrl(accountId: string, network: StellarNetworkKey = 'mainnet'): string {
  return `${STELLAR_NETWORKS[network].explorerBaseUrl}/account/${encodeURIComponent(accountId)}`;
}

export function explorerContractUrl(contractId: string, network: StellarNetworkKey = 'mainnet'): string {
  return `${STELLAR_NETWORKS[network].explorerBaseUrl}/contract/${encodeURIComponent(contractId)}`;
}

export function isStellarPublicKey(value: string): boolean {
  return /^G[A-Z2-7]{55}$/.test(value.trim());
}

export function isSorobanContractId(value: string): boolean {
  return /^C[A-Z2-7]{55}$/.test(value.trim());
}

export function shortKey(key: string, head = 6, tail = 5): string {
  const s = key.trim();
  if (s.length <= head + tail + 2) return s;
  return `${s.slice(0, head)}…${s.slice(-tail)}`;
}

const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]$|^[a-z0-9]{2}$/;

export function normalizeHandle(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/^@/, '');
  const base = cleaned.includes('*') ? cleaned.split('*')[0] : cleaned;
  if (!HANDLE_RE.test(base)) return null;
  return base;
}

export function formatFederationAddress(handle: string): string {
  const norm = normalizeHandle(handle) || handle.trim().toLowerCase();
  return `${norm}*${STELLAR_FEDERATION_DOMAIN}`;
}

export function buildSep7Uri(params: {
  destination: string;
  amount?: string;
  assetCode?: 'XLM' | 'USDC';
  network?: StellarNetworkKey;
  memo?: string;
}): string {
  const qs = new URLSearchParams();
  qs.set('destination', params.destination.trim());
  if (params.amount && Number(params.amount) > 0) {
    qs.set('amount', params.amount);
  }
  const net = STELLAR_NETWORKS[params.network || 'mainnet'];
  if (params.assetCode === 'USDC') {
    qs.set('asset_code', net.usdcAssetCode);
    qs.set('asset_issuer', net.usdcIssuer);
  }
  if (params.memo) {
    qs.set('memo', params.memo.slice(0, 28));
    qs.set('memo_type', 'MEMO_TEXT');
  }
  return `web+stellar:pay?${qs.toString()}`;
}
