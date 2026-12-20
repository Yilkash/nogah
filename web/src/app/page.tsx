'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  Store,
  Wallet,
} from 'lucide-react';
import { STELLAR_NETWORKS, explorerContractUrl, shortKey } from '@/lib/stellar';

interface QuotePreview {
  live: boolean;
  asset: string;
  country: string;
  currency: string;
  channel: string;
  rate: number;
  sourceAmount: number;
  destinationAmount: number;
  destinationCurrency: string;
  settlement: string;
}

interface PayeeLookup {
  stellar_address: string;
  account_id: string;
  display_name: string;
  category: string;
  verified: boolean;
}

const COUNTRIES = [
  { code: 'NG', label: 'Nigeria (NGN · Bank Transfer)', defaultAmt: '16000' },
  { code: 'KE', label: 'Kenya (KES · M-Pesa)', defaultAmt: '2600' },
  { code: 'GH', label: 'Ghana (GHS · MTN MoMo)', defaultAmt: '300' },
  { code: 'CI', label: "Côte d'Ivoire (XOF · Wave / Orange)", defaultAmt: '6500' },
  { code: 'SN', label: 'Senegal (XOF · Wave / Orange)', defaultAmt: '12500' },
];

export default function HomePage() {
  const [previewTab, setPreviewTab] = useState<'fiat' | 'payee'>('fiat');
  const [country, setCountry] = useState('NG');
  const [amount, setAmount] = useState('16000');
  const [quote, setQuote] = useState<QuotePreview | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);

  const [handleInput, setHandleInput] = useState('kola_shop');
  const [payee, setPayee] = useState<PayeeLookup | null>(null);
  const [payeeError, setPayeeError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return;
    setLoadingQuote(true);
    fetch(`/api/switch/quote?direction=onramp&country=${country}&amount=${num}`)
      .then((r) => r.json())
      .then((d) => {
        if (active && d.ok && d.quote) setQuote(d.quote);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingQuote(false);
      });
    return () => {
      active = false;
    };
  }, [country, amount]);

  useEffect(() => {
    let active = true;
    const q = handleInput.trim();
    if (!q) return;
    setPayeeError(null);
    fetch(`/api/federation?q=${encodeURIComponent(q)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!active) return;
        if (r.ok && d.account_id) {
          setPayee(d);
        } else {
          setPayee(null);
          setPayeeError(d.detail || 'Handle not registered.');
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [handleInput]);

  return (
    <div>
      {/* Editorial Asymmetric Hero */}
      <section className="border-b border-[#e6e4de] bg-[#fbfbfa] py-[64px] lg:py-[96px]">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#b8ded3] bg-[#e8f5f1] px-3 py-1 text-xs font-medium text-[#0a5c4a]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0a5c4a]" />
              Native Stellar Mainnet USDC · Protocol 30 Soroban Contracts
            </p>

            <h1 className="mt-5 font-display text-4xl font-semibold leading-[1.08] tracking-tight text-[#111315] sm:text-5xl">
              Bank transfers to Stellar USDC. Guardrailed by Soroban.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#4a5159] sm:text-lg">
              StelPay connects African bank accounts and mobile money directly to native Circle USDC
              on Stellar — with zero bridges, SEP-2 Confirmation of Payee, 60-minute escrow, and
              on-chain AI spending limits enforced in Rust.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/app"
                className="inline-flex items-center gap-2 rounded-xl bg-[#0a5c4a] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#084839]"
              >
                <Wallet className="h-4 w-4" />
                Open StelPay Wallet
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/ai"
                className="inline-flex items-center gap-2 rounded-xl border border-[#d4d1c8] bg-white px-5 py-3 text-sm font-semibold text-[#111315] transition-colors hover:border-[#0a5c4a] hover:text-[#0a5c4a]"
              >
                <ShieldCheck className="h-4 w-4" />
                Try Live Soroban Attack Lab
              </Link>
            </div>

            <dl className="mt-10 grid grid-cols-3 gap-6 border-t border-[#e6e4de] pt-7">
              <div>
                <dt className="text-xs font-medium text-[#5b626b]">African Rails</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-[#111315] tabular-nums">
                  10 countries
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-[#5b626b]">Bridge Hops</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-[#0a5c4a] tabular-nums">
                  Zero
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-[#5b626b]">Ledger Finality</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-[#111315] tabular-nums">
                  ~5 sec
                </dd>
              </div>
            </dl>
          </div>

          {/* Live Interactive Widget — Zero login required */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-[#e6e4de] bg-white p-6 shadow-[0_1px_3px_rgba(17,19,21,0.04)]">
              <div className="flex items-center justify-between gap-2 border-b border-[#e6e4de] pb-4">
                <div className="flex gap-1 rounded-lg bg-[#f4f3ee] p-1 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('fiat')}
                    className={`rounded-md px-3 py-1.5 transition-colors ${
                      previewTab === 'fiat'
                        ? 'bg-white text-[#111315] shadow-xs'
                        : 'text-[#4a5159] hover:text-[#111315]'
                    }`}
                  >
                    Fiat → Stellar USDC
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('payee')}
                    className={`rounded-md px-3 py-1.5 transition-colors ${
                      previewTab === 'payee'
                        ? 'bg-white text-[#111315] shadow-xs'
                        : 'text-[#4a5159] hover:text-[#111315]'
                    }`}
                  >
                    Confirmation of Payee
                  </button>
                </div>
              </div>

              {previewTab === 'fiat' ? (
                <div className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="hero-country" className="block text-xs font-medium text-[#4a5159]">
                      Corridor
                    </label>
                    <select
                      id="hero-country"
                      value={country}
                      onChange={(e) => {
                        const next = COUNTRIES.find((c) => c.code === e.target.value);
                        setCountry(e.target.value);
                        if (next) setAmount(next.defaultAmt);
                      }}
                      className="mt-1.5 w-full rounded-xl border border-[#d4d1c8] bg-white px-3.5 py-2.5 text-sm text-[#111315] focus:border-[#0a5c4a] focus:outline-none"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="hero-amount" className="block text-xs font-medium text-[#4a5159]">
                      Local Deposit Amount
                    </label>
                    <input
                      id="hero-amount"
                      type="number"
                      min="1"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#d4d1c8] bg-white px-3.5 py-2.5 font-mono text-base font-medium text-[#111315] tabular-nums focus:border-[#0a5c4a] focus:outline-none"
                    />
                  </div>

                  <div className="border-t border-[#e6e4de] pt-4">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-medium text-[#5b626b]">
                        Direct Mainnet Settlement
                      </span>
                      <span className="font-mono text-xs text-[#0a5c4a]">stellar:usdc</span>
                    </div>
                    <div className="mt-2 font-display text-3xl font-semibold text-[#111315] tabular-nums">
                      {loadingQuote
                        ? 'Calculating…'
                        : quote
                          ? `${quote.destinationAmount.toFixed(2)} ${quote.destinationCurrency}`
                          : '—'}
                    </div>
                    {quote ? (
                      <p className="mt-1 text-xs text-[#5b626b] tabular-nums">
                        1 USDC ≈ {quote.rate.toLocaleString()} {quote.currency} · {quote.channel} →
                        Circle USDC
                      </p>
                    ) : null}
                  </div>

                  <Link
                    href="/app"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111315] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0a5c4a]"
                  >
                    Fund Your Stellar Wallet
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="hero-handle" className="block text-xs font-medium text-[#4a5159]">
                      Verify a Stellar Federation Handle (SEP-2)
                    </label>
                    <div className="mt-1.5 flex items-center rounded-xl border border-[#d4d1c8] bg-white px-3 focus-within:border-[#0a5c4a]">
                      <input
                        id="hero-handle"
                        type="text"
                        value={handleInput}
                        onChange={(e) => setHandleInput(e.target.value)}
                        className="w-full py-2.5 font-mono text-sm text-[#111315] focus:outline-none"
                        placeholder="kola_shop"
                      />
                      <span className="font-mono text-xs text-[#5b626b]">*stelpay.xyz</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {['kola_shop', 'mama_put', 'jos_tech', 'shady_fx'].map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setHandleInput(h)}
                          className="rounded-md border border-[#e6e4de] bg-[#fbfbfa] px-2.5 py-1 font-mono text-xs text-[#4a5159] hover:border-[#0a5c4a] hover:text-[#0a5c4a]"
                        >
                          @{h}
                        </button>
                      ))}
                    </div>
                  </div>

                  {payee ? (
                    <div
                      className={`rounded-xl border p-4 ${
                        payee.verified
                          ? 'border-[#b8ded3] bg-[#e8f5f1]/60'
                          : 'border-[#fde68a] bg-[#fef3c7]/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-[#111315]">
                            {payee.display_name}
                          </div>
                          <div className="font-mono text-xs text-[#4a5159]">
                            {payee.stellar_address}
                          </div>
                        </div>
                        {payee.verified ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#0a5c4a] px-2.5 py-0.5 text-xs font-medium text-white">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#9a4d09] px-2.5 py-0.5 text-xs font-medium text-white">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Unverified
                          </span>
                        )}
                      </div>
                      <div className="mt-3 border-t border-black/5 pt-2.5 font-mono text-xs text-[#4a5159]">
                        Destination: {shortKey(payee.account_id, 10, 8)}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#e6e4de] bg-[#fbfbfa] p-4 text-xs text-[#5b626b]">
                      {payeeError || 'Enter a handle to verify recipient details before sending.'}
                    </div>
                  )}

                  <Link
                    href="/ai"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111315] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0a5c4a]"
                  >
                    Test Guardrailed AI Pay
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Band — Clean editorial 3-column layout, zero nested cards */}
      <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl font-semibold text-[#111315]">
            Built for how people actually pay — secured by Stellar primitives.
          </h2>
          <p className="mt-3 text-base text-[#4a5159]">
            Every feature uses native Stellar protocol rails rather than bolting EVM habits onto
            another chain.
          </p>
        </div>

        <div className="mt-12 grid gap-10 md:grid-cols-3">
          <div className="border-t border-[#d4d1c8] pt-6">
            <h3 className="font-display text-xl font-semibold text-[#111315]">
              Direct African Bank &amp; MoMo Rails
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4a5159]">
              Fund any Stellar address from bank transfers or mobile money across 10 African
              countries via Switch&apos;s native <code className="text-[#111315]">stellar:usdc</code>{' '}
              rail — settling directly into Circle USDC with zero bridge contracts, plus cash-out to
              360+ Nigerian banks.
            </p>
            <Link
              href="/app"
              className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[#0a5c4a] hover:underline"
            >
              Open Deposit &amp; Withdraw <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="border-t border-[#d4d1c8] pt-6">
            <h3 className="font-display text-xl font-semibold text-[#111315]">
              Soroban AI Spending Cards
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4a5159]">
              The AI parses natural-language instructions; it never holds unrestricted keys.
              <code className="text-[#111315]"> SpendPolicyVault</code> enforces per-tx limits,
              rolling 24-hour caps, and cross-contract{' '}
              <code className="text-[#111315]">PayeeRegistry</code> verification directly on-chain.
            </p>
            <Link
              href="/ai"
              className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[#0a5c4a] hover:underline"
            >
              Run Live Attack Simulations <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="border-t border-[#d4d1c8] pt-6">
            <h3 className="font-display text-xl font-semibold text-[#111315]">
              2-Line Checkout, QR Tills &amp; Escrow
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4a5159]">
              Merchants launch shops in seconds with printable SEP-7 QR Tills, guest checkout
              supporting live Horizon DEX <strong className="font-medium text-[#111315]">XLM → USDC</strong>{' '}
              path payments, 60-minute buyer-protected Soroban escrow, and atomic split-pay.
            </p>
            <Link
              href="/shops"
              className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[#0a5c4a] hover:underline"
            >
              Launch Merchant Studio <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Native Stellar Architecture Table */}
      <section className="border-y border-[#e6e4de] bg-white py-[64px]">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#111315]">
                Native Stellar Architecture
              </h2>
              <p className="mt-1.5 text-sm text-[#4a5159]">
                Transparent separation between live Mainnet settlement rails and verified Testnet
                Soroban smart contracts.
              </p>
            </div>
            <Link
              href="/proof"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0a5c4a] hover:underline"
            >
              Inspect On-Chain Proof Ledger
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 overflow-x-auto rounded-xl border border-[#e6e4de] bg-white p-2">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#e6e4de] bg-[#fbfbfa] text-xs font-semibold uppercase tracking-wide text-[#5b626b]">
                <tr>
                  <th className="px-4 py-3">Layer</th>
                  <th className="px-4 py-3">Stellar Primitive</th>
                  <th className="px-4 py-3">Live Endpoint / Contract</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6e4de] bg-white">
                <tr>
                  <td className="px-4 py-3.5 font-medium text-[#111315]">Settlement Asset</td>
                  <td className="px-4 py-3.5 text-[#4a5159]">Circle Mainnet USDC (SAC)</td>
                  <td className="px-4 py-3.5 font-mono text-xs text-[#4a5159]">
                    {shortKey(STELLAR_NETWORKS.mainnet.usdcSacId, 10, 8)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3.5 font-medium text-[#111315]">Payee Identity</td>
                  <td className="px-4 py-3.5 text-[#4a5159]">
                    SEP-2 Federation + Soroban PayeeRegistry
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs">
                    <a
                      href={explorerContractUrl(STELLAR_NETWORKS.testnet.registryContractId, 'testnet')}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#0a5c4a] hover:underline"
                    >
                      {shortKey(STELLAR_NETWORKS.testnet.registryContractId, 10, 8)} (Testnet ↗)
                    </a>
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3.5 font-medium text-[#111315]">AI Vault &amp; Escrow</td>
                  <td className="px-4 py-3.5 text-[#4a5159]">
                    Soroban SpendPolicyVault (11 Rust tests passing)
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs">
                    <a
                      href={explorerContractUrl(STELLAR_NETWORKS.testnet.vaultContractId, 'testnet')}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#0a5c4a] hover:underline"
                    >
                      {shortKey(STELLAR_NETWORKS.testnet.vaultContractId, 10, 8)} (Testnet ↗)
                    </a>
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3.5 font-medium text-[#111315]">Auto-FX &amp; Gas</td>
                  <td className="px-4 py-3.5 text-[#4a5159]">
                    Horizon DEX Path Payments (XLM → USDC) + Fee-Bump Sponsorship
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-[#4a5159]">
                    /api/stellar/path-quote · /api/stellar/sponsor
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Merchant Guest Checkout Callout */}
      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
        <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-[#e6e4de] bg-white p-8 md:flex-row md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#0a5c4a]">
              <Store className="h-4 w-4" />
              Try Guest Checkout Now
            </div>
            <h2 className="mt-2 font-display text-2xl font-semibold text-[#111315]">
              Preview Kola Provisions Lagos hosted checkout — no login required.
            </h2>
            <p className="mt-1.5 text-sm text-[#4a5159]">
              Inspect verified Confirmation of Payee, live XLM → USDC Horizon DEX quoting, and a
              scannable SEP-7 Stellar QR code.
            </p>
          </div>
          <Link
            href="/pay/kola-provisions"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#0a5c4a] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#084839]"
          >
            Open Live Checkout
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
