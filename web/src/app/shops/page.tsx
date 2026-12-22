'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Plus,
  Printer,
} from 'lucide-react';
import { QrCodeBox } from '@/components/qr-code-box';
import { PaginationBar } from '@/components/pagination-bar';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { buildSep7Uri, shortKey } from '@/lib/stellar';

interface ShopProduct {
  id: string;
  name: string;
  priceUsdc: number;
  description: string;
}

interface ShopRecord {
  id: string;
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

const INITIAL_SHOPS: ShopRecord[] = [
  {
    id: 'shop-kola',
    slug: 'kola-provisions',
    handle: 'kola_shop',
    federationAddress: 'kola_shop*nogah.xyz',
    name: 'Kola Provisions Lagos',
    category: 'Grocery',
    city: 'Lagos, Nigeria',
    payoutAddress: 'GBA4KE5JI3UHNZX64UWFX2NHYM7ICFI4CDRXQ7VHB3GDFW6L7IXOBJBU',
    verified: true,
    escrowMinutes: 60,
    products: [
      {
        id: 'prod-1',
        name: 'Weekly Pantry Box',
        priceUsdc: 18.5,
        description: 'Rice, garri, groundnut oil, and spices — same-day Lagos dispatch.',
      },
      {
        id: 'prod-2',
        name: 'Arabica Roast Beans (500g)',
        priceUsdc: 9.0,
        description: 'Freshly roasted single-origin highland coffee.',
      },
      {
        id: 'prod-3',
        name: 'Household Essentials Pack',
        priceUsdc: 12.0,
        description: 'Everyday staples packed for home or office delivery.',
      },
    ],
  },
];

export default function ShopsStudioPage() {
  const { address, network } = useStellarWallet();

  const [shops, setShops] = useState<ShopRecord[]>(INITIAL_SHOPS);
  const [selectedSlug, setSelectedSlug] = useState<string>('kola-provisions');
  const [shopTab, setShopTab] = useState<'till' | 'embed'>('till');
  const [shopsPage, setShopsPage] = useState(1);
  const [catalogPage, setCatalogPage] = useState(1);
  const [copiedCode, setCopiedCode] = useState(false);
  const SHOPS_PAGE_SIZE = 4;
  const CATALOG_PAGE_SIZE = 3;

  // Create shop form
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [city, setCity] = useState('Lagos, Nigeria');
  const [category, setCategory] = useState('Retail');
  const [payoutAddress, setPayoutAddress] = useState('');
  const [firstItem, setFirstItem] = useState('');
  const [firstPrice, setFirstPrice] = useState('12');
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function loadShops() {
    const res = await fetch('/api/shops', { cache: 'no-store' });
    const data = await res.json();
    if (data.ok && Array.isArray(data.shops)) {
      setShops(data.shops);
      if (data.shops.length > 0 && !data.shops.some((s: ShopRecord) => s.slug === selectedSlug)) {
        setSelectedSlug(data.shops[0].slug);
      }
    }
  }

  useEffect(() => {
    void loadShops();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (address && !payoutAddress) setPayoutAddress(address);
  }, [address, payoutAddress]);

  const activeShop = shops.find((s) => s.slug === selectedSlug) || shops[0] || null;
  const leadProduct = activeShop?.products[0];

  const embedSnippet = activeShop
    ? `<script
  src="https://nogah.xyz/checkout.js"
  data-merchant="${activeShop.handle}"
  data-amount="${leadProduct?.priceUsdc ?? 10}"
  data-currency="USDC"
  data-item="${leadProduct?.name ?? activeShop.name}"
  data-escrow="${activeShop.escrowMinutes}"
></script>`
    : '';

  const sep7TillUri = activeShop
    ? buildSep7Uri({
        destination: activeShop.payoutAddress,
        amount: leadProduct ? String(leadProduct.priceUsdc) : undefined,
        assetCode: 'USDC',
        network,
        memo: activeShop.handle,
      })
    : '';

  async function handleCreateShop(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateErr(null);
    try {
      const res = await fetch('/api/shops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          handle,
          city,
          category,
          payoutAddress:
            payoutAddress.trim() ||
            'GBA4KE5JI3UHNZX64UWFX2NHYM7ICFI4CDRXQ7VHB3GDFW6L7IXOBJBU',
          firstProductName: firstItem || `${name} Standard Order`,
          firstProductPrice: Number(firstPrice) || 10,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setCreateErr(data.error || 'Could not create shop.');
      } else {
        await loadShops();
        setSelectedSlug(data.shop.slug);
        setShowCreate(false);
        setName('');
        setHandle('');
        setFirstItem('');
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-4 sm:px-7 sm:py-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl" style={{ color: 'var(--color-ink)' }}>
            Merchant studio
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--color-muted)' }}>
            Publish a Stellar shop, print a counter QR till, or embed checkout in one tag.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="coral-btn-ink shrink-0"
          style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
        >
          <Plus className="h-3.5 w-3.5" />
          {showCreate ? 'Close form' : 'Create shop'}
        </button>
      </div>

      {showCreate ? (
        <form onSubmit={(e) => void handleCreateShop(e)} className="no-print coral-stock mt-4 p-5">
          <h2 className="font-display text-lg" style={{ color: 'var(--color-print)' }}>
            Register a Stellar merchant
          </h2>
          {createErr ? (
            <div
              className="mt-2.5 rounded-[6px] border px-3.5 py-2 text-xs"
              style={{
                background: 'var(--color-paper)',
                borderColor: 'var(--color-paid)',
                color: 'var(--color-paid)',
              }}
            >
              {createErr}
            </div>
          ) : null}

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                Shop name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Zaria Fabrics Studio"
                className="coral-input mt-1"
              />
            </div>
            <div>
              <label className="block text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                SEP-2 handle
              </label>
              <input
                required
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="zaria_fabrics"
                className="coral-input fig mt-1 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                City
              </label>
              <input value={city} onChange={(e) => setCity(e.target.value)} className="coral-input mt-1" />
            </div>
            <div>
              <label className="block text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                Category
              </label>
              <input value={category} onChange={(e) => setCategory(e.target.value)} className="coral-input mt-1" />
            </div>
            <div>
              <label className="block text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                First item
              </label>
              <input
                value={firstItem}
                onChange={(e) => setFirstItem(e.target.value)}
                placeholder="Indigo Cotton Bundle"
                className="coral-input mt-1"
              />
            </div>
            <div>
              <label className="block text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                Price (USDC)
              </label>
              <input
                type="number"
                min="1"
                step="0.5"
                value={firstPrice}
                onChange={(e) => setFirstPrice(e.target.value)}
                className="coral-input fig mt-1"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="block text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                Stellar payout address (G…)
              </label>
              <input
                value={payoutAddress}
                onChange={(e) => setPayoutAddress(e.target.value)}
                placeholder="GBA4KE5JI3UHNZX64UWFX2NHYM7ICFI4CDRXQ7VHB3GDFW6L7IXOBJBU"
                className="coral-input fig mt-1 text-xs"
              />
            </div>
            <button type="submit" disabled={creating} className="coral-btn-ink shrink-0">
              {creating ? 'Creating…' : 'Publish shop'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        {/* Left: Paginated Merchant Directory */}
        <aside className="no-print space-y-2 lg:col-span-4">
          {shops
            .slice((shopsPage - 1) * SHOPS_PAGE_SIZE, shopsPage * SHOPS_PAGE_SIZE)
            .map((shop) => {
              const active = activeShop?.slug === shop.slug;
              return (
                <button
                  key={shop.id}
                  type="button"
                  onClick={() => {
                    setSelectedSlug(shop.slug);
                    setCatalogPage(1);
                  }}
                  className={`block w-full rounded-[10px] px-3.5 py-2.5 text-left transition-colors ${
                    active ? 'coral-stock' : 'border'
                  }`}
                  style={{
                    borderColor: active ? 'var(--color-accent-2)' : 'var(--color-rule)',
                    background: active ? 'var(--color-cotton)' : 'transparent',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-display text-sm font-semibold"
                      style={{ color: active ? 'var(--color-print)' : 'var(--color-ink-2)' }}
                    >
                      {shop.name}
                    </span>
                    {shop.verified ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0"
                        style={{ color: active ? 'var(--color-accent-2)' : 'var(--color-muted)' }}
                      />
                    ) : null}
                  </div>
                  <div className="fig mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shop.federationAddress}
                  </div>
                </button>
              );
            })}
          <PaginationBar
            page={shopsPage}
            pageSize={SHOPS_PAGE_SIZE}
            totalItems={shops.length}
            onPageChange={setShopsPage}
            compact
            label="shops"
          />
        </aside>

        {/* Right: Active Merchant Sheet with Tabbed QR Till & Embed */}
        {activeShop ? (
          <section className="coral-stock p-5 lg:col-span-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-xl" style={{ color: 'var(--color-print)' }}>
                  {activeShop.name}
                </h2>
                <p className="fig mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                  {activeShop.federationAddress} → {shortKey(activeShop.payoutAddress, 8, 6)}
                </p>
              </div>

              <div className="no-print flex shrink-0 items-center gap-2">
                <Link
                  href={`/pay/${activeShop.slug}`}
                  className="coral-btn-ink whitespace-nowrap"
                  style={{ minHeight: 34, padding: '0 12px', fontSize: '0.8125rem' }}
                >
                  Guest checkout
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="coral-btn-card whitespace-nowrap"
                  style={{ minHeight: 34, padding: '0 12px', fontSize: '0.8125rem' }}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print QR till
                </button>
              </div>
            </div>

            <div
              className="no-print mt-3.5 flex flex-wrap items-center justify-between gap-2 border-b pb-3"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <div className="coral-groove" role="tablist" aria-label="Merchant view">
                <button
                  type="button"
                  role="tab"
                  aria-selected={shopTab === 'till'}
                  data-active={shopTab === 'till'}
                  onClick={() => setShopTab('till')}
                  className="coral-groove-item"
                >
                  QR till & catalog ({activeShop.products.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={shopTab === 'embed'}
                  data-active={shopTab === 'embed'}
                  onClick={() => setShopTab('embed')}
                  className="coral-groove-item inline-flex items-center gap-1.5"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  One-tag embed HTML
                </button>
              </div>
              <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                {activeShop.city} · {activeShop.escrowMinutes}m escrow ready
              </span>
            </div>

            {shopTab === 'till' ? (
              <div className="mt-4 grid gap-5 md:grid-cols-2 md:items-center">
                <div
                  className="flex flex-col items-center rounded-[8px] border p-4 text-center"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-rule)',
                  }}
                >
                  <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Counter SEP-7 QR till
                  </div>
                  <div className="mt-2.5">
                    <QrCodeBox value={sep7TillUri} size={148} label={activeShop.name} />
                  </div>
                  <p className="fig mt-2 text-xs" style={{ color: 'var(--color-muted)' }}>
                    {activeShop.federationAddress}
                  </p>
                </div>

                <div>
                  <h3 className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Catalog items
                  </h3>
                  <div className="mt-2 divide-y border-y" style={{ borderColor: 'var(--color-rule)' }}>
                    {activeShop.products
                      .slice((catalogPage - 1) * CATALOG_PAGE_SIZE, catalogPage * CATALOG_PAGE_SIZE)
                      .map((prod) => (
                        <div
                          key={prod.id}
                          className="flex items-start justify-between gap-3 py-2.5"
                          style={{ borderColor: 'var(--color-rule)' }}
                        >
                          <div>
                            <div className="text-sm font-medium" style={{ color: 'var(--color-print)' }}>
                              {prod.name}
                            </div>
                            <div className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                              {prod.description}
                            </div>
                          </div>
                          <Link
                            href={`/pay/${activeShop.slug}?amount=${prod.priceUsdc}&item=${encodeURIComponent(prod.name)}`}
                            className="coral-btn-card fig shrink-0"
                            style={{ minHeight: 30, padding: '0 10px', fontSize: '0.75rem' }}
                          >
                            ${prod.priceUsdc.toFixed(2)}
                          </Link>
                        </div>
                      ))}
                  </div>
                  <PaginationBar
                    page={catalogPage}
                    pageSize={CATALOG_PAGE_SIZE}
                    totalItems={activeShop.products.length}
                    onPageChange={setCatalogPage}
                    compact
                    label="items"
                  />
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                    Drop this single script tag into any site to render a Stellar USDC / XLM
                    checkout button for <strong>{activeShop.name}</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(embedSnippet).catch(() => {});
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1600);
                    }}
                    className="coral-btn-card shrink-0"
                    style={{ minHeight: 34, padding: '0 12px', fontSize: '0.75rem' }}
                  >
                    {copiedCode ? (
                      <Check className="h-3.5 w-3.5" style={{ color: 'var(--color-accent-2)' }} />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedCode ? 'Copied' : 'Copy HTML'}
                  </button>
                </div>
                <div className="cobalt-code overflow-hidden">
                  <div
                    className="flex items-center justify-between border-b px-4 py-2 text-[11px]"
                    style={{
                      background: 'var(--color-graphite-2)',
                      borderColor: 'var(--color-board-rule)',
                      color: 'var(--color-graphite-muted)',
                    }}
                  >
                    <span>{activeShop.slug}.html</span>
                    <span style={{ color: 'var(--color-accent-light)' }}>nogah.xyz/checkout.js</span>
                  </div>
                  <pre className="overflow-x-auto p-4 text-xs leading-relaxed">
                    {embedSnippet}
                  </pre>
                </div>
              </div>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
