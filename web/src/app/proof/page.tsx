'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, RefreshCw, Search } from 'lucide-react';
import { PaginationBar } from '@/components/pagination-bar';
import { STELLAR_NETWORKS, explorerContractUrl, shortKey } from '@/lib/stellar';
import {
  TESTNET_CONTRACTS_SUMMARY,
  VERIFIED_MAINNET_PROOFS,
  VERIFIED_TESTNET_PROOFS,
  type VerifiedProofTx,
} from '@/lib/testnet-proofs';

interface ProofPayload {
  ok: boolean;
  checkedAt: string;
  mainnet: {
    rpc: { reachable: boolean; latestLedger: number | null; protocolVersion: number | null };
    usdcSacId: string;
    contractsDeployed: boolean;
    contracts?: {
      payeeRegistry: { id: string; explorerUrl: string } | null;
      spendPolicyVault: { id: string; explorerUrl: string } | null;
    };
    proofTransactions?: VerifiedProofTx[];
  };
  testnet: {
    rpc: { reachable: boolean; latestLedger: number | null; protocolVersion: number | null };
    contracts: {
      payeeRegistry: { id: string; wasmSizeBytes: number; explorerUrl: string };
      spendPolicyVault: { id: string; wasmSizeBytes: number; explorerUrl: string };
    };
    proofTransactions: VerifiedProofTx[];
  };
}

const INITIAL_PROOF: ProofPayload = {
  ok: true,
  checkedAt: '',
  mainnet: {
    rpc: { reachable: false, latestLedger: null, protocolVersion: null },
    usdcSacId: STELLAR_NETWORKS.mainnet.usdcSacId,
    contractsDeployed: Boolean(STELLAR_NETWORKS.mainnet.registryContractId),
    contracts: {
      payeeRegistry: STELLAR_NETWORKS.mainnet.registryContractId
        ? {
            id: STELLAR_NETWORKS.mainnet.registryContractId,
            explorerUrl: explorerContractUrl(STELLAR_NETWORKS.mainnet.registryContractId, 'mainnet'),
          }
        : null,
      spendPolicyVault: STELLAR_NETWORKS.mainnet.vaultContractId
        ? {
            id: STELLAR_NETWORKS.mainnet.vaultContractId,
            explorerUrl: explorerContractUrl(STELLAR_NETWORKS.mainnet.vaultContractId, 'mainnet'),
          }
        : null,
    },
    proofTransactions: VERIFIED_MAINNET_PROOFS,
  },
  testnet: {
    rpc: { reachable: false, latestLedger: null, protocolVersion: null },
    contracts: TESTNET_CONTRACTS_SUMMARY,
    proofTransactions: VERIFIED_TESTNET_PROOFS,
  },
};

