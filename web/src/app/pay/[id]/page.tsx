'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  ImageIcon,
  Loader2,
  Minus,
  Plus,
  Printer,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { QrCodeBox } from '@/components/qr-code-box';
import { CustomSelect } from '@/components/custom-select';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { buildSep7Uri, shortKey } from '@/lib/stellar';

interface ShopProduct {
  id: string;
  name: string;
  category?: string;
  priceUsdc: number;
  description: string;
  imageUrl?: string;
}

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
  products: ShopProduct[];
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

type CheckoutRail = 'bank' | 'usdc' | 'xlm-direct' | 'xlm-path';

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

function shopMonogram(name: string): string {
  const first = name.trim()[0];
  return first ? `${first.toLowerCase()}.` : 'n.';
}

function CheckoutInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { address, network, setConnectModalOpen, sendPayment } = useStellarWallet();

  const slug = String(params?.id || 'kola-provisions');
  const queryMerchant = searchParams.get('merchant');
  const queryAmount = searchParams.get('amount');
  const queryItem = searchParams.get('item');
  const queryDirectCheckout = searchParams.get('checkout') === '1';

  const [shop, setShop] = useState<ShopData | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('All products');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [customOrderAmount, setCustomOrderAmount] = useState<number | null>(null);
  const [customOrderLabel, setCustomOrderLabel] = useState<string | null>(null);
  const [view, setView] = useState<'shop' | 'checkout'>(queryDirectCheckout ? 'checkout' : 'shop');
  const [payRail, setPayRail] = useState<CheckoutRail>('bank');

  // Local Bank / Mobile Money state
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
    itemLabel: string;
    amountPaid: string;
    assetPaid: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  useEffect(() => {
    const lookupSlug = queryMerchant || (slug === 'checkout' ? 'kola-provisions' : slug);
    fetch(`/api/shops?slug=${encodeURIComponent(lookupSlug)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && d.shop) {
          const loaded = d.shop as ShopData;
          setShop(loaded);
          setActiveCategory('All products');

          // Initialize basket cleanly from URL item or seed up to 3 items so basket feels immediately alive
          const nextQty: Record<string, number> = {};
          if (queryItem) {
            const matched = loaded.products.find(
              (p) => p.name.toLowerCase() === queryItem.toLowerCase()
            );
            if (matched) {
              nextQty[matched.id] = 1;
              setCustomOrderAmount(null);
              setCustomOrderLabel(null);
            } else if (queryAmount && Number(queryAmount) > 0) {
              setCustomOrderAmount(Number(queryAmount));
              setCustomOrderLabel(queryItem);
              setView('checkout');
            }
          } else {
            loaded.products.slice(0, 3).forEach((p) => {
              nextQty[p.id] = 1;
            });
          }
          setQuantities(nextQty);
        }
      })
      .catch(() => {});
  }, [slug, queryMerchant, queryItem, queryAmount]);

  // Live Switch FX quote for selected African market
  useEffect(() => {
    let active = true;
    fetch(
      `/api/switch/quote?direction=onramp&country=${encodeURIComponent(country)}&asset=USDC&amount=16000`
    )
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

  // Live Mobile Money providers for non-Nigeria corridors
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

  const categories = useMemo(() => {
    if (!shop) return ['All products'];
    const set = new Set<string>();
    for (const p of shop.products) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    return ['All products', ...Array.from(set)];
  }, [shop]);

  const visibleProducts = useMemo(() => {
    if (!shop) return [];
    if (activeCategory === 'All products') return shop.products;
    return shop.products.filter((p) => (p.category || '').trim() === activeCategory);
  }, [shop, activeCategory]);

  const basketItems = useMemo(() => {
    if (!shop) return [];
    return shop.products
      .map((p) => ({ ...p, qty: quantities[p.id] || 0 }))
      .filter((p) => p.qty > 0);
  }, [shop, quantities]);

  const totalItems = basketItems.reduce((sum, item) => sum + item.qty, 0);
  const basketUsd = basketItems.reduce((sum, item) => sum + item.priceUsdc * item.qty, 0);

  const checkoutUsd = customOrderAmount ?? basketUsd;
  const amountStr = checkoutUsd > 0 ? checkoutUsd.toFixed(2) : '0.00';
  const orderSummaryLabel =
    customOrderLabel ||
    (basketItems.length === 1
      ? `${basketItems[0].qty > 1 ? `${basketItems[0].qty} × ` : ''}${basketItems[0].name}`
      : basketItems.length > 1
        ? `${shop?.name || 'Shop'} Basket (${totalItems} items)`
        : 'Standard Order');

  // Live Horizon DEX path quote when on checkout view
  useEffect(() => {
    if (view !== 'checkout' || checkoutUsd <= 0) return;
    fetch(`/api/stellar/path-quote?amount=${checkoutUsd.toFixed(2)}&network=${network}`)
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
  }, [view, checkoutUsd, network]);

  function updateQty(productId: string, delta: number) {
    setCustomOrderAmount(null);
    setCustomOrderLabel(null);
    setBankInstructions(null);
    setError(null);
    setQuantities((prev) => ({
      ...prev,
      [productId]: Math.max(0, Math.min(20, (prev[productId] || 0) + delta)),
    }));
  }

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
    if (!shop || checkoutUsd <= 0) return;
    const activeCountry = countries.find((c) => c.code === country) || DEFAULT_COUNTRY;
    const effectiveMin = liveMinFiat ?? activeCountry.minFiat;
    const fiatTotal = Math.max(effectiveMin, Math.ceil(checkoutUsd * liveRate));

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
          targetAsset: 'USDC',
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
    if (!shop || payRail === 'bank' || checkoutUsd <= 0) return;
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await sendPayment({
        destination: shop.payoutAddress,
        amount: amountStr,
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
          item: orderSummaryLabel,
          amountUsdc: Number(amountStr),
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
        itemLabel: orderSummaryLabel,
        amountPaid: amountStr,
        assetPaid: payRail === 'xlm-direct' ? 'XLM' : 'USDC',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout payment failed.');
    } finally {
      setBusy(false);
    }
  }

  if (!shop) {
    return (
      <div className="mx-auto max-w-6xl px-5 py-16 text-center text-sm" style={{ color: 'var(--color-muted)' }}>
        Loading verified storefront…
      </div>
    );
  }

  const activeCountry = countries.find((c) => c.code === country) || DEFAULT_COUNTRY;
  const effectiveMinFiat = liveMinFiat ?? activeCountry.minFiat;
  const localAmount =
    checkoutUsd > 0 ? Math.max(effectiveMinFiat, Math.ceil(checkoutUsd * liveRate)) : 0;

  const sep7Uri = buildSep7Uri({
    destination: shop.payoutAddress,
    amount: amountStr,
    assetCode: payRail === 'xlm-direct' ? 'XLM' : 'USDC',
    network,
    memo: shop.handle,
  });

  return (
    <div className="mx-auto max-w-6xl px-5 py-6 sm:px-8 sm:py-8">
      {receipt ? (
        <section className="coral-stock mx-auto max-w-2xl p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold" style={{ color: 'var(--color-ink)' }}>
                Payment settled
              </h1>
              <p className="mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
                {receipt.verifiedOnChain
                  ? 'Confirmed and verified live against Stellar Horizon.'
                  : 'Submitted to Stellar — inspect live on Stellar.Expert below.'}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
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

          <dl className="mt-5 divide-y border-y text-sm" style={{ borderColor: 'var(--color-rule)' }}>
            <div className="flex justify-between gap-4 py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Receipt</dt>
              <dd className="font-mono text-xs" style={{ color: 'var(--color-ink)' }}>
                {receipt.orderId}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Merchant</dt>
              <dd className="font-medium text-right" style={{ color: 'var(--color-ink)' }}>
                {shop.name} ({shop.federationAddress})
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Order</dt>
              <dd className="text-right" style={{ color: 'var(--color-ink)' }}>
                {receipt.itemLabel}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Total paid</dt>
              <dd className="fig font-semibold" style={{ color: 'var(--color-ink)' }}>
                {receipt.amountPaid} {receipt.assetPaid}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt style={{ color: 'var(--color-muted)' }}>Ledger transaction</dt>
              <dd>
                <a
                  href={receipt.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono inline-flex items-center gap-1 text-xs font-medium underline underline-offset-4"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {shortKey(receipt.txHash, 10, 8)}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setReceipt(null);
                setView('shop');
              }}
              className="coral-btn-card"
              style={{ minHeight: 38, padding: '0 16px', fontSize: '0.8125rem' }}
            >
              Back to storefront
            </button>
          </div>
        </section>
      ) : (
        /* Unified Editorial Storefront & Checkout Card */
        <div
          className="overflow-hidden rounded-3xl border shadow-[0_2px_16px_rgba(15,23,42,0.035)]"
          style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule)' }}
        >
          {/* Storefront Masthead */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4 sm:px-8"
            style={{ borderColor: 'var(--color-rule)' }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold tracking-tight"
                style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
              >
                {shopMonogram(shop.name)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p
                    className="truncate text-[15px] font-semibold leading-tight"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    {shop.name}
                  </p>
                  {shop.verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      <ShieldCheck className="h-3 w-3" />
                      <span>Verified</span>
                    </span>
                  ) : null}
                </div>
                <p className="truncate text-xs" style={{ color: 'var(--color-muted)' }}>
                  {shop.city} · <span className="font-mono">{shop.federationAddress}</span>
                </p>
              </div>
            </div>

            {view === 'checkout' ? (
              <button
                type="button"
                onClick={() => {
                  setView('shop');
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--color-paper)] cursor-pointer"
                style={{ borderColor: 'var(--color-rule)', color: 'var(--color-ink)' }}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to shop</span>
              </button>
            ) : (
              <span
                className="rounded-full border px-3 py-1 text-xs font-medium"
                style={{
                  borderColor: 'var(--color-rule)',
                  background: 'var(--color-paper)',
                  color: 'var(--color-muted)',
                }}
              >
                Powered by Nogah
              </span>
            )}
          </div>

          {view === 'shop' ? (
            /* STAGE 1: Uncluttered Editorial Product Catalog + Live Basket */
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left 8 Cols: Collection Grid */}
              <div className="p-6 sm:p-8 lg:col-span-8">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h1
                    className="font-display text-2xl font-bold tracking-tight"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    The collection.
                  </h1>
                  <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shop.products.length} item{shop.products.length === 1 ? '' : 's'} · Instant settlement
                  </span>
                </div>

                {categories.length > 2 ? (
                  <div
                    className="mt-4 flex flex-wrap items-center gap-2"
                    role="tablist"
                    aria-label="Product categories"
                  >
                    {categories.map((cat) => {
                      const active = activeCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActiveCategory(cat)}
                          className="rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
                          style={
                            active
                              ? { background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }
                              : {
                                  background: 'var(--color-cotton)',
                                  border: '1px solid var(--color-rule)',
                                  color: 'var(--color-muted)',
                                }
                          }
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3">
                  {visibleProducts.map((item) => {
                    const qty = quantities[item.id] || 0;
                    return (
                      <article key={item.id} className="group flex flex-col">
                        <div className="aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#ebe5dc]">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#8c857b]">
                              <ImageIcon className="h-6 w-6 opacity-60" />
                              <span className="text-[11px] font-medium">{item.category || shop.category}</span>
                            </div>
                          )}
                        </div>

                        <div className="mt-3">
                          <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                            {item.category || shop.category}
                          </p>
                          <h2
                            className="mt-0.5 text-sm font-semibold leading-snug"
                            style={{ color: 'var(--color-ink)' }}
                          >
                            {item.name}
                          </h2>
                        </div>

                        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                          <span
                            className="fig text-sm font-bold"
                            style={{ color: 'var(--color-ink)' }}
                          >
                            ${item.priceUsdc.toFixed(2)}
                          </span>

                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => updateQty(item.id, -1)}
                              disabled={qty === 0}
                              aria-label={`Remove one ${item.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-full border bg-white transition-colors hover:border-[var(--color-ink)] hover:text-[var(--color-ink)] disabled:opacity-35 cursor-pointer"
                              style={{ borderColor: 'var(--color-rule-2)', color: 'var(--color-muted)' }}
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span
                              className="fig w-4 text-center text-xs font-semibold"
                              style={{ color: 'var(--color-ink)' }}
                            >
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(item.id, 1)}
                              aria-label={`Add one ${item.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-full border bg-white transition-colors hover:border-[var(--color-ink)] hover:text-[var(--color-ink)] cursor-pointer"
                              style={{ borderColor: 'var(--color-rule-2)', color: 'var(--color-muted)' }}
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>

              {/* Right 4 Cols: Calm Basket Summary */}
              <aside
                className="flex flex-col justify-between border-t p-6 sm:p-8 lg:col-span-4 lg:border-l lg:border-t-0"
                style={{ background: '#fcfcfd', borderColor: 'var(--color-rule)' }}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-base font-bold" style={{ color: 'var(--color-ink)' }}>
                      Your basket
                    </h2>
                    <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                      {totalItems} item{totalItems === 1 ? '' : 's'}
                    </span>
                  </div>

                  {basketItems.length > 0 ? (
                    <ul className="mt-5 space-y-3 text-xs">
                      {basketItems.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-baseline justify-between gap-3"
                        >
                          <span style={{ color: 'var(--color-ink-2)' }}>
                            {item.qty} × {item.name}
                          </span>
                          <span
                            className="fig shrink-0 font-semibold"
                            style={{ color: 'var(--color-ink)' }}
                          >
                            ${(item.priceUsdc * item.qty).toFixed(2)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p
                      className="mt-6 rounded-xl border border-dashed px-4 py-6 text-center text-xs"
                      style={{ borderColor: 'var(--color-rule-2)', color: 'var(--color-muted)' }}
                    >
                      Tap <strong style={{ color: 'var(--color-ink)' }}>+</strong> on any product to add it to your basket.
                    </p>
                  )}
                </div>

                <div className="mt-8 border-t pt-5" style={{ borderColor: 'var(--color-rule)' }}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-medium" style={{ color: 'var(--color-muted)' }}>
                      Total
                    </span>
                    <span
                      className="fig text-2xl font-bold tracking-tight"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      ${amountStr}
                    </span>
                  </div>
                  {localAmount > 0 ? (
                    <p
                      className="fig mt-1 text-right text-xs"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      ≈ {activeCountry.symbol}
                      {localAmount.toLocaleString()} {activeCountry.currency} · {amountStr} USDC
                    </p>
                  ) : null}

                  <button
                    type="button"
                    disabled={checkoutUsd <= 0}
                    onClick={() => {
                      setError(null);
                      setBankInstructions(null);
                      setView('checkout');
                    }}
                    className="coral-btn-ink mt-5 w-full"
                    style={{ minHeight: 46, fontSize: '0.875rem' }}
                  >
                    <span>Checkout with Nogah</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <p
                    className="mt-3 text-center text-xs leading-relaxed"
                    style={{ color: 'var(--color-muted)' }}
                  >
                    Pay from any Nigerian bank, Mobile Money, or Stellar wallet.
                  </p>
                </div>
              </aside>
            </div>
          ) : (
            /* STAGE 2: Focused Uncluttered Payment Step */
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="space-y-5 p-6 sm:p-8 lg:col-span-7">
                {/* Compact Order Recap */}
                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5"
                  style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Order summary
                    </p>
                    <p
                      className="mt-0.5 truncate text-sm font-semibold"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {orderSummaryLabel}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="fig text-base font-bold" style={{ color: 'var(--color-ink)' }}>
                      ${amountStr}
                    </p>
                    <p className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                      {activeCountry.symbol}
                      {localAmount.toLocaleString()} {activeCountry.currency}
                    </p>
                  </div>
                </div>

                {/* Pay Method */}
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Pay with
                  </div>
                  <div className="coral-groove-full mt-2">
                    {(
                      [
                        { id: 'bank', label: 'Bank / MoMo (₦)' },
                        { id: 'usdc', label: 'USDC' },
                        { id: 'xlm-direct', label: 'XLM' },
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
                        style={{ minHeight: 34, padding: '0 8px', fontSize: '0.75rem' }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {payRail === 'bank' ? (
                  <div className="space-y-3.5">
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
                      ? `Live Horizon DEX: ~${pathQuote.sourceXlm} XLM → exact ${amountStr} USDC`
                      : pathQuote.note || 'Checking Horizon DEX liquidity…'}
                  </p>
                ) : null}

                {error ? (
                  <div
                    role="alert"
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
                    disabled={bankBusy || checkoutUsd <= 0}
                    onClick={() => void handleBankPay()}
                    className="coral-btn-ink w-full"
                    style={{ minHeight: 46 }}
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
                    disabled={busy || checkoutUsd <= 0 || (payRail === 'xlm-path' && !pathQuote?.available)}
                    onClick={() => void handleStellarPay()}
                    className="coral-btn-ink w-full"
                    style={{ minHeight: 46 }}
                  >
                    <Wallet className="h-4 w-4" />
                    <span>
                      {busy
                        ? 'Confirming on Stellar…'
                        : address
                          ? `Pay ${amountStr} ${payRail === 'xlm-direct' ? 'XLM' : 'USDC'}`
                          : 'Sign in to pay'}
                    </span>
                  </button>
                )}
              </div>

              {/* Right 5 Cols: Live Transfer Instructions or SEP-7 QR */}
              <aside
                className="border-t p-6 sm:p-8 lg:col-span-5 lg:border-l lg:border-t-0"
                style={{ background: '#fcfcfd', borderColor: 'var(--color-rule)' }}
              >
                {payRail === 'bank' ? (
                  bankInstructions ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                          {bankInstructions.accountNumber ? 'Transfer instructions' : 'Approve on your phone'}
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
                        className="space-y-3 rounded-2xl border bg-white p-4 text-xs"
                        style={{ borderColor: 'var(--color-rule)' }}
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
                              <span className="text-right font-semibold" style={{ color: 'var(--color-ink)' }}>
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
                          <span>Payment received and settled to {shop.name} on Stellar.</span>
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
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div>
                        <h2 className="font-display text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                          Pay from any bank app
                        </h2>
                        <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                          No wallet needed. Send {activeCountry.currency} from OPay, GTBank, Kuda,
                          Access, or Mobile Money and {shop.name} receives USDC directly on Stellar.
                        </p>
                      </div>

                      <dl
                        className="divide-y rounded-2xl border bg-white px-4 text-xs"
                        style={{ borderColor: 'var(--color-rule)' }}
                      >
                        <div className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                          <dt style={{ color: 'var(--color-muted)' }}>Items</dt>
                          <dd className="text-right font-medium" style={{ color: 'var(--color-ink)' }}>
                            {totalItems || 1}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                          <dt style={{ color: 'var(--color-muted)' }}>Total ({activeCountry.currency})</dt>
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
                    </div>
                  )
                ) : (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <h2 className="font-display text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                      Scan with any Stellar wallet
                    </h2>
                    <p className="mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
                      {orderSummaryLabel} · {amountStr} {payRail === 'xlm-direct' ? 'XLM' : 'USDC'}
                    </p>
                    <div className="mt-4">
                      <QrCodeBox value={sep7Uri} size={160} label={shop.federationAddress} />
                    </div>
                    <p className="mt-3 text-xs" style={{ color: 'var(--color-muted)' }}>
                      No customer signup required.
                    </p>
                  </div>
                )}
              </aside>
            </div>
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
        <div className="mx-auto max-w-6xl px-5 py-16 text-center text-sm" style={{ color: 'var(--color-muted)' }}>
          Loading storefront…
        </div>
      }
    >
      <CheckoutInner />
    </Suspense>
  );
}
