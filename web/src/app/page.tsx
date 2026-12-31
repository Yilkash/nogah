'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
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
  {
    code: 'NG',
    currency: 'NGN',
    country: 'Nigeria',
    label: 'NGN · Nigeria',
    symbol: '₦',
    bank: '367 Nigerian banks (NUBAN)',
    shortBank: 'Nigerian bank',
    amount: 16000,
    minLabel: '$1 equivalent',
    direction: 'Deposit and bank payout',
  },
  {
    code: 'GH',
    currency: 'GHS',
    country: 'Ghana',
    label: 'GHS · Ghana',
    symbol: '₵',
    bank: 'MTN MoMo Ghana',
    shortBank: 'MTN MoMo',
    amount: 250,
    minLabel: '$10 equivalent',
    direction: 'Local deposit to Stellar',
  },
  {
    code: 'TZ',
    currency: 'TZS',
    country: 'Tanzania',
    label: 'TZS · Tanzania',
    symbol: 'TSh ',
    bank: 'Airtel Money Tanzania',
    shortBank: 'Airtel Money',
    amount: 35000,
    minLabel: '$10 equivalent',
    direction: 'Local deposit to Stellar',
  },
  {
    code: 'RW',
    currency: 'RWF',
    country: 'Rwanda',
    label: 'RWF · Rwanda',
    symbol: 'RF ',
    bank: 'MTN MoMo Rwanda',
    shortBank: 'MTN MoMo',
    amount: 20000,
    minLabel: '$10 equivalent',
    direction: 'Local deposit to Stellar',
  },
];

const EXTERNAL_CHAINS = [
  { id: 'base', name: 'Base', token: 'USDC', minUsd: 2, eta: '~30s', note: '1-hop via 1Click' },
  { id: 'arb', name: 'Arbitrum', token: 'USDC', minUsd: 2, eta: '~30s', note: '1-hop via 1Click' },
  { id: 'sol', name: 'Solana', token: 'USDC', minUsd: 2, eta: '~30s', note: '1-hop via 1Click' },
  { id: 'pol', name: 'Polygon', token: 'USDC', minUsd: 2, eta: '~30s', note: '1-hop via 1Click' },
  { id: 'bnb', name: 'BNB Chain', token: 'USDC / USDT', minUsd: 2, eta: '~30s', note: '1-hop via 1Click' },
  { id: 'op', name: 'Optimism', token: 'USDC', minUsd: 2, eta: '~30s', note: '1-hop via 1Click' },
  { id: 'tron', name: 'TRON', token: 'USDT', minUsd: 100, eta: '~45s', note: 'Provider min $100' },
];

const EMBED_CODE = `<script
  src="https://nogah.xyz/checkout.js"
  data-merchant="kola_shop"
  data-amount="18.50"
  data-currency="USDC"
  data-item="Weekly Pantry Box"
></script>`;

const INITIAL_PAYEE: PayeeResult = {
  stellar_address: 'kola_shop*nogah.xyz',
  account_id: 'GBA4KE5JI3UHNZX64UWFX2NHYM7ICFI4CDRXQ7VHB3GDFW6L7IXOBJBU',
  display_name: 'Kola Provisions Lagos',
  category: 'Grocery',
  verified: true,
};

