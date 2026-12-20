import { NextRequest, NextResponse } from 'next/server';
import {
  STELLAR_FEDERATION_DOMAIN,
  formatFederationAddress,
  isStellarPublicKey,
  normalizeHandle,
} from '@/lib/stellar';
import { readDb, writeDb } from '@/lib/store';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') || '').trim();
  const type = (searchParams.get('type') || 'name').trim().toLowerCase();

  const db = readDb();

  // Directory listing when no query provided (helpful for UI autocomplete & Confirmation of Payee)
  if (!q) {
    return NextResponse.json({
      ok: true,
      domain: STELLAR_FEDERATION_DOMAIN,
      handles: db.handles.map((h) => ({
        ...h,
        federationAddress: formatFederationAddress(h.handle),
      })),
    });
  }

  if (type === 'name') {
    const norm = normalizeHandle(q);
    if (!norm) {
      return NextResponse.json({ detail: 'Invalid Stellar federation handle.' }, { status: 400 });
    }
    const found = db.handles.find((h) => h.handle === norm);
    if (!found) {
      return NextResponse.json({ detail: `Handle ${norm}*${STELLAR_FEDERATION_DOMAIN} not found.` }, { status: 404 });
    }
    // SEP-2 compliant response
    return NextResponse.json({
      stellar_address: `${found.handle}*${STELLAR_FEDERATION_DOMAIN}`,
      account_id: found.accountId,
      memo_type: 'text',
      memo: found.handle,
      display_name: found.displayName,
      category: found.category,
      verified: found.verified,
    });
  }

  if (type === 'id') {
    if (!isStellarPublicKey(q)) {
      return NextResponse.json({ detail: 'Invalid Stellar public key (expected G…).' }, { status: 400 });
    }
    const found = db.handles.find((h) => h.accountId === q);
    if (!found) {
      return NextResponse.json({ detail: 'No federation handle linked to that account.' }, { status: 404 });
    }
    return NextResponse.json({
      stellar_address: `${found.handle}*${STELLAR_FEDERATION_DOMAIN}`,
      account_id: found.accountId,
      display_name: found.displayName,
      verified: found.verified,
    });
  }

  return NextResponse.json({ detail: 'Unsupported SEP-2 lookup type.' }, { status: 400 });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      handle?: string;
      displayName?: string;
      category?: string;
      accountId?: string;
      network?: 'mainnet' | 'testnet';
    };
    const handle = normalizeHandle(body.handle || '');
    if (!handle) {
      return NextResponse.json(
        { ok: false, error: 'Handle must be 2–32 lowercase letters, numbers, hyphens, or underscores.' },
        { status: 400 }
      );
    }
    const displayName = (body.displayName || '').trim();
    if (displayName.length < 2 || displayName.length > 64) {
      return NextResponse.json(
        { ok: false, error: 'Display name must be 2–64 characters.' },
        { status: 400 }
      );
    }
    const accountId = (body.accountId || '').trim();
    if (!isStellarPublicKey(accountId)) {
      return NextResponse.json(
        { ok: false, error: 'A valid Stellar G… public key is required.' },
        { status: 400 }
      );
    }

    const db = readDb();
    const existing = db.handles.find((h) => h.handle === handle);
    if (existing && existing.accountId !== accountId) {
      return NextResponse.json(
        { ok: false, error: `@${handle} is already claimed by another account.` },
        { status: 409 }
      );
    }

    const record = {
      handle,
      displayName,
      category: (body.category || 'Personal').trim().slice(0, 32) || 'Personal',
      accountId,
      verified: existing?.verified ?? false,
      network: (body.network === 'testnet' ? 'testnet' : 'mainnet') as 'mainnet' | 'testnet',
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };

    if (existing) {
      Object.assign(existing, record);
    } else {
      db.handles.push(record);
    }
    writeDb(db);

    return NextResponse.json({
      ok: true,
      record: {
        ...record,
        federationAddress: formatFederationAddress(record.handle),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to register handle.' },
      { status: 500 }
    );
  }
}
