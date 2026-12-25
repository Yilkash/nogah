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
import { CapabilityMarquee } from '@/components/capability-marquee';
import { CustomSelect } from '@/components/custom-select';
import { HtmlCodeBlock } from '@/components/html-code-block';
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

const CORRIDORS = [
  { code: 'NG', currency: 'NGN', label: 'NGN — Nigeria', symbol: '₦', bank: 'GTBank Nigeria', amount: 16000 },
  { code: 'GH', currency: 'GHS', label: 'GHS — Ghana', symbol: '₵', bank: 'MTN MoMo Ghana', amount: 250 },
  { code: 'TZ', currency: 'TZS', label: 'TZS — Tanzania', symbol: 'TSh ', bank: 'Airtel Money Tanzania', amount: 35000 },
  { code: 'RW', currency: 'RWF', label: 'RWF — Rwanda', symbol: 'RF ', bank: 'MTN MoMo Rwanda', amount: 20000 },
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
  const { address, privyAuthenticated, setConnectModalOpen } = useStellarWallet();
  const isSignedIn = Boolean(address || privyAuthenticated);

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

  const settledUsdc = heroQuote ? heroQuote.destinationAmount.toFixed(2) : '10.31';
  const displayRate = heroQuote ? heroQuote.rate.toLocaleString() : '1,540';

  return (
    <div className="bg-white">
      {/* FULL-VIEWPORT FIRST SCREEN — Covers entire page cleanly until user scrolls down */}
      <section
        className="coral-desk flex flex-col justify-between border-b lg:min-h-[calc(100svh-68px)]"
        style={{ borderColor: 'var(--color-rule)' }}
      >
        <div className="coral-container flex flex-1 items-center py-12 lg:py-8">
          <div className="grid w-full gap-12 lg:grid-cols-12 lg:items-center">
            {/* Left 5 columns — Plain, direct headline + full-pill primary actions */}
            <div className="lg:col-span-5">
              <div
                className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium"
                style={{
                  borderColor: 'var(--color-rule)',
                  background: 'var(--color-paper)',
                  color: 'var(--color-ink-2)',
                }}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                <span>Live on Stellar Mainnet &amp; Soroban</span>
              </div>

              <h1
                className="mt-5 font-display leading-[1.03]"
                style={{
                  fontSize: 'var(--text-display)',
                  color: 'var(--color-ink)',
                  maxWidth: '13ch',
                }}
              >
                Bank transfers straight to Stellar USDC.
              </h1>

              <p
                className="mt-4 leading-[1.6]"
                style={{
                  fontSize: 'var(--text-lead)',
                  color: 'var(--color-muted)',
                  maxWidth: '38ch',
                }}
              >
                Deposit from African banks and mobile money into native Circle USDC on Stellar,
                protected by on-chain Soroban spend limits.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                {isSignedIn ? (
                  <Link href="/app" className="coral-btn-ink">
                    <span>Open dashboard</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConnectModalOpen(true, '/app')}
                    className="coral-btn-ink"
                  >
                    <span>Get started</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}

                <Link href="/ai" className="coral-btn-card">
                  Try Ask Nogah
                </Link>
              </div>
            </div>

            {/* Right 7 columns — Clean Flat Live Settlement Converter */}
            <div className="lg:col-span-7">
              <div className="mx-auto max-w-[560px]">
                <div className="coral-stock p-6 sm:p-7">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div
                        className="font-display text-base font-semibold"
                        style={{ color: 'var(--color-print)' }}
                      >
                        Live settlement converter
                      </div>
                      <div className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                        Local bank or mobile money to Stellar USDC
                      </div>
                    </div>
                    <span className="coral-stamp" aria-label="Live rate">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                      <span>Live rate</span>
                    </span>
                  </div>

                  {/* Stage 1: You send */}
                  <div
                    className="mt-5 rounded-xl border p-4"
                    style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                  >
                    <div
                      className="flex items-center justify-between text-xs font-medium"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      <label htmlFor="desk-amount">You send ({selectedCorridor.bank})</label>
                      <span>Local transfer</span>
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
                      <div className="shrink-0">
                        <CustomSelect
                          id="desk-corridor"
                          ariaLabel="Origin corridor"
                          value={corridor}
                          pill
                          align="right"
                          menuWidthClass="w-[260px]"
                          onChange={(nextCode) => {
                            const next = CORRIDORS.find((c) => c.code === nextCode);
                            setCorridor(nextCode);
                            if (next) setFiatAmt(String(next.amount));
                          }}
                          options={CORRIDORS.map((c) => ({
                            value: c.code,
                            badge: c.code,
                            triggerLabel: c.currency,
                            label: c.label,
                            sublabel: c.bank,
                          }))}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Compact Rate Breakdown */}
                  <div
                    className="my-3 flex flex-wrap items-center justify-between gap-2 px-1 text-xs"
                    style={{ color: 'var(--color-muted)' }}
                  >
                    <span className="fig font-medium" style={{ color: 'var(--color-ink-2)' }}>
                      1 USDC = {displayRate} {selectedCorridor.currency}
                    </span>
                    <span className="fig">~5s finality · Circle USDC Mainnet</span>
                  </div>

                  {/* Stage 2: Recipient gets */}
                  <div
                    className="rounded-xl border p-4"
                    style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                  >
                    <div
                      className="flex items-center justify-between text-xs font-medium"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      <span>Recipient gets</span>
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
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                        Verified payee
                      </span>
                    </div>
                  </div>

                  <div className="mt-4">
                    {isSignedIn ? (
                      <Link
                        href={`/app?tab=deposit&country=${encodeURIComponent(corridor)}&amount=${encodeURIComponent(fiatAmt)}`}
                        className="coral-btn-ink w-full"
                      >
                        <span>Start transfer</span>
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setConnectModalOpen(
                            true,
                            `/app?tab=deposit&country=${encodeURIComponent(corridor)}&amount=${encodeURIComponent(fiatAmt)}`
                          )
                        }
                        className="coral-btn-ink w-full"
                      >
                        <span>Start transfer</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Anchored Smooth Marquee Flush at Bottom of First Viewport */}
        <CapabilityMarquee />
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
                        { c: 'Nigeria', r: '367 NUBAN banks', m: '$1 eq.', s: 'Stellar USDC / XLM' },
                        { c: 'Ghana', r: 'MTN MoMo', m: '$10 eq.', s: 'Stellar USDC / XLM' },
                        { c: 'Tanzania', r: 'Airtel Money', m: '$10 eq.', s: 'Stellar USDC / XLM' },
                        { c: 'Rwanda', r: 'MTN MoMo', m: '$10 eq.', s: 'Stellar USDC / XLM' },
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
                  On-chain Soroban spend guardrails
                </h3>
                <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                  Every payment proposed by Ask Nogah or an AI agent passes through your Soroban
                  SpendPolicyVault before a single stroop moves.
                </p>

                <div
                  className="mt-5 divide-y border-t"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  {[
                    {
                      title: 'Per-transaction ceiling',
                      detail: 'Caps the maximum amount any single transfer can send (e.g., 25 XLM).',
                      tag: 'Enforced on-chain',
                    },
                    {
                      title: 'Rolling 24-hour budget',
                      detail: 'Prevents runaway loops or prompt injections from draining daily funds.',
                      tag: '50 XLM / 24h',
                    },
                    {
                      title: 'Verified SEP-2 payee allowlist',
                      detail: 'Blocks transfers to unverified or spoofed addresses before signing.',
                      tag: 'PayeeRegistry',
                    },
                  ].map((rule) => (
                    <div
                      key={rule.title}
                      className="flex flex-wrap items-center justify-between gap-3 py-4"
                      style={{ borderColor: 'var(--color-rule)' }}
                    >
                      <div>
                        <div className="text-[0.9375rem] font-medium" style={{ color: 'var(--color-print)' }}>
                          {rule.title}
                        </div>
                        <div className="mt-0.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                          {rule.detail}
                        </div>
                      </div>
                      <span className="coral-outline-tag shrink-0">{rule.tag}</span>
                    </div>
                  ))}
                </div>

                <div className="mt-5">
                  <Link href="/ai" className="coral-btn-ink">
                    <span>Open Ask Nogah</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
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
                          <span className="coral-stamp">Verified on-chain</span>
                        ) : (
                          <span className="coral-stamp-error text-sm">Unverified</span>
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

              <div className="mt-5">
                <HtmlCodeBlock
                  code={EMBED_CODE}
                  filename="checkout-embed.html"
                  subtitle="SEP-7 · Soroban ready"
                  langLabel="HTML"
                  copied={copiedEmbed}
                  onCopy={() => {
                    navigator.clipboard.writeText(EMBED_CODE).catch(() => {});
                    setCopiedEmbed(true);
                    setTimeout(() => setCopiedEmbed(false), 1600);
                  }}
                />
              </div>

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
                Live Stellar Mainnet Circle USDC settlement, CAP-33 sponsored wallets, and verified Soroban contracts.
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
                    Stellar Mainnet
                  </td>
                  <td className="fig py-4 pr-4 text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shortKey(STELLAR_NETWORKS.mainnet.registryContractId, 10, 8)}
                  </td>
                  <td className="py-4 text-right">
                    <a
                      href={explorerContractUrl(STELLAR_NETWORKS.mainnet.registryContractId, 'mainnet')}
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
                    {STELLAR_NETWORKS.mainnet.vaultContractId ? 'Stellar Mainnet' : 'Stellar Testnet'}
                  </td>
                  <td className="fig py-4 pr-4 text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shortKey(
                      STELLAR_NETWORKS.mainnet.vaultContractId ||
                        STELLAR_NETWORKS.testnet.vaultContractId,
                      10,
                      8
                    )}
                  </td>
                  <td className="py-4 text-right">
                    <a
                      href={explorerContractUrl(
                        STELLAR_NETWORKS.mainnet.vaultContractId ||
                          STELLAR_NETWORKS.testnet.vaultContractId,
                        STELLAR_NETWORKS.mainnet.vaultContractId ? 'mainnet' : 'testnet'
                      )}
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
                    Zero-XLM sponsorship (CAP-33 + CAP-15)
                  </td>
                  <td className="py-4 pr-4" style={{ color: 'var(--color-ink-2)' }}>
                    Stellar Mainnet
                  </td>
                  <td className="fig py-4 pr-4 text-xs" style={{ color: 'var(--color-muted)' }}>
                    /api/stellar/activate · /sponsor
                  </td>
                  <td className="py-4 text-right text-sm font-medium" style={{ color: '#047857' }}>
                    Live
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
                Start with email or Google. Zero XLM required.
              </h2>
              <p className="mt-2 text-base" style={{ color: 'var(--color-muted)' }}>
                Non-custodial Stellar payments built for African commerce.
              </p>
            </div>
            {isSignedIn ? (
              <Link href="/app" className="coral-btn-ink">
                <span>Open dashboard</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setConnectModalOpen(true, '/app')}
                className="coral-btn-ink"
              >
                <span>Sign in</span>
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
