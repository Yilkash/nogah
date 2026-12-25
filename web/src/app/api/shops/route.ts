import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { mutateDb, readDb, type MerchantProduct, type MerchantShop } from '@/lib/store';
import {
  formatFederationAddress,
  isStellarPublicKey,
  normalizeHandle,
} from '@/lib/stellar';

const MAX_IMAGE_DATA_URL_LENGTH = 460_000;

function sanitizeProductImageUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const val = raw.trim();
  if (!val) return undefined;
  if (val.startsWith('/shop/') && /^\/shop\/[a-zA-Z0-9._-]+$/.test(val)) {
    return val;
  }
  if (/^https:\/\/[^\s"'<>]+$/i.test(val) && val.length <= 512) {
    return val;
  }
  if (
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(val) &&
    val.length <= MAX_IMAGE_DATA_URL_LENGTH
  ) {
    return val;
  }
  return undefined;
}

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
      firstProductCategory?: string;
      firstProductPrice?: number;
      firstProductDesc?: string;
      firstProductImageUrl?: string;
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
    const firstImage = sanitizeProductImageUrl(body.firstProductImageUrl);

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
      const shopCategory = (body.category || 'Commerce').trim().slice(0, 32) || 'Commerce';
      const productCategory =
        (body.firstProductCategory || shopCategory).trim().slice(0, 24) || 'Featured';

      const shop: MerchantShop = {
        id: `shop-${crypto.randomUUID().slice(0, 12)}`,
        slug,
        handle,
        name,
        category: shopCategory,
        city: (body.city || 'Lagos, Nigeria').trim().slice(0, 48) || 'Lagos, Nigeria',
        payoutAddress,
        verified: existingHandle?.verified ?? false,
        escrowMinutes,
        createdAt: now,
        products: [
          {
            id: `prod-${crypto.randomUUID().slice(0, 8)}`,
            name: (body.firstProductName || `${name} Standard Order`).trim().slice(0, 64),
            category: productCategory,
            priceUsdc:
              Number.isFinite(price) && price > 0 && price <= 100_000
                ? Number(price.toFixed(2))
                : 10,
            description: (
              body.firstProductDesc ||
              'Instant Stellar USDC settlement or local bank checkout.'
            )
              .trim()
              .slice(0, 140),
            ...(firstImage ? { imageUrl: firstImage } : {}),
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

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: 'add-product' | 'update-product' | 'delete-product';
      slug?: string;
      productId?: string;
      name?: string;
      category?: string;
      priceUsdc?: number;
      description?: string;
      imageUrl?: string | null;
    };

    const slug = (body.slug || '').trim().toLowerCase();
    const action = body.action;
    if (!slug || !action) {
      return NextResponse.json(
        { ok: false, error: 'Shop slug and action are required.' },
        { status: 400 }
      );
    }

    const outcome = await mutateDb((db) => {
      const shop = db.shops.find((s) => s.slug === slug || s.id === slug || s.handle === slug);
      if (!shop) {
        return { status: 404 as const, error: 'Shop not found.' };
      }

      if (action === 'add-product') {
        const prodName = (body.name || '').trim().slice(0, 64);
        if (prodName.length < 2) {
          return { status: 400 as const, error: 'Product name must be at least 2 characters.' };
        }
        const price = Number(body.priceUsdc);
        if (!Number.isFinite(price) || price < 1 || price > 100_000) {
          return { status: 400 as const, error: 'Product price must be between $1 and $100,000.' };
        }
        if (shop.products.length >= 48) {
          return { status: 429 as const, error: 'Maximum 48 products per shop.' };
        }
        const safeImg = sanitizeProductImageUrl(body.imageUrl);
        if (body.imageUrl && !safeImg) {
          return {
            status: 400 as const,
            error: 'Unsupported product image format or file too large.',
          };
        }
        const product: MerchantProduct = {
          id: `prod-${crypto.randomUUID().slice(0, 8)}`,
          name: prodName,
          category: (body.category || shop.category || 'Essentials').trim().slice(0, 24),
          priceUsdc: Number(price.toFixed(2)),
          description: (body.description || 'Verified instant settlement item.')
            .trim()
            .slice(0, 140),
          ...(safeImg ? { imageUrl: safeImg } : {}),
        };
        shop.products.push(product);
        return { status: 200 as const, shop, product };
      }

      if (action === 'update-product') {
        const product = shop.products.find((p) => p.id === body.productId);
        if (!product) {
          return { status: 404 as const, error: 'Product not found.' };
        }
        if (typeof body.name === 'string' && body.name.trim().length >= 2) {
          product.name = body.name.trim().slice(0, 64);
        }
        if (typeof body.category === 'string' && body.category.trim()) {
          product.category = body.category.trim().slice(0, 24);
        }
        if (typeof body.description === 'string') {
          product.description = body.description.trim().slice(0, 140);
        }
        if (body.priceUsdc !== undefined) {
          const price = Number(body.priceUsdc);
          if (Number.isFinite(price) && price >= 1 && price <= 100_000) {
            product.priceUsdc = Number(price.toFixed(2));
          }
        }
        if (body.imageUrl === null || body.imageUrl === '') {
          delete product.imageUrl;
        } else if (typeof body.imageUrl === 'string') {
          const safeImg = sanitizeProductImageUrl(body.imageUrl);
          if (!safeImg) {
            return {
              status: 400 as const,
              error: 'Unsupported product image format or file too large.',
            };
          }
          product.imageUrl = safeImg;
        }
        return { status: 200 as const, shop, product };
      }

      if (action === 'delete-product') {
        if (shop.products.length <= 1) {
          return { status: 400 as const, error: 'A shop must keep at least one product.' };
        }
        const before = shop.products.length;
        shop.products = shop.products.filter((p) => p.id !== body.productId);
        if (shop.products.length === before) {
          return { status: 404 as const, error: 'Product not found.' };
        }
        return { status: 200 as const, shop };
      }

      return { status: 400 as const, error: 'Unsupported action.' };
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
      { ok: false, error: err instanceof Error ? err.message : 'Failed to update shop.' },
      { status: 500 }
    );
  }
}
