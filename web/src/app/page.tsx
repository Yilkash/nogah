'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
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
  { code: 'NG', label: 'Nigeria (NGN)', amount: 16000 },
  { code: 'KE', label: 'Kenya (KES)', amount: 2600 },
  { code: 'GH', label: 'Ghana (GHS)', amount: 300 },
  { code: 'CI', label: "Côte d'Ivoire (XOF)", amount: 6500 },
];

const TOUR_ITEMS = [
  {
    id: 'fiat' as const,
    title: 'African bank rails',
    line: 'Bank transfers and mobile money across ten countries settle directly into native Circle USDC with zero bridges.',
  },
  {
    id: 'payee' as const,
    title: 'Confirmation of payee',
    line: 'Human-readable tags resolve through SEP-2 federation and on-chain PayeeRegistry verification before signing.',
  },
  {
    id: 'soroban' as const,
    title: 'Soroban AI spending cards',
    line: 'Per-transaction caps, daily limits, and verified payee gates are enforced inside Rust contracts on Stellar.',
  },
  {
    id: 'dex' as const,
    title: 'Horizon DEX and escrow',
    line: 'Pay with XLM while merchants receive exact USDC through strict-receive path payments, or lock sixty-minute escrow.',
  },
];

const EMBED_CODE = `<script
  src="https://stelpay.xyz/checkout.js"
  data-merchant="kola_shop"
  data-amount="18.50"
  data-currency="USDC"
  data-item="Weekly Pantry Box"
></script>`;

function splitCents(numStr: string): { whole: string; cents: string } {
  const [whole, cents = '00'] = numStr.split('.');
  return { whole, cents };
}

