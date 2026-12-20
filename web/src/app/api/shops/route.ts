import { NextRequest, NextResponse } from 'next/server';
import { readDb, writeDb, type MerchantShop } from '@/lib/store';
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
        { ok: false, error: 'Handle must be 2–32 lowercase letters, numbers, hyphens, or underscores.' },
        { status: 400 }
      );
    }
    if (!isStellarPublicKey(payoutAddress)) {
      return NextResponse.json(
        { ok: false, error: 'Valid Stellar payout public key (G…) is required.' },
        { status: 400 }
      );
    }

    const db = readDb();
    const slug = handle.replace(/_/g, '-');
    if (db.shops.some((s) => s.slug === slug || s.handle === handle)) {
      return NextResponse.json(
        { ok: false, error: `A shop with handle @${handle} already exists.` },
        { status: 409 }
      );
    }

    const price = Number(body.firstProductPrice ?? 10);
    const escrowMinutes = Math.min(43200, Math.max(5, Number(body.escrowMinutes ?? 60)));
    const now = new Date().toISOString();

    const shop: MerchantShop = {
      id: `shop-${Date.now().toString(36)}`,
      slug,
      handle,
      name,
      category: (body.category || 'Commerce').trim().slice(0, 32) || 'Commerce',
      city: (body.city || 'Lagos, Nigeria').trim().slice(0, 48) || 'Lagos, Nigeria',
      payoutAddress,
      verified: false,
      escrowMinutes,
      createdAt: now,
      products: [
        {
          id: `prod-${Date.now().toString(36)}`,
          name: (body.firstProductName || `${name} Standard Order`).trim().slice(0, 64),
          priceUsdc: Number.isFinite(price) && price > 0 ? Number(price.toFixed(2)) : 10,
          description:
            (body.firstProductDesc || 'Instant Stellar USDC settlement or 60-minute Soroban escrow protection.').trim().slice(0, 140),
        },
      ],
    };

    db.shops.unshift(shop);

    // Also register handle in SEP-2 Federation directory if unused
    if (!db.handles.some((h) => h.handle === handle)) {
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

    writeDb(db);

    return NextResponse.json({
      ok: true,
      shop: { ...shop, federationAddress: formatFederationAddress(shop.handle) },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to create shop.' },
      { status: 500 }
    );
  }
}
