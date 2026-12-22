import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isStellarPublicKey } from './stellar';
import { ONECLICK_ASSETS } from './oneclick-stellar';
import type { StoredX402Payment } from './store';

/**
 * Nogah implementation of the merged x402 v2 `exact` + `near-intents` (`upfront`) specification
 * (x402-foundation/x402#3370, merged 2026-12-16):
 *   - Asset transfer method: `transaction-proof` in `instrument` mode
 *   - Asset delivery method: `near-intents` (`EXACT_OUTPUT` via NEAR Intents 1Click)
 *   - Supports Stellar Mainnet (`stellar:pubnet` with `depositMode: "MEMO"` + `extra.depositMemo`),
 *     Base, Arbitrum, Solana, and NEAR origins settling into Switch `base:usdc` -> Nigerian bank NGN.
 */

export const X402_VERSION = 2 as const;
export const X402_UNRESOLVED_PAY_TO = 'x402:unresolved' as const;
export const X402_TOKEN_DOMAIN = 'x402:exact:near-intents:operation-token:1' as const;
export const X402_KEY_ID = 'k1' as const;
export const X402_MAX_TIMEOUT_SECONDS = 30 * 60; // 30 minutes deposit window
export const X402_GRACE_SECONDS = 24 * 60 * 60; // 24-hour minimum presentation grace window
export const X402_MIN_NGN = 2_000;
export const X402_MAX_NGN = 50_000; // Pilot keyless safety cap per request

export const X402_SLIPPAGE_POLICY = {
  min: 10,
  max: 300,
  default: 50,
} as const;

export const X402_DESTINATION_NETWORK = 'eip155:8453' as const;
export const X402_DESTINATION_ASSET = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as const;

export interface X402OriginSpec {
  id: 'stellar-usdc' | 'stellar-xlm' | 'arbitrum-usdc' | 'base-usdc' | 'solana-usdc' | 'near-usdc';
  label: string;
  symbol: 'USDC' | 'XLM';
  network: string;
  asset: string;
  decimals: number;
  depositMode: 'MEMO' | 'SIMPLE';
  defaultSlippageBps: number;
  oneClickAssetId: string;
}

export const X402_ORIGINS: readonly X402OriginSpec[] = [
  {
    id: 'stellar-usdc',
    label: 'Stellar Mainnet USDC',
    symbol: 'USDC',
    network: 'stellar:pubnet',
    asset: 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75',
    decimals: 7,
    depositMode: 'MEMO',
    defaultSlippageBps: 100,
    oneClickAssetId: ONECLICK_ASSETS.STELLAR_USDC,
  },
  {
    id: 'stellar-xlm',
    label: 'Stellar Mainnet XLM',
    symbol: 'XLM',
    network: 'stellar:pubnet',
    asset: 'CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA',
    decimals: 7,
    depositMode: 'MEMO',
    defaultSlippageBps: 100,
    oneClickAssetId: ONECLICK_ASSETS.STELLAR_XLM,
  },
  {
    id: 'arbitrum-usdc',
    label: 'Arbitrum USDC',
    symbol: 'USDC',
    network: 'eip155:42161',
    asset: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
    decimals: 6,
    depositMode: 'SIMPLE',
    defaultSlippageBps: 50,
    oneClickAssetId: ONECLICK_ASSETS.ARBITRUM_USDC,
  },
  {
    id: 'base-usdc',
    label: 'Base USDC',
    symbol: 'USDC',
    network: 'eip155:8453',
    asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    decimals: 6,
    depositMode: 'SIMPLE',
    defaultSlippageBps: 50,
    oneClickAssetId: ONECLICK_ASSETS.BASE_USDC,
  },
  {
    id: 'solana-usdc',
    label: 'Solana USDC',
    symbol: 'USDC',
    network: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    asset: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    decimals: 6,
    depositMode: 'SIMPLE',
    defaultSlippageBps: 50,
    oneClickAssetId: ONECLICK_ASSETS.SOLANA_USDC,
  },
  {
    id: 'near-usdc',
    label: 'NEAR Mainnet USDC',
    symbol: 'USDC',
    network: 'near:mainnet',
    asset: '17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1',
    decimals: 6,
    depositMode: 'SIMPLE',
    defaultSlippageBps: 50,
    oneClickAssetId: ONECLICK_ASSETS.NEAR_USDC,
  },
] as const;

