import { NextRequest, NextResponse } from 'next/server';
import {
  AFRICAN_RAILS,
  getStellarFiatQuote,
  isSwitchConfigured,
} from '@/lib/switch-rails';
import type { StellarIntentAsset } from '@/lib/oneclick-stellar';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const direction = searchParams.get('direction') === 'offramp' ? 'offramp' : 'onramp';
  const country = (searchParams.get('country') || 'NG').toUpperCase();
  const asset: StellarIntentAsset =
    (searchParams.get('asset') || 'USDC').toUpperCase() === 'XLM' ? 'XLM' : 'USDC';
  const amount = Number(searchParams.get('amount') || (direction === 'onramp' ? '16000' : '10'));

  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { ok: false, error: 'Amount must be greater than zero.' },
      { status: 400 }
    );
  }

  try {
    const quote = await getStellarFiatQuote({ direction, amount, country, asset });
    return NextResponse.json({
      ok: true,
      switchLive: isSwitchConfigured(),
      countries: AFRICAN_RAILS,
      quote,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Quote failed.' },
      { status: 502 }
    );
  }
}
