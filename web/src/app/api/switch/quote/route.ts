import { NextRequest, NextResponse } from 'next/server';
import {
  AFRICAN_RAILS,
  getStellarFiatQuote,
  isSwitchConfigured,
} from '@/lib/switch-rails';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const direction = searchParams.get('direction') === 'offramp' ? 'offramp' : 'onramp';
  const country = (searchParams.get('country') || 'NG').toUpperCase();
  const amount = Number(searchParams.get('amount') || (direction === 'onramp' ? '16000' : '10'));

  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ ok: false, error: 'Amount must be greater than zero.' }, { status: 400 });
  }

  try {
    const quote = await getStellarFiatQuote({ direction, amount, country });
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
