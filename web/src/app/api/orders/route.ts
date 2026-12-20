import { NextRequest, NextResponse } from 'next/server';
import { readDb, writeDb, type StoredOrder } from '@/lib/store';
import { isStellarPublicKey, normalizeHandle } from '@/lib/stellar';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = (searchParams.get('id') || '').trim();
  const db = readDb();

  if (id) {
    const order = db.orders.find((o) => o.id === id);
    if (!order) {
      return NextResponse.json({ ok: false, error: 'Order not found.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, order });
  }

  return NextResponse.json({
    ok: true,
    orders: db.orders.slice(0, 50),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      shopSlug?: string;
      merchantHandle?: string;
      merchantName?: string;
      payoutAddress?: string;
      item?: string;
      amountUsdc?: number;
      assetPaid?: 'USDC' | 'XLM' | 'NGN';
      status?: 'pending' | 'escrowed' | 'settled' | 'refunded';
      network?: 'mainnet' | 'testnet';
      txHash?: string;
      escrowId?: string;
      payer?: string;
    };

    const db = readDb();
    const shop = body.shopSlug
      ? db.shops.find((s) => s.slug === body.shopSlug || s.id === body.shopSlug)
      : undefined;

    const handle = normalizeHandle(body.merchantHandle || shop?.handle || '');
    const payoutAddress = (body.payoutAddress || shop?.payoutAddress || '').trim();
    const amountUsdc = Number(body.amountUsdc ?? 0);

    if (!handle || !isStellarPublicKey(payoutAddress)) {
      return NextResponse.json(
        { ok: false, error: 'Valid merchant handle and payout Stellar public key required.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amountUsdc) || amountUsdc <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Order amount must be greater than zero.' },
        { status: 400 }
      );
    }

    const order: StoredOrder = {
      id: `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      shopSlug: shop?.slug || handle.replace(/_/g, '-'),
      merchantHandle: handle,
      merchantName: (body.merchantName || shop?.name || `@${handle}`).trim().slice(0, 64),
      payoutAddress,
      item: (body.item || 'StelPay Checkout').trim().slice(0, 80),
      amountUsdc: Number(amountUsdc.toFixed(2)),
      assetPaid: body.assetPaid === 'XLM' || body.assetPaid === 'NGN' ? body.assetPaid : 'USDC',
      status:
        body.status === 'escrowed' || body.status === 'settled' || body.status === 'refunded'
          ? body.status
          : 'pending',
      network: body.network === 'testnet' ? 'testnet' : 'mainnet',
      txHash: body.txHash?.trim() || undefined,
      escrowId: body.escrowId?.trim() || undefined,
      payer: body.payer && isStellarPublicKey(body.payer) ? body.payer.trim() : undefined,
      createdAt: new Date().toISOString(),
    };

    db.orders.unshift(order);
    writeDb(db);

    return NextResponse.json({ ok: true, order });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to create order.' },
      { status: 500 }
    );
  }
}
