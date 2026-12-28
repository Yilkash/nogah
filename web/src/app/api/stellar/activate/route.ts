import { NextRequest, NextResponse } from 'next/server';
import {
  Asset,
  Horizon,
  Operation,
  StrKey,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { STELLAR_NETWORKS, type StellarNetworkKey } from '@/lib/stellar';
import { getSponsorKeypair } from '@/lib/stellar-sponsor';
import { DISPOSABLE_EMAIL_ERROR, isDisposableEmail } from '@/lib/abuse-guards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Tight abuse guardrails: each new user locks 1.5 XLM as a sponsor-owned reserve (never spendable by the user).
const IP_WINDOW_MS = 60 * 60_000;
const MAX_ACTIVATIONS_PER_IP_HOUR = 3;
const ACCT_WINDOW_MS = 10 * 60_000;
const MAX_ATTEMPTS_PER_ACCOUNT = 2;

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkBucket(key: string, max: number, windowMs: number): boolean {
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

/**
 * Reports whether native Stellar CAP-33 sponsored activation is enabled on this server.
 */
export async function GET(req: NextRequest) {
  const network: StellarNetworkKey =
    req.nextUrl.searchParams.get('network') === 'testnet' ? 'testnet' : 'mainnet';
  const sponsor = getSponsorKeypair(network);
  return NextResponse.json(
    {
      ok: true,
      network,
      enabled: Boolean(sponsor),
      sponsorAddress: sponsor ? sponsor.publicKey() : null,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/**
 * Native Stellar CAP-33 Sponsored Reserve Activation (Zero-XLM Onboarding).
 *
 * Mirrors Tokkenly's non-custodial SolanaSponsor pattern using Stellar's native
 * `beginSponsoringFutureReserves` / `endSponsoringFutureReserves` protocol operations:
 * - Creates an unfunded Stellar account with `startingBalance: "0"` (0 spendable XLM transferred!)
 * - Adds the native Circle USDC trustline in the same atomic transaction
 * - Reserves (1.0 XLM base + 0.5 XLM trustline) stay locked under Nogah's sponsor account
 * - Backend partially signs as sponsor and returns the XDR; the user's Privy/Freighter key
 *   co-signs client-side before submitting to Horizon. Sponsor can NEVER move user funds.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      account?: string;
      network?: StellarNetworkKey;
      email?: string | null;
    };
    const network: StellarNetworkKey = body.network === 'testnet' ? 'testnet' : 'mainnet';
    const account = (body.account || '').trim();
    const email = (body.email || '').trim().toLowerCase();

    if (email && isDisposableEmail(email)) {
      return NextResponse.json(
        { ok: false, error: DISPOSABLE_EMAIL_ERROR },
        { status: 403 }
      );
    }

    if (!StrKey.isValidEd25519PublicKey(account)) {
      return NextResponse.json(
        { ok: false, error: 'Valid Stellar public key (G…) is required.' },
        { status: 400 }
      );
    }

    const allowedOrigins = (
      process.env.NOGAH_ALLOWED_ORIGINS ||
      process.env.STELPAY_ALLOWED_ORIGINS ||
      ''
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const origin = req.headers.get('origin');
    if (allowedOrigins.length > 0 && (!origin || !allowedOrigins.includes(origin))) {
      return NextResponse.json(
        { ok: false, error: 'Origin not authorized for sponsored wallet activation.' },
        { status: 403 }
      );
    }

    const sponsor = getSponsorKeypair(network);
    if (!sponsor) {
      return NextResponse.json(
        {
          ok: false,
          enabled: false,
          error:
            'Sponsored Stellar activation is not enabled on this server (set STELLAR_SPONSOR_SECRET).',
        },
        { status: 503 }
      );
    }

    if (account === sponsor.publicKey()) {
      return NextResponse.json(
        { ok: false, error: 'Cannot sponsor the sponsor account itself.' },
        { status: 400 }
      );
    }

    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      'unknown';

    const net = STELLAR_NETWORKS[network];
    const server = new Horizon.Server(net.horizonUrl);

    // 1. Inspect target account on Horizon — skip cleanly if already active with Circle USDC
    let accountExists = false;
    let hasUsdcTrustline = false;
    try {
      const existing = await server.loadAccount(account);
      accountExists = true;
      for (const bal of existing.balances) {
        if (
          bal.asset_type !== 'native' &&
          bal.asset_type !== 'liquidity_pool_shares' &&
          bal.asset_code === net.usdcAssetCode &&
          bal.asset_issuer === net.usdcIssuer
        ) {
          hasUsdcTrustline = true;
          break;
        }
      }
    } catch {
      accountExists = false;
    }

    if (accountExists && hasUsdcTrustline) {
      return NextResponse.json({
        ok: true,
        alreadyActive: true,
        funded: true,
        hasUsdcTrustline: true,
        network,
      });
    }

    // Apply rate limits only when actually building a sponsored activation tx
    if (!checkBucket(`act:ip:${network}:${ip}`, MAX_ACTIVATIONS_PER_IP_HOUR, IP_WINDOW_MS)) {
      return NextResponse.json(
        { ok: false, error: 'Activation rate limit reached. Try again later.' },
        { status: 429 }
      );
    }
    if (!checkBucket(`act:acct:${network}:${account}`, MAX_ATTEMPTS_PER_ACCOUNT, ACCT_WINDOW_MS)) {
      return NextResponse.json(
        { ok: false, error: 'Wallet activation was already requested moments ago. Refreshing status…' },
        { status: 429 }
      );
    }

    // 2. Load sponsor account and verify it has enough free XLM reserve headroom
    let sponsorAccount: Horizon.AccountResponse;
    try {
      sponsorAccount = await server.loadAccount(sponsor.publicKey());
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error: `Sponsor wallet (${sponsor.publicKey().slice(0, 6)}…${sponsor.publicKey().slice(-4)}) is not funded on Stellar ${network}.`,
        },
        { status: 503 }
      );
    }

    const nativeBal = sponsorAccount.balances.find((b) => b.asset_type === 'native');
    const totalXlm = Number(nativeBal?.balance || '0');
    const subentryCount = Number(sponsorAccount.subentry_count || 0);
    const numSponsoring = Number(sponsorAccount.num_sponsoring || 0);
    const numSponsored = Number(sponsorAccount.num_sponsored || 0);
    const currentMinReserve = (2 + subentryCount + numSponsoring - numSponsored) * 0.5;
    const neededAdditionalReserve = accountExists ? 0.5 : 1.5;

    if (totalXlm - currentMinReserve < neededAdditionalReserve + 0.1) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Nogah sponsor reserve is temporarily low. You can still deposit as XLM or try again shortly.',
        },
        { status: 503 }
      );
    }

    // 3. Build atomic CAP-33 Sponsored Reserve transaction (0 spendable XLM transferred!)
    const baseFee = await server.fetchBaseFee().catch(() => 1000);
    const usdcAsset = new Asset(net.usdcAssetCode, net.usdcIssuer);

    const builder = new TransactionBuilder(sponsorAccount, {
      fee: String(Math.max(baseFee, 1000)),
      networkPassphrase: net.networkPassphrase,
    }).addOperation(
      Operation.beginSponsoringFutureReserves({
        sponsoredId: account,
      })
    );

    if (!accountExists) {
      builder.addOperation(
        Operation.createAccount({
          destination: account,
          startingBalance: '0',
        })
      );
    }

    builder
      .addOperation(
        Operation.changeTrust({
          source: account,
          asset: usdcAsset,
        })
      )
      .addOperation(
        Operation.endSponsoringFutureReserves({
          source: account,
        })
      );

    const tx = builder.setTimeout(90).build();
    // Sponsor co-signs on the backend; client adds the user's Privy/Freighter signature and submits.
    tx.sign(sponsor);

    return NextResponse.json({
      ok: true,
      alreadyActive: false,
      needsCreate: !accountExists,
      xdr: tx.toXDR(),
      network,
      sponsorAddress: sponsor.publicKey(),
      reservedXlm: neededAdditionalReserve,
    });
  } catch (err) {
    console.error('[api/stellar/activate] Failed:', err);
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Sponsored wallet activation failed.',
      },
      { status: 500 }
    );
  }
}
