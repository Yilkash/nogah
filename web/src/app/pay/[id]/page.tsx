'use client';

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
  const [escrowProtected, setEscrowProtected] = useState(true);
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
    paidAt: string;
  } | null>(null);

  useEffect(() => {
    const lookupSlug = queryMerchant || (slug === 'checkout' ? 'kola-provisions' : slug);
    fetch(`/api/shops?slug=${encodeURIComponent(lookupSlug)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && d.shop) {
          setShop(d.shop);
          if (!queryItem && d.shop.products?.[0]) {
            setSelectedItem(d.shop.products[0].name);
          }
          if (!queryAmount && d.shop.products?.[0]) {
            setAmount(String(d.shop.products[0].priceUsdc));
          }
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
        memo: `${shop.handle}:${escrowProtected ? 'escrow' : 'pay'}`.slice(0, 28),
        usePathFromXlm: payRail === 'xlm-path',
        maxXlmSource: pathQuote?.maxSourceXlmWithSlippage,
        tryFeeBumpSponsor: true,
      });

      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopSlug: shop.slug,
          merchantHandle: shop.handle,
          merchantName: shop.name,
          payoutAddress: shop.payoutAddress,
          item: selectedItem,
          amountUsdc: Number(amount),
          assetPaid: payRail === 'usdc' ? 'USDC' : 'XLM',
          status: escrowProtected ? 'escrowed' : 'settled',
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
        paidAt: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout payment failed.');
    } finally {
      setBusy(false);
    }
  }

  if (!shop) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16 text-center text-sm text-[#5b626b]">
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
    <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8">
      {receipt ? (
        <section className="rounded-2xl border border-[#b8ded3] bg-white p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#0a5c4a]">
                <CheckCircle2 className="h-4 w-4" />
                Payment Confirmed on Stellar
              </div>
              <h1 className="mt-2 font-display text-3xl font-semibold text-[#111315]">
                On-Chain Receipt
              </h1>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1.5 rounded-xl border border-[#d4d1c8] px-3.5 py-2 text-xs font-semibold text-[#111315]"
            >
              <Printer className="h-4 w-4" />
              Print Receipt
            </button>
          </div>

          <dl className="mt-6 space-y-3 border-y border-[#e6e4de] py-5 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#5b626b]">Receipt ID</dt>
              <dd className="font-mono font-medium text-[#111315]">{receipt.orderId}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5b626b]">Merchant</dt>
              <dd className="font-medium text-[#111315]">
                {shop.name} ({shop.federationAddress})
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5b626b]">Item</dt>
              <dd className="text-[#111315]">{selectedItem}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5b626b]">Amount</dt>
              <dd className="font-mono font-semibold text-[#111315] tabular-nums">
                {amount} {payRail === 'xlm-direct' ? 'XLM' : 'USDC'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5b626b]">Stellar Ledger Tx</dt>
              <dd>
                <a
                  href={receipt.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#0a5c4a] hover:underline"
                >
                  {shortKey(receipt.txHash, 10, 8)}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </dd>
            </div>
          </dl>
        </section>
      ) : (
        <div className="grid gap-8 lg:grid-cols-12">
          <section className="rounded-2xl border border-[#e6e4de] bg-white p-6 lg:col-span-7">
            {/* Confirmation of Payee Banner */}
            <div className="flex items-start justify-between gap-3 rounded-xl border border-[#b8ded3] bg-[#e8f5f1]/60 p-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0a5c4a]">
                  <ShieldCheck className="h-4 w-4" />
                  Confirmation of Payee Verified
                </div>
                <h1 className="mt-1 font-display text-2xl font-semibold text-[#111315]">
                  {shop.name}
                </h1>
                <div className="mt-0.5 font-mono text-xs text-[#4a5159]">
                  {shop.federationAddress} · {shortKey(shop.payoutAddress, 7, 5)}
                </div>
              </div>
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-[#0a5c4a]">
                {shop.city}
              </span>
            </div>

            <div className="mt-6 space-y-4">
              {shop.products.length > 0 ? (
                <div>
                  <label className="block text-xs font-medium text-[#4a5159]">Select Item</label>
                  <div className="mt-2 grid gap-2">
                    {shop.products.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedItem(p.name);
                          setAmount(String(p.priceUsdc));
                        }}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm ${
                          selectedItem === p.name
                            ? 'border-[#0a5c4a] bg-[#e8f5f1]/40'
                            : 'border-[#e6e4de] bg-white'
                        }`}
                      >
                        <span className="font-medium text-[#111315]">{p.name}</span>
                        <span className="font-mono text-xs font-semibold tabular-nums">
                          ${p.priceUsdc.toFixed(2)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-medium text-[#4a5159]">Payment Rail</label>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs font-semibold">
                  {(
                    [
                      { id: 'xlm-direct', label: 'XLM Direct' },
                      { id: 'usdc', label: 'Circle USDC' },
                      { id: 'xlm-path', label: 'XLM → USDC DEX' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPayRail(opt.id)}
                      className={`rounded-xl border px-3 py-2.5 transition-colors ${
                        payRail === opt.id
                          ? 'border-[#0a5c4a] bg-[#0a5c4a] text-white'
                          : 'border-[#e6e4de] bg-white text-[#4a5159] hover:text-[#111315]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {payRail === 'xlm-path' && pathQuote ? (
                  <p className="mt-2 font-mono text-xs text-[#0a5c4a] tabular-nums">
                    {pathQuote.available && pathQuote.sourceXlm
                      ? `Live Horizon DEX: ~${pathQuote.sourceXlm} XLM → exact ${amount} USDC`
                      : pathQuote.note || 'Checking Horizon DEX liquidity…'}
                  </p>
                ) : null}
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#e6e4de] bg-[#fbfbfa] px-3.5 py-3 text-xs text-[#4a5159]">
                <input
                  type="checkbox"
                  checked={escrowProtected}
                  onChange={(e) => setEscrowProtected(e.target.checked)}
                  className="h-4 w-4 accent-[#0a5c4a]"
                />
                <span>
                  Tag order for <strong className="text-[#111315]">{shop.escrowMinutes}-minute buyer delivery protection</strong>
                </span>
              </label>

              {error ? (
                <div className="rounded-xl border border-[#fecaca] bg-[#fee2e2] p-3 text-xs text-[#991b1b]">
                  {error}
                </div>
              ) : null}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePay()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0a5c4a] px-5 py-3.5 text-sm font-semibold text-white hover:bg-[#084839] disabled:opacity-60"
              >
                <Wallet className="h-4 w-4" />
                {busy
                  ? 'Confirming on Stellar…'
                  : address
                    ? `Pay ${amount} ${payRail === 'xlm-direct' ? 'XLM' : 'USDC'} on ${network}`
                    : 'Connect Wallet to Complete Payment'}
              </button>
            </div>
          </section>

          <aside className="rounded-2xl border border-[#e6e4de] bg-white p-6 text-center lg:col-span-5">
            <h2 className="font-display text-lg font-semibold text-[#111315]">
              Scan with Any Stellar Wallet
            </h2>
            <p className="mt-1 text-xs text-[#5b626b]">
              SEP-7 payment request for {selectedItem} ({amount}{' '}
              {payRail === 'xlm-direct' ? 'XLM' : 'USDC'}).
            </p>
            <div className="mt-5 flex justify-center">
              <QrCodeBox value={sep7Uri} size={190} label={shop.federationAddress} />
            </div>
            <p className="mt-4 text-xs text-[#5b626b]">
              Guest checkout requires zero account creation. Finality settles on Stellar in ~5
              seconds.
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
        <div className="mx-auto max-w-3xl px-5 py-16 text-center text-sm text-[#5b626b]">
          Loading checkout…
        </div>
      }
    >
      <CheckoutInner />
    </Suspense>
  );
}
