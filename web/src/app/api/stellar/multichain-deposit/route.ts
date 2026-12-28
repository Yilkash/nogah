import { NextRequest, NextResponse } from 'next/server';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { STELLAR_NETWORKS } from '@/lib/stellar';
import {
  findStellarMultichainRail,
  type StellarMultichainRail,
} from '@/lib/multichain-rails';
import { getOneClickStatus, ONECLICK_ASSETS } from '@/lib/oneclick-stellar';
import { isPlaceholderEvmAddress } from '@/lib/abuse-guards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ONECLICK_BASE_URL = (
  process.env.ONECLICK_API_URL?.trim() || 'https://1click.chaindefuser.com'
).replace(/\/+$/, '');

// Simple per-IP in-memory rate limiting for quote & status endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(req: NextRequest, bucket: string, max: number, windowMs: number): boolean {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'unknown';
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const cur = rateBuckets.get(key);
  if (!cur || now >= cur.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= max) return false;
  cur.count += 1;
  return true;
}

function toMinorUnits(amount: number, decimals: number): string {
  const fixed = amount.toFixed(Math.min(decimals, 8));
  const [whole, frac = ''] = fixed.split('.');
  const padded = frac.padEnd(decimals, '0').slice(0, decimals);
  const scale = 10n ** BigInt(decimals);
  const minor = BigInt(whole || '0') * scale + BigInt(padded || '0');
  if (minor <= 0n) throw new Error('Amount must be greater than zero.');
  return minor.toString();
}

function isValidOriginRefundAddress(rail: StellarMultichainRail, addr: string): boolean {
  const trimmed = addr.trim();
  if (!trimmed) return false;
  if (rail.isEvm) {
    return /^0x[0-9a-fA-F]{40}$/.test(trimmed) && !isPlaceholderEvmAddress(trimmed);
  }
  if (rail.chainShort === 'TRON') return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(trimmed);
  if (rail.chainShort === 'SOL') {
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed) && trimmed !== '11111111111111111111111111111111';
  }
  return false;
}

function resolveRefundAddress(
  rail: StellarMultichainRail,
  userRefundAddress?: string
): { address: string; isUserControlled: boolean } {
  const cleaned = (userRefundAddress || '').trim();
  if (cleaned) {
    if (!isValidOriginRefundAddress(rail, cleaned)) {
      throw new Error(`Enter a valid ${rail.chain} refund address, or leave it blank.`);
    }
    return { address: cleaned, isUserControlled: true };
  }

  const envCandidate = rail.isEvm
    ? process.env.MULTICHAIN_REFUND_EVM_ADDRESS?.trim() ||
      process.env.SWITCH_BASE_REFUND_ADDRESS?.trim() ||
      process.env.SWITCH_REFUND_BASE_ADDRESS?.trim() ||
      ''
    : rail.chainShort === 'TRON'
      ? process.env.MULTICHAIN_REFUND_TRON_ADDRESS?.trim() || ''
      : rail.chainShort === 'SOL'
        ? process.env.MULTICHAIN_REFUND_SOL_ADDRESS?.trim() || ''
        : '';

  if (envCandidate && isValidOriginRefundAddress(rail, envCandidate)) {
    return { address: envCandidate, isUserControlled: false };
  }

  if (rail.fallbackRefundAddress && isValidOriginRefundAddress(rail, rail.fallbackRefundAddress)) {
    return { address: rail.fallbackRefundAddress, isUserControlled: false };
  }

  throw new Error(
    `Enter your ${rail.chain} wallet address as the refund address so any failed transfer can be returned to you.`
  );
}

async function checkStellarUsdcReady(address: string): Promise<{
  funded: boolean;
  hasUsdcTrustline: boolean;
}> {
  try {
    const server = new Horizon.Server(STELLAR_NETWORKS.mainnet.horizonUrl);
    const acct = await server.loadAccount(address);
    const hasUsdcTrustline = acct.balances.some(
      (b) =>
        b.asset_type !== 'native' &&
        'asset_code' in b &&
        b.asset_code === 'USDC' &&
        b.asset_issuer === STELLAR_NETWORKS.mainnet.usdcIssuer
    );
    return { funded: true, hasUsdcTrustline };
  } catch (err) {
    const status =
      (err as { response?: { status?: number }; status?: number })?.response?.status ??
      (err as { status?: number })?.status;
    if (status === 404) {
      return { funded: false, hasUsdcTrustline: false };
    }
    throw new Error(
      'Could not reach Stellar Horizon to verify this wallet right now. Please try again in a moment.'
    );
  }
}

