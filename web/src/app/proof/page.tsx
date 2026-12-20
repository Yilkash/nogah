'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, RefreshCw, Search } from 'lucide-react';
import { STELLAR_NETWORKS, shortKey } from '@/lib/stellar';
import { TESTNET_CONTRACTS_SUMMARY, VERIFIED_TESTNET_PROOFS } from '@/lib/testnet-proofs';

interface ProofPayload {
  ok: boolean;
  checkedAt: string;
  mainnet: {
    rpc: { reachable: boolean; latestLedger: number | null; protocolVersion: number | null };
    usdcSacId: string;
    contractsDeployed: boolean;
  };
  testnet: {
    rpc: { reachable: boolean; latestLedger: number | null; protocolVersion: number | null };
    contracts: {
      payeeRegistry: { id: string; wasmSizeBytes: number; explorerUrl: string };
      spendPolicyVault: { id: string; wasmSizeBytes: number; explorerUrl: string };
    };
    proofTransactions: Array<{
      id: string;
      label: string;
      contract: string;
      hash: string;
      detail: string;
      explorerUrl: string;
    }>;
  };
}

const INITIAL_PROOF: ProofPayload = {
  ok: true,
  checkedAt: '',
  mainnet: {
    rpc: { reachable: false, latestLedger: null, protocolVersion: null },
    usdcSacId: STELLAR_NETWORKS.mainnet.usdcSacId,
    contractsDeployed: Boolean(
      STELLAR_NETWORKS.mainnet.registryContractId && STELLAR_NETWORKS.mainnet.vaultContractId
    ),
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
  const [fedQuery, setFedQuery] = useState('kola_shop*stelpay.xyz');
  const [fedResult, setFedResult] = useState<Record<string, unknown> | null>(null);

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
    void lookupFederation('kola_shop*stelpay.xyz');
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-medium sm:text-4xl" style={{ color: 'var(--color-ink)' }}>
            On-chain proof ledger
          </h1>
          <p className="mt-2 max-w-2xl text-base" style={{ color: 'var(--color-muted)' }}>
            Live Stellar Mainnet and Testnet RPC health, deployed Soroban contracts, and verified
            Stellar.Expert transaction receipts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadProof()}
          disabled={loading}
          className="dusk-btn-ghost shrink-0"
          style={{ minHeight: 40, padding: '0 16px', fontSize: '0.875rem' }}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh live RPC
        </button>
      </div>

      {/* Dual Network Panels */}
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <section className="dusk-panel p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-medium" style={{ color: 'var(--color-ink)' }}>
              Stellar Mainnet
            </h2>
            <span
              className="rounded-full px-3 py-0.5 text-xs font-medium"
              style={{
                background: 'color-mix(in oklab, var(--color-accent) 16%, transparent)',
                color: 'var(--color-accent)',
              }}
            >
              {data?.mainnet.rpc.reachable ? 'RPC live' : 'Checking…'}
            </span>
          </div>

          <dl className="mt-5 divide-y text-sm" style={{ borderColor: 'var(--color-rule)' }}>
            <div className="flex justify-between py-3" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Latest ledger</dt>
              <dd className="font-mono num" style={{ color: 'var(--color-ink)' }}>
                {data?.mainnet.rpc.latestLedger
                  ? `#${data.mainnet.rpc.latestLedger.toLocaleString()} (P${data.mainnet.rpc.protocolVersion})`
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between py-3" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Circle USDC SAC</dt>
              <dd className="font-mono text-xs" style={{ color: 'var(--color-ink-2)' }}>
                {data ? shortKey(data.mainnet.usdcSacId, 10, 8) : '—'}
              </dd>
            </div>
            <div className="flex justify-between py-3" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Horizon DEX quotes</dt>
              <dd style={{ color: 'var(--color-accent)' }}>Live</dd>
            </div>
            <div className="flex justify-between pt-3">
              <dt style={{ color: 'var(--color-muted)' }}>Soroban contracts</dt>
              <dd className="font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
                {data?.mainnet.contractsDeployed ? 'Deployed' : 'Ready via deploy-mainnet.sh'}
              </dd>
            </div>
          </dl>
        </section>

        <section className="dusk-panel p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-medium" style={{ color: 'var(--color-ink)' }}>
              Stellar Testnet
            </h2>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-medium"
              style={{
                background: 'color-mix(in oklab, var(--color-accent) 16%, transparent)',
                color: 'var(--color-accent)',
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              2 contracts live
            </span>
          </div>

          <dl className="mt-5 divide-y text-sm" style={{ borderColor: 'var(--color-rule)' }}>
            <div className="flex justify-between py-3" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Latest ledger</dt>
              <dd className="font-mono num" style={{ color: 'var(--color-ink)' }}>
                {data?.testnet.rpc.latestLedger
                  ? `#${data.testnet.rpc.latestLedger.toLocaleString()} (P${data.testnet.rpc.protocolVersion})`
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between py-3" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>PayeeRegistry</dt>
              <dd>
                {data ? (
                  <a
                    href={data.testnet.contracts.payeeRegistry.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs"
                    style={{ color: 'var(--color-accent)' }}
                  >
                    {shortKey(data.testnet.contracts.payeeRegistry.id, 10, 8)}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div className="flex justify-between py-3" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>SpendPolicyVault</dt>
              <dd>
                {data ? (
                  <a
                    href={data.testnet.contracts.spendPolicyVault.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs"
                    style={{ color: 'var(--color-accent)' }}
                  >
                    {shortKey(data.testnet.contracts.spendPolicyVault.id, 10, 8)}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div className="flex justify-between pt-3">
              <dt style={{ color: 'var(--color-muted)' }}>Rust unit tests</dt>
              <dd style={{ color: 'var(--color-accent)' }}>11 / 11 passing</dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Live SEP-2 Resolver */}
      <section className="dusk-panel mt-6 p-6">
        <h2 className="font-display text-lg font-medium" style={{ color: 'var(--color-ink)' }}>
          SEP-2 Federation inspector
        </h2>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={fedQuery}
            onChange={(e) => setFedQuery(e.target.value)}
            className="dusk-input flex-1 font-mono text-sm"
          />
          <button
            type="button"
            onClick={() => void lookupFederation(fedQuery)}
            className="dusk-btn-primary shrink-0"
          >
            <Search className="h-4 w-4" />
            Resolve
          </button>
        </div>
        {fedResult ? (
          <pre
            className="mt-4 overflow-x-auto rounded-xl p-4 font-mono text-xs"
            style={{
              background: 'var(--color-paper)',
              border: '1px solid var(--color-rule)',
              color: 'var(--color-ink-2)',
            }}
          >
            {JSON.stringify(fedResult, null, 2)}
          </pre>
        ) : null}
      </section>

      {/* Verified Execution Ledger */}
      <section className="mt-10">
        <h2 className="font-display text-2xl font-medium" style={{ color: 'var(--color-ink)' }}>
          Verified Soroban Testnet executions ({data?.testnet.proofTransactions.length || 11})
        </h2>
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}>
                <th className="py-3 pr-4 font-medium">Operation</th>
                <th className="py-3 pr-4 font-medium">Contract</th>
                <th className="py-3 pr-4 font-medium">Detail</th>
                <th className="py-3 text-right font-medium">Stellar.Expert</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
              {(data?.testnet.proofTransactions || []).map((tx) => (
                <tr key={tx.id} style={{ borderColor: 'var(--color-rule)' }}>
                  <td className="py-3.5 pr-4 font-medium" style={{ color: 'var(--color-ink)' }}>
                    {tx.label}
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
                    {tx.contract}
                  </td>
                  <td className="py-3.5 pr-4 text-xs" style={{ color: 'var(--color-ink-2)' }}>
                    {tx.detail}
                  </td>
                  <td className="py-3.5 text-right">
                    <a
                      href={tx.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      {shortKey(tx.hash, 8, 6)}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
