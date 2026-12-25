'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  Check,
  Code2,
  Copy,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Printer,
  QrCode,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { QrCodeBox } from '@/components/qr-code-box';
import { CustomSelect } from '@/components/custom-select';
import { HtmlCodeBlock } from '@/components/html-code-block';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { buildSep7Uri, shortKey } from '@/lib/stellar';
import { compressProductImage } from '@/lib/image-upload';

interface ShopProduct {
  id: string;
  name: string;
  category?: string;
  priceUsdc: number;
  description: string;
  imageUrl?: string;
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
        category: 'Pantry',
        priceUsdc: 18.5,
        description: 'Rice, garri, groundnut oil, and spices — same-day Lagos dispatch.',
        imageUrl: '/shop/pantry-box.jpg',
      },
      {
        id: 'prod-2',
        name: 'Arabica Roast Beans (500g)',
        category: 'Coffee',
        priceUsdc: 9.0,
        description: 'Freshly roasted single-origin highland coffee.',
        imageUrl: '/shop/arabica-coffee.jpg',
      },
      {
        id: 'prod-3',
        name: 'Household Essentials Pack',
        category: 'Essentials',
        priceUsdc: 12.0,
        description: 'Everyday staples packed for home or office delivery.',
        imageUrl: '/shop/household-pack.jpg',
      },
    ],
  },
];

function shopInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function ImageUploadDropzone({
  preview,
  busy,
  onSelectFile,
  onClear,
  label = 'Product image',
}: {
  preview: string | null;
  busy?: boolean;
  onSelectFile: (file: File) => void;
  onClear: () => void;
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div>
      <div className="flex items-center justify-between">
        <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
          {label}
        </label>
        {preview ? (
          <button
            type="button"
            onClick={onClear}
            className="text-xs font-medium hover:underline cursor-pointer"
            style={{ color: 'var(--color-muted)' }}
          >
            Remove
          </button>
        ) : null}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onSelectFile(f);
          e.target.value = '';
        }}
      />

      {preview ? (
        <div
          className="relative mt-1.5 overflow-hidden rounded-2xl border bg-[#ebe5dc]"
          style={{ borderColor: 'var(--color-rule)', maxWidth: 260 }}
        >
          <div className="aspect-[4/3] w-full">
            <img src={preview} alt="Product preview" className="h-full w-full object-cover" />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-xs font-medium shadow-sm backdrop-blur transition-colors hover:bg-white cursor-pointer"
            style={{ color: 'var(--color-ink)' }}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Change photo</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) onSelectFile(f);
          }}
          className="mt-1.5 flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed px-4 py-6 text-center transition-colors hover:bg-[var(--color-paper)] cursor-pointer"
          style={{ borderColor: 'var(--color-rule-2)', background: 'var(--color-cotton)' }}
        >
          {busy ? (
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--color-muted)' }} />
          ) : (
            <ImagePlus className="h-5 w-5" style={{ color: 'var(--color-muted)' }} />
          )}
          <span className="text-xs font-medium" style={{ color: 'var(--color-ink)' }}>
            {busy ? 'Optimizing image…' : 'Click or drop product photo'}
          </span>
          <span className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
            JPG, PNG or WebP · auto-cropped to 4:3
          </span>
        </button>
      )}
    </div>
  );
}

