import { NextRequest, NextResponse } from 'next/server';
import { STELLAR_NETWORKS, type StellarNetworkKey } from '@/lib/stellar';

interface HorizonPathRecord {
  source_asset_type: string;
  source_amount: string;
  destination_asset_code?: string;
  destination_amount: string;
  path: Array<{ asset_type: string; asset_code?: string }>;
}

/**
 * Live Stellar Horizon DEX Path Payment quote:
 * Calculates exact XLM required to deliver an exact USDC amount atomically on Stellar's built-in DEX.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const amount = Number(searchParams.get('amount') || '10');
  const network: StellarNetworkKey =
    searchParams.get('network') === 'testnet' ? 'testnet' : 'mainnet';

  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000) {
    return NextResponse.json({ ok: false, error: 'Enter a valid USDC amount (0 < amount <= 100,000).' }, { status: 400 });
  }

  const net = STELLAR_NETWORKS[network];
  const qs = new URLSearchParams({
    source_assets: 'native',
    destination_asset_type: 'credit_alphanum4',
    destination_asset_code: net.usdcAssetCode,
    destination_asset_issuer: net.usdcIssuer,
    destination_amount: amount.toFixed(7),
  });

  try {
    const res = await fetch(`${net.horizonUrl}/paths/strict-receive?${qs.toString()}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`Horizon DEX returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { _embedded?: { records?: HorizonPathRecord[] } };
    const best = json._embedded?.records?.[0];
    if (!best) {
      return NextResponse.json({
        ok: true,
        network,
        available: false,
        destinationUsdc: amount.toFixed(2),
        note:
          network === 'testnet'
            ? 'Testnet DEX orderbook has thin liquidity; switch to Mainnet for live Circle USDC liquidity.'
            : 'No direct DEX path available for this size right now.',
      });
    }

    const xlmRequired = Number(best.source_amount);
    const impliedXlmUsd = xlmRequired > 0 ? amount / xlmRequired : 0;
    return NextResponse.json({
      ok: true,
      network,
      available: true,
      destinationUsdc: Number(best.destination_amount).toFixed(2),
      sourceXlm: xlmRequired.toFixed(4),
      maxSourceXlmWithSlippage: (xlmRequired * 1.01).toFixed(4),
      impliedXlmUsd: impliedXlmUsd.toFixed(4),
      hops: best.path.length,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to fetch Stellar DEX path quote.' },
      { status: 502 }
    );
  }
}
