import { NextRequest, NextResponse } from 'next/server';
import { initiateStellarOnramp } from '@/lib/switch-rails';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      amount?: number;
      country?: string;
      stellarAddress?: string;
      holderName?: string;
    };
    const amount = Number(body.amount || 0);
    const instructions = await initiateStellarOnramp({
      amount,
      country: body.country || 'NG',
      stellarAddress: (body.stellarAddress || '').trim(),
      holderName: body.holderName,
    });
    return NextResponse.json({ ok: true, instructions });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to initiate deposit.' },
      { status: 400 }
    );
  }
}