function ShopsStudioInner() {
  const { address, network } = useStellarWallet();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryTab = searchParams.get('tab');

  const [shops, setShops] = useState<ShopRecord[]>(INITIAL_SHOPS);
  const [selectedSlug, setSelectedSlug] = useState<string>('kola-provisions');
  const [shopTab, setShopTab] = useState<'products' | 'till' | 'embed'>(() =>
    queryTab === 'till' ? 'till' : queryTab === 'embed' ? 'embed' : 'products'
  );

  useEffect(() => {
    if (queryTab === 'till') setShopTab('till');
    else if (queryTab === 'embed') setShopTab('embed');
    else setShopTab('products');
  }, [queryTab]);

  function selectShopTab(next: 'products' | 'till' | 'embed') {
    setShopTab(next);
    const targetUrl = next === 'products' ? '/shops' : `/shops?tab=${next}`;
    router.replace(targetUrl, { scroll: false });
  }

  const [copiedShopLink, setCopiedShopLink] = useState(false);
  const [copiedProductId, setCopiedProductId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);
  const [liveOrigin, setLiveOrigin] = useState<string>(
    (process.env.NEXT_PUBLIC_APP_URL || 'https://nogah.xyz').replace(/\/+$/, '')
  );

  // Create shop form
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [city, setCity] = useState('Lagos, Nigeria');
  const [category, setCategory] = useState('Retail');
  const [payoutAddress, setPayoutAddress] = useState('');
  const [firstItem, setFirstItem] = useState('');
  const [firstPrice, setFirstPrice] = useState('12');
  const [firstImage, setFirstImage] = useState<string | null>(null);
  const [firstImageBusy, setFirstImageBusy] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Add product form
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('');
  const [prodPrice, setProdPrice] = useState('15');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImage, setProdImage] = useState<string | null>(null);
  const [prodImageBusy, setProdImageBusy] = useState(false);
  const [prodErr, setProdErr] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);

  // Inline product photo replacement
  const [uploadingProductId, setUploadingProductId] = useState<string | null>(null);
  const [catalogMsg, setCatalogMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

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
    if (typeof window !== 'undefined' && window.location.origin) {
      setLiveOrigin(window.location.origin.replace(/\/+$/, ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (address && !payoutAddress) setPayoutAddress(address);
  }, [address, payoutAddress]);

  const activeShop = shops.find((s) => s.slug === selectedSlug) || shops[0] || null;
  const leadProduct = activeShop?.products[0];
  const originHost = liveOrigin.replace(/^https?:\/\//, '');

  const embedSnippet = activeShop
    ? `<script
  src="${liveOrigin}/checkout.js"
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

  async function handleSelectFirstImage(file: File) {
    setFirstImageBusy(true);
    setCreateErr(null);
    try {
      const dataUrl = await compressProductImage(file);
      setFirstImage(dataUrl);
    } catch (e) {
      setCreateErr(e instanceof Error ? e.message : 'Could not process image.');
    } finally {
      setFirstImageBusy(false);
    }
  }

  async function handleSelectNewProductImage(file: File) {
    setProdImageBusy(true);
    setProdErr(null);
    try {
      const dataUrl = await compressProductImage(file);
      setProdImage(dataUrl);
    } catch (e) {
      setProdErr(e instanceof Error ? e.message : 'Could not process image.');
    } finally {
      setProdImageBusy(false);
    }
  }

  async function handleReplaceProductPhoto(productId: string, file: File) {
    if (!activeShop) return;
    setUploadingProductId(productId);
    setCatalogMsg(null);
    try {
      const imageUrl = await compressProductImage(file);
      const res = await fetch('/api/shops', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update-product',
          slug: activeShop.slug,
          productId,
          imageUrl,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setCatalogMsg({ kind: 'err', text: data.error || 'Could not update product photo.' });
      } else {
        setShops((prev) => prev.map((s) => (s.slug === data.shop.slug ? data.shop : s)));
        setCatalogMsg({ kind: 'ok', text: 'Product photo updated on your storefront.' });
      }
    } catch (e) {
      setCatalogMsg({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Could not upload photo.',
      });
    } finally {
      setUploadingProductId(null);
    }
  }

  async function handleAddProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!activeShop) return;
    setSavingProduct(true);
    setProdErr(null);
    setCatalogMsg(null);
    try {
      const res = await fetch('/api/shops', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add-product',
          slug: activeShop.slug,
          name: prodName,
          category: prodCategory || activeShop.category,
          priceUsdc: Number(prodPrice),
          description: prodDesc,
          imageUrl: prodImage || undefined,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setProdErr(data.error || 'Could not add product.');
      } else {
        setShops((prev) => prev.map((s) => (s.slug === data.shop.slug ? data.shop : s)));
        setShowAddProduct(false);
        setProdName('');
        setProdCategory('');
        setProdPrice('15');
        setProdDesc('');
        setProdImage(null);
        setCatalogMsg({ kind: 'ok', text: 'Product added to your storefront.' });
      }
    } catch (err) {
      setProdErr(err instanceof Error ? err.message : 'Could not save product.');
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleDeleteProduct(productId: string) {
    if (!activeShop) return;
    setCatalogMsg(null);
    try {
      const res = await fetch('/api/shops', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete-product',
          slug: activeShop.slug,
          productId,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setCatalogMsg({ kind: 'err', text: data.error || 'Could not remove product.' });
      } else {
        setShops((prev) => prev.map((s) => (s.slug === data.shop.slug ? data.shop : s)));
      }
    } catch {
      setCatalogMsg({ kind: 'err', text: 'Could not remove product.' });
    }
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
          firstProductCategory: category,
          firstProductPrice: Number(firstPrice) || 10,
          firstProductImageUrl: firstImage || undefined,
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
        setFirstImage(null);
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-5 py-6 sm:px-8">
      {/* Top Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold sm:text-2xl" style={{ color: 'var(--color-ink)' }}>
            My Shops
          </h1>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCreate((v) => !v);
            setShowAddProduct(false);
            setCreateErr(null);
          }}
          className="coral-btn-card shrink-0"
          style={{ minHeight: 38, padding: '0 16px', fontSize: '0.8125rem' }}
        >
          {showCreate ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{showCreate ? 'Cancel' : 'New shop'}</span>
        </button>
      </div>

      {/* Create Shop Card */}
      {showCreate ? (
        <form onSubmit={(e) => void handleCreateShop(e)} className="no-print coral-stock overflow-hidden">
          <div className="space-y-5 p-6">
            <div>
              <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
                Create a storefront
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                Publishes a visual storefront, guest bank &amp; USDC checkout, and counter QR till.
              </p>
            </div>

            {createErr ? (
              <div
                role="alert"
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

            <div className="grid gap-4 sm:grid-cols-2">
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

            <ImageUploadDropzone
              label="First product photo"
              preview={firstImage}
              busy={firstImageBusy}
              onSelectFile={(f) => void handleSelectFirstImage(f)}
              onClear={() => setFirstImage(null)}
            />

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
          {/* Clean Combined Shop Switcher + Storefront Bar */}
          <div className="no-print space-y-3">
            {shops.length > 1 ? (
              <CustomSelect
                id="my-shop-switcher"
                ariaLabel="Select active shop"
                value={activeShop.slug}
                searchable={shops.length >= 4}
                minHeight={46}
                onChange={(nextSlug) => {
                  setSelectedSlug(nextSlug);
                  setShowAddProduct(false);
                  setCatalogMsg(null);
                }}
                options={shops.map((s) => ({
                  value: s.slug,
                  badge: shopInitials(s.name),
                  label: s.name,
                  sublabel: `${s.federationAddress} · ${s.products.length} item${s.products.length === 1 ? '' : 's'}`,
                  rightTag: `${shops.length} shops`,
                  searchText: `${s.name} ${s.handle} ${s.city} ${s.category}`,
                }))}
              />
            ) : null}

            <section className="coral-stock flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-3.5">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold"
                  style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
                >
                  {shopInitials(activeShop.name)}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      className="truncate font-display text-base font-semibold sm:text-lg"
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
                  <p className="fig truncate text-xs" style={{ color: 'var(--color-muted)' }}>
                    {activeShop.federationAddress} · {activeShop.city}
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
            </section>
          </div>

          {/* Section Tabs + Add Product CTA */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="overflow-x-auto pb-0.5">
              <div className="coral-groove shrink-0" role="tablist" aria-label="Shop management tabs">
                <button
                  type="button"
                  role="tab"
                  aria-selected={shopTab === 'products'}
                  data-active={shopTab === 'products'}
                  onClick={() => selectShopTab('products')}
                  className="coral-groove-item inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>Products ({activeShop.products.length})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={shopTab === 'till'}
                  data-active={shopTab === 'till'}
                  onClick={() => selectShopTab('till')}
                  className="coral-groove-item inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>QR Till</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={shopTab === 'embed'}
                  data-active={shopTab === 'embed'}
                  onClick={() => selectShopTab('embed')}
                  className="coral-groove-item inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  <span>Embed</span>
                </button>
              </div>
            </div>

            {shopTab === 'products' ? (
              <button
                type="button"
                onClick={() => {
                  setShowAddProduct((v) => !v);
                  setProdErr(null);
                }}
                className="coral-btn-card shrink-0"
                style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
              >
                {showAddProduct ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{showAddProduct ? 'Close' : 'Add product'}</span>
              </button>
            ) : null}
          </div>

          {/* Active Tab Content */}
          {shopTab === 'products' ? (
            <div className="space-y-4">
              {catalogMsg ? (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    catalogMsg.kind === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-700'
                  }`}
                >
                  {catalogMsg.text}
                </div>
              ) : null}

              {/* Add Product Drawer */}
              {showAddProduct ? (
                <form
                  onSubmit={(e) => void handleAddProduct(e)}
                  className="coral-stock overflow-hidden"
                >
                  <div className="space-y-4 p-6">
                    <div>
                      <h3 className="font-display text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                        Add a product to {activeShop.name}
                      </h3>
                      <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                        Upload a product photo and set a USDC price. Customers can pay in Naira, MoMo, or USDC.
                      </p>
                    </div>

                    {prodErr ? (
                      <div
                        role="alert"
                        className="rounded-xl border px-3.5 py-2.5 text-xs"
                        style={{
                          background: 'var(--color-paper)',
                          borderColor: 'var(--color-paid)',
                          color: 'var(--color-paid)',
                        }}
                      >
                        {prodErr}
                      </div>
                    ) : null}

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                          Product name
                        </label>
                        <input
                          required
                          value={prodName}
                          onChange={(e) => setProdName(e.target.value)}
                          placeholder="Single-Origin Honey (500ml)"
                          className="coral-input mt-1.5"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                          Price (USDC)
                        </label>
                        <input
                          required
                          type="number"
                          min="1"
                          step="0.5"
                          value={prodPrice}
                          onChange={(e) => setProdPrice(e.target.value)}
                          className="coral-input fig mt-1.5"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                          Category
                        </label>
                        <input
                          value={prodCategory}
                          onChange={(e) => setProdCategory(e.target.value)}
                          placeholder={activeShop.category || 'Essentials'}
                          className="coral-input mt-1.5"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                          Short description
                        </label>
                        <input
                          value={prodDesc}
                          onChange={(e) => setProdDesc(e.target.value)}
                          placeholder="Harvested fresh in Jos · same-day delivery"
                          className="coral-input mt-1.5"
                        />
                      </div>
                    </div>

                    <ImageUploadDropzone
                      label="Product photo"
                      preview={prodImage}
                      busy={prodImageBusy}
                      onSelectFile={(f) => void handleSelectNewProductImage(f)}
                      onClear={() => setProdImage(null)}
                    />
                  </div>

                  <div
                    className="flex items-center justify-end gap-2.5 border-t px-6 py-3.5"
                    style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setShowAddProduct(false)}
                      className="coral-btn-card"
                      style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingProduct}
                      className="coral-btn-ink"
                      style={{ minHeight: 36, padding: '0 18px', fontSize: '0.8125rem' }}
                    >
                      {savingProduct ? 'Saving…' : 'Save product'}
                    </button>
                  </div>
                </form>
              ) : null}

              {/* Clean Visual Product Catalog Grid */}
              <section className="coral-stock p-6">
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {activeShop.products.map((prod) => {
                    const isUploading = uploadingProductId === prod.id;
                    return (
                      <article key={prod.id} className="group flex flex-col">
                        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#ebe5dc]">
                          {prod.imageUrl ? (
                            <img
                              src={prod.imageUrl}
                              alt={prod.name}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#7f7970]">
                              <ImagePlus className="h-6 w-6 opacity-60" />
                              <span className="text-[11px] font-medium">No photo yet</span>
                            </div>
                          )}

                          <label
                            className="absolute right-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-medium shadow-sm backdrop-blur transition-colors hover:bg-white cursor-pointer"
                            style={{ color: 'var(--color-ink)' }}
                          >
                            {isUploading ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Camera className="h-3 w-3" />
                            )}
                            <span>{prod.imageUrl ? 'Change' : 'Upload'}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={isUploading}
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void handleReplaceProductPhoto(prod.id, f);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>

                        <div className="mt-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                              {prod.category || activeShop.category}
                            </p>
                            {activeShop.products.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => void handleDeleteProduct(prod.id)}
                                aria-label={`Remove ${prod.name}`}
                                title="Remove product"
                                className="rounded-md p-1 opacity-60 transition-opacity hover:opacity-100 cursor-pointer"
                                style={{ color: 'var(--color-muted)' }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </div>
                          <h3
                            className="mt-0.5 text-sm font-semibold leading-snug"
                            style={{ color: 'var(--color-ink)' }}
                          >
                            {prod.name}
                          </h3>
                        </div>

                        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                          <span className="fig text-sm font-bold" style={{ color: 'var(--color-ink)' }}>
                            ${prod.priceUsdc.toFixed(2)}
                          </span>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyProductLink(prod)}
                              className="coral-btn-card"
                              style={{ minHeight: 30, padding: '0 10px', fontSize: '0.75rem' }}
                            >
                              {copiedProductId === prod.id ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Link2 className="h-3 w-3" />
                              )}
                              <span>{copiedProductId === prod.id ? 'Copied' : 'Link'}</span>
                            </button>
                            <Link
                              href={`/pay/${activeShop.slug}?amount=${prod.priceUsdc}&item=${encodeURIComponent(prod.name)}`}
                              className="coral-btn-card"
                              style={{ minHeight: 30, padding: '0 10px', fontSize: '0.75rem' }}
                            >
                              <span>View</span>
                              <ArrowUpRight className="h-3 w-3" />
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            </div>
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
                    className="space-y-1 rounded-xl border px-3.5 py-2.5 text-xs"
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

                  <div className="no-print flex flex-wrap items-center justify-center gap-2 pt-1 sm:justify-start">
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
            <section className="coral-stock space-y-4 p-6">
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
                  style={{ minHeight: 34, padding: '0 16px', fontSize: '0.75rem' }}
                >
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedCode ? 'Copied HTML' : 'Copy HTML'}</span>
                </button>
              </div>

              <HtmlCodeBlock
                code={embedSnippet}
                filename={`${activeShop.slug}.html`}
                subtitle={`${originHost}/checkout.js`}
                langLabel="HTML"
                copied={copiedCode}
                onCopy={() => {
                  navigator.clipboard.writeText(embedSnippet).catch(() => {});
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 1600);
                }}
              />
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}

export default function ShopsStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-5 py-10 text-sm" style={{ color: 'var(--color-muted)' }}>
          Loading shops…
        </div>
      }
    >
      <ShopsStudioInner />
    </Suspense>
  );
}
