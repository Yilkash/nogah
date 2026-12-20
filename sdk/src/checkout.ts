import { STELLAR_NETWORKS, type StellarNetworkKey, isStellarPublicKey } from './networks.js';

export interface Sep7PayParams {
  destination: string;
  amount?: string;
  assetCode?: 'XLM' | 'USDC';
  network?: StellarNetworkKey;
  memo?: string;
  message?: string;
}

/**
 * Generates a SEP-7 Stellar Payment URI (`web+stellar:pay?...`) supported by
 * Freighter, Lobstr, and mobile Stellar wallets.
 */
export function buildSep7PaymentUri(params: Sep7PayParams): string {
  const dest = params.destination.trim();
  if (!isStellarPublicKey(dest)) {
    throw new Error('SEP-7 destination must be a valid Stellar G... public key.');
  }
  const qs = new URLSearchParams();
  qs.set('destination', dest);
  if (params.amount && Number(params.amount) > 0) {
    qs.set('amount', String(params.amount));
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
  if (params.message) {
    qs.set('msg', params.message.slice(0, 120));
  }
  return `web+stellar:pay?${qs.toString()}`;
}

export interface CheckoutSessionOptions {
  baseUrl?: string;
  merchantHandle: string;
  amount: string;
  currency?: 'USDC' | 'XLM' | 'NGN';
  item?: string;
  escrowMinutes?: number;
}

export function buildHostedCheckoutUrl(opts: CheckoutSessionOptions): string {
  const base = (opts.baseUrl || 'https://stelpay.xyz').replace(/\/+$/, '');
  const qs = new URLSearchParams();
  qs.set('merchant', opts.merchantHandle.replace(/^@/, '').toLowerCase());
  qs.set('amount', opts.amount);
  if (opts.currency) qs.set('currency', opts.currency);
  if (opts.item) qs.set('item', opts.item);
  if (opts.escrowMinutes) qs.set('escrow', String(opts.escrowMinutes));
  return `${base}/pay/checkout?${qs.toString()}`;
}
