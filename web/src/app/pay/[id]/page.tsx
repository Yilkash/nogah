'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import {
  ExternalLink,
  Printer,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { QrCodeBox } from '@/components/qr-code-box';
import { PaginationBar } from '@/components/pagination-bar';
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
  const [amount, setAmount] = useState(queryAmount || '10');
  const [payRail, setPayRail] = useState<'usdc' | 'xlm-path' | 'xlm-direct'>('xlm-direct');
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
  } | null>(null);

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

  async function handlePay() {
    if (!shop) return;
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

  const sep7Uri = buildSep7Uri({
    destination: shop.payoutAddress,
    amount,
    assetCode: payRail === 'xlm-direct' ? 'XLM' : 'USDC',
    network,
    memo: shop.handle,
  });

  return (
    <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      {receipt ? (
        <section className="coral-stock mx-auto max-w-2xl p-6 sm:p-9">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl" style={{ color: 'var(--color-print)' }}>
                On-chain receipt
              </h1>
              <p className="mt-1 text-sm" style={{ color: 'var(--color-muted)' }}>
                {receipt.verifiedOnChain
                  ? 'Confirmed and verified live against Stellar Horizon.'
                  : 'Submitted to Stellar ledger — inspect on Stellar.Expert below.'}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <span className="coral-stamp">Settled</span>
              <button
                type="button"
                onClick={() => window.print()}
                className="no-print coral-btn-card"
                style={{ minHeight: 38, padding: '0 14px', fontSize: '0.8125rem' }}
              >
                <Printer className="h-4 w-4" />
                Print
              </button>
            </div>
          </div>

          <dl className="mt-6 divide-y border-y text-sm" style={{ borderColor: 'var(--color-rule)' }}>
            <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Receipt</dt>
              <dd className="fig text-xs" style={{ color: 'var(--color-print)' }}>
                {receipt.orderId}
              </dd>
            </div>
            <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Merchant</dt>
              <dd className="font-medium" style={{ color: 'var(--color-print)' }}>
                {shop.name} ({shop.federationAddress})
              </dd>
            </div>
            <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Item</dt>
              <dd style={{ color: 'var(--color-print)' }}>{selectedItem}</dd>
            </div>
            <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-rule)' }}>
              <dt style={{ color: 'var(--color-muted)' }}>Amount</dt>
              <dd className="fig font-semibold" style={{ color: 'var(--color-print)' }}>
                {amount} {payRail === 'xlm-direct' ? 'XLM' : 'USDC'}
              </dd>
            </div>
            <div className="flex justify-between py-3.5">
              <dt style={{ color: 'var(--color-muted)' }}>Ledger transaction</dt>
              <dd>
                <a
                  href={receipt.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="fig inline-flex items-center gap-1 text-xs font-medium underline underline-offset-4"
                  style={{
                    color: 'var(--color-print)',
                    textDecorationColor: 'var(--color-accent-2)',
                  }}
                >
                  {shortKey(receipt.txHash, 10, 8)}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </dd>
            </div>
          </dl>
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="coral-stock p-6 sm:p-7 lg:col-span-7">
            <div
              className="flex items-start justify-between gap-3 border-b pb-5"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <div>
                <span className="coral-outline-tag">
                  <ShieldCheck className="h-3.5 w-3.5" style={{ color: 'var(--color-accent-2)' }} />
                  Confirmation of payee verified
                </span>
                <h1 className="mt-2.5 font-display text-2xl" style={{ color: 'var(--color-print)' }}>
                  {shop.name}
                </h1>
                <div className="fig mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                  {shop.federationAddress} → {shortKey(shop.payoutAddress, 7, 5)}
                </div>
              </div>
              <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                {shop.city}
              </span>
            </div>

            <div className="mt-6 space-y-5">
              {shop.products.length > 0 ? (
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Select item
                  </div>
                  <div className="mt-2 divide-y border-y" style={{ borderColor: 'var(--color-rule)' }}>
                    {shop.products
                      .slice((itemPage - 1) * ITEM_PAGE_SIZE, itemPage * ITEM_PAGE_SIZE)
                      .map((p) => {
                      const active = selectedItem === p.name;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedItem(p.name);
                            setAmount(String(p.priceUsdc));
                          }}
                          className="flex w-full items-center justify-between py-3 text-left text-sm"
                          style={{ borderColor: 'var(--color-rule)' }}
                        >
                          <span
                            className={active ? 'font-semibold' : 'font-normal'}
                            style={{ color: active ? 'var(--color-print)' : 'var(--color-muted)' }}
                          >
                            {p.name}
                          </span>
                          <span
                            className="fig text-xs font-medium"
                            style={{ color: active ? 'var(--color-accent-2)' : 'var(--color-print)' }}
                          >
                            ${p.priceUsdc.toFixed(2)}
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
                  Payment rail
                </div>
                <div className="coral-groove-full mt-2">
                  {(
                    [
                      { id: 'xlm-direct', label: 'XLM direct' },
                      { id: 'usdc', label: 'Circle USDC' },
                      { id: 'xlm-path', label: 'XLM → USDC DEX' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-active={payRail === opt.id}
                      onClick={() => setPayRail(opt.id)}
                      className="coral-groove-item"
                      style={{ minHeight: 36, padding: '0 8px', fontSize: '0.75rem' }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {payRail === 'xlm-path' && pathQuote ? (
                  <p className="fig mt-2 text-xs" style={{ color: 'var(--color-accent-2)' }}>
                    {pathQuote.available && pathQuote.sourceXlm
                      ? `Live Horizon DEX: ~${pathQuote.sourceXlm} XLM → exact ${amount} USDC`
                      : pathQuote.note || 'Checking Horizon DEX liquidity…'}
                  </p>
                ) : null}
              </div>

              <p className="text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                Direct checkout settles immediately on Stellar (~5s finality) and verifies the
                ledger hash before issuing your receipt. See{' '}
                <Link
                  href="/proof"
                  className="underline underline-offset-4"
                  style={{ color: 'var(--color-print)', textDecorationColor: 'var(--color-accent-2)' }}
                >
                  SpendPolicyVault escrow proofs
                </Link>{' '}
                for 60-minute Soroban escrow.
              </p>

              {error ? (
                <div
                  className="rounded-[6px] border px-4 py-2.5 text-xs"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-paid)',
                    color: 'var(--color-paid)',
                  }}
                >
                  {error}
                </div>
              ) : null}

              <button
                type="button"
                disabled={busy || (payRail === 'xlm-path' && !pathQuote?.available)}
                onClick={() => void handlePay()}
                className="coral-btn-ink w-full"
              >
                <Wallet className="h-4 w-4" />
                {busy
                  ? 'Confirming on Stellar…'
                  : address
                    ? `Pay ${amount} ${payRail === 'xlm-direct' ? 'XLM' : 'USDC'} on ${network}`
                    : 'Connect wallet to pay'}
              </button>
            </div>
          </section>

          <aside className="coral-stock flex flex-col items-center justify-center p-6 text-center lg:col-span-5">
            <h2 className="font-display text-xl" style={{ color: 'var(--color-print)' }}>
              Scan with any Stellar wallet
            </h2>
            <p className="mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
              SEP-7 request for {selectedItem} ({amount}{' '}
              {payRail === 'xlm-direct' ? 'XLM' : 'USDC'}).
            </p>
            <div className="mt-5">
              <QrCodeBox value={sep7Uri} size={188} label={shop.federationAddress} />
            </div>
            <p className="mt-4 text-xs" style={{ color: 'var(--color-muted)' }}>
              No customer signup required.
            </p>
          </aside>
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
