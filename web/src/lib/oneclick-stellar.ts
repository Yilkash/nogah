/**
 * NEAR Intents 1Click API client for Stellar Mainnet (USDC & XLM) <-> Base Mainnet USDC.
 *
 * Verified live against https://1click.chaindefuser.com/v0/tokens and /v0/quote:
 *   - Stellar USDC (Circle GA5ZSE...): nep245:v2_1.omni.hot.tg:1100_111bzQBB65GxAPAVoxqmMcgYo5oS3txhqs1Uh1cgahKQUeTUq1TJu (7 decimals)
 *   - Stellar XLM  (Native):           nep245:v2_1.omni.hot.tg:1100_111bzQBB5v7AhLyPMDwS8uJgQV24KaAPXtwyVWu2KXbbfQU6NXRCz (7 decimals)
 *   - Base USDC    (0x8335...2913):    nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near (6 decimals)
 *
 * Stellar origin swaps use depositMode: "MEMO" and require a MEMO_TEXT transaction memo
 * matching quote.depositMemo when sending to quote.depositAddress.
 */

const ONECLICK_BASE_URL = (
  process.env.ONECLICK_API_URL?.trim() || 'https://1click.chaindefuser.com'
).replace(/\/+$/, '');

export const ONECLICK_ASSETS = {
  BASE_USDC: 'nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near',
  STELLAR_USDC:
    'nep245:v2_1.omni.hot.tg:1100_111bzQBB65GxAPAVoxqmMcgYo5oS3txhqs1Uh1cgahKQUeTUq1TJu',
  STELLAR_XLM:
    'nep245:v2_1.omni.hot.tg:1100_111bzQBB5v7AhLyPMDwS8uJgQV24KaAPXtwyVWu2KXbbfQU6NXRCz',
  ARBITRUM_USDC: 'nep141:arb-0xaf88d065e77c8cc2239327c5edb3a432268e5831.omft.near',
  SOLANA_USDC: 'nep141:sol-5ce3bf3a31af18be40ba30f721101b4341690186.omft.near',
  NEAR_USDC: 'nep141:17208628f84f5d6ad33f0da3bbbeb27ffcb398eac501a31bd6ad2011e36133a1',
} as const;

export type StellarIntentAsset = 'USDC' | 'XLM';

export interface OneClickQuote {
  amountIn: string;
  amountInFormatted: string;
  amountInUsd: string;
  minAmountIn?: string;
  amountOut: string;
  amountOutFormatted: string;
  amountOutUsd: string;
  minAmountOut?: string;
  timeEstimate: number;
  deadline?: string;
  /** The refund deadline sent in the quote request (per x402 PR #3370 timing rules). */
  requestedDeadline?: string;
  depositAddress?: string;
  depositMemo?: string;
}

export interface OneClickStatusResult {
  status: string;
  updatedAt?: string;
  amountInFormatted?: string | null;
  amountOutFormatted?: string | null;
  originChainTxHashes: string[];
  destinationChainTxHashes: string[];
  refundReason?: string | null;
  quoteRequest?: {
    recipient?: string;
    destinationAsset?: string;
    amount?: string;
    refundTo?: string;
  } | null;
}

function stellarAssetId(asset: StellarIntentAsset): string {
  return asset === 'XLM' ? ONECLICK_ASSETS.STELLAR_XLM : ONECLICK_ASSETS.STELLAR_USDC;
}

function toMinorUnits(amount: number, decimals: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be greater than zero.');
  }
  const fixed = amount.toFixed(decimals);
  const [whole, frac = ''] = fixed.split('.');
  const scale = 10n ** BigInt(decimals);
  const minor = BigInt(whole) * scale + BigInt(frac.padEnd(decimals, '0').slice(0, decimals));
  if (minor <= 0n) throw new Error('Amount is too small.');
  return minor.toString();
}

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const jwt = process.env.ONECLICK_JWT?.trim();
  if (jwt) {
    headers.Authorization = `Bearer ${jwt}`;
  }
  return headers;
}