export interface X402Destination {
  network: string;
  asset: string;
  amount: string;
  recipient: string;
}

export interface X402AcceptEntry {
  scheme: 'exact';
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: {
    assetTransferMethod: 'transaction-proof';
    bindingMode: 'instrument';
    assetDeliveryMethod: 'near-intents';
    paymentFlow: 'upfront';
    destination: X402Destination;
    refundDeadline?: string;
    operationToken?: string;
    depositMemo?: string;
  };
}

export interface X402PaymentRequired {
  x402Version: 2;
  resource: {
    url: string;
    description: string;
    mimeType: string;
  };
  accepts: X402AcceptEntry[];
}

export interface X402QuotePayload {
  x402Version: 2;
  resource: { url: string };
  accepted: X402AcceptEntry;
  payload: {
    type: 'quote';
    refundTo: string;
    slippageTolerance?: number;
  };
}

export interface X402TransferPayload {
  x402Version: 2;
  resource: { url: string };
  accepted: X402AcceptEntry;
  payload: {
    transactionId: string;
  };
}

export type X402DecodedSignature =
  | { kind: 'quote'; data: X402QuotePayload }
  | { kind: 'transfer'; data: X402TransferPayload };

// Process-scoped fallback secret only if neither X402_TOKEN_SECRET nor SWITCH_API_KEY is configured
const globalForX402 = globalThis as unknown as {
  __nogahX402FallbackSecret?: string;
  __nogahX402RateLimits?: Map<string, number[]>;
};

export function getX402TokenSecret(): string {
  const explicit = process.env.X402_TOKEN_SECRET?.trim();
  if (explicit) return explicit;
  const switchKey = process.env.SWITCH_API_KEY?.trim();
  if (switchKey) {
    return createHmac('sha256', 'nogah:x402:token:key:v1').update(switchKey).digest('hex');
  }
  if (!globalForX402.__nogahX402FallbackSecret) {
    globalForX402.__nogahX402FallbackSecret = randomBytes(32).toString('hex');
  }
  return globalForX402.__nogahX402FallbackSecret;
}

/**
 * Per-IP rate limiter for live quote allocations (x402 PR #3370 Resource Server requirement).
 * Allows up to 8 live deposit-address allocations per IP per 5-minute sliding window.
 */
