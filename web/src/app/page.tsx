'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { STELLAR_NETWORKS, explorerContractUrl, shortKey } from '@/lib/stellar';

interface QuoteData {
  country: string;
  currency: string;
  channel: string;
  rate: number;
  sourceAmount: number;
  destinationAmount: number;
  destinationCurrency: string;
}

interface PayeeResult {
  stellar_address: string;
  account_id: string;
  display_name: string;
  category: string;
  verified: boolean;
}

interface SimOutcome {
  ok: boolean;
  outcome?: 'BLOCKED' | 'ALLOWED';
  errorCode?: number | null;
  errorName?: string;
  latestLedger?: number;
  latencyMs?: number;
  minResourceFeeStroops?: string;
}

const CORRIDORS = [
  { code: 'NG', currency: 'NGN', label: 'NGN — Nigeria', symbol: '₦', bank: 'GTBank Nigeria', amount: 16000 },
  { code: 'KE', currency: 'KES', label: 'KES — Kenya', symbol: 'KSh ', bank: 'M-Pesa Kenya', amount: 2600 },
  { code: 'GH', currency: 'GHS', label: 'GHS — Ghana', symbol: '₵', bank: 'MTN MoMo Ghana', amount: 300 },
  { code: 'CI', currency: 'XOF', label: "XOF — Côte d'Ivoire", symbol: 'CFA ', bank: 'Wave Abidjan', amount: 6500 },
];

const FLOW_STOPS = [
  { id: 'deposit' as const, label: 'African deposit' },
  { id: 'guard' as const, label: 'Soroban guard' },
  { id: 'checkout' as const, label: 'Guest checkout' },
];

const EMBED_CODE = `<script
  src="https://nogah.xyz/checkout.js"
  data-merchant="kola_shop"
  data-amount="18.50"
  data-currency="USDC"
  data-item="Weekly Pantry Box"
></script>`;

