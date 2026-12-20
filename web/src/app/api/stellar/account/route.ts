import { NextRequest, NextResponse } from 'next/server';
import {
  STELLAR_NETWORKS,
  type StellarNetworkKey,
  explorerAccountUrl,
  explorerTxUrl,
  isStellarPublicKey,
} from '@/lib/stellar';

interface HorizonBalance {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
}

interface HorizonTxRecord {
  id: string;
  hash: string;
  ledger: number;
  created_at: string;
  source_account: string;
  fee_charged: string;
  successful: boolean;
  memo?: string;
  operation_count: number;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const accountId = (searchParams.get('account') || '').trim();
  const network: StellarNetworkKey =
    searchParams.get('network') === 'testnet' ? 'testnet' : 'mainnet';

  if (!isStellarPublicKey(accountId)) {
    return NextResponse.json(
      { ok: false, error: 'Valid Stellar public key (G…) is required.' },
      { status: 400 }
    );
  }

  const net = STELLAR_NETWORKS[network];

  try {
    const [accRes, txRes] = await Promise.all([
      fetch(`${net.horizonUrl}/accounts/${accountId}`, { cache: 'no-store' }),
      fetch(`${net.horizonUrl}/accounts/${accountId}/transactions?order=desc&limit=10`, {
        cache: 'no-store',
      }),
    ]);

    if (accRes.status === 404) {
      return NextResponse.json({
        ok: true,
        funded: false,
        network,
        accountId,
        explorerUrl: explorerAccountUrl(accountId, network),
        balances: { xlm: '0.0000', usdc: '0.00', eurc: '0.00', hasUsdcTrustline: false },
        transactions: [],
      });
    }

    if (!accRes.ok) {
      throw new Error(`Horizon returned HTTP ${accRes.status}`);
    }

    const accJson = (await accRes.json()) as { balances?: HorizonBalance[]; sequence?: string };
    const balances = accJson.balances || [];

    const xlmRow = balances.find((b) => b.asset_type === 'native');
    const usdcRow = balances.find(
      (b) => b.asset_code === 'USDC' && b.asset_issuer === net.usdcIssuer
    );
    const eurcRow = balances.find((b) => b.asset_code === 'EURC');

    let transactions: Array<{
      hash: string;
      ledger: number;
      createdAt: string;
      successful: boolean;
      memo: string;
      operationCount: number;
      explorerUrl: string;
    }> = [];

    if (txRes.ok) {
      const txJson = (await txRes.json()) as { _embedded?: { records?: HorizonTxRecord[] } };
      transactions = (txJson._embedded?.records || []).map((tx) => ({
        hash: tx.hash,
        ledger: tx.ledger,
        createdAt: tx.created_at,
        successful: tx.successful,
        memo: tx.memo || '',
        operationCount: tx.operation_count,
        explorerUrl: explorerTxUrl(tx.hash, network),
      }));
    }

    return NextResponse.json({
      ok: true,
      funded: true,
      network,
      accountId,
      sequence: accJson.sequence,
      explorerUrl: explorerAccountUrl(accountId, network),
      balances: {
        xlm: Number(xlmRow?.balance || 0).toFixed(4),
        usdc: Number(usdcRow?.balance || 0).toFixed(2),
        eurc: Number(eurcRow?.balance || 0).toFixed(2),
        hasUsdcTrustline: Boolean(usdcRow),
      },
      transactions,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to query Stellar Horizon.' },
      { status: 502 }
    );
  }
}

/**
 * Funds a Stellar Testnet account via official SDF Friendbot (Testnet only).
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { account?: string };
    const accountId = (body.account || '').trim();
    if (!isStellarPublicKey(accountId)) {
      return NextResponse.json(
        { ok: false, error: 'Valid Stellar public key (G…) required for Testnet Friendbot.' },
        { status: 400 }
      );
    }

    const res = await fetch(
      `https://friendbot.stellar.org/?addr=${encodeURIComponent(accountId)}`,
      { cache: 'no-store' }
    );
    const data = (await res.json().catch(() => ({}))) as { hash?: string; detail?: string };
    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: data.detail || 'Friendbot funding failed (account may already be funded).',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      network: 'testnet',
      accountId,
      txHash: data.hash || null,
      explorerUrl: data.hash ? explorerTxUrl(data.hash, 'testnet') : explorerAccountUrl(accountId, 'testnet'),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Friendbot request failed.' },
      { status: 502 }
    );
  }
}