export function checkQuoteRateLimit(ip: string): { allowed: boolean; retryAfterSeconds: number } {
  const windowMs = 5 * 60_000;
  const maxQuotes = 8;
  const now = Date.now();
  if (!globalForX402.__nogahX402RateLimits) {
    globalForX402.__nogahX402RateLimits = new Map();
  }
  const map = globalForX402.__nogahX402RateLimits;
  const key = ip.trim() || 'unknown';
  const recent = (map.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxQuotes) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    map.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }
  recent.push(now);
  map.set(key, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * RFC 8785 JSON Canonicalization Scheme (JCS) deterministic serializer.
 * Sorts object keys lexicographically by UTF-16 code units with no extra whitespace.
 */
export function jcsStringify(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => jcsStringify(item === undefined ? null : item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${jcsStringify(record[k])}`).join(',')}}`;
  }
  return 'null';
}

export function encodeX402Header(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
}

export function findOriginSpec(network: string, asset: string): X402OriginSpec | undefined {
  const normNet = network.trim();
  const normAsset = asset.trim();
  return X402_ORIGINS.find(
    (o) =>
      o.network === normNet &&
      (o.asset === normAsset ||
        (normNet.startsWith('eip155:') && o.asset.toLowerCase() === normAsset.toLowerCase()))
  );
}

export function findOriginById(id?: string | null): X402OriginSpec | undefined {
  if (!id?.trim()) return undefined;
  const norm = id.trim().toLowerCase();
  return X402_ORIGINS.find((o) => o.id === norm || o.network.toLowerCase() === norm);
}

/** Validates a refund address on the given CAIP-2 origin network. */
export function isValidAddressForNetwork(network: string, address: string): boolean {
  const addr = address.trim();
  if (!addr) return false;
  if (network === 'stellar:pubnet') return isStellarPublicKey(addr);
  if (network.startsWith('eip155:')) return /^0x[a-fA-F0-9]{40}$/.test(addr);
  if (network.startsWith('solana:')) return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
  if (network === 'near:mainnet') {
    return (
      /^[0-9a-f]{64}$/.test(addr) ||
      (/^[a-z0-9._-]{2,64}$/.test(addr) && !addr.startsWith('.') && !addr.endsWith('.'))
    );
  }
  return false;
}

export function clampSlippageBps(requested: unknown, defaultBps: number): number {
  const n = typeof requested === 'number' && Number.isFinite(requested) ? Math.round(requested) : defaultBps;
  return Math.min(X402_SLIPPAGE_POLICY.max, Math.max(X402_SLIPPAGE_POLICY.min, n));
}

export function buildSupportedResponse() {
  const uniqueNetworks = Array.from(new Set(X402_ORIGINS.map((o) => o.network)));
  return {
    x402Version: X402_VERSION,
    spec: 'https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_nearintents.md',
    kinds: uniqueNetworks.map((network) => ({
      x402Version: X402_VERSION,
      scheme: 'exact',
      network,
      extra: {
        'transaction-proof': { bindingModes: ['instrument'] },
        'near-intents': {
          slippageTolerance: { ...X402_SLIPPAGE_POLICY },
        },
      },
    })),
    origins: X402_ORIGINS.map((o) => ({
      id: o.id,
      label: o.label,
      network: o.network,
      asset: o.asset,
      symbol: o.symbol,
      decimals: o.decimals,
      depositMode: o.depositMode,
    })),
    destination: {
      network: X402_DESTINATION_NETWORK,
      asset: X402_DESTINATION_ASSET,
      fiatCorridor: 'NGN (367 Nigerian Banks via Switch)',
    },
  };
}

/** Computes indicative origin-asset base units from destination USD minor units (6 decimals). */
export function computeIndicativeOriginAmount(
  origin: X402OriginSpec,
  destinationUsdcMinor: string,
  xlmUsdPrice: number
): string {
  const destUsdc = Number(destinationUsdcMinor) / 1_000_000;
  // Add modest ~1.2% indicative buffer for solver spread + slippage
  const bufferedUsd = destUsdc * (origin.symbol === 'XLM' ? 1.02 : 1.012);
  const originUnits =
    origin.symbol === 'XLM'
      ? bufferedUsd / Math.max(0.01, xlmUsdPrice)
      : bufferedUsd;
  const scale = 10 ** origin.decimals;
  return String(Math.max(1, Math.ceil(originUnits * scale)));
}

export function buildDestination(payment: StoredX402Payment): X402Destination {
  return {
    network: X402_DESTINATION_NETWORK,
    asset: X402_DESTINATION_ASSET,
    amount: payment.destinationBaseUsdcMinor,
    recipient: payment.switchDepositAddress || X402_UNRESOLVED_PAY_TO,
  };
}

export function buildUnquotedEntry(
  origin: X402OriginSpec,
  payment: StoredX402Payment,
  xlmUsdPrice: number
): X402AcceptEntry {
  return {
    scheme: 'exact',
    network: origin.network,
    amount: computeIndicativeOriginAmount(origin, payment.destinationBaseUsdcMinor, xlmUsdPrice),
    asset: origin.asset,
    payTo: X402_UNRESOLVED_PAY_TO,
    maxTimeoutSeconds: X402_MAX_TIMEOUT_SECONDS,
    extra: {
      assetTransferMethod: 'transaction-proof',
      bindingMode: 'instrument',
      assetDeliveryMethod: 'near-intents',
      paymentFlow: 'upfront',
      destination: buildDestination(payment),
    },
  };
}

export function buildFirstChallenge(
  payment: StoredX402Payment,
  resourceUrl: string,
  xlmUsdPrice: number
): X402PaymentRequired {
  const filtered = payment.originNetworkFilter
    ? X402_ORIGINS.filter(
        (o) =>
          o.id === payment.originNetworkFilter ||
          o.network === payment.originNetworkFilter
      )
    : X402_ORIGINS;
  const origins = filtered.length > 0 ? filtered : X402_ORIGINS;
  return {
    x402Version: X402_VERSION,
    resource: {
      url: resourceUrl,
      description: `Pay ₦${payment.amountNgn.toLocaleString('en-NG')} to ${payment.accountName} (${payment.bankName}) via Nogah x402 + NEAR Intents`,
      mimeType: 'application/json',
    },
    accepts: origins.map((origin) => buildUnquotedEntry(origin, payment, xlmUsdPrice)),
  };
}

/**
 * Generates an x402 PR #3370 `operationToken` (`k1.<expiry>.<unpadded_base64url_mac>`)
 * using RFC 8785 JCS canonicalization over the exact 10-member binding object.
 */
export function mintOperationToken(params: {
  secret: string;
  network: string;
  payTo: string;
  depositMemo?: string;
  asset: string;
  amount: string;
  requestHash?: string;
  resourceUrl: string;
  destination: X402Destination;
  expiryUnixSeconds: number;
}): string {
  const binding = {
    domain: X402_TOKEN_DOMAIN,
    network: params.network,
    payTo: params.payTo,
    depositMemo: params.depositMemo ?? '',
    asset: params.asset,
    amount: params.amount,
    requestHash: params.requestHash ?? '',
    resource: params.resourceUrl,
    destination: {
      network: params.destination.network,
      asset: params.destination.asset,
      amount: params.destination.amount,
      recipient: params.destination.recipient,
    },
    expiry: String(params.expiryUnixSeconds),
  };
  const canonical = jcsStringify(binding);
  const mac = createHmac('sha256', params.secret)
    .update(canonical, 'utf8')
    .digest('base64url');
  return `${X402_KEY_ID}.${params.expiryUnixSeconds}.${mac}`;
}

export function verifyOperationToken(params: {
  secret: string;
  token: string;
  accepted: X402AcceptEntry;
  resourceUrl: string;
  destination: X402Destination;
  nowMs?: number;
}): { ok: true; expiryUnixSeconds: number } | { ok: false; errorReason: 'invalid_exact_transaction_proof_credential' } {
  const parts = params.token.split('.');
  if (parts.length !== 3) {
    return { ok: false, errorReason: 'invalid_exact_transaction_proof_credential' };
  }
  const [keyId, expiryText] = parts;
  if (keyId !== X402_KEY_ID) {
    return { ok: false, errorReason: 'invalid_exact_transaction_proof_credential' };
  }
  const expiry = Number(expiryText);
  if (!Number.isSafeInteger(expiry) || expiry <= 0) {
    return { ok: false, errorReason: 'invalid_exact_transaction_proof_credential' };
  }
  const expected = mintOperationToken({
    secret: params.secret,
    network: params.accepted.network,
    payTo: params.accepted.payTo,
    depositMemo: params.accepted.extra.depositMemo ?? '',
    asset: params.accepted.asset,
    amount: params.accepted.amount,
    requestHash: '',
    resourceUrl: params.resourceUrl,
    destination: params.destination,
    expiryUnixSeconds: expiry,
  });
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(params.token, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, errorReason: 'invalid_exact_transaction_proof_credential' };
  }
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  if (nowSec > expiry) {
    return { ok: false, errorReason: 'invalid_exact_transaction_proof_credential' };
  }
  return { ok: true, expiryUnixSeconds: expiry };
}