export default function HomePage() {
  const { address, privyAuthenticated, setConnectModalOpen } = useStellarWallet();
  const isSignedIn = Boolean(address || privyAuthenticated);

  // Hero settlement desk mode: local fiat vs. 7 external blockchains
  const [deskMode, setDeskMode] = useState<'fiat' | 'chain'>('fiat');
  const [corridor, setCorridor] = useState('NG');
  const [fiatAmt, setFiatAmt] = useState('16000');
  const [heroQuote, setHeroQuote] = useState<QuoteData | null>(null);

  const [chainId, setChainId] = useState('base');
  const [chainUsd, setChainUsd] = useState('25');

  // Section 2 interactive zero-XLM wallet state comparison
  const [zeroXlmMode, setZeroXlmMode] = useState<'nogah' | 'standard'>('nogah');

  // Live Mainnet Horizon DEX quote for 10 USDC
  const [dexXlm, setDexXlm] = useState<string>('84.91');
  const [dexRate, setDexRate] = useState<string>('0.1178');

  // Live SEP-2 PayeeRegistry lookup (including unverified @shady_fx edge case)
  const [handleQuery, setHandleQuery] = useState('kola_shop');
  const [payeeResult, setPayeeResult] = useState<PayeeResult | null>(INITIAL_PAYEE);

  // Embed snippet copy state
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  const selectedCorridor = CORRIDORS.find((c) => c.code === corridor) || CORRIDORS[0];
  const selectedChain = EXTERNAL_CHAINS.find((c) => c.id === chainId) || EXTERNAL_CHAINS[0];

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
  const displayRate = heroQuote ? Math.round(heroQuote.rate).toLocaleString() : '1,540';

  const parsedChainUsd = Number(chainUsd);
  const chainBelowMin =
    Number.isFinite(parsedChainUsd) && parsedChainUsd > 0 && parsedChainUsd < selectedChain.minUsd;
  const estChainOut =
    Number.isFinite(parsedChainUsd) && parsedChainUsd > 0
      ? Math.max(0, parsedChainUsd * 0.996).toFixed(2)
      : '24.90';

  const depositHref =
    deskMode === 'fiat'
      ? `/app?tab=deposit&country=${encodeURIComponent(corridor)}&amount=${encodeURIComponent(fiatAmt)}`
      : '/app?tab=deposit';

  return (
    <div style={{ background: 'var(--color-paper)', color: 'var(--color-ink)' }}>
      {/* SECTION 1 — ASYMMETRIC EDITORIAL FINTECH HERO (Left typographic command, right double-bezel live converter) */}
      <section className="flex items-center py-12 sm:py-16 lg:min-h-[calc(100svh-68px)] lg:py-14">
        <div className="coral-container">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
            {/* Left 6 columns — Direct headline, plain copy, immediate action, quiet proof strip */}
            <div className="lg:col-span-6">
              <h1
                className="font-display font-semibold leading-[1.04]"
                style={{
                  fontSize: 'clamp(2.1rem, 3.7vw + 0.3rem, 3.55rem)',
                  letterSpacing: '-0.03em',
                  color: 'var(--color-ink)',
                }}
              >
                Any chain or African bank,
                <br />
                settled on Stellar.
              </h1>

              <p
                className="mt-5 leading-[1.6]"
                style={{
                  fontSize: 'var(--text-lead)',
                  color: 'var(--color-muted)',
                  maxWidth: '44ch',
                }}
              >
                Deposit from seven blockchains or African banks and mobile money into Circle USDC on
                Stellar, and pay 367 Nigerian banks with zero XLM.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                {isSignedIn ? (
                  <Link href="/app" className="ts-button">
                    <span>Open dashboard</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConnectModalOpen(true, '/app')}
                    className="ts-button"
                  >
                    <span>Get started</span>
                  </button>
                )}

                {isSignedIn ? (
                  <Link href="/ai" className="coral-btn-card" style={{ minHeight: 48, padding: '0 22px' }}>
                    Try Ask Nogah
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConnectModalOpen(true, '/ai')}
                    className="coral-btn-card"
                    style={{ minHeight: 48, padding: '0 22px' }}
                  >
                    Try Ask Nogah
                  </button>
                )}
              </div>

              {/* Clean ruled key facts anchored quietly below actions */}
              <dl
                className="mt-10 grid max-w-[460px] grid-cols-3 gap-4 border-t pt-6"
                style={{ borderColor: 'var(--color-rule-2)' }}
              >
                <div>
                  <dt className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Gas needed
                  </dt>
                  <dd className="fig mt-1 text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
                    0 XLM
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Bank reach
                  </dt>
                  <dd className="fig mt-1 text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
                    367 banks
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Finality
                  </dt>
                  <dd className="fig mt-1 text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
                    ~5 sec
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right 6 columns — Tactile double-bezel Wise/Mercury live settlement converter */}
            <div className="lg:col-span-6">
              <div
                className="mx-auto max-w-[500px] rounded-[24px] border p-2.5 sm:p-3 lg:ml-auto lg:mr-0"
                style={{
                  background: 'var(--color-paper-2)',
                  borderColor: 'var(--color-rule-2)',
                }}
              >
                <div className="coral-stock p-5 sm:p-6">
                  {/* Top mode toggle */}
                  <div className="coral-groove-full" role="tablist" aria-label="Deposit source">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={deskMode === 'fiat'}
                      data-active={deskMode === 'fiat'}
                      onClick={() => setDeskMode('fiat')}
                      className="coral-groove-item"
                    >
                      Bank &amp; MoMo
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={deskMode === 'chain'}
                      data-active={deskMode === 'chain'}
                      onClick={() => setDeskMode('chain')}
                      className="coral-groove-item"
                    >
                      Any chain
                    </button>
                  </div>

                  {deskMode === 'fiat' ? (
                    <div className="mt-5">
                      {/* Source input well */}
                      <div
                        className="rounded-xl border p-4"
                        style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                      >
                        <label
                          htmlFor="desk-amount"
                          className="block text-xs font-medium"
                          style={{ color: 'var(--color-muted)' }}
                        >
                          You send · {selectedCorridor.shortBank}
                        </label>
                        <div className="mt-2.5 flex items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
                            <span
                              className="fig text-xl font-medium"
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
                              menuWidthClass="w-[245px]"
                              onChange={(nextCode) => {
                                const next = CORRIDORS.find((c) => c.code === nextCode);
                                setCorridor(nextCode);
                                if (next) setFiatAmt(String(next.amount));
                              }}
                              options={CORRIDORS.map((c) => ({
                                value: c.code,
                                triggerLabel: c.currency,
                                label: c.label,
                                sublabel: c.bank,
                              }))}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Quiet live rate line */}
                      <div
                        className="my-3 flex items-center justify-between gap-2 px-1 text-xs"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        <span className="fig font-medium" style={{ color: 'var(--color-ink-2)' }}>
                          1 USDC = {displayRate} {selectedCorridor.currency}
                        </span>
                        <span>Zero XLM fee</span>
                      </div>

                      {/* Destination output well */}
                      <div
                        className="rounded-xl border p-4"
                        style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-medium">
                          <span style={{ color: 'var(--color-muted)' }}>Receive on Stellar</span>
                          <span
                            className="inline-flex items-center gap-1"
                            style={{ color: 'var(--color-accent-deep)' }}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Circle USDC</span>
                          </span>
                        </div>
                        <div className="mt-2.5 flex items-baseline justify-between gap-3">
                          <div
                            className="fig text-3xl font-semibold"
                            style={{ color: 'var(--color-print)' }}
                          >
                            {settledUsdc}{' '}
                            <span
                              className="text-base font-medium"
                              style={{ color: 'var(--color-muted)' }}
                            >
                              USDC
                            </span>
                          </div>
                          <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                            Mainnet
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-5">
                      {/* Any-chain input well */}
                      <div
                        className="rounded-xl border p-4"
                        style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                      >
                        <label
                          htmlFor="chain-amount"
                          className="block text-xs font-medium"
                          style={{ color: 'var(--color-muted)' }}
                        >
                          You send · {selectedChain.token} on {selectedChain.name}
                        </label>
                        <div className="mt-2.5 flex items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
                            <span
                              className="fig text-xl font-medium"
                              style={{ color: 'var(--color-muted)' }}
                            >
                              $
                            </span>
                            <input
                              id="chain-amount"
                              type="number"
                              min={selectedChain.minUsd}
                              value={chainUsd}
                              onChange={(e) => setChainUsd(e.target.value)}
                              className="fig w-full min-w-0 bg-transparent text-3xl font-semibold focus:outline-none"
                              style={{ color: 'var(--color-print)' }}
                            />
                          </div>

                          <div className="shrink-0">
                            <CustomSelect
                              id="desk-chain"
                              ariaLabel="Source blockchain"
                              value={chainId}
                              pill
                              align="right"
                              menuWidthClass="w-[235px]"
                              onChange={(nextId) => {
                                const next = EXTERNAL_CHAINS.find((c) => c.id === nextId);
                                setChainId(nextId);
                                if (next && Number(chainUsd) < next.minUsd) {
                                  setChainUsd(String(next.minUsd));
                                }
                              }}
                              options={EXTERNAL_CHAINS.map((c) => ({
                                value: c.id,
                                triggerLabel: c.name,
                                label: `${c.name} (${c.token})`,
                                sublabel: `Min $${c.minUsd} · ${c.eta}`,
                              }))}
                            />
                          </div>
                        </div>

                        {chainBelowMin ? (
                          <p
                            className="mt-2 text-xs font-medium"
                            style={{ color: 'var(--color-error)' }}
                          >
                            Minimum on {selectedChain.name} is ${selectedChain.minUsd}.
                          </p>
                        ) : null}
                      </div>

                      <div
                        className="my-3 flex items-center justify-between gap-2 px-1 text-xs"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        <span className="font-medium" style={{ color: 'var(--color-ink-2)' }}>
                          1-hop via 1Click Intents
                        </span>
                        <span>{selectedChain.eta}</span>
                      </div>

                      <div
                        className="rounded-xl border p-4"
                        style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-medium">
                          <span style={{ color: 'var(--color-muted)' }}>Receive on Stellar</span>
                          <span style={{ color: 'var(--color-accent-deep)' }}>Trustline checked</span>
                        </div>
                        <div className="mt-2.5 flex items-baseline justify-between gap-3">
                          <div
                            className="fig text-3xl font-semibold"
                            style={{ color: 'var(--color-print)' }}
                          >
                            ~{estChainOut}{' '}
                            <span
                              className="text-base font-medium"
                              style={{ color: 'var(--color-muted)' }}
                            >
                              USDC
                            </span>
                          </div>
                          <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                            Mainnet
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Tactile action button inside converter */}
                  <div className="mt-4">
                    {isSignedIn ? (
                      <Link href={depositHref} className="coral-btn-ink w-full">
                        <span>Start this deposit</span>
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConnectModalOpen(true, depositHref)}
                        className="coral-btn-ink w-full"
                      >
                        <span>Start this deposit</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2 (piece-2) — ZERO-XLM INTERACTIVE WALLET STATE COMPARISON */}
      <section
        className="nogah-rule-top"
        style={{ paddingBlock: 'var(--section-gap)', background: 'var(--color-cotton)' }}
      >
        <div className="coral-container grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          {/* Left 7 columns: Tactile interactive 0-XLM wallet simulator */}
          <div className="lg:col-span-7">
            <div
              className="rounded-[24px] border p-2.5 sm:p-3"
              style={{
                background: 'var(--color-paper-2)',
                borderColor: 'var(--color-rule-2)',
              }}
            >
              <div className="coral-stock overflow-hidden">
                {/* Interactive mode switch header */}
                <div
                  className="flex flex-col gap-3 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                  style={{ borderColor: 'var(--color-rule)', background: 'var(--color-paper)' }}
                >
                  <div className="coral-groove w-full sm:w-auto" role="tablist" aria-label="Wallet mode comparison">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={zeroXlmMode === 'nogah'}
                      data-active={zeroXlmMode === 'nogah'}
                      onClick={() => setZeroXlmMode('nogah')}
                      className="coral-groove-item flex-1 sm:flex-initial"
                    >
                      With Nogah
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={zeroXlmMode === 'standard'}
                      data-active={zeroXlmMode === 'standard'}
                      onClick={() => setZeroXlmMode('standard')}
                      className="coral-groove-item flex-1 sm:flex-initial"
                    >
                      Standard Stellar
                    </button>
                  </div>

                  <span
                    className={zeroXlmMode === 'nogah' ? 'coral-stamp' : 'coral-stamp-error'}
                  >
                    {zeroXlmMode === 'nogah' ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Active · 0 XLM</span>
                      </>
                    ) : (
                      <>
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Blocked · 0 XLM</span>
                      </>
                    )}
                  </span>
                </div>

                {/* Live wallet balances readout (identical 0 XLM balance in both modes) */}
                <div
                  className="grid grid-cols-2 divide-x border-b px-5 py-5 sm:px-6"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div className="pr-4">
                    <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      XLM gas balance
                    </div>
                    <div
                      className="fig mt-1 text-2xl font-semibold sm:text-3xl"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      0 XLM
                    </div>
                  </div>
                  <div className="pl-5">
                    <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Incoming balance
                    </div>
                    <div
                      className="fig mt-1 text-2xl font-semibold sm:text-3xl"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {settledUsdc}{' '}
                      <span className="text-sm font-medium" style={{ color: 'var(--color-muted)' }}>
                        USDC
                      </span>
                    </div>
                  </div>
                </div>

                {/* Three crisp on-chain protocol checkpoints */}
                <div className="divide-y px-5 sm:px-6" style={{ borderColor: 'var(--color-rule)' }}>
                  {[
                    {
                      step: 'Account reserve (1 XLM min)',
                      nogah: 'Sponsored via CAP-33',
                      standard: 'Account stays inactive',
                    },
                    {
                      step: 'Circle USDC trustline',
                      nogah: 'Opened atomically',
                      standard: 'Blocked until you buy XLM',
                    },
                    {
                      step: 'Nigerian bank payout gas',
                      nogah: 'Covered via CAP-15 fee-bump',
                      standard: 'Transaction rejected',
                    },
                  ].map((item) => {
                    const ok = zeroXlmMode === 'nogah';
                    return (
                      <div
                        key={item.step}
                        className="flex flex-wrap items-center justify-between gap-2 py-4 text-sm"
                      >
                        <span className="font-medium" style={{ color: 'var(--color-ink)' }}>
                          {item.step}
                        </span>
                        <span
                          className="inline-flex items-center gap-1.5 font-medium"
                          style={{ color: ok ? 'var(--color-accent-deep)' : 'var(--color-error)' }}
                        >
                          {ok ? (
                            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                          )}
                          <span>{ok ? item.nogah : item.standard}</span>
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Clear bottom outcome bar */}
                <div
                  className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3.5 text-sm sm:px-6"
                  style={{
                    borderColor: zeroXlmMode === 'nogah' ? 'var(--color-accent-border)' : '#f6c2c2',
                    background: zeroXlmMode === 'nogah' ? 'var(--color-accent-wash)' : '#fdf2f2',
                    color: zeroXlmMode === 'nogah' ? 'var(--color-accent-deep)' : 'var(--color-error)',
                  }}
                >
                  <span className="font-medium">
                    {zeroXlmMode === 'nogah'
                      ? `Ready to withdraw ₦${Number(fiatAmt || 16000).toLocaleString()} to any Nigerian bank.`
                      : 'Funds stay stuck until you buy and send XLM from an exchange.'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right 5 columns: Concise heading + self-custody clarity + Mainnet tx links */}
          <div className="lg:col-span-5">
            <h2
              className="font-display leading-[1.05]"
              style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
            >
              Start with zero XLM.
            </h2>
            <p className="mt-4 text-base leading-relaxed" style={{ color: 'var(--color-muted)' }}>
              Sign in with Email or Google (Privy Ed25519) or connect Freighter. Your keys never
              leave your control, while Nogah sponsors the Stellar reserve, Circle USDC trustline,
              and outbound payout gas.
            </p>
            <div className="mt-6 flex flex-col gap-2.5 sm:items-start">
              <a
                href="https://stellar.expert/explorer/public/tx/7717b720e9acc7ea18e2be414391d6c7a9b0da70e4687b29821768beea49d44b"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
                style={{ color: 'var(--color-ink)', textDecorationColor: 'var(--color-accent)' }}
              >
                <span>Inspect Mainnet CAP-33 activation tx</span>
                <ExternalLink className="h-4 w-4" />
              </a>
              <a
                href="https://stellar.expert/explorer/public/tx/5a1d6f5e03bb0077748cba5e898a0cd38b2109e267bbd94e76c67a74425b8ee4"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium underline underline-offset-4"
                style={{ color: 'var(--color-ink-2)', textDecorationColor: 'var(--color-rule-2)' }}
              >
                <span>Inspect Mainnet CAP-15 gasless OPay payout</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3 (piece-3) — LEFT-TO-RIGHT FLOW: Deposit from 7 chains or 4 African markets -> Settle on Stellar -> Pay 367 banks */}
      <section
        id="corridors"
        className="nogah-rule-top"
        style={{ paddingBlock: 'var(--section-gap)', background: 'var(--color-paper)' }}
      >
        <div className="coral-container">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-[560px]">
              <h2
                className="font-display leading-[1.05]"
                style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
              >
                Seven chains, four markets.
                <br />
                One Stellar balance.
              </h2>
              <p className="mt-3 text-base leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                Move funds in from external blockchains or local African rails without manual
                bridging, then spend in USDC or cash out to Nigerian banks.
              </p>
            </div>

            {isSignedIn ? (
              <Link
                href="/app?tab=deposit"
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
                style={{ color: 'var(--color-ink)', textDecorationColor: 'var(--color-accent)' }}
              >
                <span>Open deposit workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setConnectModalOpen(true, '/app?tab=deposit')}
                className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
                style={{ color: 'var(--color-ink)', textDecorationColor: 'var(--color-accent)' }}
              >
                <span>Open deposit workspace</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Clean Left -> Right Directional Flow (Sources on left, Stellar Settlement & Payout on right) */}
          <div className="mt-9 grid gap-6 lg:grid-cols-12 lg:items-stretch">
            {/* Left 7 columns: Deposit sources (7 blockchains + 4 African markets) */}
            <div className="coral-stock flex flex-col justify-between p-6 sm:p-7 lg:col-span-7">
              {/* Source Group 1: 7 External Blockchains */}
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3
                    className="font-display text-base font-semibold"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    Deposit from 7 blockchains
                  </h3>
                  <span className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    1-hop via 1Click · ~30–45s
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {EXTERNAL_CHAINS.map((c) =>
                    isSignedIn ? (
                      <Link
                        key={c.id}
                        href="/app?tab=deposit"
                        className="inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors hover:border-[#b7b2a8]"
                        style={{
                          background: 'var(--color-paper)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink)',
                        }}
                      >
                        <span>{c.name}</span>
                        <span className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                          {c.token}
                        </span>
                      </Link>
                    ) : (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setConnectModalOpen(true, '/app?tab=deposit')}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors hover:border-[#b7b2a8]"
                        style={{
                          background: 'var(--color-paper)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink)',
                        }}
                      >
                        <span>{c.name}</span>
                        <span className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                          {c.token}
                        </span>
                      </button>
                    )
                  )}
                </div>

                <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                  Starts at $2 on Base, Arbitrum, Solana, Polygon, BNB Chain, and Optimism ($100
                  provider minimum on TRON USDT).
                </p>
              </div>

              {/* Source Group 2: 4 African Bank & MoMo Markets */}
              <div className="mt-6 border-t pt-6" style={{ borderColor: 'var(--color-rule)' }}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3
                    className="font-display text-base font-semibold"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    Deposit from African banks &amp; Mobile Money
                  </h3>
                  <span className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    4 live markets
                  </span>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {CORRIDORS.map((row) => {
                    const corridorTarget = `/app?tab=deposit&country=${encodeURIComponent(row.code)}&amount=${row.amount}`;
                    const cardInner = (
                      <>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                            {row.country} ({row.currency})
                          </span>
                          <span className="fig text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                            From {row.minLabel.replace(' equivalent', '')}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                          {row.bank}
                        </div>
                      </>
                    );
                    return isSignedIn ? (
                      <Link
                        key={row.code}
                        href={corridorTarget}
                        className="rounded-xl border px-4 py-3 transition-colors hover:border-[#b7b2a8]"
                        style={{
                          background: 'var(--color-paper)',
                          borderColor: 'var(--color-rule)',
                        }}
                      >
                        {cardInner}
                      </Link>
                    ) : (
                      <button
                        key={row.code}
                        type="button"
                        onClick={() => setConnectModalOpen(true, corridorTarget)}
                        className="cursor-pointer rounded-xl border px-4 py-3 text-left transition-colors hover:border-[#b7b2a8]"
                        style={{
                          background: 'var(--color-paper)',
                          borderColor: 'var(--color-rule)',
                        }}
                      >
                        {cardInner}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right 5 columns: Settle on Stellar -> Spend or Withdraw */}
            <div
              className="flex flex-col justify-between rounded-2xl border p-6 sm:p-7 lg:col-span-5"
              style={{
                background: 'var(--color-cotton)',
                borderColor: 'var(--color-rule)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <div>
                <h3
                  className="font-display text-base font-semibold"
                  style={{ color: 'var(--color-ink)' }}
                >
                  Settles once, spends anywhere
                </h3>

                {/* Step 1: Circle USDC on Stellar */}
                <div
                  className="mt-4 rounded-xl border p-4"
                  style={{
                    background: 'var(--color-accent-wash)',
                    borderColor: 'var(--color-accent-border)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                      Native Circle USDC
                    </span>
                    <span
                      className="fig text-xs font-semibold"
                      style={{ color: 'var(--color-accent-deep)' }}
                    >
                      Stellar Mainnet
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--color-ink-2)' }}>
                    Every deposit checks your Horizon USDC trustline first and settles in ~5 seconds
                    with 0 XLM gas.
                  </p>
                </div>

                {/* Step 2: Outbound uses */}
                <div className="mt-5 divide-y border-t text-sm" style={{ borderColor: 'var(--color-rule)' }}>
                  <div className="py-3.5">
                    <div className="font-semibold" style={{ color: 'var(--color-ink)' }}>
                      Withdraw to 367 Nigerian banks
                    </div>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      Live NUBAN account-name check before funds move, gas sponsored via CAP-15.
                    </p>
                  </div>
                  <div className="py-3.5">
                    <div className="font-semibold" style={{ color: 'var(--color-ink)' }}>
                      Pay shops and @tag*nogah.xyz handles
                    </div>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      Instant Circle USDC transfers with verified PayeeRegistry names.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6">
                {isSignedIn ? (
                  <Link href="/app?tab=deposit" className="coral-btn-ink w-full">
                    <span>Start a deposit</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConnectModalOpen(true, '/app?tab=deposit')}
                    className="coral-btn-ink w-full"
                  >
                    <span>Start a deposit</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4 (piece-4) — LIVE SEP-2 PAYEE VERIFICATION & SPOOF EDGE CASE */}
      <section
        className="nogah-rule-top"
        style={{ paddingBlock: 'var(--section-gap)', background: 'var(--color-cotton)' }}
      >
        <div className="coral-container grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <h2
              className="font-display leading-[1.06]"
              style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
            >
              Verify the payee before money moves.
            </h2>
            <p className="mt-4 text-base leading-relaxed" style={{ color: 'var(--color-muted)' }}>
              Raw 56-character Stellar addresses hide who is on the other side. Nogah resolves
              readable <span className="font-mono text-sm">name*nogah.xyz</span> tags against our
              Mainnet PayeeRegistry contract and checks live Nigerian NUBAN account names before
              bank payouts leave your wallet.
            </p>
            <p className="mt-4 text-sm leading-relaxed" style={{ color: 'var(--color-ink-2)' }}>
              Try selecting <span className="font-mono font-medium">@shady_fx</span> to see how an
              unverified handle is flagged before signing.
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="coral-stock p-6 sm:p-7">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Sample Nogah handles">
                {['kola_shop', 'mama_put', 'jos_tech', 'shady_fx'].map((h) => {
                  const active = handleQuery === h;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHandleQuery(h)}
                      className="min-h-[40px] rounded-full border px-4 text-sm font-medium transition-colors cursor-pointer"
                      style={{
                        background: active ? 'var(--color-cta)' : 'var(--color-paper)',
                        color: active ? 'var(--color-cta-ink)' : 'var(--color-ink)',
                        borderColor: active ? 'var(--color-cta)' : 'var(--color-rule-2)',
                      }}
                    >
                      @{h}
                    </button>
                  );
                })}
              </div>

              {payeeResult ? (
                <dl
                  className="mt-6 divide-y border-t text-sm"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div className="flex flex-wrap justify-between gap-2 py-3.5">
                    <dt style={{ color: 'var(--color-muted)' }}>Registered business</dt>
                    <dd className="font-semibold" style={{ color: 'var(--color-print)' }}>
                      {payeeResult.display_name}
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 py-3.5">
                    <dt style={{ color: 'var(--color-muted)' }}>Federation address</dt>
                    <dd className="font-mono text-xs" style={{ color: 'var(--color-ink-2)' }}>
                      {payeeResult.stellar_address}
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 py-3.5">
                    <dt style={{ color: 'var(--color-muted)' }}>Payout key</dt>
                    <dd className="font-mono text-xs" style={{ color: 'var(--color-ink-2)' }}>
                      {shortKey(payeeResult.account_id, 8, 6)}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3.5">
                    <dt style={{ color: 'var(--color-muted)' }}>PayeeRegistry check</dt>
                    <dd>
                      {payeeResult.verified ? (
                        <span className="coral-stamp">
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Verified on Mainnet</span>
                        </span>
                      ) : (
                        <span className="coral-stamp-error">
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Unverified handle · blocked</span>
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-6 text-sm" style={{ color: 'var(--color-muted)' }}>
                  Looking up @{handleQuery} on /api/federation...
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 5 (piece-5) — ASK NOGAH & SOROBAN SPEND GUARDRAILS */}
      <section
        id="ask-nogah"
        className="nogah-rule-top"
        style={{ paddingBlock: 'var(--section-gap)', background: 'var(--color-paper)' }}
      >
        <div className="coral-container grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6">
            <div className="coral-stock p-6 sm:p-7">
              <div
                className="rounded-xl border p-4 text-sm"
                style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
              >
                <div className="font-medium" style={{ color: 'var(--color-muted)' }}>
                  Prompt in Ask Nogah
                </div>
                <p className="mt-1.5 text-base font-medium" style={{ color: 'var(--color-ink)' }}>
                  &ldquo;Pay Kola Provisions ₦16,000 from my USDC balance.&rdquo;
                </p>
              </div>

              <div className="mt-5 space-y-3 text-sm">
                {[
                  {
                    label: 'Recipient check',
                    value: 'kola_shop*nogah.xyz verified in PayeeRegistry',
                  },
                  {
                    label: 'Per-transfer ceiling',
                    value: 'Within 25 XLM cap (SpendPolicyVault)',
                  },
                  {
                    label: 'Rolling 24h budget',
                    value: 'Within 50 XLM daily limit',
                  },
                  {
                    label: 'Invoice safety',
                    value: 'Hidden prompt-injection scan on uploaded PDFs/photos',
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-start justify-between gap-4 border-b pb-3 last:border-b-0 last:pb-0"
                    style={{ borderColor: 'var(--color-rule)' }}
                  >
                    <span className="shrink-0 font-medium" style={{ color: 'var(--color-muted)' }}>
                      {item.label}
                    </span>
                    <span className="text-right font-medium" style={{ color: 'var(--color-ink)' }}>
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <h2
              className="font-display leading-[1.06]"
              style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
            >
              AI proposes payments. Contracts enforce limits.
            </h2>
            <p className="mt-4 text-base leading-relaxed" style={{ color: 'var(--color-muted)' }}>
              Ask Nogah reads rates, invoices, and payment requests in plain English, while
              deterministic checks and our Soroban SpendPolicyVault enforce per-transaction caps,
              daily budgets, and verified payees. External agents can also pay Nigerian banks via
              HTTP 402 at <span className="font-mono text-sm">/api/x402/pay</span>.
            </p>
            <p className="mt-3 text-sm" style={{ color: 'var(--color-ink-2)' }}>
              SpendPolicyVault runs live on Stellar Testnet (11/11 Rust tests passing) and is ready
              for Mainnet deployment.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {isSignedIn ? (
                <Link href="/ai" className="coral-btn-ink">
                  <span>Open Ask Nogah</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true, '/ai')}
                  className="coral-btn-ink"
                >
                  <span>Open Ask Nogah</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
              <a
                href="/api/x402/supported"
                target="_blank"
                rel="noreferrer"
                className="coral-btn-card"
              >
                Inspect x402 endpoint
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 6 (piece-6) — REAL STOREFRONT PHOTOGRAPHY, GUEST CHECKOUT & HORIZON DEX AUTO-FX */}
      <section
        id="merchants"
        className="nogah-rule-top"
        style={{ paddingBlock: 'var(--section-gap)', background: 'var(--color-cotton)' }}
      >
        <div className="coral-container grid gap-10 lg:grid-cols-12 lg:items-center">
          {/* Real studio storefront product photograph */}
          <div className="lg:col-span-5">
            <figure className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--color-rule)' }}>
              <img
                src="/shop/pantry-box.jpg"
                alt="Weekly Pantry Box from Kola Provisions Lagos storefront"
                width={900}
                height={900}
                loading="lazy"
                decoding="async"
                className="aspect-square w-full object-cover"
              />
              <figcaption
                className="flex items-center justify-between gap-3 border-t px-5 py-3.5 text-sm"
                style={{ borderColor: 'var(--color-rule)', background: 'var(--color-paper)' }}
              >
                <span className="font-semibold" style={{ color: 'var(--color-ink)' }}>
                  Kola Provisions · Weekly Pantry Box
                </span>
                <span className="fig font-semibold" style={{ color: 'var(--color-ink)' }}>
                  $18.50
                </span>
              </figcaption>
            </figure>
          </div>

          <div className="lg:col-span-7">
            <h2
              className="font-display leading-[1.06]"
              style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
            >
              Shopfronts and counter QR tills with zero guest signup.
            </h2>
            <p className="mt-4 text-base leading-relaxed" style={{ color: 'var(--color-muted)' }}>
              List products with photos, print a SEP-7 counter QR till for Freighter or Lobstr, and
              let customers pay via African banks, Stellar wallets, or any supported chain. If a
              buyer holds XLM, Stellar&apos;s Horizon DEX swaps straight into exact USDC in one
              atomic transaction.
            </p>

            {/* Live Horizon DEX Auto-FX readout */}
            <div
              className="mt-6 grid gap-5 rounded-2xl border p-5 sm:grid-cols-2"
              style={{ borderColor: 'var(--color-rule)', background: 'var(--color-paper)' }}
            >
              <div>
                <div className="text-sm" style={{ color: 'var(--color-muted)' }}>
                  Customer pays (live Horizon DEX quote)
                </div>
                <div className="fig mt-1.5 text-2xl font-semibold" style={{ color: 'var(--color-ink)' }}>
                  {dexXlm}{' '}
                  <span className="text-sm font-normal" style={{ color: 'var(--color-muted)' }}>
                    XLM
                  </span>
                </div>
                <div className="fig mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
                  Implied ${dexRate} per XLM · 0 hops
                </div>
              </div>

              <div className="border-t pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5" style={{ borderColor: 'var(--color-rule)' }}>
                <div className="text-sm" style={{ color: 'var(--color-muted)' }}>
                  Merchant receives exact
                </div>
                <div className="fig mt-1.5 text-2xl font-semibold" style={{ color: 'var(--color-ink)' }}>
                  10.00{' '}
                  <span className="text-sm font-normal" style={{ color: 'var(--color-muted)' }}>
                    USDC
                  </span>
                </div>
                <div className="mt-1 text-xs" style={{ color: 'var(--color-accent-deep)' }}>
                  Strict-receive on Stellar Mainnet
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/pay/kola-provisions" className="coral-btn-ink">
                <span>Preview guest checkout</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              {isSignedIn ? (
                <Link href="/shops" className="coral-btn-card">
                  Open merchant studio
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true, '/shops')}
                  className="coral-btn-card"
                >
                  Open merchant studio
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 7 (piece-7) — ONE-SCRIPT-TAG MERCHANT EMBED */}
      <section
        id="embed"
        className="nogah-rule-top"
        style={{ paddingBlock: 'var(--section-gap)', background: 'var(--color-paper)' }}
      >
        <div className="coral-container grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <h2
              className="font-display leading-[1.06]"
              style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
            >
              Add checkout in one script tag.
            </h2>
            <p className="mt-4 text-base leading-relaxed" style={{ color: 'var(--color-muted)' }}>
              Drop <span className="font-mono text-sm">checkout.js</span> onto any HTML site or
              storefront. It opens the same verified Nogah guest checkout with zero dependencies.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm" style={{ color: 'var(--color-ink-2)' }}>
              {[
                'Accepts Nigerian bank transfer, Mobile Money, Stellar USDC/XLM, and 7 chains',
                'Resolves your verified handle via SEP-2 before checkout opens',
                'Zero customer account creation required',
              ].map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0"
                    style={{ color: 'var(--color-accent-deep)' }}
                    aria-hidden="true"
                  />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-7">
            <HtmlCodeBlock
              code={EMBED_CODE}
              filename="checkout-embed.html"
              subtitle="SEP-7 · Zero dependencies"
              langLabel="HTML"
              copied={copiedEmbed}
              onCopy={() => {
                navigator.clipboard.writeText(EMBED_CODE).catch(() => {});
                setCopiedEmbed(true);
                setTimeout(() => setCopiedEmbed(false), 1600);
              }}
            />
          </div>
        </div>
      </section>

      {/* SECTION 8 (piece-8) — VERIFIED ON-CHAIN LEDGER (Mainnet vs. Testnet, clean on mobile & desktop) */}
      <section
        className="nogah-rule-top"
        style={{ paddingBlock: 'var(--section-gap)', background: 'var(--color-cotton)' }}
      >
        <div className="coral-container">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                className="font-display leading-[1.06]"
                style={{ fontSize: 'var(--text-section)', color: 'var(--color-ink)' }}
              >
                Verified on Stellar.
              </h2>
              <p className="mt-2.5 text-base" style={{ color: 'var(--color-muted)' }}>
                Every deployed contract and sponsored payout hash links directly to Stellar.Expert.
              </p>
            </div>
            <Link
              href="/proof"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
              style={{ color: 'var(--color-ink)', textDecorationColor: 'var(--color-accent)' }}
            >
              <span>Inspect full proof ledger</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div
            className="mt-8 divide-y rounded-2xl border"
            style={{ borderColor: 'var(--color-rule)', background: 'var(--color-paper)' }}
          >
            {[
              {
                name: 'Circle USDC SAC',
                network: 'Stellar Mainnet',
                id: shortKey(STELLAR_NETWORKS.mainnet.usdcSacId, 10, 8),
                href: `https://stellar.expert/explorer/public/contract/${STELLAR_NETWORKS.mainnet.usdcSacId}`,
                cta: 'Stellar.Expert',
              },
              {
                name: 'PayeeRegistry contract',
                network: 'Stellar Mainnet',
                id: shortKey(STELLAR_NETWORKS.mainnet.registryContractId, 10, 8),
                href: explorerContractUrl(STELLAR_NETWORKS.mainnet.registryContractId, 'mainnet'),
                cta: 'Stellar.Expert',
              },
              {
                name: 'CAP-15 gasless ₦1,514 OPay payout',
                network: 'Stellar Mainnet',
                id: '5a1d6f5e…25b8ee4',
                href: 'https://stellar.expert/explorer/public/tx/5a1d6f5e03bb0077748cba5e898a0cd38b2109e267bbd94e76c67a74425b8ee4',
                cta: 'View tx',
              },
              {
                name: 'SpendPolicyVault contract',
                network: STELLAR_NETWORKS.mainnet.vaultContractId
                  ? 'Stellar Mainnet'
                  : 'Stellar Testnet (11/11 tests)',
                id: shortKey(
                  STELLAR_NETWORKS.mainnet.vaultContractId ||
                    STELLAR_NETWORKS.testnet.vaultContractId,
                  10,
                  8
                ),
                href: explorerContractUrl(
                  STELLAR_NETWORKS.mainnet.vaultContractId ||
                    STELLAR_NETWORKS.testnet.vaultContractId,
                  STELLAR_NETWORKS.mainnet.vaultContractId ? 'mainnet' : 'testnet'
                ),
                cta: 'Stellar.Expert',
              },
            ].map((row) => (
              <div
                key={row.name}
                className="grid gap-1.5 px-5 py-4 sm:grid-cols-12 sm:items-center sm:gap-4 sm:px-7"
              >
                <div className="font-semibold sm:col-span-4" style={{ color: 'var(--color-ink)' }}>
                  {row.name}
                </div>
                <div className="text-sm sm:col-span-3" style={{ color: 'var(--color-ink-2)' }}>
                  {row.network}
                </div>
                <div className="font-mono text-xs sm:col-span-3" style={{ color: 'var(--color-muted)' }}>
                  {row.id}
                </div>
                <div className="sm:col-span-2 sm:text-right">
                  <a
                    href={row.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1 text-sm font-semibold underline underline-offset-4"
                    style={{ color: 'var(--color-ink)', textDecorationColor: 'var(--color-accent)' }}
                  >
                    <span>{row.cta}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* WARM OBSIDIAN CLOSING BAND — Terms beside action */}
      <section className="coral-board" style={{ paddingBlock: 'var(--section-gap)' }}>
        <div className="coral-container flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
          <div className="max-w-[600px]">
            <h2
              className="font-display leading-[1.05]"
              style={{ fontSize: 'var(--text-section)', color: 'var(--color-board-type)' }}
            >
              Start with email or Google. Zero XLM required.
            </h2>
            <p className="mt-3 text-base leading-relaxed" style={{ color: 'var(--color-board-muted)' }}>
              Self-custodial Stellar Mainnet wallet via Privy or Freighter. Fiat transfers move
              through Switch; hackathon pilot, not audited.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {isSignedIn ? (
              <Link href="/app" className="ts-button ts-button-light">
                <span>Open dashboard</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setConnectModalOpen(true, '/app')}
                className="ts-button ts-button-light"
              >
                <span>Get started</span>
              </button>
            )}
            <Link
              href="/proof"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium underline underline-offset-4"
              style={{ color: 'var(--color-board-type)', textDecorationColor: 'var(--color-board-muted)' }}
            >
              <span>Read proof ledger</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* QUIET FOOTER */}
      <footer
        className="border-t py-8"
        style={{ borderColor: 'var(--color-rule)', background: 'var(--color-paper)' }}
      >
        <div
          className="coral-container flex flex-col justify-between gap-4 text-sm md:flex-row md:items-center"
          style={{ color: 'var(--color-muted)' }}
        >
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="font-display font-semibold" style={{ color: 'var(--color-ink)' }}>
              Nogah
            </span>
            {isSignedIn ? (
              <>
                <Link href="/app" className="hover:underline">
                  Wallet
                </Link>
                <Link href="/ai" className="hover:underline">
                  Ask Nogah
                </Link>
                <Link href="/shops" className="hover:underline">
                  Merchants
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true, '/app')}
                  className="cursor-pointer hover:underline"
                >
                  Wallet
                </button>
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true, '/ai')}
                  className="cursor-pointer hover:underline"
                >
                  Ask Nogah
                </button>
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true, '/shops')}
                  className="cursor-pointer hover:underline"
                >
                  Merchants
                </button>
              </>
            )}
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
          <span>Stellar Mainnet · CAP-33 &amp; CAP-15</span>
        </div>
      </footer>
    </div>
  );
}
