import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { mutateDb, readDb, type MerchantShop } from '@/lib/store';
import {
  formatFederationAddress,
  isStellarPublicKey,
  normalizeHandle,
} from '@/lib/stellar';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const slug = (searchParams.get('slug') || '').trim().toLowerCase();
  const db = readDb();

  if (slug) {
    const shop = db.shops.find((s) => s.slug === slug || s.id === slug || s.handle === slug);
    if (!shop) {
      return NextResponse.json({ ok: false, error: 'Shop not found.' }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      shop: { ...shop, federationAddress: formatFederationAddress(shop.handle) },
    });
  }

  return NextResponse.json({
    ok: true,
    shops: db.shops.map((s) => ({
      ...s,
      federationAddress: formatFederationAddress(s.handle),
    })),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      name?: string;
      handle?: string;
      category?: string;
      city?: string;
      payoutAddress?: string;
      escrowMinutes?: number;
      firstProductName?: string;
      firstProductPrice?: number;
      firstProductDesc?: string;
    };

    const name = (body.name || '').trim();
    const handle = normalizeHandle(body.handle || '');
    const payoutAddress = (body.payoutAddress || '').trim();

    if (name.length < 2 || name.length > 64) {
      return NextResponse.json(
        { ok: false, error: 'Shop name must be between 2 and 64 characters.' },
        { status: 400 }
      );
    }
    if (!handle) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Handle must be 2–32 lowercase letters, numbers, hyphens, or underscores.',
        },
        { status: 400 }
      );
    }
    if (!isStellarPublicKey(payoutAddress)) {
      return NextResponse.json(
        { ok: false, error: 'Valid Stellar payout public key (G…) is required.' },
        { status: 400 }
      );
    }

    const price = Number(body.firstProductPrice ?? 10);
    const escrowMinutes = Math.min(43200, Math.max(5, Number(body.escrowMinutes ?? 60)));

    const outcome = await mutateDb((db) => {
      const slug = handle.replace(/_/g, '-');
      if (db.shops.some((s) => s.slug === slug || s.handle === handle)) {
        return {
          status: 409 as const,
          error: `A shop with handle @${handle} already exists.`,
        };
      }

      // Reconcile against SEP-2 federation directory to prevent split Confirmation of Payee.
      const existingHandle = db.handles.find((h) => h.handle === handle);
      if (existingHandle && existingHandle.accountId !== payoutAddress) {
        return {
          status: 409 as const,
          error: `Handle @${handle} is already bound to a different Stellar payout address in SEP-2 Federation.`,
        };
      }

      if (db.shops.length >= 500) {
        return {
          status: 429 as const,
          error: 'Shop directory capacity reached on this demo instance.',
        };
      }

      const now = new Date().toISOString();
      const shop: MerchantShop = {
        id: `shop-${crypto.randomUUID().slice(0, 12)}`,
        slug,
        handle,
        name,
        category: (body.category || 'Commerce').trim().slice(0, 32) || 'Commerce',
        city: (body.city || 'Lagos, Nigeria').trim().slice(0, 48) || 'Lagos, Nigeria',
        payoutAddress,
        verified: existingHandle?.verified ?? false,
        escrowMinutes,
        createdAt: now,
        products: [
          {
            id: `prod-${crypto.randomUUID().slice(0, 8)}`,
            name: (body.firstProductName || `${name} Standard Order`).trim().slice(0, 64),
            priceUsdc:
              Number.isFinite(price) && price > 0 && price <= 100_000
                ? Number(price.toFixed(2))
                : 10,
            description: (
              body.firstProductDesc ||
              'Instant Stellar USDC settlement or Horizon DEX XLM → USDC auto-FX checkout.'
            )
              .trim()
              .slice(0, 140),
          },
        ],
      };

      db.shops.unshift(shop);

      if (!existingHandle) {
        db.handles.push({
          handle,
          displayName: name,
          category: shop.category,
          accountId: payoutAddress,
          verified: false,
          network: 'mainnet',
          createdAt: now,
        });
      }

      return { status: 200 as const, shop };
    });

    if (outcome.status !== 200) {
      return NextResponse.json({ ok: false, error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({
      ok: true,
      shop: { ...outcome.shop, federationAddress: formatFederationAddress(outcome.shop.handle) },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to create shop.' },
      { status: 500 }
    );
  }
}
