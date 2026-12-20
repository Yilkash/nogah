import { NextRequest, NextResponse } from 'next/server';
import { verifySwitchWebhookSignature } from '@/lib/switch-rails';

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const sig =
    req.headers.get('x-switch-signature') ||
    req.headers.get('x-signature') ||
    null;

  if (!verifySwitchWebhookSignature(rawBody, sig)) {
    return NextResponse.json({ ok: false, error: 'Invalid Switch webhook signature.' }, { status: 401 });
  }

  // Switch settles directly into the user's native Stellar Mainnet USDC account;
  // log verified settlement notifications cleanly for auditability.
  try {
    const payload = JSON.parse(rawBody) as { event?: string; reference?: string; status?: string };
    return NextResponse.json({
      ok: true,
      received: true,
      event: payload.event || 'settlement',
      reference: payload.reference || null,
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'Malformed JSON body.' }, { status: 400 });
  }
}
