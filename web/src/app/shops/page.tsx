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
  Store,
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

export default function ShopsStudioPage() {
  const { address, network } = useStellarWallet();

  const [shops, setShops] = useState<ShopRecord[]>([]);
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
    <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
      <div className="no-print flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#0a5c4a]">
            Merchant Commerce &amp; Embed Studio
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-[#111315] sm:text-4xl">
            Accept Stellar USDC in two lines of HTML or a printable QR Till.
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#4a5159]">
            Customers pay with USDC or auto-converted XLM via Horizon DEX, protected by 60-minute
            Soroban escrow — no customer signup required.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#0a5c4a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#084839]"
        >
          <Plus className="h-4 w-4" />
          {showCreate ? 'Close Form' : 'Create Merchant Shop'}
        </button>
      </div>

      {/* Create Shop Drawer */}
      {showCreate ? (
        <form
          onSubmit={(e) => void handleCreateShop(e)}
          className="no-print mt-8 rounded-2xl border border-[#b8ded3] bg-white p-6"
        >
          <h2 className="font-display text-xl font-semibold text-[#111315]">
            Register a New Stellar Shop
          </h2>
          {createErr ? (
            <div className="mt-3 rounded-xl border border-[#fecaca] bg-[#fee2e2] px-3.5 py-2 text-xs text-[#991b1b]">
              {createErr}
            </div>
          ) : null}
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#4a5159]">Shop Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Zaria Fabrics Studio"
                className="mt-1 w-full rounded-xl border border-[#d4d1c8] px-3 py-2 text-sm focus:border-[#0a5c4a] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4a5159]">
                SEP-2 Handle (*stelpay.xyz)
              </label>
              <input
                required
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="zaria_fabrics"
                className="mt-1 w-full rounded-xl border border-[#d4d1c8] px-3 py-2 font-mono text-sm focus:border-[#0a5c4a] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4a5159]">City</label>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#d4d1c8] px-3 py-2 text-sm focus:border-[#0a5c4a] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4a5159]">Category</label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#d4d1c8] px-3 py-2 text-sm focus:border-[#0a5c4a] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4a5159]">First Product</label>
              <input
                value={firstItem}
                onChange={(e) => setFirstItem(e.target.value)}
                placeholder="Indigo Cotton Bundle"
                className="mt-1 w-full rounded-xl border border-[#d4d1c8] px-3 py-2 text-sm focus:border-[#0a5c4a] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4a5159]">Price (USDC)</label>
              <input
                type="number"
                min="1"
                step="0.5"
                value={firstPrice}
                onChange={(e) => setFirstPrice(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#d4d1c8] px-3 py-2 font-mono text-sm focus:border-[#0a5c4a] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-xs font-medium text-[#4a5159]">
              Stellar Payout Address (G…)
            </label>
            <input
              value={payoutAddress}
              onChange={(e) => setPayoutAddress(e.target.value)}
              placeholder="GBA4KE5JI3UHNZX64UWFX2NHYM7ICFI4CDRXQ7VHB3GDFW6L7IXOBJBU"
              className="mt-1 w-full rounded-xl border border-[#d4d1c8] px-3 py-2 font-mono text-xs focus:border-[#0a5c4a] focus:outline-none"
            />
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-[#0a5c4a] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#084839] disabled:opacity-60"
            >
              {creating ? 'Creating Shop…' : 'Publish Shop & SEP-2 Handle'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Shop Selector + Live Studio */}
      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Left: Merchant Directory */}
        <aside className="no-print space-y-3 lg:col-span-4">
          {shops.map((shop) => {
            const active = activeShop?.slug === shop.slug;
            return (
              <button
                key={shop.id}
                type="button"
                onClick={() => setSelectedSlug(shop.slug)}
                className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-[#0a5c4a] bg-[#e8f5f1]/50'
                    : 'border-[#e6e4de] bg-white hover:border-[#d4d1c8]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-base font-semibold text-[#111315]">
                      {shop.name}
                    </div>
                    <div className="font-mono text-xs text-[#5b626b]">{shop.federationAddress}</div>
                  </div>
                  {shop.verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#0a5c4a] px-2 py-0.5 text-[12px] font-medium text-white">
                      <CheckCircle2 className="h-3 w-3" />
                      Verified
                    </span>
                  ) : null}
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs text-[#5b626b]">
                  <span>{shop.city}</span>
                  <span>{shop.products.length} item(s)</span>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right: Active Shop Printable QR Till & 2-Line Embed Studio */}
        {activeShop ? (
          <div className="space-y-6 lg:col-span-8">
            <section className="rounded-2xl border border-[#e6e4de] bg-white p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0a5c4a]">
                    <Store className="h-4 w-4" />
                    {activeShop.category} · {activeShop.city}
                  </div>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-[#111315]">
                    {activeShop.name}
                  </h2>
                  <p className="mt-1 font-mono text-xs text-[#5b626b]">
                    {activeShop.federationAddress} → {shortKey(activeShop.payoutAddress, 8, 6)}
                  </p>
                </div>

                <div className="no-print flex flex-wrap gap-2">
                  <Link
                    href={`/pay/${activeShop.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a5c4a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084839]"
                  >
                    Open Guest Checkout
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4d1c8] bg-white px-3.5 py-2 text-xs font-semibold text-[#111315] hover:border-[#0a5c4a]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print QR Till
                  </button>
                </div>
              </div>

              <div className="mt-6 grid gap-6 border-t border-[#e6e4de] pt-6 md:grid-cols-2 md:items-center">
                <div className="flex flex-col items-center rounded-xl border border-[#e6e4de] bg-[#fbfbfa] p-5 text-center">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[#0a5c4a]">
                    Counter QR Till (SEP-7 Stellar Pay)
                  </span>
                  <div className="mt-3">
                    <QrCodeBox
                      value={sep7TillUri}
                      size={180}
                      label={`Scan to pay ${activeShop.name}`}
                    />
                  </div>
                  <p className="mt-3 font-mono text-xs text-[#4a5159]">
                    {activeShop.federationAddress}
                  </p>
                </div>

                <div className="space-y-3">
                  <h3 className="font-display text-base font-semibold text-[#111315]">
                    Shop Catalog
                  </h3>
                  {activeShop.products.map((prod) => (
                    <div
                      key={prod.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-[#e6e4de] p-3.5"
                    >
                      <div>
                        <div className="text-sm font-semibold text-[#111315]">{prod.name}</div>
                        <div className="mt-0.5 text-xs text-[#5b626b]">{prod.description}</div>
                      </div>
                      <Link
                        href={`/pay/${activeShop.slug}?amount=${prod.priceUsdc}&item=${encodeURIComponent(prod.name)}`}
                        className="shrink-0 rounded-lg bg-[#f4f3ee] px-3 py-1.5 font-mono text-xs font-semibold text-[#111315] hover:bg-[#0a5c4a] hover:text-white tabular-nums"
                      >
                        ${prod.priceUsdc.toFixed(2)}
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* 2-Line Embed Snippet */}
            <section className="no-print rounded-2xl border border-[#e6e4de] bg-white p-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#111315]">
                  <Code2 className="h-4 w-4 text-[#0a5c4a]" />
                  2-Line Checkout Widget Embed
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(embedSnippet).catch(() => {});
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1600);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4d1c8] px-3 py-1.5 text-xs font-medium text-[#111315] hover:border-[#0a5c4a]"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5 text-[#0a5c4a]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy HTML'}
                </button>
              </div>
              <pre className="mt-3 overflow-x-auto rounded-xl border border-[#e6e4de] bg-[#fbfbfa] p-4 font-mono text-xs leading-relaxed text-[#111315]">
                {embedSnippet}
              </pre>
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
}
