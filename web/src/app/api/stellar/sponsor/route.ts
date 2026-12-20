import { NextRequest, NextResponse } from 'next/server';
import {
  Keypair,
  Transaction,
  TransactionBuilder,
  Horizon,
  type Operation,
} from '@stellar/stellar-sdk';
import { STELLAR_NETWORKS, type StellarNetworkKey, explorerTxUrl } from '@/lib/stellar';

// Per-operation baseFee cap (0.001 XLM/op => <= 0.006 XLM total for 5 ops).
const MAX_TOTAL_FEE_STROOPS = 60_000;
const MAX_PER_OP_BASE_FEE = 10_000;
const RATE_WINDOW_MS = 10 * 60_000;
const MAX_SPONSORS_PER_WINDOW = 15;

const sponsorHits = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(bucket: string): boolean {
  const now = Date.now();
  const entry = sponsorHits.get(bucket);
  if (!entry || now >= entry.resetAt) {
    sponsorHits.set(bucket, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_SPONSORS_PER_WINDOW) {
    return false;
  }
  entry.count += 1;
  return true;
}

function isAllowedOperation(op: Operation, network: StellarNetworkKey): boolean {
  const net = STELLAR_NETWORKS[network];
  if (op.type === 'payment') {
    if (op.asset.isNative()) return true;
    return op.asset.code === net.usdcAssetCode && op.asset.issuer === net.usdcIssuer;
  }
  if (op.type === 'pathPaymentStrictReceive') {
    return (
      op.destAsset.code === net.usdcAssetCode && op.destAsset.issuer === net.usdcIssuer
    );
  }
  if (op.type === 'changeTrust') {
    return (
      'code' in op.line &&
      'issuer' in op.line &&
      op.line.code === net.usdcAssetCode &&
      op.line.issuer === net.usdcIssuer
    );
  }
  return false;
}

/**
 * Native Stellar Fee-Bump Gas Sponsorship endpoint.
 * Enforces strict operation allowlisting (XLM/Circle USDC payments, DEX USDC path
 * payments, Circle USDC trustlines), fee budgeting, and per-IP/per-source rate limits.
 */
export async function POST(req: NextRequest) {
  try {
    const sponsorSecret = process.env.STELLAR_SPONSOR_SECRET?.trim();
    if (!sponsorSecret) {
      return NextResponse.json(
        {
          ok: false,
          sponsored: false,
          error:
            'Fee-bump sponsorship is not enabled on this server (set STELLAR_SPONSOR_SECRET). Submitting with your own wallet fee (~0.00001 XLM) works directly.',
        },
        { status: 503 }
      );
    }

    const allowedOrigins = (process.env.NOGAH_ALLOWED_ORIGINS || process.env.STELPAY_ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const origin = req.headers.get('origin');
    if (allowedOrigins.length > 0 && (!origin || !allowedOrigins.includes(origin))) {
      return NextResponse.json(
        { ok: false, error: 'Origin not authorized for fee sponsorship.' },
        { status: 403 }
      );
    }

    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      'unknown';
    if (!checkRateLimit(`ip:${ip}`)) {
      return NextResponse.json(
        { ok: false, error: 'Fee-sponsorship rate limit reached. Try again shortly.' },
        { status: 429 }
      );
    }

    const body = (await req.json()) as {
      xdr?: string;
      network?: StellarNetworkKey;
    };
    const network: StellarNetworkKey = body.network === 'testnet' ? 'testnet' : 'mainnet';
    const xdr = (body.xdr || '').trim();
    if (!xdr || xdr.length > 16_384) {
      return NextResponse.json(
        { ok: false, error: 'Missing or oversized inner transaction XDR.' },
        { status: 400 }
      );
    }

    const net = STELLAR_NETWORKS[network];
    const parsed = TransactionBuilder.fromXDR(xdr, net.networkPassphrase);
    if (!(parsed instanceof Transaction)) {
      return NextResponse.json(
        { ok: false, error: 'Only inner Stellar Transactions can be fee-bumped.' },
        { status: 400 }
      );
    }
    if (parsed.operations.length === 0 || parsed.operations.length > 5) {
      return NextResponse.json(
        { ok: false, error: 'Sponsored transactions must contain 1–5 operations.' },
        { status: 400 }
      );
    }

    if (!checkRateLimit(`src:${parsed.source}`)) {
      return NextResponse.json(
        { ok: false, error: 'Account sponsorship quota reached for this window.' },
        { status: 429 }
      );
    }

    for (const op of parsed.operations) {
      if (!isAllowedOperation(op, network)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Fee sponsorship is restricted to XLM/Circle USDC payments, USDC path payments, and Circle USDC trustlines.',
          },
          { status: 403 }
        );
      }
    }

    const sponsorKeypair = Keypair.fromSecret(sponsorSecret);
    // buildFeeBumpTransaction takes per-operation baseFee (total envelope fee = baseFee * (ops + 1))
    const perOpBaseFee = Math.min(
      MAX_PER_OP_BASE_FEE,
      Math.max(100, Math.floor(MAX_TOTAL_FEE_STROOPS / (parsed.operations.length + 1)))
    );

    const feeBump = TransactionBuilder.buildFeeBumpTransaction(
      sponsorKeypair.publicKey(),
      String(perOpBaseFee),
      parsed,
      net.networkPassphrase
    );
    feeBump.sign(sponsorKeypair);

    const server = new Horizon.Server(net.horizonUrl);
    const submitted = await server.submitTransaction(feeBump);

    return NextResponse.json({
      ok: true,
      sponsored: true,
      network,
      sponsor: sponsorKeypair.publicKey(),
      txHash: submitted.hash,
      ledger: submitted.ledger,
      explorerUrl: explorerTxUrl(submitted.hash, network),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Fee-bump submission could not be completed.' },
      { status: 400 }
    );
  }
}
