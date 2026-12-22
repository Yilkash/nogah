import { NextRequest, NextResponse } from 'next/server';
import { initiateStellarOnramp } from '@/lib/switch-rails';
import type { StellarIntentAsset } from '@/lib/oneclick-stellar';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      amount?: number;
      country?: string;
      stellarAddress?: string;
      targetAsset?: string;
      holderName?: string;
      mobileNetwork?: string;
      mobileNumber?: string;
    };
    const amount = Number(body.amount || 0);
    const targetAsset: StellarIntentAsset =
      (body.targetAsset || 'USDC').toUpperCase() === 'XLM' ? 'XLM' : 'USDC';

    const instructions = await initiateStellarOnramp({
      amount,
      country: body.country || 'NG',
      stellarAddress: (body.stellarAddress || '').trim(),
      targetAsset,
      holderName: body.holderName,
      mobileNetwork: body.mobileNetwork,
      mobileNumber: body.mobileNumber,
    });
    return NextResponse.json({ ok: true, instructions });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to initiate deposit.' },
      { status: 400 }
    );
  }
}
