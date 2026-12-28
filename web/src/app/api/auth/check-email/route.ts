import { NextRequest, NextResponse } from 'next/server';
import { DISPOSABLE_EMAIL_ERROR, isDisposableEmail } from '@/lib/abuse-guards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Checks whether an email address is allowed to sign in / access Nogah.
 * Blocks built-in disposable temp-mail domains plus any `BLOCKED_EMAIL_DOMAINS` env entries.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { email?: string };
    const email = (body.email || '').trim().toLowerCase();

    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { ok: false, allowed: false, error: 'Enter a valid email address.' },
        { status: 400 }
      );
    }

    if (isDisposableEmail(email)) {
      return NextResponse.json(
        { ok: false, allowed: false, error: DISPOSABLE_EMAIL_ERROR },
        { status: 403 }
      );
    }

    return NextResponse.json({ ok: true, allowed: true });
  } catch {
    return NextResponse.json(
      { ok: false, allowed: false, error: 'Could not verify email right now.' },
      { status: 500 }
    );
  }
}
