'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Printer,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { QrCodeBox } from '@/components/qr-code-box';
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
        <section className="dusk-well p-6 sm:p-10">
          <div className="dusk-well-card p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--color-accent-deep)' }}>
                  <CheckCircle2 className="h-4 w-4" />
                  Confirmed on Stellar
                </div>
                <h1 className="mt-1.5 font-display text-3xl font-medium" style={{ color: 'var(--color-well-ink)' }}>
                  On-chain receipt
                </h1>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="no-print inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
                style={{ background: 'var(--color-well-ink)', color: 'var(--color-card)' }}
              >
                <Printer className="h-4 w-4" />
                Print receipt
              </button>
            </div>

            <dl className="mt-6 divide-y border-y text-sm" style={{ borderColor: 'var(--color-well-rule)' }}>
              <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-well-rule)' }}>
                <dt style={{ color: 'var(--color-well-muted)' }}>Receipt</dt>
                <dd className="font-mono text-xs" style={{ color: 'var(--color-well-ink)' }}>{receipt.orderId}</dd>
              </div>
              <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-well-rule)' }}>
                <dt style={{ color: 'var(--color-well-muted)' }}>Merchant</dt>
                <dd className="font-medium" style={{ color: 'var(--color-well-ink)' }}>
                  {shop.name} ({shop.federationAddress})
                </dd>
              </div>
              <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-well-rule)' }}>
                <dt style={{ color: 'var(--color-well-muted)' }}>Item</dt>
                <dd style={{ color: 'var(--color-well-ink)' }}>{selectedItem}</dd>
              </div>
              <div className="flex justify-between py-3.5" style={{ borderColor: 'var(--color-well-rule)' }}>
                <dt style={{ color: 'var(--color-well-muted)' }}>Amount</dt>
                <dd className="font-mono font-semibold num" style={{ color: 'var(--color-well-ink)' }}>
                  {amount} {payRail === 'xlm-direct' ? 'XLM' : 'USDC'}
                </dd>
              </div>
              <div className="flex justify-between py-3.5">
                <dt style={{ color: 'var(--color-well-muted)' }}>Ledger transaction</dt>
                <dd>
                  <a
                    href={receipt.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs font-semibold underline"
                    style={{ color: 'var(--color-accent-deep)' }}
                  >
                    {shortKey(receipt.txHash, 10, 8)}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </dd>
              </div>
            </dl>
          </div>
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="dusk-panel p-6 sm:p-7 lg:col-span-7">
            <div className="flex items-start justify-between gap-3 border-b pb-5" style={{ borderColor: 'var(--color-rule)' }}>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--color-accent)' }}>
                  <ShieldCheck className="h-4 w-4" />
                  Confirmation of payee verified
                </div>
                <h1 className="mt-1.5 font-display text-2xl font-medium" style={{ color: 'var(--color-ink)' }}>
                  {shop.name}
                </h1>
                <div className="mt-0.5 font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
                  {shop.federationAddress} → {shortKey(shop.payoutAddress, 7, 5)}
                </div>
              </div>
              <span className="text-xs" style={{ color: 'var(--color-muted)' }}>{shop.city}</span>
            </div>

            <div className="mt-6 space-y-5">
              {shop.products.length > 0 ? (
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Select item
                  </div>
                  <div className="mt-2 divide-y border-y" style={{ borderColor: 'var(--color-rule)' }}>
                    {shop.products.map((p) => {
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
                          <span className="flex items-center gap-2.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{
                                background: 'var(--color-accent)',
                                opacity: active ? 1 : 0.2,
                              }}
                            />
                            <span style={{ color: active ? 'var(--color-ink)' : 'var(--color-ink-2)' }}>
                              {p.name}
                            </span>
                          </span>
                          <span className="font-mono text-xs font-medium num" style={{ color: 'var(--color-ink)' }}>
                            ${p.priceUsdc.toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div>
                <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                  Payment rail
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs font-medium">
                  {(
                    [
                      { id: 'xlm-direct', label: 'XLM direct' },
                      { id: 'usdc', label: 'Circle USDC' },
                      { id: 'xlm-path', label: 'XLM → USDC DEX' },
                    ] as const
                  ).map((opt) => {
                    const active = payRail === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPayRail(opt.id)}
                        className="rounded-full py-2.5 transition-colors"
                        style={{
                          background: active
                            ? 'var(--color-accent)'
                            : 'color-mix(in oklab, var(--color-light) 6%, transparent)',
                          color: active ? 'var(--color-accent-ink)' : 'var(--color-ink-2)',
                          border: active ? '0' : '1px solid var(--color-rule)',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {payRail === 'xlm-path' && pathQuote ? (
                  <p className="mt-2 font-mono text-xs num" style={{ color: 'var(--color-accent)' }}>
                    {pathQuote.available && pathQuote.sourceXlm
                      ? `Live Horizon DEX: ~${pathQuote.sourceXlm} XLM → exact ${amount} USDC`
                      : pathQuote.note || 'Checking Horizon DEX liquidity…'}
                  </p>
                ) : null}
              </div>

              <p className="text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                Direct checkout settles immediately on Stellar (~5s finality) and verifies the
                ledger hash before issuing your receipt. See{' '}
                <Link href="/proof" className="underline" style={{ color: 'var(--color-accent)' }}>
                  SpendPolicyVault escrow proofs
                </Link>{' '}
                for 60-minute Soroban escrow.
              </p>

              {error ? (
                <div
                  className="rounded-xl px-4 py-2.5 text-xs"
                  style={{
                    background: 'color-mix(in oklab, var(--color-accent-2) 14%, transparent)',
                    color: 'var(--color-accent-2)',
                  }}
                >
                  {error}
                </div>
              ) : null}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePay()}
                className="dusk-btn-primary w-full"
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

          {/* Warm Bone Well for Scannable SEP-7 QR */}
          <aside className="dusk-well flex flex-col items-center justify-center p-6 text-center lg:col-span-5">
            <h2 className="font-display text-xl font-medium" style={{ color: 'var(--color-well-ink)' }}>
              Scan with any Stellar wallet
            </h2>
            <p className="mt-1 text-xs" style={{ color: 'var(--color-well-muted)' }}>
              SEP-7 request for {selectedItem} ({amount}{' '}
              {payRail === 'xlm-direct' ? 'XLM' : 'USDC'}).
            </p>
            <div className="mt-5">
              <QrCodeBox value={sep7Uri} size={188} label={shop.federationAddress} />
            </div>
            <p className="mt-4 text-xs" style={{ color: 'var(--color-well-muted)' }}>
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