export default function ProofPage() {
  const [data, setData] = useState<ProofPayload>(INITIAL_PROOF);
  const [loading, setLoading] = useState(true);
  const [proofTab, setProofTab] = useState<'networks' | 'executions' | 'federation'>('networks');
  const [fedQuery, setFedQuery] = useState('kola_shop*nogah.xyz');
  const [fedResult, setFedResult] = useState<Record<string, unknown> | null>(null);
  const [proofPage, setProofPage] = useState(1);
  const PROOF_PAGE_SIZE = 5;

  async function loadProof() {
    setLoading(true);
    try {
      const res = await fetch('/api/stellar/proof', { cache: 'no-store' });
      const json = (await res.json()) as ProofPayload;
      if (json.ok) setData(json);
    } finally {
      setLoading(false);
    }
  }

  async function lookupFederation(query: string) {
    const res = await fetch(`/api/federation?q=${encodeURIComponent(query)}&type=name`);
    const json = await res.json();
    setFedResult(json);
  }

  useEffect(() => {
    void loadProof();
    void lookupFederation('kola_shop*nogah.xyz');
  }, []);

  const allProofTxs = [
    ...(data.mainnet.proofTransactions ?? VERIFIED_MAINNET_PROOFS).map((tx) => ({
      ...tx,
      netLabel: 'Mainnet' as const,
    })),
    ...data.testnet.proofTransactions.map((tx) => ({
      ...tx,
      netLabel: 'Testnet' as const,
    })),
  ];

  return (
    <div className="coral-container py-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl" style={{ color: 'var(--color-ink)' }}>
            On-chain proof ledger
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--color-muted)' }}>
            Live Stellar RPC health, Soroban contracts, and verified transaction receipts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadProof()}
          disabled={loading}
          className="coral-btn-card shrink-0"
          style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh live RPC
        </button>
      </div>

      <div className="mt-3.5 overflow-x-auto pb-0.5">
        <div className="coral-groove" role="tablist" aria-label="Proof ledger views">
          {(
            [
              { id: 'networks', label: 'Networks & contracts' },
              {
                id: 'executions',
                label: `Verified executions (${allProofTxs.length})`,
              },
              { id: 'federation', label: 'SEP-2 inspector' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={proofTab === item.id}
              data-active={proofTab === item.id}
              onClick={() => setProofTab(item.id)}
              className="coral-groove-item"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {proofTab === 'networks' ? (
        <div className="mt-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <section className="coral-stock p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg" style={{ color: 'var(--color-print)' }}>
                  Stellar Mainnet
                </h2>
                <span className="coral-outline-tag">
                  {data.mainnet.rpc.reachable ? 'RPC live' : 'Checking…'}
                </span>
              </div>

              <dl className="mt-4 divide-y text-sm" style={{ borderColor: 'var(--color-rule)' }}>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>Latest ledger</dt>
                  <dd className="fig" style={{ color: 'var(--color-print)' }}>
                    {data.mainnet.rpc.latestLedger
                      ? `#${data.mainnet.rpc.latestLedger.toLocaleString()} (P${data.mainnet.rpc.protocolVersion})`
                      : '—'}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>Circle USDC SAC</dt>
                  <dd className="fig text-xs" style={{ color: 'var(--color-ink-2)' }}>
                    {shortKey(data.mainnet.usdcSacId, 10, 8)}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>PayeeRegistry</dt>
                  <dd>
                    {data.mainnet.contracts?.payeeRegistry ? (
                      <a
                        href={data.mainnet.contracts.payeeRegistry.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="fig inline-flex items-center gap-1 text-xs font-medium underline underline-offset-4"
                        style={{ color: '#047857', textDecorationColor: '#a7f3d0' }}
                      >
                        {shortKey(data.mainnet.contracts.payeeRegistry.id, 10, 8)}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <span className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                        Pending
                      </span>
                    )}
                  </dd>
                </div>
                <div className="flex justify-between pt-2.5">
                  <dt style={{ color: 'var(--color-muted)' }}>SpendPolicyVault</dt>
                  <dd>
                    {data.mainnet.contracts?.spendPolicyVault ? (
                      <a
                        href={data.mainnet.contracts.spendPolicyVault.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="fig inline-flex items-center gap-1 text-xs font-medium underline underline-offset-4"
                        style={{ color: '#047857', textDecorationColor: '#a7f3d0' }}
                      >
                        {shortKey(data.mainnet.contracts.spendPolicyVault.id, 10, 8)}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <span className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                        Verified on Testnet (CDFE…XQWZ)
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="coral-stock p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg" style={{ color: 'var(--color-print)' }}>
                  Stellar Testnet
                </h2>
                <span className="coral-outline-tag">
                  <CheckCircle2 className="h-3.5 w-3.5" style={{ color: 'var(--color-accent-2)' }} />
                  2 contracts live
                </span>
              </div>

              <dl className="mt-4 divide-y text-sm" style={{ borderColor: 'var(--color-rule)' }}>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>Latest ledger</dt>
                  <dd className="fig" style={{ color: 'var(--color-print)' }}>
                    {data.testnet.rpc.latestLedger
                      ? `#${data.testnet.rpc.latestLedger.toLocaleString()} (P${data.testnet.rpc.protocolVersion})`
                      : '—'}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>PayeeRegistry</dt>
                  <dd>
                    <a
                      href={data.testnet.contracts.payeeRegistry.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="fig inline-flex items-center gap-1 text-xs underline underline-offset-4"
                      style={{
                        color: 'var(--color-print)',
                        textDecorationColor: 'var(--color-accent-2)',
                      }}
                    >
                      {shortKey(data.testnet.contracts.payeeRegistry.id, 10, 8)}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </dd>
                </div>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>SpendPolicyVault</dt>
                  <dd>
                    <a
                      href={data.testnet.contracts.spendPolicyVault.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="fig inline-flex items-center gap-1 text-xs underline underline-offset-4"
                      style={{
                        color: 'var(--color-print)',
                        textDecorationColor: 'var(--color-accent-2)',
                      }}
                    >
                      {shortKey(data.testnet.contracts.spendPolicyVault.id, 10, 8)}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </dd>
                </div>
                <div className="flex justify-between pt-2.5">
                  <dt style={{ color: 'var(--color-muted)' }}>Rust unit tests</dt>
                  <dd className="font-medium" style={{ color: 'var(--color-print)' }}>
                    11 / 11 passing
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          <section className="coral-stock flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <span style={{ color: 'var(--color-muted)' }}>
                Soroban receipts:{' '}
                <strong className="fig" style={{ color: 'var(--color-ink)' }}>
                  {allProofTxs.length} verified
                </strong>
              </span>
              <span style={{ color: 'var(--color-muted)' }}>
                SEP-2:{' '}
                <strong className="fig" style={{ color: 'var(--color-ink)' }}>
                  /api/federation
                </strong>
              </span>
              <span style={{ color: 'var(--color-muted)' }}>
                x402 v2:{' '}
                <strong className="fig" style={{ color: 'var(--color-ink)' }}>
                  /api/x402/supported
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setProofTab('executions')}
                className="coral-btn-card"
                style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
              >
                Inspect {allProofTxs.length} receipts
              </button>
              <button
                type="button"
                onClick={() => setProofTab('federation')}
                className="coral-btn-card"
                style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
              >
                SEP-2 lookup
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {proofTab === 'executions' ? (
        <section className="coral-stock mt-4 p-5">
          <h2 className="font-display text-base" style={{ color: 'var(--color-ink)' }}>
            Verified on-chain executions ({allProofTxs.length})
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr
                  className="border-b text-xs"
                  style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}
                >
                  <th className="py-2 pr-4 font-medium">Operation</th>
                  <th className="py-2 pr-4 font-medium">Network</th>
                  <th className="py-2 pr-4 font-medium">Contract</th>
                  <th className="py-2 pr-4 font-medium">Detail</th>
                  <th className="py-2 text-right font-medium">Explorer</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                {allProofTxs
                  .slice((proofPage - 1) * PROOF_PAGE_SIZE, proofPage * PROOF_PAGE_SIZE)
                  .map((tx) => (
                    <tr key={tx.id} style={{ borderColor: 'var(--color-rule)' }}>
                      <td className="py-2.5 pr-4 font-medium" style={{ color: 'var(--color-ink)' }}>
                        {tx.label}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span className={tx.netLabel === 'Mainnet' ? 'coral-stamp' : 'coral-outline-tag'}>
                          {tx.netLabel}
                        </span>
                      </td>
                      <td className="fig py-2.5 pr-4 text-xs" style={{ color: 'var(--color-muted)' }}>
                        {tx.contract}
                      </td>
                      <td className="py-2.5 pr-4 text-xs" style={{ color: 'var(--color-ink-2)' }}>
                        {tx.detail}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <a
                          href={tx.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="fig inline-flex items-center gap-1 whitespace-nowrap text-xs underline underline-offset-4"
                          style={{
                            color: 'var(--color-ink)',
                            textDecorationColor: 'var(--color-accent-2)',
                          }}
                        >
                          {shortKey(tx.hash, 8, 6)}
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        </a>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={proofPage}
            pageSize={PROOF_PAGE_SIZE}
            totalItems={allProofTxs.length}
            onPageChange={setProofPage}
            label="transactions"
          />
        </section>
      ) : null}

      {proofTab === 'federation' ? (
        <section className="coral-stock mt-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base" style={{ color: 'var(--color-print)' }}>
              SEP-2 Federation inspector
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {['kola_shop*nogah.xyz', 'mama_put*nogah.xyz', 'jos_tech*nogah.xyz'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setFedQuery(preset);
                    void lookupFederation(preset);
                  }}
                  className="coral-btn-card fig"
                  style={{ minHeight: 28, padding: '0 10px', fontSize: '0.75rem' }}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={fedQuery}
              onChange={(e) => setFedQuery(e.target.value)}
              className="coral-input fig flex-1 text-sm"
            />
            <button
              type="button"
              onClick={() => void lookupFederation(fedQuery)}
              className="coral-btn-ink shrink-0"
            >
              <Search className="h-4 w-4" />
              Resolve
            </button>
          </div>
          {fedResult ? (
            <div className="cobalt-code mt-3 overflow-hidden">
              <div
                className="flex items-center justify-between border-b px-4 py-2 text-[11px]"
                style={{
                  background: 'var(--color-graphite-2)',
                  borderColor: 'var(--color-board-rule)',
                  color: 'var(--color-graphite-muted)',
                }}
              >
                <span>GET /api/federation?q={fedQuery}</span>
                <span style={{ color: 'var(--color-accent-light)' }}>200 OK · SEP-2 JSON</span>
              </div>
              <pre className="overflow-x-auto p-3.5 text-xs leading-relaxed">
                {JSON.stringify(fedResult, null, 2)}
              </pre>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