export function buildQuotedChallenge(params: {
  secret: string;
  origin: X402OriginSpec;
  payment: StoredX402Payment;
  resourceUrl: string;
  depositAddress: string;
  amountIn: string;
  refundDeadlineIso: string;
  depositMemo?: string;
}): {
  challenge: X402PaymentRequired;
  operationToken: string;
  expiryUnixSeconds: number;
} {
  const destination = buildDestination(params.payment);
  const deadlineSec = Math.floor(new Date(params.refundDeadlineIso).getTime() / 1000);
  const expiryUnixSeconds = deadlineSec + X402_GRACE_SECONDS;
  const operationToken = mintOperationToken({
    secret: params.secret,
    network: params.origin.network,
    payTo: params.depositAddress,
    depositMemo: params.depositMemo ?? '',
    asset: params.origin.asset,
    amount: params.amountIn,
    resourceUrl: params.resourceUrl,
    destination,
    expiryUnixSeconds,
  });

  const quotedEntry: X402AcceptEntry = {
    scheme: 'exact',
    network: params.origin.network,
    amount: params.amountIn,
    asset: params.origin.asset,
    payTo: params.depositAddress,
    maxTimeoutSeconds: X402_MAX_TIMEOUT_SECONDS,
    extra: {
      assetTransferMethod: 'transaction-proof',
      bindingMode: 'instrument',
      assetDeliveryMethod: 'near-intents',
      paymentFlow: 'upfront',
      destination,
      refundDeadline: params.refundDeadlineIso,
      operationToken,
      ...(params.depositMemo ? { depositMemo: params.depositMemo } : {}),
    },
  };

  return {
    operationToken,
    expiryUnixSeconds,
    challenge: {
      x402Version: X402_VERSION,
      resource: {
        url: params.resourceUrl,
        description: `Pay ₦${params.payment.amountNgn.toLocaleString('en-NG')} to ${params.payment.accountName} (${params.payment.bankName}) via Nogah x402 + NEAR Intents`,
        mimeType: 'application/json',
      },
      accepts: [quotedEntry],
    },
  };
}