export default function HomePage() {
  const { address, setConnectModalOpen } = useStellarWallet();

  // Live Wise-style Hero corridor quote
  const [corridor, setCorridor] = useState('NG');
  const [fiatAmt, setFiatAmt] = useState('16000');
  const [heroQuote, setHeroQuote] = useState<QuoteData | null>(null);

  // Live Mainnet Horizon DEX quote for 10 USDC
  const [dexXlm, setDexXlm] = useState<string>('84.91');
  const [dexRate, setDexRate] = useState<string>('0.1178');

  // Pressed-groove section switcher
  const [activeFlow, setActiveFlow] = useState<'deposit' | 'guard' | 'checkout'>('deposit');

  // Live SEP-2 lookup
  const [handleQuery, setHandleQuery] = useState('kola_shop');
  const [payeeResult, setPayeeResult] = useState<PayeeResult | null>(null);

  // Live Soroban RPC Attack Simulator
  const [simBusy, setSimBusy] = useState<string | null>(null);
  const [simMap, setSimMap] = useState<Record<string, SimOutcome>>({});

  // Embed copy feedback
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  const selectedCorridor = CORRIDORS.find((c) => c.code === corridor) || CORRIDORS[0];

  useEffect(() => {
    const val = Number(fiatAmt);
    if (!Number.isFinite(val) || val <= 0) return;
    let active = true;
    fetch(`/api/switch/quote?direction=onramp&country=${corridor}&amount=${val}`)
      .then((r) => r.json())
      .then((d) => {
        if (active && d.ok && d.quote) setHeroQuote(d.quote);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [corridor, fiatAmt]);

  useEffect(() => {
    fetch('/api/stellar/path-quote?amount=10&network=mainnet')
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && d.available && d.sourceXlm) {
          setDexXlm(Number(d.sourceXlm).toFixed(2));
          if (d.impliedXlmUsd) setDexRate(d.impliedXlmUsd);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/federation?q=${encodeURIComponent(handleQuery)}`)
      .then(async (r) => {
        const d = await r.json();
        if (active && r.ok && d.account_id) setPayeeResult(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [handleQuery]);

  async function runLiveSim(scenario: 'over-cap' | 'unverified-payee' | 'valid-pay') {
    setSimBusy(scenario);
    try {
      const res = await fetch('/api/stellar/simulate-attack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      });
      const json = (await res.json()) as SimOutcome;
      setSimMap((prev) => ({ ...prev, [scenario]: json }));
    } finally {
      setSimBusy(null);
    }
  }

  const settledUsdc = heroQuote ? heroQuote.destinationAmount.toFixed(2) : '10.31';
  const displayRate = heroQuote ? heroQuote.rate.toLocaleString() : '1,540';

  return (
    <div>
      {/* HERO — Warm Daylight Felt Desk + Wise-Clarity Two-Box Settlement Converter */}
      <section
        className="coral-desk border-b"
        style={{
          borderColor: 'var(--color-rule)',
          paddingTop: 'clamp(40px, 5vw, 68px)',
          paddingBottom: 'clamp(52px, 6vw, 84px)',
        }}
      >
        <div className="coral-container grid gap-12 lg:grid-cols-12 lg:items-center">
          {/* Left 5 columns — Plain, direct headline + letterpress card actions */}
          <div className="lg:col-span-5">
            <h1
              className="font-display leading-[1.03]"
              style={{
                fontSize: 'var(--text-display)',
                color: 'var(--color-ink)',
                maxWidth: '13ch',
              }}
            >
              Bank transfers straight to Stellar USDC.
            </h1>

            <p
              className="mt-6 leading-[1.55]"
              style={{
                fontSize: 'var(--text-lead)',
                color: 'var(--color-ink-2)',
                maxWidth: '38ch',
              }}
            >
              Local deposits across ten African countries settle directly into native Circle USDC,
              checked by Soroban smart contracts before funds move.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              {address ? (
                <Link href="/app" className="coral-btn-ink">
                  <span>Open dashboard</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true)}
                  className="coral-btn-ink"
                >
                  <span>Connect wallet</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}

              <Link href="/ai" className="coral-btn-card">
                Test Soroban guard
              </Link>
            </div>

            <p className="mt-6 text-sm" style={{ color: 'var(--color-muted)' }}>
              Ten African corridors, ~5s Stellar finality, one-click bank payouts via Switch + 1Click.
            </p>
          </div>

          {/* Right 7 columns — Wise-Inspired Transparent Two-Box Converter on Tactile Cotton Stock */}
          <div className="lg:col-span-7">
            <div className="relative mx-auto max-w-[640px] pb-4 lg:pb-8">
              <div
                className="coral-stock relative z-10 p-6 sm:p-7"
                style={{ transform: 'rotate(0.5deg)' }}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div
                      className="font-display text-lg font-semibold"
                      style={{ color: 'var(--color-print)' }}
                    >
                      Live corridor settlement
                    </div>
                    <div className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      Real-time Switch quote straight to Circle USDC on Stellar Mainnet
                    </div>
                  </div>
                  <span
                    className="coral-stamp text-[1.5rem] leading-none"
                    aria-label="Settled on Stellar"
                  >
                    Settled
                  </span>
                </div>

                {/* Stage 1: You send exactly (Wise-clarity input bar) */}
                <div
                  className="mt-5 rounded-[8px] border p-4"
                  style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule-2)' }}
                >
                  <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    <label htmlFor="desk-amount">You send via {selectedCorridor.bank}</label>
                    <span>Local bank / mobile money</span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap">
                    <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
                      <span
                        className="fig text-lg font-medium"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        {selectedCorridor.symbol}
                      </span>
                      <input
                        id="desk-amount"
                        type="number"
                        min={1}
                        value={fiatAmt}
                        onChange={(e) => setFiatAmt(e.target.value)}
                        className="fig w-full min-w-0 bg-transparent text-3xl font-semibold focus:outline-none"
                        style={{ color: 'var(--color-print)' }}
                      />
                    </div>
                    <select
                      id="desk-corridor"
                      aria-label="Origin corridor"
                      value={corridor}
                      onChange={(e) => {
                        const next = CORRIDORS.find((c) => c.code === e.target.value);
                        setCorridor(e.target.value);
                        if (next) setFiatAmt(String(next.amount));
                      }}
                      className="coral-input shrink-0"
                      style={{ width: 'auto', minHeight: 40, padding: '0 12px', fontSize: '0.875rem' }}
                    >
                      {CORRIDORS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Wise Transparent Fee & Rate Breakdown Rail */}
                <div
                  className="my-3.5 ml-4 space-y-2 border-l pl-4 text-xs"
                  style={{ borderColor: 'var(--color-rule-2)', color: 'var(--color-ink-2)' }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span style={{ color: 'var(--color-muted)' }}>Live settlement rate</span>
                    <span className="fig font-medium" style={{ color: 'var(--color-print)' }}>
                      1 USDC = {displayRate} {selectedCorridor.currency}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span style={{ color: 'var(--color-muted)' }}>Settlement rail</span>
                    <span className="fig font-medium" style={{ color: 'var(--color-print)' }}>
                      Switch + 1Click → Stellar USDC
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span style={{ color: 'var(--color-muted)' }}>Mainnet DEX reference</span>
                    <span className="fig" style={{ color: 'var(--color-muted)' }}>
                      {dexXlm} XLM → 10.00 USDC (~5s)
                    </span>
                  </div>
                </div>

                {/* Stage 2: Recipient gets (Exact USDC + Verified Payee) */}
                <div
                  className="rounded-[8px] border p-4"
                  style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule-2)' }}
                >
                  <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    <span>Recipient receives</span>
                    <span className="fig" style={{ color: 'var(--color-print)' }}>
                      kola_shop*nogah.xyz
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-3">
                    <div
                      className="fig text-3xl font-semibold"
                      style={{ color: 'var(--color-print)' }}
                    >
                      {settledUsdc}{' '}
                      <span className="text-base font-normal" style={{ color: 'var(--color-muted)' }}>
                        USDC
                      </span>
                    </div>
                    <span className="coral-outline-tag">
                      <ShieldCheck className="h-3 w-3" style={{ color: 'var(--color-accent-2)' }} />
                      Circle Mainnet
                    </span>
                  </div>
                </div>

                <div className="mt-4">
                  {address ? (
                    <Link
                      href={`/app?country=${encodeURIComponent(corridor)}&amount=${encodeURIComponent(fiatAmt)}`}
                      className="coral-btn-ink w-full"
                    >
                      <span>Continue in Wallet workspace</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConnectModalOpen(true)}
                      className="coral-btn-ink w-full"
                    >
                      <span>Start transfer on Nogah</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Two Tactile Correspondence Index Cards Tucked Below the Converter */}
              <div className="relative z-20 -mt-3 grid gap-4 px-2 sm:grid-cols-2 sm:px-4">
                <div className="coral-stock p-4" style={{ transform: 'rotate(-1deg)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Soroban AI spending card
                    </span>
                    <span className="coral-stamp text-xs" style={{ transform: 'rotate(-3deg)' }}>
                      Blocked #11
                    </span>
                  </div>
                  <div
                    className="mt-2 font-display text-sm font-semibold"
                    style={{ color: 'var(--color-print)' }}
                  >
                    SpendPolicyVault
                  </div>
                  <div className="fig mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
                    Cap 25 XLM/tx, rogue 40 XLM rejected on-chain
                  </div>
                </div>

                <div className="coral-stock p-4" style={{ transform: 'rotate(0.8deg)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Confirmation of payee
                    </span>
                    <span className="coral-outline-tag">
                      <ShieldCheck className="h-3 w-3" style={{ color: 'var(--color-accent-2)' }} />
                      Verified
                    </span>
                  </div>
                  <div
                    className="mt-2 font-display text-sm font-semibold"
                    style={{ color: 'var(--color-print)' }}
                  >
                    Kola Provisions Lagos
                  </div>
                  <div className="fig mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
                    SEP-2 + PayeeRegistry on Protocol 30
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2 — "What happens when someone pays?" with Pressed-Groove Switcher */}
      <section
        id="how-it-works"
        style={{
          paddingBlock: 'var(--section-gap)',
          background: 'var(--color-paper)',
        }}
      >
        <div className="coral-container">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <h2
                className="font-display leading-[1.06]"
                style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
              >
                What happens when someone pays?
              </h2>
              <p
                className="mt-3 text-base"
                style={{ color: 'var(--color-muted)', maxWidth: '50ch' }}
              >
                Inspect each step live: local bank settlement, Soroban contract guardrails, and
                zero-signup guest checkout.
              </p>
            </div>

            <div className="coral-groove shrink-0 self-start lg:self-auto" role="tablist" aria-label="Payment flow">
              {FLOW_STOPS.map((stop) => (
                <button
                  key={stop.id}
                  type="button"
                  role="tab"
                  aria-selected={activeFlow === stop.id}
                  data-active={activeFlow === stop.id}
                  onClick={() => setActiveFlow(stop.id)}
                  className="coral-groove-item"
                >
                  {stop.label}
                </button>
              ))}
            </div>
          </div>

          {activeFlow === 'deposit' ? (
            <div className="mt-10 grid gap-8 lg:grid-cols-12 lg:items-start">
              <div className="coral-stock p-6 sm:p-8 lg:col-span-7">
                <h3 className="font-display text-xl" style={{ color: 'var(--color-print)' }}>
                  African bank and mobile money corridors
                </h3>
                <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                  Local deposits via Switch route automatically through 1Click Intents straight into
                  native Circle USDC or XLM on Stellar Mainnet.
                </p>

                <div className="mt-6 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr
                        className="border-b"
                        style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}
                      >
                        <th className="py-2.5 font-medium">Country</th>
                        <th className="py-2.5 font-medium">Local rail</th>
                        <th className="py-2.5 text-right font-medium">Minimum</th>
                        <th className="py-2.5 text-right font-medium">Settlement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                      {[
                        { c: 'Nigeria', r: '367 NUBAN banks', m: '₦1,600', s: 'Stellar USDC / XLM' },
                        { c: 'Kenya', r: 'M-Pesa', m: 'KSh 1,350', s: 'Stellar USDC / XLM' },
                        { c: 'Ghana', r: 'MTN MoMo', m: '₵150', s: 'Stellar USDC / XLM' },
                        { c: "Côte d'Ivoire", r: 'Wave and Orange Money', m: '1,000 CFA', s: 'Stellar USDC / XLM' },
                        { c: 'Senegal and Uganda', r: 'Mobile money', m: '~$10 eq.', s: 'Stellar USDC / XLM' },
                      ].map((row) => (
                        <tr key={row.c} style={{ borderColor: 'var(--color-rule)' }}>
                          <td className="py-3.5 font-medium" style={{ color: 'var(--color-print)' }}>
                            {row.c}
                          </td>
                          <td className="py-3.5" style={{ color: 'var(--color-ink-2)' }}>
                            {row.r}
                          </td>
                          <td className="fig py-3.5 text-right" style={{ color: 'var(--color-ink-2)' }}>
                            {row.m}
                          </td>
                          <td className="fig py-3.5 text-right text-xs" style={{ color: 'var(--color-print)' }}>
                            {row.s}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="coral-stock p-6 sm:p-8 lg:col-span-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-xl" style={{ color: 'var(--color-print)' }}>
                      Live corridor quote
                    </h3>
                    <p className="mt-1 text-sm" style={{ color: 'var(--color-muted)' }}>
                      Quoted live from Switch settlement rates.
                    </p>
                  </div>
                  <span className="coral-stamp text-xl">Settled</span>
                </div>

                <dl
                  className="mt-6 divide-y border-y text-sm"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                    <dt style={{ color: 'var(--color-muted)' }}>Deposit sent</dt>
                    <dd className="fig font-medium" style={{ color: 'var(--color-print)' }}>
                      {selectedCorridor.symbol}
                      {Number(fiatAmt || 0).toLocaleString()}
                    </dd>
                  </div>
                  <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                    <dt style={{ color: 'var(--color-muted)' }}>Channel</dt>
                    <dd style={{ color: 'var(--color-print)' }}>{selectedCorridor.bank}</dd>
                  </div>
                  <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                    <dt style={{ color: 'var(--color-muted)' }}>Native Circle USDC</dt>
                    <dd className="fig font-semibold" style={{ color: 'var(--color-print)' }}>
                      {settledUsdc} USDC
                    </dd>
                  </div>
                  <div className="flex justify-between py-3.5">
                    <dt style={{ color: 'var(--color-muted)' }}>Routing rail</dt>
                    <dd className="fig text-xs" style={{ color: 'var(--color-ink-2)' }}>Switch + 1Click</dd>
                  </div>
                </dl>

                <div className="mt-6">
                  <Link
                    href={`/app?country=${encodeURIComponent(corridor)}&amount=${encodeURIComponent(fiatAmt)}`}
                    className="coral-btn-ink w-full"
                  >
                    Open deposit workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>
          ) : null}

          {activeFlow === 'guard' ? (
            <div className="mt-10 grid gap-8 lg:grid-cols-12 lg:items-start">
              <div className="coral-stock p-6 sm:p-8 lg:col-span-7">
                <h3 className="font-display text-xl" style={{ color: 'var(--color-print)' }}>
                  Live Soroban RPC attack test
                </h3>
                <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                  Runs real simulateTransaction RPC calls against Testnet SpendPolicyVault (25 XLM
                  per-tx cap, verified payees only).
                </p>

                <div
                  className="mt-5 divide-y border-t"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  {(
                    [
                      {
                        id: 'over-cap' as const,
                        name: 'Rogue over-cap transfer',
                        detail: '40 XLM to @kola_shop exceeds 25 XLM cap',
                        expect: 'Error #11',
                      },
                      {
                        id: 'unverified-payee' as const,
                        name: 'Injected unverified payee',
                        detail: '5 XLM redirected to @shady_fx',
                        expect: 'Error #15',
                      },
                      {
                        id: 'valid-pay' as const,
                        name: 'Compliant guardrailed order',
                        detail: '8 XLM to verified merchant @kola_shop',
                        expect: 'Allowed',
                      },
                    ]
                  ).map((s) => {
                    const out = simMap[s.id];
                    return (
                      <div key={s.id} className="py-4" style={{ borderColor: 'var(--color-rule)' }}>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-[0.9375rem] font-medium" style={{ color: 'var(--color-print)' }}>
                              {s.name}
                            </div>
                            <div className="mt-0.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                              {s.detail}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={Boolean(simBusy)}
                            onClick={() => void runLiveSim(s.id)}
                            className="coral-btn-card"
                            style={{ minHeight: 38, padding: '0 16px', fontSize: '0.8125rem' }}
                          >
                            {simBusy === s.id ? 'Simulating…' : `Run (${s.expect})`}
                          </button>
                        </div>

                        {out ? (
                          <div
                            className="mt-3 rounded-[6px] border px-3.5 py-2.5 fig text-xs"
                            style={{
                              background: 'var(--color-paper)',
                              borderColor:
                                out.outcome === 'ALLOWED'
                                  ? 'var(--color-rule-2)'
                                  : 'var(--color-paid)',
                              color:
                                out.outcome === 'ALLOWED'
                                  ? 'var(--color-print)'
                                  : 'var(--color-paid)',
                            }}
                          >
                            {out.outcome === 'ALLOWED'
                              ? `ALLOWED on ledger #${out.latestLedger} (${out.latencyMs}ms), min fee ${out.minResourceFeeStroops} stroops`
                              : `BLOCKED by Soroban VM: ${out.errorName} (#${out.errorCode}) on ledger #${out.latestLedger} (${out.latencyMs}ms)`}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="coral-stock p-6 sm:p-8 lg:col-span-5">
                <h3 className="font-display text-xl" style={{ color: 'var(--color-print)' }}>
                  SEP-2 Confirmation of Payee
                </h3>
                <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                  Verify who owns a Nogah payment tag before signing.
                </p>

                <div className="coral-groove-full mt-5">
                  {['kola_shop', 'mama_put', 'jos_tech', 'shady_fx'].map((h) => (
                    <button
                      key={h}
                      type="button"
                      data-active={handleQuery === h}
                      onClick={() => setHandleQuery(h)}
                      className="coral-groove-item fig"
                      style={{ minHeight: 32, padding: '0 6px', fontSize: '0.75rem' }}
                    >
                      @{h}
                    </button>
                  ))}
                </div>

                {payeeResult ? (
                  <dl
                    className="mt-6 divide-y border-y text-sm"
                    style={{ borderColor: 'var(--color-rule)' }}
                  >
                    <div className="flex justify-between gap-3 py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                      <dt style={{ color: 'var(--color-muted)' }}>Registered name</dt>
                      <dd className="font-medium text-right" style={{ color: 'var(--color-print)' }}>
                        {payeeResult.display_name}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                      <dt style={{ color: 'var(--color-muted)' }}>Federation tag</dt>
                      <dd className="fig text-xs text-right" style={{ color: 'var(--color-ink-2)' }}>
                        {payeeResult.stellar_address}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                      <dt style={{ color: 'var(--color-muted)' }}>Payout account</dt>
                      <dd className="fig text-xs text-right" style={{ color: 'var(--color-ink-2)' }}>
                        {shortKey(payeeResult.account_id, 8, 6)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-3.5">
                      <dt style={{ color: 'var(--color-muted)' }}>PayeeRegistry</dt>
                      <dd>
                        {payeeResult.verified ? (
                          <span className="coral-outline-tag">Verified on-chain</span>
                        ) : (
                          <span className="coral-stamp text-sm">Unverified</span>
                        )}
                      </dd>
                    </div>
                  </dl>
                ) : null}
              </div>
            </div>
          ) : null}

          {activeFlow === 'checkout' ? (
            <div className="mt-10 grid gap-8 lg:grid-cols-12 lg:items-start">
              <div className="coral-stock p-6 sm:p-8 lg:col-span-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <span className="coral-outline-tag">
                      <ShieldCheck className="h-3.5 w-3.5" style={{ color: 'var(--color-accent-2)' }} />
                      Verified payee
                    </span>
                    <h3
                      className="mt-3 font-display text-2xl"
                      style={{ color: 'var(--color-print)' }}
                    >
                      Kola Provisions Lagos
                    </h3>
                    <div className="fig mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      kola_shop*nogah.xyz
                    </div>
                  </div>
                  <div className="fig text-2xl font-semibold" style={{ color: 'var(--color-print)' }}>
                    $18.50
                  </div>
                </div>

                <dl
                  className="mt-6 divide-y border-y text-sm"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                    <dt style={{ color: 'var(--color-muted)' }}>Item</dt>
                    <dd className="font-medium" style={{ color: 'var(--color-print)' }}>
                      Weekly Pantry Box
                    </dd>
                  </div>
                  <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                    <dt style={{ color: 'var(--color-muted)' }}>Customer signup</dt>
                    <dd style={{ color: 'var(--color-print)' }}>None required</dd>
                  </div>
                  <div className="flex justify-between py-3.5">
                    <dt style={{ color: 'var(--color-muted)' }}>Accepted rails</dt>
                    <dd style={{ color: 'var(--color-print)' }}>Circle USDC, XLM direct, or XLM DEX</dd>
                  </div>
                </dl>

                <div className="mt-6 flex flex-wrap gap-3">
                  <Link href="/pay/kola-provisions" className="coral-btn-ink">
                    Open live checkout
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link href="/shops" className="coral-btn-card">
                    Create your shop
                  </Link>
                </div>
              </div>

              <div className="coral-stock p-6 sm:p-8 lg:col-span-6">
                <h3 className="font-display text-xl" style={{ color: 'var(--color-print)' }}>
                  Stellar Mainnet Horizon DEX Auto-FX
                </h3>
                <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                  Customers holding XLM pay USDC invoices in one atomic strict-receive ledger
                  transaction.
                </p>

                <div
                  className="mt-6 grid gap-6 border-y py-6 sm:grid-cols-2"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div>
                    <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Customer sends (live quote)
                    </div>
                    <div
                      className="fig mt-2 text-3xl font-semibold"
                      style={{ color: 'var(--color-print)' }}
                    >
                      {dexXlm}{' '}
                      <span className="text-sm font-normal" style={{ color: 'var(--color-muted)' }}>
                        XLM
                      </span>
                    </div>
                    <div className="fig mt-1.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      Implied ${dexRate} / XLM (0 hops)
                    </div>
                  </div>

                  <div className="sm:border-l sm:pl-6" style={{ borderColor: 'var(--color-rule)' }}>
                    <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Merchant receives exact
                    </div>
                    <div
                      className="fig mt-2 text-3xl font-semibold"
                      style={{ color: 'var(--color-print)' }}
                    >
                      10.00{' '}
                      <span className="text-sm font-normal" style={{ color: 'var(--color-muted)' }}>
                        USDC
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      Settled atomically on Stellar Mainnet
                    </div>
                  </div>
                </div>

                <p className="mt-5 text-sm" style={{ color: 'var(--color-ink-2)' }}>
                  Every checkout also renders a scannable SEP-7 QR code for Lobstr, Freighter, and
                  countertop merchant tills.
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* SECTION 3 — Coral Dark Charcoal Board Band: One Huge Figure + Cotton Card Embed */}
      <section className="coral-board" style={{ paddingBlock: 'var(--section-gap)' }}>
        <div className="coral-container grid gap-12 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <div className="flex flex-wrap items-baseline gap-4">
              <div
                className="font-display font-semibold"
                style={{
                  fontSize: 'clamp(4.5rem, 9vw, 7.5rem)',
                  lineHeight: 0.88,
                  letterSpacing: '-0.05em',
                  color: 'var(--color-board-type)',
                }}
              >
                ~5s
              </div>
              <div
                className="font-display font-medium"
                style={{
                  fontSize: 'var(--text-title)',
                  color: 'var(--color-board-muted)',
                }}
              >
                finality on Stellar
              </div>
            </div>

            <ul
              className="mt-8 divide-y border-y text-[0.9375rem]"
              style={{
                borderColor: 'var(--color-board-rule)',
                color: 'var(--color-board-type)',
              }}
            >
              {[
                '1-click Stellar USDC & XLM ↔ Nigerian bank payouts',
                'SEP-2 Confirmation of Payee before every transfer',
                'Soroban SpendPolicyVault caps for AI agents',
                'Fee-Bump sponsorship for allowlisted checkout ops',
                '11/11 audited Rust Soroban unit tests passing',
              ].map((line) => (
                <li
                  key={line}
                  className="py-3.5"
                  style={{ borderColor: 'var(--color-board-rule)' }}
                >
                  {line}
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-7">
            <div className="coral-stock-board p-6 sm:p-8">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <h2
                    className="font-display text-2xl sm:text-3xl"
                    style={{ color: 'var(--color-print)' }}
                  >
                    Checkout in one script tag.
                  </h2>
                  <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                    Drop one tag into any store or print a counter SEP-7 QR till from Merchant
                    studio.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(EMBED_CODE).catch(() => {});
                    setCopiedEmbed(true);
                    setTimeout(() => setCopiedEmbed(false), 1600);
                  }}
                  className="coral-btn-card shrink-0 self-start"
                  style={{ minHeight: 38, padding: '0 14px', fontSize: '0.8125rem' }}
                >
                  {copiedEmbed ? (
                    <Check className="h-3.5 w-3.5" style={{ color: 'var(--color-accent-2)' }} />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedEmbed ? 'Copied' : 'Copy HTML'}
                </button>
              </div>

              <pre
                className="fig mt-5 overflow-x-auto rounded-[6px] border p-4 text-xs leading-relaxed"
                style={{
                  background: 'var(--color-paper)',
                  borderColor: 'var(--color-rule)',
                  color: 'var(--color-print)',
                }}
              >
                {EMBED_CODE}
              </pre>

              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/shops" className="coral-btn-ink">
                  Launch merchant studio
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/pay/kola-provisions" className="coral-btn-card">
                  Preview guest checkout
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4 — Full-Width Ruled On-Chain Ledger Table */}
      <section
        style={{
          paddingBlock: 'var(--section-gap-s)',
          background: 'var(--color-paper)',
        }}
      >
        <div className="coral-container">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                className="font-display"
                style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
              >
                Verifiable on Stellar.
              </h2>
              <p className="mt-2 text-base" style={{ color: 'var(--color-muted)' }}>
                Mainnet Circle USDC settlement paired with live Soroban Testnet contract proofs.
              </p>
            </div>
            <Link
              href="/proof"
              className="inline-flex items-center gap-1.5 text-sm font-medium underline underline-offset-4"
              style={{
                color: 'var(--color-ink)',
                textDecorationColor: 'var(--color-accent-2)',
              }}
            >
              Inspect full proof ledger
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-10 overflow-x-auto">
            <table className="w-full text-left text-[0.9375rem]">
              <thead>
                <tr
                  className="border-b"
                  style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}
                >
                  <th className="py-3.5 pr-4 font-medium">Component</th>
                  <th className="py-3.5 pr-4 font-medium">Network</th>
                  <th className="py-3.5 pr-4 font-medium">Contract or endpoint</th>
                  <th className="py-3.5 text-right font-medium">Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                <tr style={{ borderColor: 'var(--color-rule)' }}>
                  <td className="py-4 pr-4 font-medium" style={{ color: 'var(--color-ink)' }}>
                    Circle USDC SAC
                  </td>
                  <td className="py-4 pr-4" style={{ color: 'var(--color-ink-2)' }}>
                    Stellar Mainnet
                  </td>
                  <td className="fig py-4 pr-4 text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shortKey(STELLAR_NETWORKS.mainnet.usdcSacId, 10, 8)}
                  </td>
                  <td className="py-4 text-right text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                    Live Horizon DEX
                  </td>
                </tr>
                <tr style={{ borderColor: 'var(--color-rule)' }}>
                  <td className="py-4 pr-4 font-medium" style={{ color: 'var(--color-ink)' }}>
                    PayeeRegistry
                  </td>
                  <td className="py-4 pr-4" style={{ color: 'var(--color-ink-2)' }}>
                    Stellar Testnet
                  </td>
                  <td className="fig py-4 pr-4 text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shortKey(STELLAR_NETWORKS.testnet.registryContractId, 10, 8)}
                  </td>
                  <td className="py-4 text-right">
                    <a
                      href={explorerContractUrl(STELLAR_NETWORKS.testnet.registryContractId, 'testnet')}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4"
                      style={{
                        color: 'var(--color-ink)',
                        textDecorationColor: 'var(--color-accent-2)',
                      }}
                    >
                      Stellar.Expert
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </td>
                </tr>
                <tr style={{ borderColor: 'var(--color-rule)' }}>
                  <td className="py-4 pr-4 font-medium" style={{ color: 'var(--color-ink)' }}>
                    SpendPolicyVault
                  </td>
                  <td className="py-4 pr-4" style={{ color: 'var(--color-ink-2)' }}>
                    Stellar Testnet
                  </td>
                  <td className="fig py-4 pr-4 text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shortKey(STELLAR_NETWORKS.testnet.vaultContractId, 10, 8)}
                  </td>
                  <td className="py-4 text-right">
                    <a
                      href={explorerContractUrl(STELLAR_NETWORKS.testnet.vaultContractId, 'testnet')}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4"
                      style={{
                        color: 'var(--color-ink)',
                        textDecorationColor: 'var(--color-accent-2)',
                      }}
                    >
                      Stellar.Expert
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </td>
                </tr>
                <tr style={{ borderColor: 'var(--color-rule)' }}>
                  <td className="py-4 pr-4 font-medium" style={{ color: 'var(--color-ink)' }}>
                    Fee-Bump gas sponsorship
                  </td>
                  <td className="py-4 pr-4" style={{ color: 'var(--color-ink-2)' }}>
                    Mainnet and Testnet
                  </td>
                  <td className="fig py-4 pr-4 text-xs" style={{ color: 'var(--color-muted)' }}>
                    /api/stellar/sponsor
                  </td>
                  <td className="py-4 text-right text-sm" style={{ color: 'var(--color-ink-2)' }}>
                    Allowlisted ops
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* MAST FOOTER */}
      <footer
        className="border-t"
        style={{
          borderColor: 'var(--color-rule)',
          background: 'var(--color-paper-2)',
          paddingBlock: 'var(--space-2xl)',
        }}
      >
        <div className="coral-container">
          <div className="flex flex-col justify-between gap-8 pb-12 md:flex-row md:items-end">
            <div>
              <h2
                className="font-display text-3xl sm:text-4xl"
                style={{ color: 'var(--color-ink)' }}
              >
                Start with Freighter or Testnet XLM.
              </h2>
              <p className="mt-2 text-base" style={{ color: 'var(--color-muted)' }}>
                Non-custodial Stellar payments built for African commerce.
              </p>
            </div>
            {address ? (
              <Link href="/app" className="coral-btn-ink">
                <span>Open dashboard</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setConnectModalOpen(true)}
                className="coral-btn-ink"
              >
                <span>Connect wallet</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>

          <div
            className="flex flex-col justify-between gap-4 border-t pt-8 text-sm md:flex-row md:items-center"
            style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}
          >
            <div className="flex flex-wrap items-center gap-6">
              <span className="font-display font-semibold" style={{ color: 'var(--color-ink)' }}>
                Nogah
              </span>
              <Link href="/app" className="hover:underline">
                Wallet
              </Link>
              <Link href="/ai" className="hover:underline">
                AI guard
              </Link>
              <Link href="/shops" className="hover:underline">
                Merchants
              </Link>
              <Link href="/proof" className="hover:underline">
                Proof ledger
              </Link>
              <a
                href="https://github.com/Yilkash/nogah"
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                GitHub
              </a>
            </div>
            <div className="text-xs">nogah.xyz, open-source MIT on Stellar</div>
          </div>
        </div>
      </footer>
    </div>
  );
}
