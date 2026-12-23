import { NextRequest, NextResponse } from 'next/server';
import { runOpenServProtect, type ProtectVerdict } from '@/lib/openserv-ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      requestText?: string;
      facts?: string[];
      floor?: { verdict: ProtectVerdict; reason: string } | null;
    };

    const requestText = String(body.requestText || '').trim().slice(0, 6000);
    const facts = Array.isArray(body.facts)
      ? body.facts.map((f) => String(f)).slice(0, 12)
      : [];

    const result = await runOpenServProtect({
      requestText,
      facts,
      floor: body.floor || null,
    });

    return NextResponse.json({ ok: true, protect: result });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Nogah Protect check failed. Payment held for manual confirmation.',
      },
      { status: 500 }
    );
  }
}
