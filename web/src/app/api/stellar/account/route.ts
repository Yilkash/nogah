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

interface HorizonBalanceChange {
  asset_type?: string;
  asset_code?: string;
  type?: string;
  from?: string;
  to?: string;
  amount?: string;
}

interface HorizonPaymentRecord {
  id: string;
  type: string;
  transaction_hash: string;
  transaction_successful?: boolean;
  created_at: string;
  from?: string;
  to?: string;
  funder?: string;
  account?: string;
  amount?: string;
  starting_balance?: string;
  asset_type?: string;
  asset_code?: string;
  asset_balance_changes?: HorizonBalanceChange[];
}

function isSpamMemo(memo: string): boolean {
  if (!memo) return false;
  return /(https?:\/\/|\.(website|xyz|io|com|net|org|app|top|vip)|free\s|airdrop|miner|claim\s)/i.test(
    memo
  );
}

function formatPaymentAmount(raw: number): string {
  if (!Number.isFinite(raw) || raw <= 0) return '0';
  if (raw < 0.001) return raw.toFixed(7).replace(/0+$/, '').replace(/\.$/, '');
  if (raw < 1) return raw.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return raw.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
    const [accRes, txRes, payRes] = await Promise.all([
      fetch(`${net.horizonUrl}/accounts/${accountId}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      }),
      fetch(`${net.horizonUrl}/accounts/${accountId}/transactions?order=desc&limit=12`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      }).catch(() => null),
      fetch(`${net.horizonUrl}/accounts/${accountId}/payments?order=desc&limit=30`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      }).catch(() => null),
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

    const txByHash = new Map<string, HorizonTxRecord>();
    let rawTxRecords: HorizonTxRecord[] = [];
    if (txRes?.ok) {
      const txJson = (await txRes.json()) as { _embedded?: { records?: HorizonTxRecord[] } };
      rawTxRecords = txJson._embedded?.records || [];
      for (const tx of rawTxRecords) {
        txByHash.set(tx.hash, tx);
      }
    }

    type EnrichedTx = {
      hash: string;
      ledger: number;
      createdAt: string;
      successful: boolean;
      memo: string;
      operationCount: number;
      explorerUrl: string;
      direction: 'in' | 'out';
      amount: string;
      asset: string;
      counterparty: string;
      title: string;
      subtitle: string;
      isDust: boolean;
    };

    let transactions: EnrichedTx[] = [];

    if (payRes?.ok) {
      const payJson = (await payRes.json()) as { _embedded?: { records?: HorizonPaymentRecord[] } };
      const payRecords = payJson._embedded?.records || [];
      const seenHashes = new Set<string>();
      const parsed: EnrichedTx[] = [];

      for (const rec of payRecords) {
        if (!rec.transaction_hash || seenHashes.has(rec.transaction_hash)) continue;
        seenHashes.add(rec.transaction_hash);

        const linkedTx = txByHash.get(rec.transaction_hash);
        const sorobanChange =
          rec.type === 'invoke_host_function' && Array.isArray(rec.asset_balance_changes)
            ? rec.asset_balance_changes.find(
                (c) => c.to === accountId || c.from === accountId
              ) || rec.asset_balance_changes[0]
            : undefined;

        const rawAmt = Number(
          sorobanChange?.amount || rec.amount || rec.starting_balance || 0
        );
        const asset =
          sorobanChange
            ? sorobanChange.asset_type === 'native' || !sorobanChange.asset_code
              ? 'XLM'
              : sorobanChange.asset_code
            : rec.asset_type === 'native' || !rec.asset_code
              ? 'XLM'
              : rec.asset_code;
        const isIncoming = sorobanChange
          ? sorobanChange.to === accountId
          : rec.type === 'create_account'
            ? rec.account === accountId
            : rec.to === accountId;
        const direction: 'in' | 'out' = isIncoming ? 'in' : 'out';
        const counterparty = sorobanChange
          ? isIncoming
            ? sorobanChange.from || ''
            : sorobanChange.to || ''
          : rec.type === 'create_account'
            ? isIncoming
              ? rec.funder || ''
              : rec.account || ''
            : isIncoming
              ? rec.from || ''
              : rec.to || '';
        const opCount = linkedTx?.operation_count || 1;
        const rawMemo = (linkedTx?.memo || '').trim();
        const isDust = (isIncoming && rawAmt > 0 && rawAmt < 0.001) || opCount >= 20 || isSpamMemo(rawMemo);
        if (isDust) continue;

        const memo = rawMemo;
        const isNumericBridgeMemo = /^\d{6,16}$/.test(memo);
        const isContractCounterparty = counterparty.startsWith('C');
        const isSponsoredActivation = rec.type === 'create_account' && isIncoming && rawAmt === 0;

        let title: string;
        let subtitle = '';
        let amountText = formatPaymentAmount(rawAmt);

        if (isSponsoredActivation) {
          title = 'Wallet activated';
          subtitle = 'Sponsored by Nogah';
          amountText = '';
        } else if (!isIncoming && isNumericBridgeMemo) {
          title = 'Bank withdrawal';
          subtitle = `Ref ${memo}`;
        } else if (rec.type === 'invoke_host_function' || (isIncoming && isContractCounterparty)) {
          title = isIncoming ? 'Deposit received' : `Sent ${asset}`;
          subtitle = isIncoming ? 'Bank deposit' : 'Stellar transfer';
        } else if (rec.type === 'create_account') {
          title = isIncoming ? 'Account funded' : 'Account created';
        } else if (memo && !isNumericBridgeMemo) {
          title = memo;
        } else {
          title = isIncoming ? `Received ${asset}` : `Sent ${asset}`;
        }

        parsed.push({
          hash: rec.transaction_hash,
          ledger: linkedTx?.ledger || 0,
          createdAt: rec.created_at,
          successful: rec.transaction_successful ?? linkedTx?.successful ?? true,
          memo,
          operationCount: opCount,
          explorerUrl: explorerTxUrl(rec.transaction_hash, network),
          direction,
          amount: amountText,
          asset,
          counterparty,
          title,
          subtitle,
          isDust: false,
        });
      }

      transactions = parsed.slice(0, 12);
    }

    if (transactions.length === 0 && rawTxRecords.length > 0) {
      transactions = rawTxRecords
        .filter((tx) => tx.operation_count < 20 && !isSpamMemo(tx.memo || ''))
        .slice(0, 10)
        .map((tx) => {
          const m = (tx.memo || '').trim();
          const isNumMemo = /^\d{6,16}$/.test(m);
          return {
            hash: tx.hash,
            ledger: tx.ledger,
            createdAt: tx.created_at,
            successful: tx.successful,
            memo: m,
            operationCount: tx.operation_count,
            explorerUrl: explorerTxUrl(tx.hash, network),
            direction: 'in' as const,
            amount: '',
            asset: 'XLM',
            counterparty: tx.source_account,
            title: isNumMemo ? 'Bank withdrawal' : m || 'Stellar transfer',
            subtitle: isNumMemo ? `Ref ${m}` : '',
            isDust: false,
          };
        });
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
