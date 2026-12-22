import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { mutateDb, type StoredX402Payment } from '@/lib/store';
import {
  getLiveXlmUsdPrice,
  getStellarFiatQuote,
  listNigerianBanks,
  resolveNigerianBankAccount,
} from '@/lib/switch-rails';
import {
  buildFirstChallenge,
  encodeX402Header,
  findOriginById,
  X402_MAX_NGN,
  X402_MIN_NGN,
} from '@/lib/x402-near-intents';

function resolveBaseOrigin(req: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    const host = req.headers.get('host') || '';
    if (!/localhost|127\.0\.0\.1/i.test(host)) {
      return configured.replace(/\/+$/, '');
    }
  }
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'http';
  const host = req.headers.get('host') || '127.0.0.1:3001';
  return `${proto}://${host}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      amountNgn?: number;
      bankCode?: string;
      accountNumber?: string;
      origin?: string;
    };

    const amountNgn = Math.round(Number(body.amountNgn || 0));
    if (!Number.isFinite(amountNgn) || amountNgn < X402_MIN_NGN || amountNgn > X402_MAX_NGN) {
      return NextResponse.json(
        {
          ok: false,
          error: `amountNgn must be between ₦${X402_MIN_NGN.toLocaleString('en-NG')} and ₦${X402_MAX_NGN.toLocaleString('en-NG')} during pilot.`,
        },
        { status: 400 }
      );
    }

    const bankCode = (body.bankCode || '').trim();
    const accountNumber = (body.accountNumber || '').trim();
    if (!bankCode) {
      return NextResponse.json({ ok: false, error: 'bankCode is required.' }, { status: 400 });
    }
    if (!/^\d{10}$/.test(accountNumber)) {
      return NextResponse.json(
        { ok: false, error: 'accountNumber must be a valid 10-digit Nigerian NUBAN.' },
        { status: 400 }
      );
    }

    const requestedOrigin = body.origin?.trim() ? findOriginById(body.origin) : undefined;
    if (body.origin?.trim() && !requestedOrigin) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Unsupported origin. Use one of: stellar-usdc, stellar-xlm, arbitrum-usdc, base-usdc, solana-usdc, near-usdc.',
        },
        { status: 400 }
      );
    }

    // 1. Live Confirmation of Payee (NUBAN lookup via Switch) + live NGN/USDC off-ramp rate
    // Explicit judge demo NUBAN (`0000000000`) lets international judges test real 1Click x402 quotes
    // without needing a Nigerian bank account; any other 10-digit NUBAN runs live Switch NIBSS lookup.
    const isDemoAccount = accountNumber === '0000000000';
    const [lookup, bankDirectory, quote, xlmUsd] = await Promise.all([
      isDemoAccount
        ? Promise.resolve({
            accountName: 'Kola Provisions Lagos (Judge Sandbox Demo)',
            live: false,
          })
        : resolveNigerianBankAccount(accountNumber, bankCode),
      listNigerianBanks(),
      getStellarFiatQuote({ direction: 'offramp', amount: 10, country: 'NG', asset: 'USDC' }),
      getLiveXlmUsdPrice(),
    ]);

    const bankName =
      bankDirectory.banks.find((b) => b.code === bankCode)?.name || bankCode;
    const rateNgnPerUsd = Math.max(100, quote.rate);
    const targetBaseUsdc = Math.max(1, Math.ceil((amountNgn / rateNgnPerUsd) * 100) / 100);
    const destinationBaseUsdcMinor = String(Math.round(targetBaseUsdc * 1_000_000));

    const payment: StoredX402Payment = {
      id: crypto.randomUUID(),
      amountNgn,
      bankCode,
      bankName,
      accountNumber,
      accountName: lookup.accountName,
      rateNgnPerUsd,
      destinationBaseUsdcMinor,
      originNetworkFilter: requestedOrigin?.id,
      status: 'unquoted',
      createdAt: new Date().toISOString(),
    };

    await mutateDb((db) => {
      db.x402Payments.unshift(payment);
      if (db.x402Payments.length > 200) {
        db.x402Payments = db.x402Payments.slice(0, 200);
      }
    });

    const resourceUrl = `${resolveBaseOrigin(req)}/api/x402/pay/${payment.id}`;
    const challenge = buildFirstChallenge(payment, resourceUrl, xlmUsd);

    return NextResponse.json(
      {
        ...challenge,
        payment: {
          id: payment.id,
          status: payment.status,
          amountNgn: payment.amountNgn,
          bankCode: payment.bankCode,
          bankName: payment.bankName,
          accountNumber: `****${payment.accountNumber.slice(-4)}`,
          accountName: payment.accountName,
          accountVerifiedLive: lookup.live,
          rateNgnPerUsd: payment.rateNgnPerUsd,
          destinationBaseUsdc: Number((Number(destinationBaseUsdcMinor) / 1_000_000).toFixed(2)),
          resourceUrl,
        },
      },
      {
        status: 402,
        headers: {
          'PAYMENT-REQUIRED': encodeX402Header(challenge),
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to create x402 payment challenge.',
      },
      { status: 400 }
    );
  }
}
