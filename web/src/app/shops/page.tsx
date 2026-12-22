'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Link2,
  Plus,
  Printer,
  QrCode,
  Search,
  ShoppingBag,
  X,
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

function shopInitials(raw: string): string {
  const words = raw
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'NG';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export default function ShopsStudioPage() {
  const { address, network } = useStellarWallet();

  const [shops, setShops] = useState<ShopRecord[]>(INITIAL_SHOPS);
  const [selectedSlug, setSelectedSlug] = useState<string>('kola-provisions');
  const [shopTab, setShopTab] = useState<'products' | 'till' | 'embed'>('products');
  const [catalogPage, setCatalogPage] = useState(1);
  const [copiedShopLink, setCopiedShopLink] = useState(false);
  const [copiedProductId, setCopiedProductId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);
  const CATALOG_PAGE_SIZE = 3;

  // Scalable searchable shop picker dropdown (handles 1 to 100+ shops cleanly)
  const [pickerOpen, setPickerOpen] = useState(false);
  const [shopSearch, setShopSearch] = useState('');
  const [pickerPage, setPickerPage] = useState(1);
  const PICKER_PAGE_SIZE = 5;
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerSearchRef = useRef<HTMLInputElement>(null);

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
    try {
      const res = await fetch('/api/shops', { cache: 'no-store' });
      const data = await res.json();
      if (data.ok && Array.isArray(data.shops)) {
        setShops(data.shops);
        if (data.shops.length > 0 && !data.shops.some((s: ShopRecord) => s.slug === selectedSlug)) {
          setSelectedSlug(data.shops[0].slug);
        }
      }
    } catch {
      // Keep fallback shop list
    }
  }

  useEffect(() => {
    void loadShops();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (address && !payoutAddress) setPayoutAddress(address);
  }, [address, payoutAddress]);

  useEffect(() => {
    if (!pickerOpen) return;
    const raf = window.requestAnimationFrame(() => pickerSearchRef.current?.focus());
    const onDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [pickerOpen]);

  const activeShop = shops.find((s) => s.slug === selectedSlug) || shops[0] || null;
  const filteredShops = useMemo(() => {
    const q = shopSearch.trim().toLowerCase();
    if (!q) return shops;
    return shops.filter((s) =>
      `${s.name} ${s.handle} ${s.city} ${s.category}`.toLowerCase().includes(q)
    );
  }, [shops, shopSearch]);
  const pagedPickerShops = useMemo(
    () =>
      filteredShops.slice(
        (pickerPage - 1) * PICKER_PAGE_SIZE,
        pickerPage * PICKER_PAGE_SIZE
      ),
    [filteredShops, pickerPage]
  );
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

  function copyShopLink() {
    if (!activeShop) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://nogah.xyz';
    navigator.clipboard.writeText(`${origin}/pay/${activeShop.slug}`).catch(() => {});
    setCopiedShopLink(true);
    setTimeout(() => setCopiedShopLink(false), 1800);
  }

  function copyProductLink(prod: ShopProduct) {
    if (!activeShop) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://nogah.xyz';
    const url = `${origin}/pay/${activeShop.slug}?amount=${prod.priceUsdc}&item=${encodeURIComponent(prod.name)}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopiedProductId(prod.id);
    setTimeout(() => setCopiedProductId(null), 1800);
  }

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
    <div className="mx-auto max-w-[820px] px-5 py-5 sm:px-7 sm:py-6 space-y-4">
      {/* Top Bar: Page Title + Scalable Searchable Shop Switcher Dropdown + New Shop CTA */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl" style={{ color: 'var(--color-ink)' }}>
            My Shops
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--color-muted)' }}>
            Manage your storefronts, counter QR tills, and Stellar checkouts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!showCreate && activeShop ? (
            <div ref={pickerRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={pickerOpen}
                onClick={() => {
                  setPickerOpen((v) => !v);
                  setShopSearch('');
                  setPickerPage(1);
                }}
                className="inline-flex items-center gap-2 rounded-full border bg-white pl-2 pr-3.5 py-1.5 text-xs font-medium transition-colors hover:bg-[#f8f9fb] cursor-pointer"
                style={{
                  borderColor: pickerOpen ? 'var(--color-ink-2)' : 'var(--color-rule-2)',
                  color: 'var(--color-ink)',
                  boxShadow: 'var(--shadow-key)',
                }}
              >
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-display text-[10px] font-semibold"
                  style={{ background: 'var(--color-paper-2)', color: 'var(--color-ink)' }}
                >
                  {shopInitials(activeShop.name)}
                </span>
                <span className="max-w-[160px] truncate">{activeShop.name}</span>
                {shops.length > 1 ? (
                  <span
                    className="fig rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{ background: 'var(--color-paper-2)', color: 'var(--color-muted)' }}
                  >
                    {shops.length}
                  </span>
                ) : null}
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${pickerOpen ? 'rotate-180' : ''}`}
                  style={{ color: 'var(--color-muted)' }}
                />
              </button>

              {pickerOpen ? (
                <div
                  role="listbox"
                  aria-label="Switch shop"
                  className="coral-stock absolute left-0 z-[250] mt-2 w-[290px] overflow-hidden"
                  style={{ boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)' }}
                >
                  <div
                    className="flex items-center gap-2 border-b px-3 py-2.5"
                    style={{ borderColor: 'var(--color-rule)' }}
                  >
                    <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-muted)' }} />
                    <input
                      ref={pickerSearchRef}
                      type="text"
                      value={shopSearch}
                      onChange={(e) => {
                        setShopSearch(e.target.value);
                        setPickerPage(1);
                      }}
                      placeholder={`Search ${shops.length} shops…`}
                      className="w-full min-w-0 bg-transparent text-xs outline-none focus:outline-none"
                      style={{ color: 'var(--color-ink)' }}
                    />
                    {shopSearch ? (
                      <button
                        type="button"
                        onClick={() => {
                          setShopSearch('');
                          setPickerPage(1);
                        }}
                        aria-label="Clear search"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    ) : null}
                  </div>

                  <div className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                    {pagedPickerShops.length === 0 ? (
                      <div className="px-4 py-5 text-center text-xs" style={{ color: 'var(--color-muted)' }}>
                        No shops match &ldquo;{shopSearch}&rdquo;
                      </div>
                    ) : (
                      pagedPickerShops.map((shop) => {
                        const selected = shop.slug === activeShop.slug;
                        return (
                          <button
                            key={shop.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              setSelectedSlug(shop.slug);
                              setCatalogPage(1);
                              setPickerOpen(false);
                            }}
                            className="flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-[#f8f9fb] cursor-pointer"
                            style={{
                              background: selected ? 'var(--color-paper)' : 'transparent',
                              borderColor: 'var(--color-rule)',
                            }}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-display text-[10px] font-semibold"
                                style={{ background: 'var(--color-paper-2)', color: 'var(--color-ink)' }}
                              >
                                {shopInitials(shop.name)}
                              </span>
                              <div className="min-w-0">
                                <p
                                  className="truncate text-xs font-semibold"
                                  style={{ color: 'var(--color-ink)' }}
                                >
                                  {shop.name}
                                </p>
                                <p className="fig truncate text-[11px]" style={{ color: 'var(--color-muted)' }}>
                                  @{shop.handle} · {shop.products.length} item{shop.products.length === 1 ? '' : 's'}
                                </p>
                              </div>
                            </div>
                            {selected ? (
                              <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-ink)' }} />
                            ) : null}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {filteredShops.length > PICKER_PAGE_SIZE ? (
                    <div className="border-t px-3 py-1.5" style={{ borderColor: 'var(--color-rule)' }}>
                      <PaginationBar
                        page={pickerPage}
                        pageSize={PICKER_PAGE_SIZE}
                        totalItems={filteredShops.length}
                        onPageChange={setPickerPage}
                        compact
                        label="shops"
                      />
                    </div>
                  ) : null}

                  <div
                    className="border-t p-2"
                    style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPickerOpen(false);
                        setShowCreate(true);
                        setCreateErr(null);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-medium transition-colors hover:bg-[#e7ebf0] cursor-pointer"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Create new shop</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setShowCreate((v) => !v);
              setCreateErr(null);
              setPickerOpen(false);
            }}
            className="coral-btn-card shrink-0"
            style={{ minHeight: 38, padding: '0 16px', fontSize: '0.8125rem' }}
          >
            {showCreate ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{showCreate ? 'Cancel' : 'New shop'}</span>
          </button>
        </div>
      </div>

      {/* Inline Create Shop Card (Cleanly takes focus when open) */}
      {showCreate ? (
        <form onSubmit={(e) => void handleCreateShop(e)} className="no-print coral-stock overflow-hidden">
          <div className="p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
                Create a new storefront
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                Publishes a guest checkout link, SEP-2 payment handle, and printable counter QR till.
              </p>
            </div>

            {createErr ? (
              <div
                className="rounded-xl border px-3.5 py-2.5 text-xs"
                style={{
                  background: 'var(--color-paper)',
                  borderColor: 'var(--color-paid)',
                  color: 'var(--color-paid)',
                }}
              >
                {createErr}
              </div>
            ) : null}

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                  Shop name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Zaria Fabrics Studio"
                  className="coral-input mt-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                  Payment handle
                </label>
                <input
                  required
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder="zaria_fabrics"
                  className="coral-input fig mt-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                  City
                </label>
                <input value={city} onChange={(e) => setCity(e.target.value)} className="coral-input mt-1.5" />
              </div>
              <div>
                <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                  Category
                </label>
                <input value={category} onChange={(e) => setCategory(e.target.value)} className="coral-input mt-1.5" />
              </div>
              <div>
                <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                  First product
                </label>
                <input
                  value={firstItem}
                  onChange={(e) => setFirstItem(e.target.value)}
                  placeholder="Indigo Cotton Bundle"
                  className="coral-input mt-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                  Price (USDC)
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.5"
                  value={firstPrice}
                  onChange={(e) => setFirstPrice(e.target.value)}
                  className="coral-input fig mt-1.5"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                Stellar payout address (G…)
              </label>
              <input
                value={payoutAddress}
                onChange={(e) => setPayoutAddress(e.target.value)}
                placeholder="GBA4KE5JI3UHNZX64UWFX2NHYM7ICFI4CDRXQ7VHB3GDFW6L7IXOBJBU"
                className="coral-input fig mt-1.5 text-xs"
              />
            </div>
          </div>

          <div
            className="flex items-center justify-end gap-2.5 border-t px-6 py-4"
            style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
          >
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="coral-btn-card"
              style={{ minHeight: 38, padding: '0 16px', fontSize: '0.8125rem' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="coral-btn-ink"
              style={{ minHeight: 38, padding: '0 20px', fontSize: '0.8125rem' }}
            >
              {creating ? 'Publishing…' : 'Publish shop'}
            </button>
          </div>
        </form>
      ) : activeShop ? (
        <>
          {/* Block 1: Calm Storefront Identity + 3-Metric Strip (TekPay Shop Card Architecture) */}
          <section className="no-print coral-stock overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
              <div className="flex items-center gap-3.5 min-w-0">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-display text-sm font-semibold"
                  style={{ background: 'var(--color-paper-2)', color: 'var(--color-ink)' }}
                >
                  {shopInitials(activeShop.name)}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      className="font-display text-lg font-semibold truncate"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {activeShop.name}
                    </h2>
                    {activeShop.verified ? (
                      <span className="coral-stamp text-[11px]">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                        <span>Live</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs truncate" style={{ color: 'var(--color-muted)' }}>
                    <span className="fig">{activeShop.federationAddress}</span>
                    {' · '}
                    {activeShop.city}
                    {' · '}
                    {activeShop.escrowMinutes}m escrow
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={copyShopLink}
                  className="coral-btn-card"
                  style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
                >
                  {copiedShopLink ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedShopLink ? 'Copied' : 'Copy link'}</span>
                </button>
                <Link
                  href={`/pay/${activeShop.slug}`}
                  className="coral-btn-ink"
                  style={{ minHeight: 36, padding: '0 16px', fontSize: '0.8125rem' }}
                >
                  <span>Open storefront</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <div
              className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x border-t"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <div className="px-6 py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                  Catalog &amp; settlement
                </p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <span className="fig text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                    {activeShop.products.length} item{activeShop.products.length === 1 ? '' : 's'}
                  </span>
                  <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                    Settles in USDC
                  </span>
                </div>
              </div>

              <div className="px-6 py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                  Payout wallet
                </p>
                <p className="fig mt-1 text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>
                  {shortKey(activeShop.payoutAddress, 7, 5)}
                </p>
              </div>

              <div className="px-6 py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
                <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                  Customer checkout rails
                </p>
                <p className="mt-1 text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>
                  10 Countries · SEP-7 QR · Stellar
                </p>
              </div>
            </div>
          </section>

          {/* Block 2: Clean Full-Pill Section Tabs */}
          <div className="no-print flex items-center justify-between gap-3">
            <div className="coral-groove" role="tablist" aria-label="Shop management tabs">
              <button
                type="button"
                role="tab"
                aria-selected={shopTab === 'products'}
                data-active={shopTab === 'products'}
                onClick={() => setShopTab('products')}
                className="coral-groove-item inline-flex items-center gap-1.5"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>Products ({activeShop.products.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={shopTab === 'till'}
                data-active={shopTab === 'till'}
                onClick={() => setShopTab('till')}
                className="coral-groove-item inline-flex items-center gap-1.5"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Counter QR till</span>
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
                <span>Embed button</span>
              </button>
            </div>
          </div>

          {/* Block 3: Focused Active Tab Surface (Zero Box-in-Box Crowding) */}
          {shopTab === 'products' ? (
            <section className="coral-stock overflow-hidden">
              <div
                className="flex items-center justify-between border-b px-6 py-3.5"
                style={{ borderColor: 'var(--color-rule)' }}
              >
                <h3 className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                  Catalog items
                </h3>
                <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                  Direct guest checkout links
                </span>
              </div>

              <div className="divide-y px-6" style={{ borderColor: 'var(--color-rule)' }}>
                {activeShop.products
                  .slice((catalogPage - 1) * CATALOG_PAGE_SIZE, catalogPage * CATALOG_PAGE_SIZE)
                  .map((prod) => (
                    <div
                      key={prod.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                      style={{ borderColor: 'var(--color-rule)' }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                          {prod.name}
                        </div>
                        <div className="mt-0.5 text-xs truncate" style={{ color: 'var(--color-muted)' }}>
                          {prod.description}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className="fig text-sm font-semibold mr-1"
                          style={{ color: 'var(--color-ink)' }}
                        >
                          ${prod.priceUsdc.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyProductLink(prod)}
                          title="Copy item checkout link"
                          className="coral-btn-card"
                          style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
                        >
                          {copiedProductId === prod.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Link2 className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedProductId === prod.id ? 'Copied' : 'Link'}</span>
                        </button>
                        <Link
                          href={`/pay/${activeShop.slug}?amount=${prod.priceUsdc}&item=${encodeURIComponent(prod.name)}`}
                          className="coral-btn-card"
                          style={{ minHeight: 32, padding: '0 14px', fontSize: '0.75rem' }}
                        >
                          <span>Checkout</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  ))}
              </div>

              {activeShop.products.length > CATALOG_PAGE_SIZE ? (
                <div className="border-t px-6 py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <PaginationBar
                    page={catalogPage}
                    pageSize={CATALOG_PAGE_SIZE}
                    totalItems={activeShop.products.length}
                    onPageChange={setCatalogPage}
                    compact
                    label="items"
                  />
                </div>
              ) : null}
            </section>
          ) : shopTab === 'till' ? (
            <section className="coral-stock p-6">
              <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
                <div className="shrink-0">
                  <QrCodeBox value={sep7TillUri} size={164} label={activeShop.name} />
                </div>

                <div className="min-w-0 flex-1 space-y-3 text-center sm:text-left">
                  <div>
                    <h3 className="font-display text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
                      Counter SEP-7 QR till
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                      Print and place on your checkout counter. Customers scan with Lobstr,
                      Freighter, or any SEP-7 Stellar wallet to pay{' '}
                      <strong style={{ color: 'var(--color-ink)' }}>{activeShop.name}</strong>{' '}
                      instantly.
                    </p>
                  </div>

                  <div
                    className="rounded-xl border px-3.5 py-2.5 text-xs space-y-1"
                    style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--color-muted)' }}>Federation tag</span>
                      <span className="fig font-semibold" style={{ color: 'var(--color-ink)' }}>
                        {activeShop.federationAddress}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--color-muted)' }}>Destination</span>
                      <span className="fig" style={{ color: 'var(--color-ink-2)' }}>
                        {shortKey(activeShop.payoutAddress, 8, 6)}
                      </span>
                    </div>
                  </div>

                  <div className="no-print flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="coral-btn-ink"
                      style={{ minHeight: 36, padding: '0 16px', fontSize: '0.8125rem' }}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Print QR till</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(sep7TillUri).catch(() => {});
                        setCopiedUri(true);
                        setTimeout(() => setCopiedUri(false), 1800);
                      }}
                      className="coral-btn-card"
                      style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
                    >
                      {copiedUri ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedUri ? 'Copied URI' : 'Copy SEP-7 URI'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <section className="coral-stock p-6 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                    One-tag checkout embed
                  </h3>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    Paste into any website or store page to accept Stellar USDC &amp; XLM for{' '}
                    <strong style={{ color: 'var(--color-ink)' }}>{activeShop.name}</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(embedSnippet).catch(() => {});
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1600);
                  }}
                  className="coral-btn-ink shrink-0"
                  style={{ minHeight: 34, padding: '0 14px', fontSize: '0.75rem' }}
                >
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedCode ? 'Copied HTML' : 'Copy HTML'}</span>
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
                  <span>nogah.xyz/checkout.js</span>
                </div>
                <pre className="overflow-x-auto p-4 text-xs leading-relaxed">{embedSnippet}</pre>
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
