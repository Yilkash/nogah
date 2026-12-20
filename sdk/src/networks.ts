export type StellarNetworkKey = 'mainnet' | 'testnet';

export interface StellarNetworkConfig {
  key: StellarNetworkKey;
  label: string;
  networkPassphrase: string;
  horizonUrl: string;
  sorobanRpcUrl: string;
  explorerBaseUrl: string;
  usdcAssetCode: 'USDC';
  usdcIssuer: string;
  usdcSacId: string;
  xlmSacId: string;
}

export const STELLAR_NETWORKS: Record<StellarNetworkKey, StellarNetworkConfig> = {
  mainnet: {
    key: 'mainnet',
    label: 'Stellar Mainnet',
    networkPassphrase: 'Public Global Stellar Network ; September 2015',
    horizonUrl: 'https://horizon.stellar.org',
    sorobanRpcUrl: 'https://mainnet.sorobanrpc.com',
    explorerBaseUrl: 'https://stellar.expert/explorer/public',
    usdcAssetCode: 'USDC',
    usdcIssuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    usdcSacId: 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75',
    xlmSacId: 'CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA',
  },
  testnet: {
    key: 'testnet',
    label: 'Stellar Testnet',
    networkPassphrase: 'Test SDF Network ; September 2015',
    horizonUrl: 'https://horizon-testnet.stellar.org',
    sorobanRpcUrl: 'https://soroban-testnet.stellar.org',
    explorerBaseUrl: 'https://stellar.expert/explorer/testnet',
    usdcAssetCode: 'USDC',
    usdcIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
    usdcSacId: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
    xlmSacId: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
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

export function toStroops(amount: number | string): bigint {
  const cleaned = String(amount).trim();
  if (!/^\d+(\.\d{1,7})?$/.test(cleaned)) {
    throw new Error('Amount must be a positive decimal with up to 7 fractional digits.');
  }
  const [whole, frac = ''] = cleaned.split('.');
  const padded = (frac + '0000000').slice(0, 7);
  return BigInt(whole) * 10_000_000n + BigInt(padded);
}

export function fromStroops(stroops: bigint | number | string, decimals = 2): string {
  const val = BigInt(stroops);
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const whole = abs / 10_000_000n;
  const frac = (abs % 10_000_000n).toString().padStart(7, '0').slice(0, Math.min(7, Math.max(0, decimals)));
  return `${neg ? '-' : ''}${whole.toString()}${decimals > 0 ? `.${frac}` : ''}`;
}
