'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Printer,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { QrCodeBox } from '@/components/qr-code-box';
import { PaginationBar } from '@/components/pagination-bar';
import { CustomSelect } from '@/components/custom-select';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { buildSep7Uri, shortKey } from '@/lib/stellar';

interface ShopData {
  slug: string;
  handle: string;
  federationAddress: string;
  name: string;
  category: string;
  city: string;
  payoutAddress: string;
  verified: boolean;
  escrowMinutes: number;
  products: Array<{ id: string; name: string; priceUsdc: number; description: string }>;
}

interface CountryRail {
  code: string;
  name: string;
  currency: string;
  symbol: string;
  dialCode?: string;
  channelLabel?: string;
  minFiat: number;
  defaultFiat: number;
}

interface BankInstructions {
  reference: string;
  live: boolean;
  country: string;
  currency: string;
  channelLabel?: string;
  fiatAmount: number;
  estimatedCryptoAmount: number;
  targetAsset: 'USDC' | 'XLM';
  rate: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
  paymentUrl: string | null;
  notes?: string[];
  mobileNumber?: string | null;
  destinationStellar: string;
  intentDepositAddress: string | null;
}

type CheckoutRail = 'bank' | 'xlm-direct' | 'usdc' | 'xlm-path';

const DEFAULT_COUNTRY: CountryRail = {
  code: 'NG',
  name: 'Nigeria',
  currency: 'NGN',
  symbol: '₦',
  dialCode: '+234',
  channelLabel: 'Bank Transfer',
  minFiat: 1500,
  defaultFiat: 16000,
};

function CheckoutInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { address, network, setConnectModalOpen, sendPayment } = useStellarWallet();

  const slug = String(params?.id || 'kola-provisions');
  const queryMerchant = searchParams.get('merchant');
  const queryAmount = searchParams.get('amount');
  const queryItem = searchParams.get('item');

  const [shop, setShop] = useState<ShopData | null>(null);
  const [itemPage, setItemPage] = useState(1);
  const ITEM_PAGE_SIZE = 3;
  const [selectedItem, setSelectedItem] = useState(queryItem || 'Standard Order');
  const [amount, setAmount] = useState(queryAmount || '18.5');
  const [payRail, setPayRail] = useState<CheckoutRail>('bank');

  // Naira Bank / African Mobile Money state
  const [countries, setCountries] = useState<CountryRail[]>([DEFAULT_COUNTRY]);
  const [country, setCountry] = useState('NG');
  const [liveRate, setLiveRate] = useState<number>(1482.96);
  const [liveMinFiat, setLiveMinFiat] = useState<number | null>(null);
  const [momoProviders, setMomoProviders] = useState<Array<{ code: string; name: string }>>([]);
  const [momoNetwork, setMomoNetwork] = useState('');
  const [momoPhone, setMomoPhone] = useState('');
  const [bankBusy, setBankBusy] = useState(false);
  const [bankInstructions, setBankInstructions] = useState<BankInstructions | null>(null);
  const [bankMonitor, setBankMonitor] = useState<{
    state: 'idle' | 'monitoring' | 'completed';
    switchStatus?: string;
    intentStatus?: string;
  }>({ state: 'idle' });
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Stellar wallet / DEX state
  const [pathQuote, setPathQuote] = useState<{
    available: boolean;
    sourceXlm?: string;
    maxSourceXlmWithSlippage?: string;
    note?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    orderId: string;
    txHash: string;
    explorerUrl: string;
    verifiedOnChain: boolean;
    methodLabel?: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  useEffect(() => {
    const lookupSlug = queryMerchant || (slug === 'checkout' ? 'kola-provisions' : slug);
    fetch(`/api/shops?slug=${encodeURIComponent(lookupSlug)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && d.shop) {
          setShop(d.shop);
          if (!queryItem && d.shop.products?.[0]) setSelectedItem(d.shop.products[0].name);
          if (!queryAmount && d.shop.products?.[0]) setAmount(String(d.shop.products[0].priceUsdc));
        }
      })
      .catch(() => {});
  }, [slug, queryMerchant, queryItem, queryAmount]);

  // Live Switch FX quote for selected African country
  useEffect(() => {
    let active = true;
    fetch(`/api/switch/quote?direction=onramp&country=${encodeURIComponent(country)}&asset=XLM&amount=16000`)
      .then((r) => r.json())
      .then((d) => {
        if (!active || !d.ok) return;
        if (Array.isArray(d.countries) && d.countries.length > 0) setCountries(d.countries);
        if (d.quote?.rate && Number(d.quote.rate) > 0) {
          setLiveRate(Number(d.quote.rate));
        }
        if (d.quote?.minFiat && Number(d.quote.minFiat) > 0) {
          setLiveMinFiat(Number(d.quote.minFiat));
        } else {
          setLiveMinFiat(null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [country]);

  // Live Mobile Money networks for non-Nigeria countries
  useEffect(() => {
    if (country === 'NG') {
      setMomoProviders([]);
      setMomoNetwork('');
      return;
    }
    let active = true;
    fetch(`/api/switch/providers?country=${encodeURIComponent(country)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!active || !d.ok || !Array.isArray(d.providers)) return;
        setMomoProviders(d.providers);
        setMomoNetwork(d.providers[0]?.code || '');
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [country]);

  // Live Horizon DEX path quote
  useEffect(() => {
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return;
    fetch(`/api/stellar/path-quote?amount=${num}&network=${network}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setPathQuote({
            available: Boolean(d.available),
            sourceXlm: d.sourceXlm,
            maxSourceXlmWithSlippage: d.maxSourceXlmWithSlippage,
            note: d.note,
          });
        }
      })
      .catch(() => {});
  }, [amount, network]);

  function copyValue(key: string, val: string) {
    navigator.clipboard.writeText(val).catch(() => {});
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1600);
  }

  function startBankMonitor(inst: BankInstructions) {
    if (pollRef.current) clearInterval(pollRef.current);
    setBankMonitor({ state: 'monitoring', switchStatus: 'Checking payment…', intentStatus: 'Waiting' });

    const tick = async () => {
      try {
        const q = new URLSearchParams({
          reference: inst.reference,
          ...(inst.intentDepositAddress ? { intentAddress: inst.intentDepositAddress } : {}),
        });
        const res = await fetch(`/api/switch/status?${q.toString()}`, { cache: 'no-store' });
        const d = await res.json();
        if (!d.ok) return;
        const done =
          String(d.switchStatus || '').toUpperCase() === 'SUCCESS' ||
          String(d.intentStatus || '').toUpperCase() === 'SUCCESS';
        setBankMonitor({
          state: done ? 'completed' : 'monitoring',
          switchStatus: d.switchStatus || 'PENDING',
          intentStatus: d.intentStatus || 'PENDING',
        });
        if (done && pollRef.current) {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }
      } catch {
        // Keep polling quietly
      }
    };

    void tick();
    pollRef.current = setInterval(() => void tick(), 5000);
  }

  async function handleBankPay() {
    if (!shop) return;
    const usdNum = Math.max(1, Number(amount) || 1);
    const activeCountry = countries.find((c) => c.code === country) || DEFAULT_COUNTRY;
    const effectiveMin = liveMinFiat ?? activeCountry.minFiat;
    const fiatTotal = Math.max(effectiveMin, Math.ceil(usdNum * liveRate));

    if (country !== 'NG' && !momoPhone.trim()) {
      setError(`Enter your ${activeCountry.name} Mobile Money phone number to receive the payment prompt.`);
      return;
    }

    setBankBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/switch/onramp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: fiatTotal,
          country,
          stellarAddress: shop.payoutAddress,
          targetAsset: 'XLM',
          holderName: `${shop.name} Guest`,
          ...(country !== 'NG'
            ? { mobileNetwork: momoNetwork, mobileNumber: momoPhone.trim() }
            : {}),
        }),
      });
      const data = await res.json();
      if (!data.ok || !data.instructions) {
        setError(data.error || 'Could not generate bank transfer details.');
      } else {
        setBankInstructions(data.instructions as BankInstructions);
        setBankMonitor({ state: 'idle' });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bank payment initialization failed.');
    } finally {
      setBankBusy(false);
    }
  }

  async function handleStellarPay() {
    if (!shop || payRail === 'bank') return;
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await sendPayment({
        destination: shop.payoutAddress,
        amount,
        asset: payRail === 'xlm-direct' ? 'XLM' : 'USDC',
        memo: `${shop.handle}:pay`.slice(0, 28),
        usePathFromXlm: payRail === 'xlm-path',
        maxXlmSource: pathQuote?.maxSourceXlmWithSlippage,
        tryFeeBumpSponsor: true,
      });

      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopSlug: shop.slug,
          item: selectedItem,
          amountUsdc: Number(amount),
          assetPaid: payRail === 'usdc' ? 'USDC' : 'XLM',
          network: result.network,
          txHash: result.txHash,
          payer: address,
        }),
      });
      const orderJson = await orderRes.json();

      setReceipt({
        orderId: orderJson.order?.id || `ord-${Date.now().toString(36)}`,
        txHash: result.txHash,
        explorerUrl: result.explorerUrl,
        verifiedOnChain: Boolean(orderJson.order?.verifiedOnChain),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout payment failed.');
    } finally {
      setBusy(false);
    }
  }

  if (!shop) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16 text-center text-sm" style={{ color: 'var(--color-muted)' }}>
        Loading verified merchant checkout…
      </div>
    );
  }

  const activeCountry = countries.find((c) => c.code === country) || DEFAULT_COUNTRY;
  const effectiveMinFiat = liveMinFiat ?? activeCountry.minFiat;
  const usdAmount = Math.max(1, Number(amount) || 1);
  const localAmount = Math.max(effectiveMinFiat, Math.ceil(usdAmount * liveRate));

  const sep7Uri = buildSep7Uri({
    destination: shop.payoutAddress,
    amount,
    assetCode: payRail === 'xlm-direct' ? 'XLM' : 'USDC',
    network,
    memo: shop.handle,
  });

  return (
    <div className="mx-auto max-w-5xl px-5 py-5 sm:px-7">
      {receipt ? (
        <section className="coral-stock mx-auto max-w-2xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl" style={{ color: 'var(--color-print)' }}>
                On-chain receipt
              </h1>
              <p className="mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
                {receipt.verifiedOnChain
                  ? 'Confirmed and verified live against Stellar Horizon.'
                  : 'Submitted to Stellar ledger — inspect on Stellar.Expert below.'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="coral-stamp">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span>Settled</span>
              </span>
              <button
                type="button"
                onClick={() => window.print()}
                className="no-print coral-btn-card"
                style={{ minHeight: 34, padding: '0 14px', fontSize: '0.8125rem' }}
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
          </div>

          <dl className="mt-4 divide-y border-y text-sm" style={{ borderColor: 'var(--color-rule)' }}>
            <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Receipt</dt>
              <dd className="font-mono text-xs" style={{ color: 'var(--color-print)' }}>
                {receipt.orderId}
              </dd>
            </div>
            <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Merchant</dt>
              <dd className="font-medium" style={{ color: 'var(--color-print)' }}>
                {shop.name} ({shop.federationAddress})
              </dd>
            </div>
            <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Item</dt>
              <dd style={{ color: 'var(--color-print)' }}>{selectedItem}</dd>
            </div>
            <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Amount</dt>
              <dd className="fig font-semibold" style={{ color: 'var(--color-print)' }}>
                {amount} {payRail === 'xlm-direct' ? 'XLM' : 'USDC'}
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt style={{ color: 'var(--color-muted)' }}>Ledger transaction</dt>
              <dd>
                <a
                  href={receipt.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono inline-flex items-center gap-1 text-xs font-medium underline underline-offset-4"
                  style={{ color: 'var(--color-print)' }}
                >
                  {shortKey(receipt.txHash, 10, 8)}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </dd>
            </div>
          </dl>
        </section>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
          {/* Left 7 Cols: Storefront Items + Payment Rail Selector */}
          <section className="coral-stock p-5 sm:p-6 lg:col-span-7">
            <div
              className="flex items-start justify-between gap-3 border-b pb-3.5"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <div>
                <span className="coral-outline-tag">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Verified merchant
                </span>
                <h1 className="mt-2 font-display text-xl font-semibold" style={{ color: 'var(--color-ink)' }}>
                  {shop.name}
                </h1>
                <div className="font-mono mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                  {shop.federationAddress} → {shortKey(shop.payoutAddress, 7, 5)}
                </div>
              </div>
              <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                {shop.city}
              </span>
            </div>

            <div className="mt-4 space-y-4">
              {shop.products.length > 0 ? (
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Select item
                  </div>
                  <div className="mt-1.5 divide-y border-y" style={{ borderColor: 'var(--color-rule)' }}>
                    {shop.products
                      .slice((itemPage - 1) * ITEM_PAGE_SIZE, itemPage * ITEM_PAGE_SIZE)
                      .map((p) => {
                        const active = selectedItem === p.name;
                        const itemLocal = Math.max(
                          effectiveMinFiat,
                          Math.ceil(p.priceUsdc * liveRate)
                        );
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSelectedItem(p.name);
                              setAmount(String(p.priceUsdc));
                              setBankInstructions(null);
                              setError(null);
                            }}
                            className="flex w-full items-center justify-between py-2.5 text-left text-sm cursor-pointer"
                            style={{ borderColor: 'var(--color-rule)' }}
                          >
                            <span
                              className={active ? 'font-semibold' : 'font-normal'}
                              style={{ color: active ? 'var(--color-ink)' : 'var(--color-muted)' }}
                            >
                              {p.name}
                            </span>
                            <span className="fig text-right">
                              <span
                                className="text-xs font-semibold"
                                style={{ color: active ? 'var(--color-ink)' : 'var(--color-ink-2)' }}
                              >
                                ${p.priceUsdc.toFixed(2)}
                              </span>
                              {payRail === 'bank' ? (
                                <span
                                  className="ml-2 text-[11px]"
                                  style={{ color: 'var(--color-muted)' }}
                                >
                                  {activeCountry.symbol}
                                  {itemLocal.toLocaleString()}
                                </span>
                              ) : null}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                  <PaginationBar
                    page={itemPage}
                    pageSize={ITEM_PAGE_SIZE}
                    totalItems={shop.products.length}
                    onPageChange={setItemPage}
                    compact
                    label="items"
                  />
                </div>
              ) : null}

              <div>
                <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                  Pay with
                </div>
                <div className="coral-groove-full mt-1.5">
                  {(
                    [
                      { id: 'bank', label: 'Bank / MoMo (₦)' },
                      { id: 'xlm-direct', label: 'XLM' },
                      { id: 'usdc', label: 'USDC' },
                      { id: 'xlm-path', label: 'XLM → USDC' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-active={payRail === opt.id}
                      onClick={() => {
                        setPayRail(opt.id);
                        setError(null);
                      }}
                      className="coral-groove-item"
                      style={{ minHeight: 32, padding: '0 8px', fontSize: '0.75rem' }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {payRail === 'bank' ? (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="pay-country"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      Country &amp; rail
                    </label>
                    <div className="mt-1.5">
                      <CustomSelect
                        id="pay-country"
                        ariaLabel="Country and payment rail"
                        value={country}
                        searchable
                        minHeight={48}
                        onChange={(nextCode) => {
                          setCountry(nextCode);
                          setBankInstructions(null);
                          setError(null);
                        }}
                        options={countries.map((c) => ({
                          value: c.code,
                          badge: c.code,
                          label: c.name,
                          sublabel: c.channelLabel || 'Local rail',
                          rightTag: c.currency,
                        }))}
                      />
                    </div>
                  </div>

                  {country !== 'NG' ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                          Mobile Money network
                        </label>
                        <div className="mt-1">
                          <CustomSelect
                            ariaLabel="Mobile Money network"
                            value={momoNetwork}
                            placeholder="Loading networks…"
                            onChange={(v) => {
                              setMomoNetwork(v);
                              setBankInstructions(null);
                            }}
                            options={momoProviders.map((p) => ({ value: p.code, label: p.name }))}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                          Phone number
                        </label>
                        <input
                          type="tel"
                          value={momoPhone}
                          onChange={(e) => {
                            setMomoPhone(e.target.value);
                            setBankInstructions(null);
                          }}
                          placeholder={`${activeCountry.dialCode || '+233'}712345678`}
                          className="coral-input fig mt-1 text-sm"
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {payRail === 'xlm-path' && pathQuote ? (
                <p className="fig text-xs" style={{ color: 'var(--color-ink-2)' }}>
                  {pathQuote.available && pathQuote.sourceXlm
                    ? `Live Horizon DEX: ~${pathQuote.sourceXlm} XLM → exact ${amount} USDC`
                    : pathQuote.note || 'Checking Horizon DEX liquidity…'}
                </p>
              ) : null}

              {error ? (
                <div
                  className="rounded-xl border px-3.5 py-2.5 text-xs"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-paid)',
                    color: 'var(--color-paid)',
                  }}
                >
                  {error}
                </div>
              ) : null}

              {payRail === 'bank' ? (
                <button
                  type="button"
                  disabled={bankBusy}
                  onClick={() => void handleBankPay()}
                  className="coral-btn-ink w-full"
                >
                  {bankBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Generating payment details…</span>
                    </>
                  ) : (
                    <>
                      <Building2 className="h-4 w-4" />
                      <span>
                        Pay {activeCountry.symbol}
                        {localAmount.toLocaleString()} via{' '}
                        {country === 'NG' ? 'Bank Transfer' : `${activeCountry.name} MoMo`}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy || (payRail === 'xlm-path' && !pathQuote?.available)}
                  onClick={() => void handleStellarPay()}
                  className="coral-btn-ink w-full"
                >
                  <Wallet className="h-4 w-4" />
                  <span>
                    {busy
                      ? 'Confirming on Stellar…'
                      : address
                        ? `Pay ${amount} ${payRail === 'xlm-direct' ? 'XLM' : 'USDC'} on ${network}`
                        : 'Sign in to pay'}
                  </span>
                </button>
              )}
            </div>
          </section>

          {/* Right 5 Cols: Bank Transfer Account Card (when Bank/MoMo) OR Stellar SEP-7 QR */}
          {payRail === 'bank' ? (
            <aside className="coral-stock p-5 sm:p-6 lg:col-span-5 space-y-4">
              {bankInstructions ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                      {bankInstructions.accountNumber ? 'Bank transfer details' : 'Approve on your phone'}
                    </h2>
                    {bankMonitor.state === 'completed' ? (
                      <span className="coral-stamp">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        <span>Paid</span>
                      </span>
                    ) : (
                      <span className="coral-outline-tag">
                        Ref {bankInstructions.reference.slice(0, 8)}
                      </span>
                    )}
                  </div>

                  <div
                    className="rounded-xl border p-4 space-y-3 text-xs"
                    style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span style={{ color: 'var(--color-muted)' }}>Exact amount</span>
                      <span className="fig text-lg font-bold" style={{ color: 'var(--color-ink)' }}>
                        {activeCountry.symbol}
                        {bankInstructions.fiatAmount.toLocaleString()}
                      </span>
                    </div>

                    {bankInstructions.accountNumber ? (
                      <div
                        className="space-y-2.5 border-t pt-3"
                        style={{ borderColor: 'var(--color-rule)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span style={{ color: 'var(--color-muted)' }}>Bank</span>
                          <span className="font-semibold text-right" style={{ color: 'var(--color-ink)' }}>
                            {bankInstructions.bankName}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span style={{ color: 'var(--color-muted)' }}>Account number</span>
                          <button
                            type="button"
                            onClick={() => copyValue('acct', bankInstructions.accountNumber)}
                            className="font-mono inline-flex items-center gap-1.5 font-semibold cursor-pointer"
                            style={{ color: 'var(--color-ink)' }}
                          >
                            <span>{bankInstructions.accountNumber}</span>
                            {copiedField === 'acct' ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" style={{ color: 'var(--color-muted)' }} />
                            )}
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span style={{ color: 'var(--color-muted)' }}>Account name</span>
                          <span className="text-right" style={{ color: 'var(--color-ink)' }}>
                            {bankInstructions.accountName}
                          </span>
                        </div>
                      </div>
                    ) : bankInstructions.notes && bankInstructions.notes.length > 0 ? (
                      <ul
                        className="space-y-1 border-t pt-3"
                        style={{ borderColor: 'var(--color-rule)', color: 'var(--color-ink-2)' }}
                      >
                        {bankInstructions.notes.map((n) => (
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>

                  {bankInstructions.paymentUrl ? (
                    <a
                      href={bankInstructions.paymentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="coral-btn-card w-full"
                      style={{ minHeight: 38, fontSize: '0.8125rem' }}
                    >
                      <span>Open payment link</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : null}

                  {bankMonitor.state === 'completed' ? (
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>Payment received and settled to {shop.name} on Stellar!</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={bankMonitor.state === 'monitoring'}
                      onClick={() => startBankMonitor(bankInstructions)}
                      className="coral-btn-card w-full"
                      style={{ minHeight: 38, fontSize: '0.8125rem' }}
                    >
                      {bankMonitor.state === 'monitoring' ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Checking transfer ({bankMonitor.switchStatus || 'Pending'})…</span>
                        </>
                      ) : (
                        "I've sent the payment — check status"
                      )}
                    </button>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                      Pay from any bank app
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                      No crypto wallet needed. Send {activeCountry.currency} from OPay, GTBank,
                      Kuda, Access, or Mobile Money and {shop.name} settles instantly on Stellar.
                    </p>
                  </div>

                  <dl
                    className="divide-y rounded-xl border px-4 text-xs"
                    style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                  >
                    <div className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                      <dt style={{ color: 'var(--color-muted)' }}>Item</dt>
                      <dd className="font-medium text-right" style={{ color: 'var(--color-ink)' }}>
                        {selectedItem}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                      <dt style={{ color: 'var(--color-muted)' }}>Total in {activeCountry.currency}</dt>
                      <dd className="fig text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                        {activeCountry.symbol}
                        {localAmount.toLocaleString()}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <dt style={{ color: 'var(--color-muted)' }}>Live rate</dt>
                      <dd className="fig" style={{ color: 'var(--color-ink-2)' }}>
                        1 USD = {liveRate.toLocaleString()} {activeCountry.currency}
                      </dd>
                    </div>
                  </dl>

                  <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                    Click <strong style={{ color: 'var(--color-ink)' }}>Pay via Bank Transfer</strong> on
                    the left to get a dedicated one-time Nigerian account number.
                  </p>
                </div>
              )}
            </aside>
          ) : (
            <aside className="coral-stock flex flex-col items-center justify-center p-5 text-center lg:col-span-5">
              <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
                Scan with any Stellar wallet
              </h2>
              <p className="mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
                SEP-7 request for {selectedItem} ({amount}{' '}
                {payRail === 'xlm-direct' ? 'XLM' : 'USDC'}).
              </p>
              <div className="mt-4">
                <QrCodeBox value={sep7Uri} size={156} label={shop.federationAddress} />
              </div>
              <p className="mt-3 text-xs" style={{ color: 'var(--color-muted)' }}>
                No customer signup required.
              </p>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

export default function PayCheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl px-5 py-16 text-center text-sm" style={{ color: 'var(--color-muted)' }}>
          Loading checkout…
        </div>
      }
    >
      <CheckoutInner />
    </Suspense>
  );
}
