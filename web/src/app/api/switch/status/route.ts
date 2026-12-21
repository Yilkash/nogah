import { NextRequest, NextResponse } from 'next/server';
import { getOneClickStatus, submitOneClickDeposit } from '@/lib/oneclick-stellar';
import { getSwitchPaymentStatus, isSwitchConfigured } from '@/lib/switch-rails';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: 'poll' | 'submit-deposit';
      switchReference?: string;
      depositAddress?: string;
      depositMemo?: string | null;
      txHash?: string;
    };

    if (body.action === 'submit-deposit') {
      if (!body.txHash?.trim() || !body.depositAddress?.trim()) {
        return NextResponse.json(
          { ok: false, error: 'txHash and depositAddress are required.' },
          { status: 400 }
        );
      }
      await submitOneClickDeposit({
        txHash: body.txHash.trim(),
        depositAddress: body.depositAddress.trim(),
        memo: body.depositMemo?.trim() || undefined,
      }).catch(() => {
        // Non-fatal: 1Click also indexes deposits automatically from Stellar Horizon
      });
      return NextResponse.json({ ok: true });
    }

    const [switchPayment, intentStatus] = await Promise.all([
      body.switchReference && isSwitchConfigured()
        ? getSwitchPaymentStatus(body.switchReference).catch(() => null)
        : Promise.resolve(null),
      body.depositAddress
        ? getOneClickStatus({
            depositAddress: body.depositAddress,
            depositMemo: body.depositMemo,
          }).catch(() => null)
        : Promise.resolve(null),
    ]);

    return NextResponse.json({
      ok: true,
      switchStatus: switchPayment?.status ?? null,
      switchPayment,
      intentStatus: intentStatus?.status ?? null,
      intent: intentStatus,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Status check failed.' },
      { status: 502 }
    );
  }
}
