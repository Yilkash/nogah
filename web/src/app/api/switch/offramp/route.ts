import { NextRequest, NextResponse } from 'next/server';
import { initiateStellarOfframp } from '@/lib/switch-rails';
import type { StellarIntentAsset } from '@/lib/oneclick-stellar';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      originAsset?: string;
      amount?: number;
      bankCode?: string;
      bankName?: string;
      accountNumber?: string;
      accountName?: string;
      stellarAddress?: string;
    };

    const originAsset: StellarIntentAsset =
      (body.originAsset || 'USDC').toUpperCase() === 'XLM' ? 'XLM' : 'USDC';

    const route = await initiateStellarOfframp({
      originAsset,
      amount: Number(body.amount || 0),
      bankCode: (body.bankCode || '').trim(),
      bankName: body.bankName?.trim(),
      accountNumber: (body.accountNumber || '').trim(),
      accountName: (body.accountName || '').trim(),
      stellarAddress: (body.stellarAddress || '').trim(),
    });

    return NextResponse.json({ ok: true, route });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to initiate Nigerian bank withdrawal.',
      },
      { status: 400 }
    );
  }
}