async function callOneClick<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: Record<string, unknown>
): Promise<T> {
  const res = await fetch(`${ONECLICK_BASE_URL}${path}`, {
    method,
    headers: buildHeaders(),
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    message?: string;
    error?: string;
  } & T;

  if (!res.ok) {
    const rawMsg = String(json?.message || json?.error || `1Click API error (${res.status})`);
    if (/trustline/i.test(rawMsg)) {
      throw new Error(
        'Your Stellar Mainnet account needs an active Circle USDC trustline before receiving USDC. Enable the USDC trustline in your wallet, or choose XLM as the deposit asset.'
      );
    }
    throw new Error(rawMsg.split('\n')[0].trim());
  }
  return json;
}

/**
 * Quotes or creates an intent: Base USDC (from Switch on-ramp) -> Stellar Mainnet USDC or XLM.
 * Uses FLEX_INPUT so minor Switch payout variance settles cleanly to the user's Stellar wallet.
 */
export async function quoteBaseUsdcToStellar(params: {
  destinationAsset: StellarIntentAsset;
  amountBaseUsdc: number;
  recipientStellarAddress: string;
  refundBaseAddress: string;
  dry: boolean;
}): Promise<OneClickQuote> {
  const deadline = new Date(Date.now() + 45 * 60_000).toISOString();
  const data = await callOneClick<{ quote?: OneClickQuote }>('POST', '/v0/quote', {
    dry: params.dry,
    swapType: 'FLEX_INPUT',
    slippageTolerance: 200,
    originAsset: ONECLICK_ASSETS.BASE_USDC,
    depositType: 'ORIGIN_CHAIN',
    destinationAsset: stellarAssetId(params.destinationAsset),
    amount: toMinorUnits(params.amountBaseUsdc, 6),
    refundTo: params.refundBaseAddress,
    refundType: 'ORIGIN_CHAIN',
    recipient: params.recipientStellarAddress,
    recipientType: 'DESTINATION_CHAIN',
    deadline,
  });

  if (!data.quote) {
    throw new Error('1Click did not return a settlement quote for Stellar.');
  }
  if (!params.dry && !data.quote.depositAddress) {
    throw new Error('1Click did not return a Base USDC settlement address.');
  }
  return data.quote;
}

/**
 * Quotes or creates an intent: Stellar Mainnet USDC or XLM -> exact Base USDC at Switch deposit address.
 * Uses depositMode: "MEMO" and EXACT_OUTPUT so Switch receives the exact required Base USDC.
 */
export async function quoteStellarToBaseUsdc(params: {
  originAsset: StellarIntentAsset;
  targetBaseUsdc: number;
  refundStellarAddress: string;
  recipientBaseAddress: string;
  dry: boolean;
}): Promise<OneClickQuote> {
  const deadline = new Date(Date.now() + 30 * 60_000).toISOString();
  const data = await callOneClick<{ quote?: OneClickQuote }>('POST', '/v0/quote', {
    dry: params.dry,
    depositMode: 'MEMO',
    swapType: 'EXACT_OUTPUT',
    slippageTolerance: 100,
    originAsset: stellarAssetId(params.originAsset),
    depositType: 'ORIGIN_CHAIN',
    destinationAsset: ONECLICK_ASSETS.BASE_USDC,
    amount: toMinorUnits(params.targetBaseUsdc, 6),
    refundTo: params.refundStellarAddress,
    refundType: 'ORIGIN_CHAIN',
    recipient: params.recipientBaseAddress,
    recipientType: 'DESTINATION_CHAIN',
    deadline,
  });

  if (!data.quote) {
    throw new Error('1Click did not return a Stellar withdrawal route.');
  }
  if (!params.dry && (!data.quote.depositAddress || !data.quote.depositMemo)) {
    throw new Error('1Click did not return a Stellar deposit address and memo.');
  }
  return data.quote;
}

/**
 * Quotes an EXACT_INPUT Stellar USDC/XLM -> Base USDC preview (for estimating NGN payout from user's exact input amount).
 */
export async function previewStellarInputToBaseUsdc(params: {
  originAsset: StellarIntentAsset;
  amountStellar: number;
  refundStellarAddress: string;
  recipientBaseAddress: string;
}): Promise<OneClickQuote> {
  const deadline = new Date(Date.now() + 30 * 60_000).toISOString();
  const data = await callOneClick<{ quote?: OneClickQuote }>('POST', '/v0/quote', {
    dry: true,
    depositMode: 'MEMO',
    swapType: 'EXACT_INPUT',
    slippageTolerance: 150,
    originAsset: stellarAssetId(params.originAsset),
    depositType: 'ORIGIN_CHAIN',
    destinationAsset: ONECLICK_ASSETS.BASE_USDC,
    amount: toMinorUnits(params.amountStellar, 7),
    refundTo: params.refundStellarAddress,
    refundType: 'ORIGIN_CHAIN',
    recipient: params.recipientBaseAddress,
    recipientType: 'DESTINATION_CHAIN',
    deadline,
  });
  if (!data.quote) {
    throw new Error('1Click did not return a preview quote.');
  }
  return data.quote;
}

/**
 * Notifies 1Click immediately after broadcasting the Stellar deposit transaction to accelerate solver execution.
 */
export async function submitOneClickDeposit(params: {
  txHash: string;
  depositAddress: string;
  memo?: string;
}): Promise<{ ok: boolean }> {
  await callOneClick<Record<string, unknown>>('POST', '/v0/deposit/submit', {
    txHash: params.txHash.trim(),
    depositAddress: params.depositAddress.trim(),
    ...(params.memo ? { memo: params.memo.trim() } : {}),
  });
  return { ok: true };
}

/**
 * Generic cross-chain EXACT_OUTPUT quote into Base Mainnet USDC via NEAR Intents 1Click.
 * Used by Nogah's merged x402 v2 (`exact` + `near-intents` `upfront`) payment endpoint.
 */
export async function quoteCrossChainToBaseUsdc(params: {
  originAssetId: string;
  depositMode: 'SIMPLE' | 'MEMO';
  destinationAmountMinor: string;
  refundTo: string;
  recipientBaseAddress: string;
  slippageToleranceBps: number;
  maxTimeoutSeconds: number;
  dry: boolean;
}): Promise<OneClickQuote> {
  const requestedDeadline = new Date(
    Date.now() + Math.max(60, params.maxTimeoutSeconds) * 1000
  ).toISOString();
  const data = await callOneClick<{ quote?: OneClickQuote }>('POST', '/v0/quote', {
    dry: params.dry,
    depositMode: params.depositMode,
    swapType: 'EXACT_OUTPUT',
    slippageTolerance: Math.min(300, Math.max(10, Math.round(params.slippageToleranceBps))),
    originAsset: params.originAssetId,
    depositType: 'ORIGIN_CHAIN',
    destinationAsset: ONECLICK_ASSETS.BASE_USDC,
    amount: params.destinationAmountMinor,
    refundTo: params.refundTo.trim(),
    refundType: 'ORIGIN_CHAIN',
    recipient: params.recipientBaseAddress.trim(),
    recipientType: 'DESTINATION_CHAIN',
    deadline: requestedDeadline,
  });

  if (!data.quote) {
    throw new Error('1Click did not return a cross-chain settlement quote.');
  }
  if (!params.dry && !data.quote.depositAddress) {
    throw new Error('1Click did not return a deposit address.');
  }
  if (!params.dry && params.depositMode === 'MEMO' && !data.quote.depositMemo) {
    throw new Error('1Click did not return a required depositMemo for this origin network.');
  }
  return { ...data.quote, requestedDeadline };
}

/**
 * Polls live 1Click intent execution status by depositAddress (and depositMemo for Stellar-origin swaps).
 */
export async function getOneClickStatus(params: {
  depositAddress: string;
  depositMemo?: string | null;
}): Promise<OneClickStatusResult> {
  const qs = new URLSearchParams({ depositAddress: params.depositAddress.trim() });
  if (params.depositMemo?.trim()) {
    qs.set('depositMemo', params.depositMemo.trim());
  }
  const data = await callOneClick<{
    status?: string;
    updatedAt?: string;
    quoteResponse?: {
      quoteRequest?: {
        recipient?: string;
        destinationAsset?: string;
        amount?: string;
        refundTo?: string;
      };
    };
    swapDetails?: {
      amountInFormatted?: string | null;
      amountOutFormatted?: string | null;
      refundReason?: string | null;
      originChainTxHashes?: Array<string | { hash?: string }>;
      destinationChainTxHashes?: Array<string | { hash?: string }>;
    };
  }>('GET', `/v0/status?${qs.toString()}`);

  const extractHashes = (arr?: Array<string | { hash?: string }>): string[] =>
    Array.isArray(arr)
      ? arr
          .map((item) => (typeof item === 'string' ? item : item?.hash || ''))
          .filter(Boolean)
      : [];

  return {
    status: String(data.status || 'PENDING_DEPOSIT'),
    updatedAt: data.updatedAt,
    amountInFormatted: data.swapDetails?.amountInFormatted ?? null,
    amountOutFormatted: data.swapDetails?.amountOutFormatted ?? null,
    originChainTxHashes: extractHashes(data.swapDetails?.originChainTxHashes),
    destinationChainTxHashes: extractHashes(data.swapDetails?.destinationChainTxHashes),
    refundReason: data.swapDetails?.refundReason ?? null,
    quoteRequest: data.quoteResponse?.quoteRequest ?? null,
  };
}
