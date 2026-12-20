import { NextRequest, NextResponse } from 'next/server';
import { Keypair } from '@stellar/stellar-sdk';
import {
  STELLAR_FEDERATION_DOMAIN,
  formatFederationAddress,
  isStellarPublicKey,
  normalizeHandle,
} from '@/lib/stellar';
import { mutateDb, readDb } from '@/lib/store';

function verifyOwnershipSignature(params: {
  accountId: string;
  handle: string;
  timestamp?: number;
  signature?: string;
}): boolean {
  if (!params.signature || !params.timestamp) return false;
  const ageMs = Math.abs(Date.now() - params.timestamp);
  if (ageMs > 5 * 60_000) return false;
  try {
    const kp = Keypair.fromPublicKey(params.accountId);
    const payload = Buffer.from(
      `stelpay:federation:${params.handle}:${params.accountId}:${params.timestamp}`,
      'utf8'
    );
    const sigBuf = Buffer.from(params.signature, 'base64');
    return kp.verify(payload, sigBuf);
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') || '').trim();
  const type = (searchParams.get('type') || 'name').trim().toLowerCase();
  const directory = (searchParams.get('directory') || '').trim().toLowerCase();

  const db = readDb();

  // Only expose explicitly verified merchant handles when requested as a public directory;
  // bare SEP-2 requests without `q` return HTTP 400 per SEP-2 specification.
  if (!q) {
    if (directory === 'verified') {
      return NextResponse.json({
        ok: true,
        domain: STELLAR_FEDERATION_DOMAIN,
        handles: db.handles
          .filter((h) => h.verified)
          .map((h) => ({
            handle: h.handle,
            displayName: h.displayName,
            category: h.category,
            verified: h.verified,
            federationAddress: formatFederationAddress(h.handle),
          })),
      });
    }
    return NextResponse.json(
      { detail: 'SEP-2 query parameter `q` is required (e.g. ?q=kola_shop*stelpay.xyz&type=name).' },
      { status: 400 }
    );
  }

  if (type === 'name') {
    const norm = normalizeHandle(q);
    if (!norm) {
      return NextResponse.json({ detail: 'Invalid Stellar federation handle.' }, { status: 400 });
    }
    const found = db.handles.find((h) => h.handle === norm);
    if (!found) {
      return NextResponse.json(
        { detail: `Handle ${norm}*${STELLAR_FEDERATION_DOMAIN} not found.` },
        { status: 404 }
      );
    }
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
      return NextResponse.json(
        { detail: 'Invalid Stellar public key (expected G…).' },
        { status: 400 }
      );
    }
    const found = db.handles.find((h) => h.accountId === q);
    if (!found) {
      return NextResponse.json(
        { detail: 'No federation handle linked to that account.' },
        { status: 404 }
      );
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
      timestamp?: number;
      signature?: string;
    };
    const handle = normalizeHandle(body.handle || '');
    if (!handle) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Handle must be 2–32 lowercase letters, numbers, hyphens, or underscores.',
        },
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

    const outcome = await mutateDb((db) => {
      const existing = db.handles.find((h) => h.handle === handle);
      if (existing) {
        // Prevent unauthenticated overwriting of any existing handle's metadata.
        const sigValid =
          existing.accountId === accountId &&
          verifyOwnershipSignature({
            accountId,
            handle,
            timestamp: body.timestamp,
            signature: body.signature,
          });
        if (!sigValid) {
          return {
            status: 409 as const,
            error: `@${handle} is already registered. Updating an existing handle requires an Ed25519 signature from its owning Stellar key.`,
          };
        }
        existing.displayName = displayName;
        existing.category = (body.category || existing.category).trim().slice(0, 32) || 'Personal';
        return { status: 200 as const, record: existing };
      }

      if (db.handles.length >= 2_000) {
        return {
          status: 429 as const,
          error: 'Handle directory capacity reached on this demo instance.',
        };
      }

      const record = {
        handle,
        displayName,
        category: (body.category || 'Personal').trim().slice(0, 32) || 'Personal',
        accountId,
        verified: false,
        network: (body.network === 'testnet' ? 'testnet' : 'mainnet') as 'mainnet' | 'testnet',
        createdAt: new Date().toISOString(),
      };
      db.handles.push(record);
      return { status: 200 as const, record };
    });

    if (outcome.status !== 200) {
      return NextResponse.json({ ok: false, error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({
      ok: true,
      record: {
        ...outcome.record,
        federationAddress: formatFederationAddress(outcome.record.handle),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to register handle.' },
      { status: 500 }
    );
  }
}
