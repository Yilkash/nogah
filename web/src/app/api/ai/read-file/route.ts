import { NextRequest, NextResponse } from 'next/server';
import { readInvoiceWithOpenServ } from '@/lib/openserv-ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      fileName?: string;
      mimeType?: string;
      base64?: string;
    };

    const mimeType = String(body.mimeType || '').trim().toLowerCase();
    const normalizedType = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
    if (!ALLOWED_TYPES.has(normalizedType)) {
      return NextResponse.json(
        { ok: false, error: 'Attach a JPG, PNG, WEBP photo, or PDF invoice.' },
        { status: 400 }
      );
    }

    const base64 = String(body.base64 || '').trim();
    if (!base64) {
      return NextResponse.json(
        { ok: false, error: 'Missing file payload.' },
        { status: 400 }
      );
    }

    const data = Buffer.from(base64, 'base64');
    if (data.length === 0 || data.length > MAX_BYTES) {
      return NextResponse.json(
        { ok: false, error: 'Files can be up to 5 MB.' },
        { status: 400 }
      );
    }

    const reading = await readInvoiceWithOpenServ({
      fileName: String(body.fileName || 'invoice'),
      mimeType: normalizedType as
        | 'image/jpeg'
        | 'image/png'
        | 'image/webp'
        | 'application/pdf',
      data,
    });

    return NextResponse.json({ ok: true, reading });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Could not read that file right now. Nothing has been sent.',
      },
      { status: 500 }
    );
  }
}
