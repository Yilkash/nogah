import { NextRequest, NextResponse } from 'next/server';
import { verifySwitchWebhookSignature } from '@/lib/switch-rails';
import { mutateDb } from '@/lib/store';

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const sig =
    req.headers.get('x-switch-signature') ||
    req.headers.get('x-signature') ||
    null;

  if (!verifySwitchWebhookSignature(rawBody, sig)) {
    return NextResponse.json(
      { ok: false, error: 'Invalid Switch webhook signature.' },
      { status: 401 }
    );
  }

  try {
    const payload = JSON.parse(rawBody) as {
      event?: string;
      reference?: string;
      status?: string;
    };
    const reference = (payload.reference || '').trim();
    const eventKey = `${payload.event || 'settlement'}:${reference}`;

    let duplicate = false;
    if (reference) {
      await mutateDb((db) => {
        if (db.processedWebhooks.includes(eventKey)) {
          duplicate = true;
          return;
        }
        db.processedWebhooks.unshift(eventKey);
        if (db.processedWebhooks.length > 1_000) {
          db.processedWebhooks.length = 1_000;
        }
      });
    }

    return NextResponse.json({
      ok: true,
      received: true,
      duplicate,
      event: payload.event || 'settlement',
      reference: reference || null,
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'Malformed JSON body.' }, { status: 400 });
  }
}
