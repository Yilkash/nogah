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
      `nogah:federation:${params.handle}:${params.accountId}:${params.timestamp}`,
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
      { detail: 'SEP-2 query parameter `q` is required (e.g. ?q=kola_shop*nogah.xyz&type=name).' },
      { status: 400 }
    );
  }

  if (type === 'name') {
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (emailRe.test(q)) {
      const lowerEmail = q.toLowerCase();
      const foundByEmail = db.handles.find((h) => h.email?.toLowerCase() === lowerEmail);
      if (!foundByEmail) {
        return NextResponse.json(
          { detail: `No Nogah account found for ${lowerEmail}.` },
          { status: 404 }
        );
      }
      return NextResponse.json({
        stellar_address: `${foundByEmail.handle}*${STELLAR_FEDERATION_DOMAIN}`,
        account_id: foundByEmail.accountId,
        memo_type: 'text',
        memo: foundByEmail.handle,
        display_name: foundByEmail.displayName,
        category: foundByEmail.category,
        email: foundByEmail.email,
        verified: foundByEmail.verified,
      });
    }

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
      email?: string;
      autoRegister?: boolean;
      network?: 'mainnet' | 'testnet';
      timestamp?: number;
      signature?: string;
    };
    const accountId = (body.accountId || '').trim();
    if (!isStellarPublicKey(accountId)) {
      return NextResponse.json(
        { ok: false, error: 'A valid Stellar G… public key is required.' },
        { status: 400 }
      );
    }

    const emailClean = (body.email || '').trim().toLowerCase();
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean) ? emailClean : undefined;

    // Seamless personal tag + email auto-registration for signed-in Privy users
    if (body.autoRegister && validEmail) {
      const outcome = await mutateDb((db) => {
        const byAccount = db.handles.find((h) => h.accountId === accountId);
        if (byAccount) {
          if (!byAccount.email && !db.handles.some((h) => h.email?.toLowerCase() === validEmail)) {
            byAccount.email = validEmail;
          }
          return { status: 200 as const, record: byAccount };
        }
        const byEmail = db.handles.find((h) => h.email?.toLowerCase() === validEmail);
        if (byEmail) {
          return { status: 200 as const, record: byEmail };
        }
        if (db.handles.length >= 2_000) {
          return {
            status: 429 as const,
            error: 'Handle directory capacity reached on this instance.',
          };
        }

        const localPart = validEmail.split('@')[0] || 'user';
        const base =
          localPart
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '_')
            .replace(/^[_-]+|[_-]+$/g, '')
            .slice(0, 22) || 'user';
        const baseNorm = base.length >= 2 ? base : `user_${accountId.slice(-4).toLowerCase()}`;
        let candidate = baseNorm;
        if (db.handles.some((h) => h.handle === candidate)) {
          candidate = `${baseNorm.slice(0, 24)}_${accountId.slice(-4).toLowerCase()}`;
        }
        const prettyName = localPart
          .split(/[._-]+/)
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ')
          .slice(0, 48);

        const record = {
          handle: candidate,
          displayName: prettyName.length >= 2 ? prettyName : `@${candidate}`,
          category: 'Personal',
          accountId,
          email: validEmail,
          verified: true,
          network: 'mainnet' as const,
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
    }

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
        if (validEmail && !existing.email) existing.email = validEmail;
        return { status: 200 as const, record: existing };
      }

      if (db.handles.length >= 2_000) {
        return {
          status: 429 as const,
          error: 'Handle directory capacity reached on this demo instance.',
        };
      }

      // If this account already has an auto-created Personal handle, update it in place so
      // reverse lookups (`type=id`) and email lookups reflect the user's new chosen @tag cleanly.
      const ownPersonal = db.handles.find(
        (h) => h.accountId === accountId && h.category.toLowerCase() === 'personal'
      );
      if (ownPersonal) {
        ownPersonal.handle = handle;
        ownPersonal.displayName = displayName;
        if (validEmail && !ownPersonal.email) ownPersonal.email = validEmail;
        return { status: 200 as const, record: ownPersonal };
      }

      const record = {
        handle,
        displayName,
        category: (body.category || 'Personal').trim().slice(0, 32) || 'Personal',
        accountId,
        ...(validEmail ? { email: validEmail } : {}),
        verified: true,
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
