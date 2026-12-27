import { NextRequest, NextResponse } from 'next/server';
import { Horizon, StrKey } from '@stellar/stellar-sdk';
import { STELLAR_NETWORKS } from '@/lib/stellar';
import {
  findStellarMultichainRail,
  type StellarMultichainRail,
} from '@/lib/multichain-rails';
import { getOneClickStatus, ONECLICK_ASSETS } from '@/lib/oneclick-stellar';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ONECLICK_BASE_URL = (
  process.env.ONECLICK_API_URL?.trim() || 'https://1click.chaindefuser.com'
).replace(/\/+$/, '');

function toMinorUnits(amount: number, decimals: number): string {
  const fixed = amount.toFixed(Math.min(decimals, 8));
  const [whole, frac = ''] = fixed.split('.');
  const padded = frac.padEnd(decimals, '0').slice(0, decimals);
  const scale = 10n ** BigInt(decimals);
  const minor = BigInt(whole || '0') * scale + BigInt(padded || '0');
  if (minor <= 0n) throw new Error('Amount must be greater than zero.');
  return minor.toString();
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
  } catch {
    return { funded: false, hasUsdcTrustline: false };
  }
}

async function createDirectStellarQuote(params: {
  rail: StellarMultichainRail;
  amount: number;
  recipientStellarAddress: string;
}) {
  const deadline = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const jwt = process.env.ONECLICK_JWT?.trim();
  if (jwt) headers.Authorization = `Bearer ${jwt}`;

  const refundTo =
    params.rail.isEvm &&
    process.env.SWITCH_REFUND_BASE_ADDRESS &&
    /^0x[0-9a-fA-F]{40}$/.test(process.env.SWITCH_REFUND_BASE_ADDRESS.trim())
      ? process.env.SWITCH_REFUND_BASE_ADDRESS.trim()
      : params.rail.fallbackRefundAddress;

  const res = await fetch(`${ONECLICK_BASE_URL}/v0/quote`, {
    method: 'POST',
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(16_000),
    body: JSON.stringify({
      dry: false,
      swapType: 'EXACT_INPUT',
      slippageTolerance: 100,
      originAsset: params.rail.assetId,
      depositType: 'ORIGIN_CHAIN',
      destinationAsset: ONECLICK_ASSETS.STELLAR_USDC,
      amount: toMinorUnits(params.amount, params.rail.decimals),
      refundTo,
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

  return {
    depositAddress: q.depositAddress,
    amountInFormatted: q.amountInFormatted || params.amount.toFixed(2),
    amountOutFormatted: q.amountOutFormatted || params.amount.toFixed(2),
    timeEstimate: Number(q.timeEstimate) || 35,
    deadline: q.deadline || deadline,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      railId?: string;
      amount?: number;
      recipient?: string;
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
          error: `Minimum deposit on ${rail.chain} (${rail.token}) is $${rail.minUsd}.`,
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

    const acctStatus = await checkStellarUsdcReady(recipient);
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

    const quote = await createDirectStellarQuote({
      rail,
      amount: Number(amount.toFixed(2)),
      recipientStellarAddress: recipient,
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
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Could not start cross-chain deposit.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function GET(req: NextRequest) {
  const depositAddress = req.nextUrl.searchParams.get('depositAddress')?.trim();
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

    return NextResponse.json(
      {
        ok: true,
        status: upper,
        normalized,
        amountOutFormatted: st.amountOutFormatted ?? null,
        originTxHash: st.originChainTxHashes[0] || null,
        destinationTxHash: st.destinationChainTxHashes[0] || null,
        refundReason: st.refundReason ?? null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Could not check deposit status.';
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