async function createDirectStellarQuote(params: {
  rail: StellarMultichainRail;
  amount: number;
  recipientStellarAddress: string;
  refundAddress: string;
  mode: 'deposit' | 'checkout';
}) {
  const deadline = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const jwt = process.env.ONECLICK_JWT?.trim();
  if (jwt) headers.Authorization = `Bearer ${jwt}`;

  // Checkout uses EXACT_OUTPUT (7-decimal Stellar USDC) so the merchant receives exact invoice USD.
  // Deposit uses EXACT_INPUT (origin token decimals) so the user sends the exact round amount they typed.
  const isCheckout = params.mode === 'checkout';
  const swapType = isCheckout ? 'EXACT_OUTPUT' : 'EXACT_INPUT';
  const amountMinor = isCheckout
    ? toMinorUnits(params.amount, 7)
    : toMinorUnits(params.amount, params.rail.decimals);

  const res = await fetch(`${ONECLICK_BASE_URL}/v0/quote`, {
    method: 'POST',
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(16_000),
    body: JSON.stringify({
      dry: false,
      swapType,
      slippageTolerance: 100,
      originAsset: params.rail.assetId,
      depositType: 'ORIGIN_CHAIN',
      destinationAsset: ONECLICK_ASSETS.STELLAR_USDC,
      amount: amountMinor,
      refundTo: params.refundAddress,
      refundType: 'ORIGIN_CHAIN',
      recipient: params.recipientStellarAddress,
      recipientType: 'DESTINATION_CHAIN',
      deadline,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    message?: string;
    error?: string;
    quote?: {
      depositAddress?: string;
      amountInFormatted?: string;
      amountOutFormatted?: string;
      timeEstimate?: number;
      deadline?: string;
    };
  };

  if (!res.ok) {
    const rawMsg = String(data?.message || data?.error || `Deposit quote failed (HTTP ${res.status}).`);
    if (/trustline/i.test(rawMsg)) {
      throw new Error(
        'This Stellar wallet needs an active Circle USDC trustline before receiving USDC.'
      );
    }
    throw new Error(rawMsg.split('\n')[0].trim());
  }

  const q = data.quote;
  if (!q?.depositAddress) {
    throw new Error('Could not generate a one-time deposit address. Please try again.');
  }

  // Cap UI countdown window at 30 minutes (1Click's q.deadline can be 72h+ for address TTL)
  const thirtyMinMs = Date.now() + 30 * 60 * 1000;
  const providerDeadlineMs = q.deadline ? Date.parse(q.deadline) : NaN;
  const effectiveDeadlineMs =
    Number.isFinite(providerDeadlineMs) && providerDeadlineMs > Date.now()
      ? Math.min(providerDeadlineMs, thirtyMinMs)
      : thirtyMinMs;

  return {
    depositAddress: q.depositAddress,
    amountInFormatted: q.amountInFormatted || params.amount.toFixed(2),
    amountOutFormatted: q.amountOutFormatted || params.amount.toFixed(2),
    timeEstimate: Number(q.timeEstimate) || 35,
    deadline: new Date(effectiveDeadlineMs).toISOString(),
  };
}

export async function POST(req: NextRequest) {
  if (!checkRateLimit(req, 'mc-post', 12, 60_000)) {
    return NextResponse.json(
      { ok: false, error: 'Too many quote requests. Please wait a moment and try again.' },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      railId?: string;
      amount?: number;
      recipient?: string;
      refundAddress?: string;
      mode?: 'deposit' | 'checkout';
    };

    const rail = findStellarMultichainRail(body.railId);
    if (!rail) {
      return NextResponse.json(
        { ok: false, error: 'Choose a supported deposit network and token.' },
        { status: 400 }
      );
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < rail.minUsd || amount > 50_000) {
      return NextResponse.json(
        {
          ok: false,
          error: `Minimum on ${rail.chain} (${rail.token}) is $${rail.minUsd}.`,
        },
        { status: 400 }
      );
    }

    const recipient = String(body.recipient || '').trim();
    if (!StrKey.isValidEd25519PublicKey(recipient)) {
      return NextResponse.json(
        { ok: false, error: 'Valid Stellar Mainnet address (G…) is required.' },
        { status: 400 }
      );
    }

    const refund = resolveRefundAddress(rail, body.refundAddress);

    let acctStatus: { funded: boolean; hasUsdcTrustline: boolean };
    try {
      acctStatus = await checkStellarUsdcReady(recipient);
    } catch (horizonErr) {
      return NextResponse.json(
        {
          ok: false,
          error:
            horizonErr instanceof Error
              ? horizonErr.message
              : 'Could not reach Stellar Horizon right now. Please retry.',
        },
        { status: 502 }
      );
    }

    if (!acctStatus.funded || !acctStatus.hasUsdcTrustline) {
      return NextResponse.json(
        {
          ok: false,
          error: !acctStatus.funded
            ? 'Activate your Stellar wallet first (free via Nogah) so it can receive native Circle USDC.'
            : 'Enable the Circle USDC trustline on your Stellar wallet before receiving USDC.',
        },
        { status: 400 }
      );
    }

    const mode: 'deposit' | 'checkout' = body.mode === 'checkout' ? 'checkout' : 'deposit';
    const quote = await createDirectStellarQuote({
      rail,
      amount: Number(amount.toFixed(2)),
      recipientStellarAddress: recipient,
      refundAddress: refund.address,
      mode,
    });

    return NextResponse.json({
      ok: true,
      deposit: {
        railId: rail.id,
        chain: rail.chain,
        token: rail.token,
        depositAddress: quote.depositAddress,
        amountIn: quote.amountInFormatted,
        expectedUsdc: Number(Number(quote.amountOutFormatted).toFixed(4)) || amount,
        timeEstimate: quote.timeEstimate,
        deadline: quote.deadline,
        recipient,
        usingCustomRefund: refund.isUserControlled,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Could not start cross-chain deposit.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function GET(req: NextRequest) {
  if (!checkRateLimit(req, 'mc-get', 60, 60_000)) {
    return NextResponse.json(
      { ok: false, error: 'Too many status requests. Slowing down briefly.' },
      { status: 429 }
    );
  }

  const depositAddress = req.nextUrl.searchParams.get('depositAddress')?.trim();
  const expectedRecipient = req.nextUrl.searchParams.get('expectedRecipient')?.trim() || null;

  if (!depositAddress) {
    return NextResponse.json(
      { ok: false, error: 'Missing depositAddress parameter.' },
      { status: 400 }
    );
  }

  try {
    const st = await getOneClickStatus({ depositAddress });
    const upper = st.status.toUpperCase();
    let normalized: 'waiting' | 'processing' | 'completed' | 'failed' = 'waiting';
    if (upper === 'SUCCESS') {
      normalized = 'completed';
    } else if (upper === 'PROCESSING' || upper === 'KNOWN_DEPOSIT_TX') {
      normalized = 'processing';
    } else if (upper === 'FAILED' || upper === 'REFUNDED' || upper === 'EXPIRED') {
      normalized = 'failed';
    }

    const quoteRecipient = st.quoteRequest?.recipient?.trim() || null;
    const quoteDestAsset = st.quoteRequest?.destinationAsset?.trim() || null;
    const recipientMatches =
      !expectedRecipient ||
      !quoteRecipient ||
      quoteRecipient === expectedRecipient;
    const assetMatches =
      !quoteDestAsset || quoteDestAsset === ONECLICK_ASSETS.STELLAR_USDC;

    return NextResponse.json(
      {
        ok: true,
        status: upper,
        normalized,
        amountOutFormatted: st.amountOutFormatted ?? null,
        originTxHash: st.originChainTxHashes[0] || null,
        destinationTxHash: st.destinationChainTxHashes[0] || null,
        refundReason: st.refundReason ?? null,
        recipient: quoteRecipient,
        recipientMatches: recipientMatches && assetMatches,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Could not check deposit status.';
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
