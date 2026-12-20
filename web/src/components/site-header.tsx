'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { KeyRound, ShieldCheck, Wallet, X, Copy, Check, LogOut } from 'lucide-react';
import { useStellarWallet } from './stellar-wallet-provider';
import { shortKey } from '@/lib/stellar';

const NAV_ITEMS = [
  { href: '/', label: 'Overview' },
  { href: '/app', label: 'Wallet' },
  { href: '/ai', label: 'AI Guard' },
  { href: '/shops', label: 'Shops' },
  { href: '/proof', label: 'Proof' },
];

export function SiteHeader() {
  const pathname = usePathname();
  const {
    network,
    setNetwork,
    address,
    walletMode,
    balances,
    connectModalOpen,
    setConnectModalOpen,
    connectFreighter,
    createEmbeddedWallet,
    importEmbeddedWallet,
    disconnect,
  } = useStellarWallet();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importSecret, setImportSecret] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  async function handleFreighter() {
    setBusy(true);
    setError(null);
    try {
      await connectFreighter();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Freighter connection failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateEmbedded() {
    setBusy(true);
    setError(null);
    try {
      await createEmbeddedWallet(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Wallet creation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await importEmbeddedWallet(importSecret);
      setImportSecret('');
      setShowImport(false);
    } catch {
      setError('Invalid Stellar secret key (must start with S…).');
    } finally {
      setBusy(false);
    }
  }

  function copyAddress() {
    if (!address) return;
    navigator.clipboard.writeText(address).catch(() => {});
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1600);
  }

  return (
    <>
      <header className="no-print sticky top-0 z-40 border-b border-[#e6e4de] bg-[#fbfbfa]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-7">
            <Link href="/" className="flex items-center gap-2.5 text-[#111315]">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0a5c4a] text-sm font-bold text-white font-display">
                S
              </span>
              <span className="font-display text-lg font-semibold tracking-tight">
                StelPay
              </span>
            </Link>

            <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === '/'
                    ? pathname === '/'
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#e8f5f1] text-[#0a5c4a]'
                        : 'text-[#4a5159] hover:bg-[#f4f3ee] hover:text-[#111315]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              role="group"
              aria-label="Stellar network switcher"
              className="flex items-center rounded-lg border border-[#e6e4de] bg-white p-0.5 text-xs font-medium"
            >
              <button
                type="button"
                onClick={() => setNetwork('mainnet')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  network === 'mainnet'
                    ? 'bg-[#111315] text-white'
                    : 'text-[#4a5159] hover:text-[#111315]'
                }`}
              >
                Mainnet
              </button>
              <button
                type="button"
                onClick={() => setNetwork('testnet')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  network === 'testnet'
                    ? 'bg-[#0a5c4a] text-white'
                    : 'text-[#4a5159] hover:text-[#111315]'
                }`}
              >
                Testnet
              </button>
            </div>

            {address ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={copyAddress}
                  title="Copy Stellar public key"
                  className="flex items-center gap-2 rounded-lg border border-[#d4d1c8] bg-white px-3 py-1.5 text-xs font-medium text-[#111315] hover:border-[#0a5c4a]"
                >
                  <span className="h-2 w-2 rounded-full bg-[#0a5c4a]" />
                  <span className="font-mono">{shortKey(address, 5, 4)}</span>
                  <span className="hidden text-[#5b626b] tabular-nums sm:inline">
                    · {balances.xlm} XLM
                  </span>
                  {copiedKey ? (
                    <Check className="h-3.5 w-3.5 text-[#0a5c4a]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[#5b626b]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={disconnect}
                  title="Disconnect wallet"
                  aria-label="Disconnect wallet"
                  className="rounded-lg border border-[#e6e4de] bg-white p-1.5 text-[#5b626b] hover:border-[#b91c1c] hover:text-[#b91c1c]"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setConnectModalOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0a5c4a] px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#084839]"
              >
                <Wallet className="h-4 w-4" />
                <span>Connect Wallet</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile sub-navigation */}
        <nav
          aria-label="Mobile"
          className="flex items-center gap-1 overflow-x-auto border-t border-[#e6e4de] px-4 py-2 md:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium ${
                  active ? 'bg-[#e8f5f1] text-[#0a5c4a]' : 'text-[#4a5159]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {connectModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111315]/45 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#e6e4de] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="connect-modal-title" className="font-display text-xl font-semibold text-[#111315]">
                  Connect to Stellar
                </h2>
                <p className="mt-1 text-sm text-[#4a5159]">
                  Non-custodial signing on Stellar Mainnet &amp; Testnet. Your keys never touch our server.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConnectModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[#5b626b] hover:bg-[#f4f3ee] hover:text-[#111315]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error ? (
              <div className="mt-4 rounded-xl border border-[#fecaca] bg-[#fee2e2] px-3.5 py-2.5 text-sm text-[#991b1b]">
                {error}
              </div>
            ) : null}

            <div className="mt-5 space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleFreighter}
                className="flex w-full items-center justify-between rounded-xl border border-[#d4d1c8] bg-white px-4 py-3.5 text-left transition-colors hover:border-[#0a5c4a] hover:bg-[#fbfbfa] disabled:opacity-60"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#f4f3ee] text-[#111315]">
                    <ShieldCheck className="h-5 w-5 text-[#0a5c4a]" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-[#111315]">Freighter Browser Wallet</div>
                    <div className="text-xs text-[#5b626b]">
                      Recommended for Stellar Mainnet USDC &amp; XLM
                    </div>
                  </div>
                </div>
                <span className="text-xs font-medium text-[#0a5c4a]">Connect</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleCreateEmbedded}
                className="flex w-full items-center justify-between rounded-xl border border-[#0a5c4a] bg-[#e8f5f1]/60 px-4 py-3.5 text-left transition-colors hover:bg-[#e8f5f1] disabled:opacity-60"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0a5c4a] text-white">
                    <KeyRound className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-[#111315]">
                      Testnet Demo Wallet (+10,000 Testnet XLM)
                    </div>
                    <div className="text-xs text-[#4a5159]">
                      Ephemeral session keypair auto-funded by SDF Friendbot (Testnet only)
                    </div>
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#0a5c4a]">
                  {busy ? 'Creating…' : 'Create'}
                </span>
              </button>
            </div>

            <div className="mt-4 border-t border-[#e6e4de] pt-4">
              {!showImport ? (
                <button
                  type="button"
                  onClick={() => setShowImport(true)}
                  className="text-xs font-medium text-[#4a5159] underline decoration-[#d4d1c8] underline-offset-4 hover:text-[#111315]"
                >
                  Import an existing Stellar secret key (local browser only)
                </button>
              ) : (
                <form onSubmit={handleImport} className="space-y-2.5">
                  <label className="block text-xs font-medium text-[#4a5159]">
                    Stellar Secret Key (S…)
                  </label>
                  <input
                    type="password"
                    value={importSecret}
                    onChange={(e) => setImportSecret(e.target.value)}
                    placeholder="S…"
                    className="w-full rounded-lg border border-[#d4d1c8] px-3 py-2 font-mono text-xs text-[#111315] focus:border-[#0a5c4a] focus:outline-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowImport(false)}
                      className="rounded-lg px-3 py-1.5 text-xs font-medium text-[#4a5159]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy || !importSecret.trim()}
                      className="rounded-lg bg-[#111315] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                    >
                      Import Key
                    </button>
                  </div>
                </form>
              )}
            </div>

            {walletMode === 'embedded' ? (
              <p className="mt-3 text-xs text-[#5b626b]">
                Demo keypair is stored only in this tab&apos;s sessionStorage and restricted to
                Stellar Testnet. Use Freighter for Stellar Mainnet.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