export default function HomePage() {
  const { address, setConnectModalOpen } = useStellarWallet();

  // Live Hero corridor quote
  const [corridor, setCorridor] = useState('NG');
  const [fiatAmt, setFiatAmt] = useState('16000');
  const [heroQuote, setHeroQuote] = useState<QuoteData | null>(null);

  // Live Mainnet Horizon DEX quote for 10 USDC
  const [dexXlm, setDexXlm] = useState<string>('84.91');
  const [dexRate, setDexRate] = useState<string>('0.1178');

  // Tour switcher
  const [activeTour, setActiveTour] = useState<'fiat' | 'payee' | 'soroban' | 'dex'>('soroban');

  // Live SEP-2 lookup in Tour
  const [handleQuery, setHandleQuery] = useState('kola_shop');
  const [payeeResult, setPayeeResult] = useState<PayeeResult | null>(null);

  // Live Soroban RPC Attack Simulator in Tour
  const [simBusy, setSimBusy] = useState<string | null>(null);
  const [simMap, setSimMap] = useState<Record<string, SimOutcome>>({});

  // Embed copy feedback
  const [copiedEmbed, setCopiedEmbed] = useState(false);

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

  async function runTourSim(scenario: 'over-cap' | 'unverified-payee' | 'valid-pay') {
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

  const usdcParts = splitCents(heroQuote ? heroQuote.destinationAmount.toFixed(2) : '10.31');
  const dexParts = splitCents(dexXlm);

  return (
    <div>
      {/* HERO — Dusk Full-Bleed Horizon Photograph + Smoked Glass Settlement Console */}
      <section className="relative flex min-h-[820px] items-center overflow-hidden pt-[110px] pb-[96px] lg:min-h-[92vh]">
        <img
          src="/images/dusk-valley.jpg"
          alt="Sea of fog filling a valley below dark hills at sunset"
          width={1920}
          height={1254}
          className="dusk-hero-photo"
        />
        <div className="dusk-hero-scrim" aria-hidden="true" />

        <div className="dusk-container relative z-10 grid gap-12 lg:grid-cols-12 lg:items-center">
          {/* Left 5 columns — Dark ink set on pale valley fog */}
          <div className="lg:col-span-5">
            <h1
              className="font-display font-medium leading-[1.03]"
              style={{
                fontSize: 'var(--text-display)',
                color: 'var(--color-day-ink)',
                maxWidth: '12ch',
              }}
            >
              African banks, settled on Stellar.
            </h1>

            <p
              className="mt-6 text-[1.125rem] leading-[1.5]"
              style={{ color: 'var(--color-day-muted)', maxWidth: '38ch' }}
            >
              Direct local transfers into native USDC, guarded by Soroban smart contracts.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              {address ? (
                <Link href="/app" className="dusk-btn-primary">
                  <span>Open dashboard</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true)}
                  className="dusk-btn-primary"
                >
                  <span>Connect wallet</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}

              <Link href="/ai" className="dusk-btn-day-ghost">
                Try Soroban guard
              </Link>
            </div>
          </div>

          {/* Right 7 columns — Dusk Smoked Glass Live Settlement Run */}
          <div className="lg:col-span-7">
            <div className="dusk-glass p-6 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-base font-medium" style={{ color: 'var(--color-ink)' }}>
                    Live Stellar settlement
                  </div>
                  <div className="mt-0.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                    Native Circle USDC, Horizon DEX, and Soroban guardrails
                  </div>
                </div>
                <span
                  className="rounded-full px-3 py-1 text-xs font-medium"
                  style={{
                    background: 'color-mix(in oklab, var(--color-accent) 16%, transparent)',
                    color: 'var(--color-accent)',
                  }}
                >
                  Protocol 30 live
                </span>
              </div>

              {/* Interactive live African Fiat -> Stellar USDC input strip */}
              <div
                className="mt-5 grid gap-3 rounded-xl p-3.5 sm:grid-cols-12 sm:items-center"
                style={{
                  background: 'color-mix(in oklab, var(--color-light) 5%, transparent)',
                }}
              >
                <div className="sm:col-span-4">
                  <label htmlFor="hero-corridor" className="sr-only">
                    African corridor
                  </label>
                  <select
                    id="hero-corridor"
                    value={corridor}
                    onChange={(e) => {
                      const next = CORRIDORS.find((c) => c.code === e.target.value);
                      setCorridor(e.target.value);
                      if (next) setFiatAmt(String(next.amount));
                    }}
                    className="w-full rounded-lg bg-transparent px-2 py-1.5 text-sm font-medium focus:outline-none"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    {CORRIDORS.map((c) => (
                      <option
                        key={c.code}
                        value={c.code}
                        style={{ background: '#181b24', color: '#f5f4f0' }}
                      >
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor="hero-fiat" className="sr-only">
                    Deposit amount
                  </label>
                  <input
                    id="hero-fiat"
                    type="number"
                    min={1}
                    value={fiatAmt}
                    onChange={(e) => setFiatAmt(e.target.value)}
                    className="w-full rounded-lg px-3 py-1.5 font-mono text-sm num focus:outline-none"
                    style={{
                      background: 'color-mix(in oklab, var(--color-paper) 70%, transparent)',
                      color: 'var(--color-ink)',
                      border: '1px solid var(--color-rule)',
                    }}
                  />
                </div>

                <div className="text-right sm:col-span-4">
                  <div className="text-xs" style={{ color: 'var(--color-muted)' }}>
                    Direct stellar:usdc
                  </div>
                  <div className="text-lg font-medium num" style={{ color: 'var(--color-ink)' }}>
                    {usdcParts.whole}
                    <span style={{ color: 'var(--color-muted)' }}>.{usdcParts.cents}</span>{' '}
                    <span className="text-xs font-normal" style={{ color: 'var(--color-muted)' }}>
                      USDC
                    </span>
                  </div>
                </div>
              </div>

              {/* Dusk Account/Rail Run List */}
              <div
                className="mt-4 divide-y"
                style={{ borderColor: 'color-mix(in oklab, var(--color-light) 8%, transparent)' }}
              >
                {[
                  {
                    initial: 'K',
                    title: 'Kola Provisions Lagos',
                    sub: 'kola_shop*stelpay.xyz',
                    status: 'Verified',
                    tone: 'accent' as const,
                    whole: '18',
                    cents: '50',
                    unit: 'USDC',
                  },
                  {
                    initial: 'M',
                    title: 'Mama Put Kitchen',
                    sub: 'Soroban 60-min escrow',
                    status: 'Settled',
                    tone: 'accent' as const,
                    whole: '15',
                    cents: '00',
                    unit: 'XLM',
                  },
                  {
                    initial: 'H',
                    title: 'Horizon DEX Auto-FX',
                    sub: 'Strict-receive path to 10 USDC',
                    status: 'Mainnet live',
                    tone: 'accent' as const,
                    whole: dexParts.whole,
                    cents: dexParts.cents,
                    unit: 'XLM',
                  },
                  {
                    initial: 'S',
                    title: 'Unverified Vendor',
                    sub: 'shady_fx*stelpay.xyz',
                    status: 'Blocked #15',
                    tone: 'apricot' as const,
                    whole: '5',
                    cents: '00',
                    unit: 'XLM',
                  },
                ].map((row) => (
                  <div
                    key={row.title}
                    className="flex items-center justify-between gap-4 py-3.5"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--color-light) 8%, transparent)',
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-medium"
                        style={{
                          background: 'color-mix(in oklab, var(--color-light) 7%, transparent)',
                          color: 'var(--color-ink-2)',
                        }}
                      >
                        {row.initial}
                      </span>
                      <div className="min-w-0">
                        <div
                          className="truncate text-[0.9375rem] font-medium"
                          style={{ color: 'var(--color-ink)' }}
                        >
                          {row.title}
                        </div>
                        <div className="truncate text-xs" style={{ color: 'var(--color-muted)' }}>
                          {row.sub}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-6">
                      <span
                        className="hidden items-center gap-1.5 text-xs font-medium sm:inline-flex"
                        style={{
                          color:
                            row.tone === 'accent'
                              ? 'var(--color-accent)'
                              : 'var(--color-accent-2)',
                        }}
                      >
                        {row.tone === 'accent' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                        {row.status}
                      </span>

                      <div
                        className="w-24 text-right text-[0.9375rem] font-medium num"
                        style={{ color: 'var(--color-ink)' }}
                      >
                        {row.whole}
                        <span style={{ color: 'var(--color-muted)' }}>.{row.cents}</span>{' '}
                        <span className="text-xs font-normal" style={{ color: 'var(--color-muted)' }}>
                          {row.unit}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Dusk Signature Apricot Action Strip */}
              <div
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm"
                style={{
                  background: 'color-mix(in oklab, var(--color-accent-2) 11%, transparent)',
                  border: '1px solid color-mix(in oklab, var(--color-accent-2) 24%, transparent)',
                }}
              >
                <span style={{ color: 'var(--color-ink-2)' }}>
                  SpendPolicyVault rejects over-cap and unverified AI payments on-chain.
                </span>
                <Link
                  href="/ai"
                  className="inline-flex items-center gap-1.5 font-medium"
                  style={{ color: 'var(--color-accent-2)' }}
                >
                  Test live
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2 — Dusk Signature Tour: Ruled 4-Rail List beside One Live Glass Pane */}
      <section
        id="rails"
        style={{
          paddingBlock: 'var(--section-gap)',
          background: 'var(--color-paper)',
        }}
      >
        <div className="dusk-container grid gap-12 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <h2
              className="font-display font-medium leading-[1.08]"
              style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
            >
              Settled in five seconds.
            </h2>
            <p className="mt-4 text-base" style={{ color: 'var(--color-muted)', maxWidth: '38ch' }}>
              Four native Stellar rails working together from local bank deposit to verified payout.
            </p>

            <div
              className="mt-10 divide-y border-y"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              {TOUR_ITEMS.map((item) => {
                const selected = activeTour === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTour(item.id)}
                    className="block w-full py-5 text-left transition-colors"
                    style={{ borderColor: 'var(--color-rule)' }}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full transition-opacity"
                        style={{
                          background: 'var(--color-accent)',
                          opacity: selected ? 1 : 0.2,
                        }}
                      />
                      <span
                        className="text-lg font-medium"
                        style={{ color: selected ? 'var(--color-ink)' : 'var(--color-muted)' }}
                      >
                        {item.title}
                      </span>
                    </div>
                    {selected ? (
                      <p
                        className="mt-2.5 pl-5 text-[0.9375rem] leading-relaxed"
                        style={{ color: 'var(--color-ink-2)' }}
                      >
                        {item.line}
                      </p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 7 columns — Live Interactive Smoked Glass Pane */}
          <div className="lg:col-span-7">
            <div className="dusk-glass min-h-[420px] p-6 sm:p-8">
              {activeTour === 'soroban' ? (
                <div>
                  <div className="flex items-baseline justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--color-rule)' }}>
                    <div>
                      <h3 className="text-lg font-medium" style={{ color: 'var(--color-ink)' }}>
                        Live Soroban RPC attack test
                      </h3>
                      <p className="mt-1 text-sm" style={{ color: 'var(--color-muted)' }}>
                        Simulates directly against deployed Testnet SpendPolicyVault (25 XLM cap, verified only).
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                    {(
                      [
                        {
                          id: 'over-cap' as const,
                          name: 'Rogue over-cap transfer',
                          detail: '40 XLM to @kola_shop exceeds 25 XLM per-tx policy',
                          expect: 'Error #11',
                        },
                        {
                          id: 'unverified-payee' as const,
                          name: 'Injected unverified payee',
                          detail: '5 XLM redirected to unverified handle @shady_fx',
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
                              <div className="text-[0.9375rem] font-medium" style={{ color: 'var(--color-ink)' }}>
                                {s.name}
                              </div>
                              <div className="mt-0.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                                {s.detail}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(simBusy)}
                              onClick={() => void runTourSim(s.id)}
                              className="dusk-btn-ghost"
                              style={{ minHeight: 38, padding: '0 16px', fontSize: '0.875rem' }}
                            >
                              {simBusy === s.id ? 'Simulating…' : `Run (${s.expect})`}
                            </button>
                          </div>

                          {out ? (
                            <div
                              className="mt-3 rounded-lg px-3.5 py-2.5 font-mono text-xs"
                              style={{
                                background:
                                  out.outcome === 'ALLOWED'
                                    ? 'color-mix(in oklab, var(--color-accent) 12%, transparent)'
                                    : 'color-mix(in oklab, var(--color-accent-2) 12%, transparent)',
                                color:
                                  out.outcome === 'ALLOWED'
                                    ? 'var(--color-accent)'
                                    : 'var(--color-accent-2)',
                              }}
                            >
                              {out.outcome === 'ALLOWED'
                                ? `ALLOWED on ledger #${out.latestLedger} (${out.latencyMs}ms) — min fee ${out.minResourceFeeStroops} stroops`
                                : `BLOCKED by Soroban VM: ${out.errorName} (#${out.errorCode}) on ledger #${out.latestLedger} (${out.latencyMs}ms)`}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {activeTour === 'payee' ? (
                <div>
                  <h3 className="text-lg font-medium" style={{ color: 'var(--color-ink)' }}>
                    SEP-2 Confirmation of Payee
                  </h3>
                  <p className="mt-1 text-sm" style={{ color: 'var(--color-muted)' }}>
                    Query live federation records before authorizing any transfer.
                  </p>

                  <div className="mt-5 flex flex-wrap gap-2">
                    {['kola_shop', 'mama_put', 'jos_tech', 'shady_fx'].map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setHandleQuery(h)}
                        className="rounded-full px-3.5 py-1.5 font-mono text-xs transition-colors"
                        style={{
                          background:
                            handleQuery === h
                              ? 'var(--color-accent)'
                              : 'color-mix(in oklab, var(--color-light) 6%, transparent)',
                          color: handleQuery === h ? 'var(--color-accent-ink)' : 'var(--color-ink-2)',
                        }}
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
                      <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                        <dt style={{ color: 'var(--color-muted)' }}>Registered name</dt>
                        <dd className="font-medium" style={{ color: 'var(--color-ink)' }}>
                          {payeeResult.display_name}
                        </dd>
                      </div>
                      <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                        <dt style={{ color: 'var(--color-muted)' }}>Federation address</dt>
                        <dd className="font-mono text-xs" style={{ color: 'var(--color-ink-2)' }}>
                          {payeeResult.stellar_address}
                        </dd>
                      </div>
                      <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                        <dt style={{ color: 'var(--color-muted)' }}>Payout account</dt>
                        <dd className="font-mono text-xs" style={{ color: 'var(--color-ink-2)' }}>
                          {shortKey(payeeResult.account_id, 10, 8)}
                        </dd>
                      </div>
                      <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                        <dt style={{ color: 'var(--color-muted)' }}>PayeeRegistry state</dt>
                        <dd
                          className="font-medium"
                          style={{
                            color: payeeResult.verified
                              ? 'var(--color-accent)'
                              : 'var(--color-accent-2)',
                          }}
                        >
                          {payeeResult.verified ? 'Verified on-chain' : 'Unverified (blocked by AI cards)'}
                        </dd>
                      </div>
                    </dl>
                  ) : null}
                </div>
              ) : null}

              {activeTour === 'fiat' ? (
                <div>
                  <h3 className="text-lg font-medium" style={{ color: 'var(--color-ink)' }}>
                    Direct African bank and mobile money corridors
                  </h3>
                  <p className="mt-1 text-sm" style={{ color: 'var(--color-muted)' }}>
                    Settled natively to Circle USDC on Stellar Mainnet via Switch stellar:usdc.
                  </p>
                  <table className="mt-6 w-full text-left text-sm">
                    <thead>
                      <tr className="border-b" style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}>
                        <th className="py-2.5 font-medium">Country</th>
                        <th className="py-2.5 font-medium">Local rail</th>
                        <th className="py-2.5 text-right font-medium">Minimum</th>
                        <th className="py-2.5 text-right font-medium">Settlement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                      {[
                        { c: 'Nigeria', r: 'Bank transfer (360+ banks)', m: '₦1,600', s: 'stellar:usdc' },
                        { c: 'Kenya', r: 'M-Pesa', m: 'KSh 1,300', s: 'stellar:usdc' },
                        { c: 'Ghana', r: 'MTN MoMo', m: '₵150', s: 'stellar:usdc' },
                        { c: "Côte d'Ivoire", r: 'Wave and Orange Money', m: '1,000 CFA', s: 'stellar:usdc' },
                        { c: 'Senegal & Uganda', r: 'Mobile money', m: '~$10 eq.', s: 'stellar:usdc' },
                      ].map((row) => (
                        <tr key={row.c} style={{ borderColor: 'var(--color-rule)' }}>
                          <td className="py-3.5 font-medium" style={{ color: 'var(--color-ink)' }}>{row.c}</td>
                          <td className="py-3.5" style={{ color: 'var(--color-ink-2)' }}>{row.r}</td>
                          <td className="py-3.5 text-right num" style={{ color: 'var(--color-ink-2)' }}>{row.m}</td>
                          <td className="py-3.5 text-right font-mono text-xs" style={{ color: 'var(--color-accent)' }}>{row.s}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {activeTour === 'dex' ? (
                <div>
                  <h3 className="text-lg font-medium" style={{ color: 'var(--color-ink)' }}>
                    Live Stellar Mainnet DEX path quote
                  </h3>
                  <p className="mt-1 text-sm" style={{ color: 'var(--color-muted)' }}>
                    Customers holding XLM pay USDC invoices atomically with strict-receive guarantees.
                  </p>
                  <div className="mt-6 grid gap-6 sm:grid-cols-2">
                    <div
                      className="rounded-xl p-5"
                      style={{ background: 'color-mix(in oklab, var(--color-light) 5%, transparent)' }}
                    >
                      <div className="text-xs" style={{ color: 'var(--color-muted)' }}>
                        Customer sends (Mainnet DEX)
                      </div>
                      <div className="mt-2 font-display text-4xl font-medium num" style={{ color: 'var(--color-ink)' }}>
                        {dexParts.whole}
                        <span className="text-2xl" style={{ color: 'var(--color-muted)' }}>.{dexParts.cents}</span>{' '}
                        <span className="text-base font-normal" style={{ color: 'var(--color-muted)' }}>XLM</span>
                      </div>
                      <div className="mt-2 text-xs num" style={{ color: 'var(--color-muted)' }}>
                        Implied rate ${dexRate} / XLM (0 hops)
                      </div>
                    </div>

                    <div
                      className="rounded-xl p-5"
                      style={{ background: 'color-mix(in oklab, var(--color-accent) 10%, transparent)' }}
                    >
                      <div className="text-xs" style={{ color: 'var(--color-accent)' }}>
                        Merchant receives exact
                      </div>
                      <div className="mt-2 font-display text-4xl font-medium num" style={{ color: 'var(--color-ink)' }}>
                        10<span className="text-2xl" style={{ color: 'var(--color-muted)' }}>.00</span>{' '}
                        <span className="text-base font-normal" style={{ color: 'var(--color-muted)' }}>USDC</span>
                      </div>
                      <div className="mt-2 text-xs" style={{ color: 'var(--color-ink-2)' }}>
                        Settled in one Stellar ledger transaction
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3 — Dusk Bone Well: Merchant Checkout Hand-off */}
      <section
        style={{
          paddingBottom: 'var(--section-gap)',
          background: 'var(--color-paper)',
        }}
      >
        <div className="dusk-container grid gap-12 lg:grid-cols-12 lg:items-center">
          {/* Warm Bone Well holding crisp white merchant card */}
          <div className="lg:col-span-6">
            <div className="dusk-well p-6 sm:p-10">
              <div className="dusk-well-card p-6 sm:p-7">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--color-accent-deep)' }}>
                      <ShieldCheck className="h-4 w-4" />
                      Verified payee
                    </div>
                    <div className="mt-1 font-display text-2xl font-medium" style={{ color: 'var(--color-well-ink)' }}>
                      Kola Provisions Lagos
                    </div>
                    <div className="mt-0.5 font-mono text-xs" style={{ color: 'var(--color-well-muted)' }}>
                      kola_shop*stelpay.xyz
                    </div>
                  </div>
                  <div className="text-right font-display text-2xl font-medium num" style={{ color: 'var(--color-well-ink)' }}>
                    $18<span style={{ color: 'var(--color-well-muted)' }}>.50</span>
                  </div>
                </div>

                <div
                  className="mt-5 flex items-center justify-between border-y py-3.5 text-sm"
                  style={{ borderColor: 'var(--color-well-rule)', color: 'var(--color-well-ink)' }}
                >
                  <span>Weekly Pantry Box</span>
                  <span style={{ color: 'var(--color-well-muted)' }}>USDC or XLM DEX</span>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs" style={{ color: 'var(--color-well-muted)' }}>
                    Guest checkout requires zero account signup.
                  </span>
                  <Link
                    href="/pay/kola-provisions"
                    className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
                    style={{
                      background: 'var(--color-well-ink)',
                      color: 'var(--color-card)',
                    }}
                  >
                    Preview checkout
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <h2
              className="font-display font-medium leading-[1.08]"
              style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
            >
              Checkout in one script tag.
            </h2>
            <p className="mt-4 text-base" style={{ color: 'var(--color-muted)', maxWidth: '46ch' }}>
              Publish a shop, print a counter SEP-7 QR till, or drop one script tag into any store.
              Customers pay with USDC or auto-converted XLM.
            </p>

            <div className="dusk-panel mt-7 p-5">
              <div className="flex items-center justify-between pb-3">
                <span className="font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
                  checkout.html
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(EMBED_CODE).catch(() => {});
                    setCopiedEmbed(true);
                    setTimeout(() => setCopiedEmbed(false), 1600);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium"
                  style={{ color: 'var(--color-accent)' }}
                >
                  {copiedEmbed ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedEmbed ? 'Copied' : 'Copy snippet'}
                </button>
              </div>
              <pre
                className="overflow-x-auto font-mono text-xs leading-relaxed"
                style={{ color: 'var(--color-ink-2)' }}
              >
                {EMBED_CODE}
              </pre>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/shops" className="dusk-btn-primary">
                Launch merchant studio
              </Link>
              <Link href="/pay/kola-provisions" className="dusk-btn-ghost">
                Open guest checkout
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4 — Full-Width Ruled On-Chain Ledger Table */}
      <section
        className="border-t"
        style={{
          paddingBlock: 'var(--section-gap-s)',
          borderColor: 'var(--color-rule)',
          background: 'var(--color-paper)',
        }}
      >
        <div className="dusk-container">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                className="font-display font-medium"
                style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
              >
                Verifiable on Stellar.
              </h2>
              <p className="mt-2 text-base" style={{ color: 'var(--color-muted)' }}>
                Mainnet USDC settlement rails paired with live audited Soroban Testnet contracts.
              </p>
            </div>
            <Link
              href="/proof"
              className="inline-flex items-center gap-1.5 text-sm font-medium"
              style={{ color: 'var(--color-accent)' }}
            >
              Inspect full proof ledger
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-10 overflow-x-auto">
            <table className="w-full text-left text-[0.9375rem]">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}>
                  <th className="py-3.5 font-medium">Component</th>
                  <th className="py-3.5 font-medium">Network</th>
                  <th className="py-3.5 font-medium">Contract or endpoint</th>
                  <th className="py-3.5 text-right font-medium">Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                <tr style={{ borderColor: 'var(--color-rule)' }}>
                  <td className="py-4 font-medium" style={{ color: 'var(--color-ink)' }}>Circle USDC SAC</td>
                  <td className="py-4" style={{ color: 'var(--color-ink-2)' }}>Stellar Mainnet</td>
                  <td className="py-4 font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shortKey(STELLAR_NETWORKS.mainnet.usdcSacId, 10, 8)}
                  </td>
                  <td className="py-4 text-right text-sm" style={{ color: 'var(--color-accent)' }}>
                    Live Horizon DEX
                  </td>
                </tr>
                <tr style={{ borderColor: 'var(--color-rule)' }}>
                  <td className="py-4 font-medium" style={{ color: 'var(--color-ink)' }}>PayeeRegistry</td>
                  <td className="py-4" style={{ color: 'var(--color-ink-2)' }}>Stellar Testnet</td>
                  <td className="py-4 font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shortKey(STELLAR_NETWORKS.testnet.registryContractId, 10, 8)}
                  </td>
                  <td className="py-4 text-right">
                    <a
                      href={explorerContractUrl(STELLAR_NETWORKS.testnet.registryContractId, 'testnet')}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-sm"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      Stellar.Expert
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </td>
                </tr>
                <tr style={{ borderColor: 'var(--color-rule)' }}>
                  <td className="py-4 font-medium" style={{ color: 'var(--color-ink)' }}>SpendPolicyVault</td>
                  <td className="py-4" style={{ color: 'var(--color-ink-2)' }}>Stellar Testnet</td>
                  <td className="py-4 font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shortKey(STELLAR_NETWORKS.testnet.vaultContractId, 10, 8)}
                  </td>
                  <td className="py-4 text-right">
                    <a
                      href={explorerContractUrl(STELLAR_NETWORKS.testnet.vaultContractId, 'testnet')}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-sm"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      Stellar.Expert
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </td>
                </tr>
                <tr style={{ borderColor: 'var(--color-rule)' }}>
                  <td className="py-4 font-medium" style={{ color: 'var(--color-ink)' }}>Fee-Bump gas sponsorship</td>
                  <td className="py-4" style={{ color: 'var(--color-ink-2)' }}>Mainnet and Testnet</td>
                  <td className="py-4 font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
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

      {/* CLOSING BAND & FOOTER */}
      <footer
        className="border-t"
        style={{
          borderColor: 'var(--color-rule)',
          background: 'var(--color-paper-2)',
          paddingBlock: 'var(--space-2xl)',
        }}
      >
        <div className="dusk-container">
          <div className="flex flex-col justify-between gap-8 pb-12 md:flex-row md:items-end">
            <div>
              <h2
                className="font-display text-3xl font-medium sm:text-4xl"
                style={{ color: 'var(--color-ink)' }}
              >
                Start with Freighter or Testnet XLM.
              </h2>
              <p className="mt-2 text-base" style={{ color: 'var(--color-muted)' }}>
                Non-custodial Stellar payments built for everyday African commerce.
              </p>
            </div>
            {address ? (
              <Link href="/app" className="dusk-btn-primary">
                <span>Open dashboard</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setConnectModalOpen(true)}
                className="dusk-btn-primary"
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
              <span className="font-display font-medium" style={{ color: 'var(--color-ink)' }}>
                StelPay
              </span>
              <Link href="/app" className="hover:underline">Wallet</Link>
              <Link href="/ai" className="hover:underline">AI guard</Link>
              <Link href="/shops" className="hover:underline">Merchants</Link>
              <Link href="/proof" className="hover:underline">Proof ledger</Link>
              <a
                href="https://github.com/Yilkash/stelpay"
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                GitHub
              </a>
            </div>
            <div className="text-xs">
              Photograph:{' '}
              <a
                href="https://commons.wikimedia.org/wiki/File:Vallee-brouillard.jpg"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                Thomas Bresson
              </a>{' '}
              (CC BY 3.0, Wikimedia Commons)
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
