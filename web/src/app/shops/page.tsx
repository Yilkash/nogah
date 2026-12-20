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
    federationAddress: 'kola_shop*stelpay.xyz',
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
  const [copiedCode, setCopiedCode] = useState(false);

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
  src="https://stelpay.xyz/checkout.js"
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
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
      <div className="no-print flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-medium sm:text-4xl" style={{ color: 'var(--color-ink)' }}>
            Merchant studio
          </h1>
          <p className="mt-2 max-w-xl text-base" style={{ color: 'var(--color-muted)' }}>
            Publish a Stellar shop, print a counter SEP-7 QR till, or drop one checkout script tag
            into any website.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="dusk-btn-primary shrink-0"
        >
          <Plus className="h-4 w-4" />
          {showCreate ? 'Close form' : 'Create shop'}
        </button>
      </div>

      {showCreate ? (
        <form onSubmit={(e) => void handleCreateShop(e)} className="no-print dusk-panel mt-7 p-6">
          <h2 className="font-display text-xl font-medium" style={{ color: 'var(--color-ink)' }}>
            Register a Stellar merchant
          </h2>
          {createErr ? (
            <div
              className="mt-3 rounded-xl px-4 py-2.5 text-sm"
              style={{
                background: 'color-mix(in oklab, var(--color-accent-2) 14%, transparent)',
                color: 'var(--color-accent-2)',
              }}
            >
              {createErr}
            </div>
          ) : null}

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs" style={{ color: 'var(--color-muted)' }}>Shop name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Zaria Fabrics Studio"
                className="dusk-input mt-1"
              />
            </div>
            <div>
              <label className="block text-xs" style={{ color: 'var(--color-muted)' }}>SEP-2 handle</label>
              <input
                required
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="zaria_fabrics"
                className="dusk-input mt-1 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs" style={{ color: 'var(--color-muted)' }}>City</label>
              <input value={city} onChange={(e) => setCity(e.target.value)} className="dusk-input mt-1" />
            </div>
            <div>
              <label className="block text-xs" style={{ color: 'var(--color-muted)' }}>Category</label>
              <input value={category} onChange={(e) => setCategory(e.target.value)} className="dusk-input mt-1" />
            </div>
            <div>
              <label className="block text-xs" style={{ color: 'var(--color-muted)' }}>First item</label>
              <input
                value={firstItem}
                onChange={(e) => setFirstItem(e.target.value)}
                placeholder="Indigo Cotton Bundle"
                className="dusk-input mt-1"
              />
            </div>
            <div>
              <label className="block text-xs" style={{ color: 'var(--color-muted)' }}>Price (USDC)</label>
              <input
                type="number"
                min="1"
                step="0.5"
                value={firstPrice}
                onChange={(e) => setFirstPrice(e.target.value)}
                className="dusk-input mt-1 font-mono num"
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-xs" style={{ color: 'var(--color-muted)' }}>
              Stellar payout address (G…)
            </label>
            <input
              value={payoutAddress}
              onChange={(e) => setPayoutAddress(e.target.value)}
              placeholder="GBA4KE5JI3UHNZX64UWFX2NHYM7ICFI4CDRXQ7VHB3GDFW6L7IXOBJBU"
              className="dusk-input mt-1 font-mono text-xs"
            />
          </div>

          <div className="mt-5 flex justify-end">
            <button type="submit" disabled={creating} className="dusk-btn-primary">
              {creating ? 'Creating…' : 'Publish shop'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        {/* Left: Ruled Shop List */}
        <aside className="no-print lg:col-span-4">
          <div className="divide-y border-y" style={{ borderColor: 'var(--color-rule)' }}>
            {shops.map((shop) => {
              const active = activeShop?.slug === shop.slug;
              return (
                <button
                  key={shop.id}
                  type="button"
                  onClick={() => setSelectedSlug(shop.slug)}
                  className="block w-full py-4 text-left transition-colors"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2.5">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{
                          background: 'var(--color-accent)',
                          opacity: active ? 1 : 0.2,
                        }}
                      />
                      <span
                        className="font-display text-base font-medium"
                        style={{ color: active ? 'var(--color-ink)' : 'var(--color-muted)' }}
                      >
                        {shop.name}
                      </span>
                    </span>
                    {shop.verified ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--color-accent)' }} />
                    ) : null}
                  </div>
                  <div className="mt-1 pl-4.5 font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
                    {shop.federationAddress}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right: Active Shop Bone Well QR Till + Embed */}
        {activeShop ? (
          <div className="space-y-6 lg:col-span-8">
            <section className="dusk-panel p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <h2 className="font-display text-2xl font-medium" style={{ color: 'var(--color-ink)' }}>
                    {activeShop.name}
                  </h2>
                  <p className="mt-1 font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
                    {activeShop.federationAddress} → {shortKey(activeShop.payoutAddress, 8, 6)}
                  </p>
                </div>

                <div className="no-print flex flex-wrap gap-2">
                  <Link
                    href={`/pay/${activeShop.slug}`}
                    className="dusk-btn-primary"
                    style={{ minHeight: 38, padding: '0 16px', fontSize: '0.8125rem' }}
                  >
                    Guest checkout
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="dusk-btn-ghost"
                    style={{ minHeight: 38, padding: '0 14px', fontSize: '0.8125rem' }}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print QR till
                  </button>
                </div>
              </div>

              <div className="mt-6 grid gap-6 md:grid-cols-2 md:items-center">
                {/* Warm Bone Well for printable Counter QR Till */}
                <div className="dusk-well flex flex-col items-center p-6 text-center">
                  <div className="text-xs font-medium" style={{ color: 'var(--color-well-muted)' }}>
                    Counter SEP-7 QR till
                  </div>
                  <div className="mt-3">
                    <QrCodeBox
                      value={sep7TillUri}
                      size={172}
                      label={activeShop.name}
                    />
                  </div>
                  <p className="mt-3 font-mono text-xs" style={{ color: 'var(--color-well-muted)' }}>
                    {activeShop.federationAddress}
                  </p>
                </div>

                <div>
                  <h3 className="text-sm font-medium" style={{ color: 'var(--color-muted)' }}>
                    Catalog items
                  </h3>
                  <div className="mt-3 divide-y border-y" style={{ borderColor: 'var(--color-rule)' }}>
                    {activeShop.products.map((prod) => (
                      <div
                        key={prod.id}
                        className="flex items-start justify-between gap-3 py-3.5"
                        style={{ borderColor: 'var(--color-rule)' }}
                      >
                        <div>
                          <div className="text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                            {prod.name}
                          </div>
                          <div className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                            {prod.description}
                          </div>
                        </div>
                        <Link
                          href={`/pay/${activeShop.slug}?amount=${prod.priceUsdc}&item=${encodeURIComponent(prod.name)}`}
                          className="shrink-0 rounded-full px-3 py-1 font-mono text-xs font-medium num"
                          style={{
                            background: 'color-mix(in oklab, var(--color-accent) 14%, transparent)',
                            color: 'var(--color-accent)',
                          }}
                        >
                          ${prod.priceUsdc.toFixed(2)}
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Embed Snippet */}
            <section className="no-print dusk-panel p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                  <Code2 className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
                  One-tag checkout embed
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(embedSnippet).catch(() => {});
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1600);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium"
                  style={{ color: 'var(--color-accent)' }}
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy HTML'}
                </button>
              </div>
              <pre
                className="mt-4 overflow-x-auto rounded-xl p-4 font-mono text-xs leading-relaxed"
                style={{
                  background: 'var(--color-paper)',
                  border: '1px solid var(--color-rule)',
                  color: 'var(--color-ink-2)',
                }}
              >
                {embedSnippet}
              </pre>
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
}
