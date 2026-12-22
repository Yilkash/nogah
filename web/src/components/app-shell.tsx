'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  FileCheck2,
  KeyRound,
  LogOut,
  Menu,
  ShieldCheck,
  Store,
  Terminal,
  Wallet,
  X,
} from 'lucide-react';
import { useStellarWallet } from './stellar-wallet-provider';
import { shortKey } from '@/lib/stellar';

const WORKSPACE_NAV = [
  { href: '/app', label: 'Wallet', icon: Wallet },
  { href: '/ai', label: 'AI guard lab', icon: Terminal },
  { href: '/shops', label: 'Merchant studio', icon: Store },
  { href: '/proof', label: 'Proof ledger', icon: FileCheck2 },
];

function NogahMark() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M8 0.75L9.75 6.25L15.25 8L9.75 9.75L8 15.25L6.25 9.75L0.75 8L6.25 6.25L8 0.75Z"
        fill="var(--color-accent-2)"
      />
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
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

  const isLanding = pathname === '/';
  const isCheckout = pathname.startsWith('/pay/');

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  // Connect modal state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importSecret, setImportSecret] = useState('');
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  function copyAddress() {
    if (!address) return;
    navigator.clipboard.writeText(address).catch(() => {});
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1600);
  }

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

  function handleDisconnect() {
    disconnect();
    if (!isLanding && !isCheckout) {
      router.push('/');
    }
  }

  return (
    <>
      {isLanding ? (
        /* MARKETING CHROME — Daylight Coral felt-desk header */
        <div className="flex min-h-screen flex-col">
          <header
            className="no-print sticky top-0 z-[300] border-b"
            style={{
              background: 'color-mix(in oklab, var(--color-desk) 92%, transparent)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              borderColor: 'var(--color-rule)',
            }}
          >
            <div className="coral-container flex h-[72px] items-center justify-between gap-6">
              <Link
                href="/"
                aria-label="Nogah home"
                className="inline-flex items-center gap-2 font-display text-[1.25rem] font-semibold tracking-tight"
                style={{ color: 'var(--color-ink)' }}
              >
                <NogahMark />
                <span>Nogah</span>
              </Link>

              <nav aria-label="Primary" className="hidden items-center gap-8 md:flex">
                {[
                  { href: '#how-it-works', label: 'How it settles' },
                  { href: '/ai', label: 'AI guard' },
                  { href: '/shops', label: 'Merchants' },
                  { href: '/proof', label: 'Proof' },
                ].map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="text-[0.9375rem] font-medium transition-colors hover:underline"
                    style={{
                      color: 'var(--color-ink-2)',
                      textDecorationColor: 'var(--color-accent-2)',
                      textUnderlineOffset: '0.22em',
                    }}
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>

              <div className="flex items-center gap-3">
                {address ? (
                  <Link
                    href="/app"
                    className="coral-btn-ink"
                    style={{ minHeight: 40, padding: '0 18px', fontSize: '0.875rem' }}
                  >
                    <span>Open dashboard</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setConnectModalOpen(true);
                    }}
                    className="coral-btn-card"
                    style={{ minHeight: 40, padding: '0 18px', fontSize: '0.875rem' }}
                  >
                    Connect wallet
                  </button>
                )}
              </div>
            </div>
          </header>

          <main className="flex-1">{children}</main>
        </div>
      ) : isCheckout ? (
        /* FOCUSED DAYLIGHT GUEST CHECKOUT SHELL */
        <div className="flex min-h-screen flex-col" style={{ background: 'var(--color-paper)' }}>
          <header
            className="no-print border-b"
            style={{ borderColor: 'var(--color-rule)', background: 'var(--color-cotton)' }}
          >
            <div className="coral-container flex h-16 items-center justify-between gap-4">
              <Link
                href="/"
                className="inline-flex items-center gap-2 font-display text-lg font-semibold"
                style={{ color: 'var(--color-ink)' }}
              >
                <NogahMark />
                <span>Nogah checkout</span>
              </Link>
              <div className="flex items-center gap-3">
                <div className="coral-groove" role="group" aria-label="Network switcher">
                  {(['mainnet', 'testnet'] as const).map((netKey) => (
                    <button
                      key={netKey}
                      type="button"
                      data-active={network === netKey}
                      onClick={() => setNetwork(netKey)}
                      className="coral-groove-item capitalize"
                      style={{ minHeight: 30, padding: '0 12px', fontSize: '0.75rem' }}
                    >
                      {netKey}
                    </button>
                  ))}
                </div>
                {address ? (
                  <Link
                    href="/app"
                    className="coral-btn-card fig"
                    style={{ minHeight: 36, padding: '0 14px', fontSize: '0.75rem' }}
                  >
                    {shortKey(address, 5, 4)}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setConnectModalOpen(true);
                    }}
                    className="coral-btn-ink"
                    style={{ minHeight: 36, padding: '0 16px', fontSize: '0.8125rem' }}
                  >
                    Connect wallet
                  </button>
                )}
              </div>
            </div>
          </header>
          <main className="flex-1">{children}</main>
        </div>
      ) : (
        /* OPERATE-MODE DAYLIGHT MERCURY-CALM SIDEBAR SHELL (/app, /ai, /shops, /proof) */
        <div className="flex min-h-screen" style={{ background: 'var(--color-paper)' }}>
          {/* Desktop Daylight Sidebar */}
          <aside
            className="no-print sticky top-0 hidden h-screen w-[228px] shrink-0 flex-col justify-between border-r px-3.5 py-4 lg:flex"
            style={{
              background: 'var(--color-cotton)',
              borderColor: 'var(--color-rule)',
            }}
          >
            <div>
              <Link
                href="/"
                aria-label="Nogah home"
                className="inline-flex items-center gap-2 px-2.5 font-display text-[1.15rem] font-semibold"
                style={{ color: 'var(--color-ink)' }}
              >
                <NogahMark />
                <span>Nogah</span>
              </Link>

              <nav aria-label="Workspace navigation" className="mt-7 space-y-1">
                {WORKSPACE_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="flex items-center justify-between rounded-[6px] border px-3 py-2 text-sm font-medium transition-colors"
                      style={{
                        background: active ? 'var(--color-accent-wash)' : 'transparent',
                        borderColor: active ? 'var(--color-rule-2)' : 'transparent',
                        color: active ? 'var(--color-ink)' : 'var(--color-muted)',
                      }}
                    >
                      <span className="flex items-center gap-3">
                        <Icon
                          className="h-4 w-4"
                          style={{ color: active ? 'var(--color-accent)' : 'var(--color-muted)' }}
                        />
                        {item.label}
                      </span>
                    </Link>
                  );
                })}
              </nav>

              <div className="mt-6 border-t pt-5" style={{ borderColor: 'var(--color-rule)' }}>
                <Link
                  href="/pay/kola-provisions"
                  className="flex items-center justify-between px-3 py-2 text-sm transition-colors hover:underline"
                  style={{
                    color: 'var(--color-muted)',
                    textDecorationColor: 'var(--color-accent-2)',
                  }}
                >
                  <span>Guest checkout</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {/* Sidebar Account Footer */}
            <div className="space-y-3 border-t pt-5" style={{ borderColor: 'var(--color-rule)' }}>
              <div className="coral-groove-full" role="group" aria-label="Stellar network switcher">
                {(['mainnet', 'testnet'] as const).map((netKey) => (
                  <button
                    key={netKey}
                    type="button"
                    data-active={network === netKey}
                    onClick={() => setNetwork(netKey)}
                    className="coral-groove-item capitalize"
                    style={{ minHeight: 32, padding: '0 8px', fontSize: '0.8125rem' }}
                  >
                    {netKey}
                  </button>
                ))}
              </div>

              {address ? (
                <div className="coral-stock p-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={copyAddress}
                      className="fig flex items-center gap-1.5 text-xs"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {shortKey(address, 5, 4)}
                      {copiedKey ? (
                        <Check className="h-3.5 w-3.5" style={{ color: 'var(--color-accent-2)' }} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" style={{ color: 'var(--color-muted)' }} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      aria-label="Disconnect wallet"
                      title="Disconnect wallet"
                      className="rounded p-1 transition-opacity hover:opacity-70"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between text-xs">
                    <span style={{ color: 'var(--color-muted)' }}>
                      {walletMode === 'freighter' ? 'Freighter' : 'Testnet session'}
                    </span>
                    <span className="fig font-medium" style={{ color: 'var(--color-ink)' }}>
                      {balances.xlm} XLM
                    </span>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setConnectModalOpen(true);
                  }}
                  className="coral-btn-ink w-full"
                  style={{ minHeight: 42, fontSize: '0.875rem' }}
                >
                  Connect wallet
                </button>
              )}
            </div>
          </aside>

          {/* Main Dashboard Column */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Mobile Header */}
            <header
              className="no-print sticky top-0 z-[200] flex h-16 items-center justify-between border-b px-4 lg:hidden"
              style={{
                background: 'var(--color-cotton)',
                borderColor: 'var(--color-rule)',
              }}
            >
              <Link
                href="/"
                className="inline-flex items-center gap-2 font-display text-lg font-semibold"
                style={{ color: 'var(--color-ink)' }}
              >
                <NogahMark />
                <span>Nogah</span>
              </Link>
              <div className="flex items-center gap-2">
                {address ? (
                  <button
                    type="button"
                    onClick={copyAddress}
                    className="coral-btn-card fig"
                    style={{ minHeight: 34, padding: '0 12px', fontSize: '0.75rem' }}
                  >
                    {shortKey(address, 4, 4)}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setConnectModalOpen(true);
                    }}
                    className="coral-btn-ink"
                    style={{ minHeight: 34, padding: '0 14px', fontSize: '0.8125rem' }}
                  >
                    Connect
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Toggle navigation menu"
                  onClick={() => setMobileNavOpen((v) => !v)}
                  className="rounded-md p-2"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
              </div>
            </header>

            {mobileNavOpen ? (
              <div
                className="no-print border-b px-4 py-3 lg:hidden"
                style={{ background: 'var(--color-paper-2)', borderColor: 'var(--color-rule)' }}
              >
                <div className="flex flex-col gap-1">
                  {WORKSPACE_NAV.map((item) => {
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`rounded-md px-3 py-2 text-sm font-medium ${active ? 'coral-stock' : ''}`}
                        style={{ color: active ? 'var(--color-ink)' : 'var(--color-muted)' }}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <main className="flex-1">{children}</main>
          </div>
        </div>
      )}

      {/* CONNECT WALLET MODAL (Cotton stationery card) */}
      {connectModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-modal-title"
          className="fixed inset-0 z-[400] flex items-center justify-center p-4"
          style={{
            background: 'color-mix(in oklab, var(--color-ink) 40%, transparent)',
            backdropFilter: 'blur(4px)',
          }}
        >
          <div className="coral-stock w-full max-w-md p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="connect-modal-title"
                  className="font-display text-2xl font-semibold"
                  style={{ color: 'var(--color-ink)' }}
                >
                  Connect to Nogah
                </h2>
                <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                  Non-custodial signing on Stellar Mainnet or Testnet. Connecting opens your Wallet
                  dashboard directly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConnectModalOpen(false)}
                aria-label="Close modal"
                className="rounded-md p-1.5"
                style={{ color: 'var(--color-muted)' }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error ? (
              <div
                className="mt-4 rounded-md border px-3.5 py-2.5 text-sm"
                style={{
                  borderColor: 'var(--color-accent-2)',
                  color: 'var(--color-accent-2)',
                  background: 'var(--color-paper)',
                }}
              >
                {error}
              </div>
            ) : null}

            <div className="mt-5 space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFreighter()}
                className="coral-btn-ink flex w-full items-center justify-between px-4 py-3.5 text-left"
                style={{ minHeight: 64 }}
              >
                <span className="flex items-center gap-3">
                  <ShieldCheck className="h-5 w-5 shrink-0" />
                  <span>
                    <span className="block text-sm font-medium">Freighter browser wallet</span>
                    <span className="block text-xs opacity-75">Stellar Mainnet USDC and XLM</span>
                  </span>
                </span>
                <span className="text-xs font-medium">Connect</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreateEmbedded()}
                className="coral-btn-card flex w-full items-center justify-between px-4 py-3.5 text-left"
                style={{ minHeight: 64 }}
              >
                <span className="flex items-center gap-3">
                  <KeyRound className="h-5 w-5 shrink-0" style={{ color: 'var(--color-accent-2)' }} />
                  <span>
                    <span className="block text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                      Testnet demo wallet (+10,000 XLM)
                    </span>
                    <span className="block text-xs" style={{ color: 'var(--color-muted)' }}>
                      Session key auto-funded by Friendbot
                    </span>
                  </span>
                </span>
                <span className="text-xs font-medium" style={{ color: 'var(--color-accent-2)' }}>
                  {busy ? 'Creating…' : 'Start'}
                </span>
              </button>
            </div>

            <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--color-rule)' }}>
              {!showImport ? (
                <button
                  type="button"
                  onClick={() => setShowImport(true)}
                  className="text-xs underline underline-offset-4"
                  style={{ color: 'var(--color-muted)' }}
                >
                  Import a Testnet secret key (session only)
                </button>
              ) : (
                <form onSubmit={(e) => void handleImport(e)} className="space-y-2.5">
                  <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                    Testnet secret key (S…)
                  </label>
                  <input
                    type="password"
                    value={importSecret}
                    onChange={(e) => setImportSecret(e.target.value)}
                    placeholder="S…"
                    className="coral-input fig text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowImport(false)}
                      className="px-3 py-1.5 text-xs"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy || !importSecret.trim()}
                      className="coral-btn-ink"
                      style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
                    >
                      Import
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