/**
 * Decodes a base64 `PAYMENT-SIGNATURE` header into either a PR #3370 `quote` payload
 * or a `transaction-proof` transfer payload (`{ transactionId }`).
 */
export function decodePaymentSignature(header: string): X402DecodedSignature | null {
  try {
    const raw = JSON.parse(Buffer.from(header.trim(), 'base64').toString('utf8')) as Record<
      string,
      unknown
    >;
    if (!raw || raw.x402Version !== 2) return null;
    const resource = raw.resource as { url?: unknown } | undefined;
    const accepted = raw.accepted as X402AcceptEntry | undefined;
    const payload = raw.payload as Record<string, unknown> | undefined;
    if (!resource || typeof resource.url !== 'string' || !resource.url.trim()) return null;
    if (!accepted || typeof accepted !== 'object' || accepted.scheme !== 'exact') return null;
    if (
      typeof accepted.network !== 'string' ||
      typeof accepted.asset !== 'string' ||
      typeof accepted.payTo !== 'string' ||
      !accepted.extra ||
      accepted.extra.assetTransferMethod !== 'transaction-proof' ||
      accepted.extra.bindingMode !== 'instrument' ||
      accepted.extra.assetDeliveryMethod !== 'near-intents' ||
      accepted.extra.paymentFlow !== 'upfront'
    ) {
      return null;
    }
    if (!payload || typeof payload !== 'object') return null;

    if (payload.type === 'quote') {
      if (typeof payload.refundTo !== 'string' || !payload.refundTo.trim()) return null;
      return {
        kind: 'quote',
        data: {
          x402Version: 2,
          resource: { url: resource.url },
          accepted,
          payload: {
            type: 'quote',
            refundTo: payload.refundTo.trim(),
            ...(typeof payload.slippageTolerance === 'number'
              ? { slippageTolerance: payload.slippageTolerance }
              : {}),
          },
        },
      };
    }

    if (typeof payload.transactionId === 'string' && payload.transactionId.trim().length >= 8) {
      return {
        kind: 'transfer',
        data: {
          x402Version: 2,
          resource: { url: resource.url },
          accepted,
          payload: { transactionId: payload.transactionId.trim() },
        },
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function consumptionKey(accepted: X402AcceptEntry): string {
  const memo = accepted.extra.depositMemo?.trim();
  return memo
    ? `${accepted.network}:${accepted.payTo}:${memo}`
    : `${accepted.network}:${accepted.payTo}`;
}

export function buildSuccessReceipt(params: {
  accepted: X402AcceptEntry;
  transactionId: string;
  payer?: string;
  destinationTxHash?: string;
  destinationAmount: string;
}) {
  return {
    success: true,
    network: params.accepted.network,
    transaction: params.transactionId,
    ...(params.payer ? { payer: params.payer } : {}),
    amount: params.accepted.amount,
    extra: {
      destinationNetwork: X402_DESTINATION_NETWORK,
      ...(params.destinationTxHash ? { destinationTxHash: params.destinationTxHash } : {}),
      destinationAmount: params.destinationAmount,
    },
  };
}

export function buildPendingReceipt(params: {
  network: string;
  transactionId: string;
  status: string;
}) {
  return {
    success: false,
    errorReason: 'settlement_pending' as const,
    network: params.network,
    transaction: params.transactionId,
    extra: { status: params.status },
  };
}

export function buildFailedReceipt(params: {
  network: string;
  status: string;
  refundTo?: string;
}) {
  return {
    success: false,
    errorReason: 'invalid_exact_near_intents_payment_failed' as const,
    network: params.network,
    transaction: '',
    extra: {
      status: params.status,
      ...(params.refundTo ? { refundTo: params.refundTo } : {}),
    },
  };
}
