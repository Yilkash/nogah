import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { mutateDb, readDb, type StoredOrder } from '@/lib/store';
import {
  STELLAR_NETWORKS,
  type StellarNetworkKey,
  isStellarPublicKey,
} from '@/lib/stellar';

async function verifyTransactionOnHorizon(
  txHash: string,
  network: StellarNetworkKey
): Promise<{ verified: boolean; sourceAccount?: string }> {
  if (!/^[a-f0-9]{64}$/i.test(txHash)) return { verified: false };
  try {
    const net = STELLAR_NETWORKS[network];
    const res = await fetch(`${net.horizonUrl}/transactions/${txHash}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return { verified: false };
    const json = (await res.json()) as { successful?: boolean; source_account?: string };
    return {
      verified: json.successful === true,
      sourceAccount: json.source_account,
    };
  } catch {
    return { verified: false };
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = (searchParams.get('id') || '').trim();
  if (!id) {
    return NextResponse.json(
      { ok: false, error: 'Order receipt `id` is required.' },
      { status: 400 }
    );
  }

  const db = readDb();
  const order = db.orders.find((o) => o.id === id);
  if (!order) {
    return NextResponse.json({ ok: false, error: 'Order not found.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, order });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      shopSlug?: string;
      item?: string;
      amountUsdc?: number;
      assetPaid?: 'USDC' | 'XLM' | 'NGN';
      network?: 'mainnet' | 'testnet';
      txHash?: string;
      payer?: string;
    };

    const shopSlug = (body.shopSlug || '').trim().toLowerCase();
    const dbSnapshot = readDb();
    const shop = dbSnapshot.shops.find((s) => s.slug === shopSlug || s.id === shopSlug);
    if (!shop) {
      return NextResponse.json(
        { ok: false, error: 'Orders must reference a registered StelPay shop.' },
        { status: 404 }
      );
    }

    const amountUsdc = Number(body.amountUsdc ?? 0);
    if (!Number.isFinite(amountUsdc) || amountUsdc <= 0 || amountUsdc > 100_000) {
      return NextResponse.json(
        { ok: false, error: 'Order amount must be between 0 and 100,000.' },
        { status: 400 }
      );
    }

    const network: StellarNetworkKey = body.network === 'testnet' ? 'testnet' : 'mainnet';
    const txHash = body.txHash?.trim() || undefined;

    // Never trust client-asserted `settled` status: verify txHash live against Stellar Horizon.
    let status: StoredOrder['status'] = 'pending';
    let verifiedOnChain = false;
    let verifiedPayer =
      body.payer && isStellarPublicKey(body.payer) ? body.payer.trim() : undefined;

    if (txHash) {
      const check = await verifyTransactionOnHorizon(txHash, network);
      if (check.verified) {
        status = 'settled';
        verifiedOnChain = true;
        if (check.sourceAccount) verifiedPayer = check.sourceAccount;
      }
    }

    const order: StoredOrder = {
      id: `ord-${crypto.randomUUID()}`,
      shopSlug: shop.slug,
      merchantHandle: shop.handle,
      merchantName: shop.name,
      payoutAddress: shop.payoutAddress,
      item: (body.item || shop.products[0]?.name || 'StelPay Checkout').trim().slice(0, 80),
      amountUsdc: Number(amountUsdc.toFixed(2)),
      assetPaid: body.assetPaid === 'XLM' || body.assetPaid === 'NGN' ? body.assetPaid : 'USDC',
      status,
      network,
      txHash,
      payer: verifiedPayer,
      verifiedOnChain,
      createdAt: new Date().toISOString(),
    };

    await mutateDb((db) => {
      db.orders.unshift(order);
      if (db.orders.length > 2_000) {
        db.orders.length = 2_000;
      }
    });

    return NextResponse.json({ ok: true, order });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to create order.' },
      { status: 500 }
    );
  }
}
