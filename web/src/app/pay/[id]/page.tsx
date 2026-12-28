'use client';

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
  QrCode,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { QrCodeBox } from '@/components/qr-code-box';
import { CustomSelect } from '@/components/custom-select';
import { MultichainDepositView } from '@/components/multichain-deposit-view';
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

type PaymentMode = 'bank' | 'wallet' | 'anychain';
type WalletAsset = 'USDC' | 'XLM';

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

  // Clean Checkout Modal state
  const [checkoutOpen, setCheckoutOpen] = useState<boolean>(queryDirectCheckout);
  const [payMode, setPayMode] = useState<PaymentMode>('bank');
  const [walletAsset, setWalletAsset] = useState<WalletAsset>('USDC');
  const [showWalletQr, setShowWalletQr] = useState(false);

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

  // Stellar wallet state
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
    if (!checkoutOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCheckoutOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [checkoutOpen]);

  useEffect(() => {
    const lookupSlug = queryMerchant || (slug === 'checkout' ? 'kola-provisions' : slug);
    fetch(`/api/shops?slug=${encodeURIComponent(lookupSlug)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && d.shop) {
          const loaded = d.shop as ShopData;
          setShop(loaded);
          setActiveCategory('All products');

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
              setCheckoutOpen(true);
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
      setError(`Enter your ${activeCountry.name} Mobile Money phone number to receive the prompt.`);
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
    if (!shop || checkoutUsd <= 0) return;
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
        asset: walletAsset,
        memo: `${shop.handle}:pay`.slice(0, 28),
        tryFeeBumpSponsor: true,
      });

      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopSlug: shop.slug,
          item: orderSummaryLabel,
          amountUsdc: Number(amountStr),
          assetPaid: walletAsset,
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
        assetPaid: walletAsset,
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
    assetCode: walletAsset,
    network,
    memo: shop.handle,
  });

  return (
    <div className="mx-auto max-w-6xl px-5 py-6 sm:px-8 sm:py-8">
      {/* Unified Editorial Storefront Card */}
      <div
        className="overflow-hidden rounded-3xl border shadow-[0_2px_16px_rgba(15,23,42,0.035)]"
        style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule)' }}
      >
        {/* Storefront Masthead */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4 sm:px-8"
          style={{ borderColor: 'var(--color-rule)' }}
        >
          <div className="flex min-w-0 items-center gap-3">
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
        </div>

        {/* Storefront Catalog + Live Basket */}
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
                  setReceipt(null);
                  setShowWalletQr(false);
                  setCheckoutOpen(true);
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
      </div>

      {/* CLEAN FOCUSED CHECKOUT MODAL — Comfortable fit, zero inner-box clutter */}
      {checkoutOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="nogah-checkout-modal-title"
          onClick={() => setCheckoutOpen(false)}
          className="fixed inset-0 z-[400] flex items-center justify-center p-4"
          style={{
            background: 'color-mix(in oklab, var(--color-ink) 42%, transparent)',
            backdropFilter: 'blur(5px)',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[450px] overflow-hidden rounded-3xl border bg-white shadow-2xl"
            style={{ borderColor: 'var(--color-rule)' }}
          >
            {/* Modal Header */}
            <div
              className="flex items-center justify-between border-b px-6 py-4"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <div className="flex items-center gap-2">
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-[11px] font-bold"
                  style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
                >
                  ✦
                </span>
                <span
                  id="nogah-checkout-modal-title"
                  className="text-sm font-semibold"
                  style={{ color: 'var(--color-ink)' }}
                >
                  Nogah Checkout
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                aria-label="Close checkout"
                className="no-print inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--color-paper-2)] cursor-pointer"
                style={{ color: 'var(--color-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {receipt ? (
              /* RECEIPT VIEW */
              <div className="p-6 space-y-5">
                <div className="text-center">
                  <div className="flex justify-center">
                    <span className="coral-stamp text-xs">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span>Settled</span>
                    </span>
                  </div>
                  <p className="fig mt-3 font-display text-3xl font-bold" style={{ color: 'var(--color-ink)' }}>
                    {receipt.amountPaid} {receipt.assetPaid}
                  </p>
                  <p className="mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
                    Paid to {shop.name} · {receipt.verifiedOnChain ? 'Verified on Stellar' : 'Submitted on Stellar'}
                  </p>
                </div>

                <dl
                  className="divide-y rounded-2xl border px-4 text-xs"
                  style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                >
                  <div className="flex justify-between gap-3 py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                    <dt style={{ color: 'var(--color-muted)' }}>Receipt</dt>
                    <dd className="font-mono" style={{ color: 'var(--color-ink)' }}>
                      {receipt.orderId}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                    <dt style={{ color: 'var(--color-muted)' }}>Order</dt>
                    <dd className="text-right font-medium" style={{ color: 'var(--color-ink)' }}>
                      {receipt.itemLabel}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2.5">
                    <dt style={{ color: 'var(--color-muted)' }}>Transaction</dt>
                    <dd>
                      <a
                        href={receipt.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono inline-flex items-center gap-1 font-medium underline underline-offset-4"
                        style={{ color: 'var(--color-ink)' }}
                      >
                        {shortKey(receipt.txHash, 7, 6)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </dd>
                  </div>
                </dl>

                <div className="no-print flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="coral-btn-card flex-1"
                    style={{ minHeight: 40, fontSize: '0.8125rem' }}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print receipt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckoutOpen(false)}
                    className="coral-btn-ink flex-1"
                    style={{ minHeight: 40, fontSize: '0.8125rem' }}
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : bankInstructions ? (
              /* DEDICATED BANK / MOMO TRANSFER STEP */
              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBankInstructions(null);
                      setBankMonitor({ state: 'idle' });
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium hover:underline cursor-pointer"
                    style={{ color: 'var(--color-muted)' }}
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Change method</span>
                  </button>
                  {bankMonitor.state === 'completed' ? (
                    <span className="coral-stamp text-[11px]">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span>Paid</span>
                    </span>
                  ) : (
                    <span className="coral-outline-tag text-[11px]">
                      Ref {bankInstructions.reference.slice(0, 8)}
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
                    {bankInstructions.accountNumber ? 'Transfer to complete order' : 'Approve on your phone'}
                  </h2>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    Send the exact amount below from any bank app. Settled directly to {shop.name}.
                  </p>
                </div>

                <div
                  className="space-y-3 rounded-2xl border p-4 text-xs"
                  style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span style={{ color: 'var(--color-muted)' }}>Exact amount</span>
                    <button
                      type="button"
                      onClick={() => copyValue('amt', String(bankInstructions.fiatAmount))}
                      className="fig inline-flex items-center gap-1.5 text-lg font-bold cursor-pointer"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      <span>
                        {activeCountry.symbol}
                        {bankInstructions.fiatAmount.toLocaleString()}
                      </span>
                      {copiedField === 'amt' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" style={{ color: 'var(--color-muted)' }} />
                      )}
                    </button>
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
                    style={{ minHeight: 40, fontSize: '0.8125rem' }}
                  >
                    <span>Open payment link</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : null}

                {bankMonitor.state === 'completed' ? (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Payment received and settled to {shop.name}.</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={bankMonitor.state === 'monitoring'}
                    onClick={() => startBankMonitor(bankInstructions)}
                    className="coral-btn-ink w-full"
                    style={{ minHeight: 44, fontSize: '0.875rem' }}
                  >
                    {bankMonitor.state === 'monitoring' ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Checking transfer ({bankMonitor.switchStatus || 'Pending'})…</span>
                      </>
                    ) : (
                      "I've sent the payment"
                    )}
                  </button>
                )}
              </div>
            ) : (
              /* CLEAN PRIMARY PAYMENT SELECTION STEP */
              <div className="max-h-[calc(100dvh-110px)] overflow-y-auto p-6 space-y-5">
                {/* Merchant & Order Summary */}
                <div
                  className="flex items-start justify-between gap-3 border-b pb-4"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div className="min-w-0">
                    <p
                      className="truncate text-sm font-semibold"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {orderSummaryLabel}
                    </p>
                    <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--color-muted)' }}>
                      {shop.name} · <span className="font-mono">{shop.federationAddress}</span>
                    </p>
                  </div>
                  {shop.verified ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      <ShieldCheck className="h-3 w-3" />
                      <span>Verified</span>
                    </span>
                  ) : null}
                </div>

                {/* Clean 2-Option Payment Toggle */}
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Pay with
                  </div>
                  <div className="coral-groove-full coral-groove-sliding mt-2" role="tablist" aria-label="Payment method">
                    <span
                      aria-hidden="true"
                      className="coral-groove-thumb"
                      style={{
                        width: 'calc((100% - 8px) / 3)',
                        transform:
                          payMode === 'bank'
                            ? 'translateX(0%)'
                            : payMode === 'wallet'
                              ? 'translateX(100%)'
                              : 'translateX(200%)',
                      }}
                    />
                    <button
                      type="button"
                      role="tab"
                      aria-selected={payMode === 'bank'}
                      data-active={payMode === 'bank'}
                      onClick={() => {
                        setPayMode('bank');
                        setError(null);
                      }}
                      className="coral-groove-item"
                      style={{ minHeight: 36, fontSize: '0.8125rem' }}
                    >
                      Bank &amp; MoMo
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={payMode === 'wallet'}
                      data-active={payMode === 'wallet'}
                      onClick={() => {
                        setPayMode('wallet');
                        setError(null);
                      }}
                      className="coral-groove-item"
                      style={{ minHeight: 36, fontSize: '0.8125rem' }}
                    >
                      Stellar Wallet
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={payMode === 'anychain'}
                      data-active={payMode === 'anychain'}
                      onClick={() => {
                        setPayMode('anychain');
                        setError(null);
                      }}
                      className="coral-groove-item"
                      style={{ minHeight: 36, fontSize: '0.8125rem' }}
                    >
                      Any Chain
                    </button>
                  </div>
                </div>

                {payMode === 'anychain' ? (
                  <div className="space-y-4">
                    <div className="flex items-baseline justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--color-rule)' }}>
                      <span className="text-sm font-medium" style={{ color: 'var(--color-ink-2)' }}>
                        Total to pay
                      </span>
                      <div className="text-right">
                        <p className="fig text-xl font-bold tracking-tight" style={{ color: 'var(--color-ink)' }}>
                          {amountStr} USDC
                        </p>
                        <p className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                          Any Chain · Direct to Stellar Mainnet
                        </p>
                      </div>
                    </div>

                    <MultichainDepositView
                      lockedAmountUsd={checkoutUsd}
                      lockedRecipient={shop.payoutAddress}
                      onSettled={({ txHash, amountUsdc }) => {
                        void (async () => {
                          let persistedId = `ORD-${Date.now().toString(36).toUpperCase().slice(-6)}`;
                          let verifiedOnChain = false;
                          try {
                            const orderRes = await fetch('/api/orders', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                shopSlug: shop.slug,
                                item: orderSummaryLabel,
                                amountUsdc,
                                txHash,
                                payer: address || shop.payoutAddress,
                              }),
                            });
                            const orderJson = (await orderRes.json()) as {
                              order?: { id?: string; verifiedOnChain?: boolean };
                            };
                            if (orderJson.order?.id) persistedId = orderJson.order.id;
                            verifiedOnChain = Boolean(orderJson.order?.verifiedOnChain);
                          } catch {
                            // Keep receipt visible even if order logging fails transiently
                          }
                          setReceipt({
                            orderId: persistedId,
                            txHash,
                            explorerUrl: /^[a-f0-9]{64}$/i.test(txHash)
                              ? `https://stellar.expert/explorer/public/tx/${txHash}`
                              : `https://stellar.expert/explorer/public/account/${shop.payoutAddress}`,
                            verifiedOnChain,
                            itemLabel: orderSummaryLabel,
                            amountPaid: amountUsdc.toFixed(2),
                            assetPaid: 'USDC',
                          });
                        })();
                      }}
                    />
                  </div>
                ) : payMode === 'bank' ? (
                  <div className="space-y-3.5">
                    <div>
                      <label
                        htmlFor="pay-country"
                        className="block text-xs font-medium"
                        style={{ color: 'var(--color-ink-2)' }}
                      >
                        Country
                      </label>
                      <div className="mt-1.5">
                        <CustomSelect
                          id="pay-country"
                          ariaLabel="Country and payment rail"
                          value={country}
                          minHeight={48}
                          onChange={(nextCode) => {
                            setCountry(nextCode);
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
                            Network
                          </label>
                          <div className="mt-1">
                            <CustomSelect
                              ariaLabel="Mobile Money network"
                              value={momoNetwork}
                              placeholder="Loading…"
                              onChange={(v) => setMomoNetwork(v)}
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
                            onChange={(e) => setMomoPhone(e.target.value)}
                            placeholder={`${activeCountry.dialCode || '+233'}712345678`}
                            className="coral-input fig mt-1 text-sm"
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                        Asset
                      </span>
                      <div className="inline-flex rounded-full border p-0.5" style={{ borderColor: 'var(--color-rule)', background: 'var(--color-paper)' }}>
                        {(['USDC', 'XLM'] as const).map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => setWalletAsset(a)}
                            className="rounded-full px-3.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                            style={
                              walletAsset === a
                                ? { background: 'var(--color-cotton)', color: 'var(--color-ink)', boxShadow: '0 1px 2px rgba(15,23,42,0.06)' }
                                : { color: 'var(--color-muted)' }
                            }
                          >
                            {a}
                          </button>
                        ))}
                      </div>
                    </div>

                    {showWalletQr ? (
                      <div
                        className="flex flex-col items-center rounded-2xl border p-4 text-center"
                        style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                      >
                        <QrCodeBox value={sep7Uri} size={148} label={shop.federationAddress} />
                        <p className="mt-2 text-xs" style={{ color: 'var(--color-muted)' }}>
                          Scan with Lobstr, Freighter, or any Stellar wallet
                        </p>
                      </div>
                    ) : null}
                  </div>
                )}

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

                {/* Clean Total + Primary Pay CTA */}
                {payMode !== 'anychain' ? (
                <div className="border-t pt-4 space-y-4" style={{ borderColor: 'var(--color-rule)' }}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-medium" style={{ color: 'var(--color-ink-2)' }}>
                      Total to pay
                    </span>
                    <div className="text-right">
                      <p className="fig text-xl font-bold tracking-tight" style={{ color: 'var(--color-ink)' }}>
                        {payMode === 'bank'
                          ? `${activeCountry.symbol}${localAmount.toLocaleString()}`
                          : `${amountStr} ${walletAsset}`}
                      </p>
                      <p className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                        {payMode === 'bank'
                          ? `Exact $${amountStr} USDC · ${activeCountry.name} ${activeCountry.channelLabel || 'Transfer'}`
                          : `Zero gas fee · Instant Stellar settlement`}
                      </p>
                    </div>
                  </div>

                  {payMode === 'bank' ? (
                    <button
                      type="button"
                      disabled={bankBusy || checkoutUsd <= 0}
                      onClick={() => void handleBankPay()}
                      className="coral-btn-ink w-full"
                      style={{ minHeight: 46, fontSize: '0.875rem' }}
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
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={busy || checkoutUsd <= 0}
                        onClick={() => void handleStellarPay()}
                        className="coral-btn-ink w-full"
                        style={{ minHeight: 46, fontSize: '0.875rem' }}
                      >
                        <Wallet className="h-4 w-4" />
                        <span>
                          {busy
                            ? 'Confirming on Stellar…'
                            : address
                              ? `Pay ${amountStr} ${walletAsset}`
                              : 'Sign in to pay'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowWalletQr((v) => !v)}
                        className="flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-medium transition-colors hover:underline cursor-pointer"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>{showWalletQr ? 'Hide wallet QR' : 'Or scan QR with another wallet'}</span>
                      </button>
                    </div>
                  )}
                </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      ) : null}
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
