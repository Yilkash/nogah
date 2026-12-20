'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  LogOut,
  Menu,
  ShieldCheck,
  Store,
  Terminal,
  Wallet,
  X,
  FileCheck2,
  ExternalLink,
} from 'lucide-react';
import { useStellarWallet } from './stellar-wallet-provider';
import { shortKey } from '@/lib/stellar';

const WORKSPACE_NAV = [
  { href: '/app', label: 'Wallet', icon: Wallet },
  { href: '/ai', label: 'AI Guard Lab', icon: Terminal },
  { href: '/shops', label: 'Merchant Studio', icon: Store },
  { href: '/proof', label: 'Proof Ledger', icon: FileCheck2 },
];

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

  const [scrolled, setScrolled] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  // Connect modal state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importSecret, setImportSecret] = useState('');
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
        /* MARKETING CHROME — Dusk transparent over horizon, turning frosted slate on scroll */
        <div className="flex min-h-screen flex-col">
          <header
            className="no-print fixed inset-x-0 top-0 z-[300] transition-colors duration-200"
            style={{
              background: scrolled
                ? 'color-mix(in oklab, var(--color-paper) 82%, transparent)'
                : 'transparent',
              backdropFilter: scrolled ? 'blur(18px) saturate(1.2)' : 'none',
              WebkitBackdropFilter: scrolled ? 'blur(18px) saturate(1.2)' : 'none',
              borderBottom: scrolled ? '1px solid var(--color-rule)' : '1px solid transparent',
            }}
          >
            <div className="dusk-container flex h-[72px] items-center justify-between gap-6">
              <Link
                href="/"
                aria-label="StelPay home"
                className="flex items-center gap-2.5 text-[1.0625rem] font-semibold tracking-tight"
                style={{ color: scrolled ? 'var(--color-ink)' : 'var(--color-day-ink)' }}
              >
                <span
                  className="h-3 w-3 rounded-full"
                  style={{
                    background: scrolled
                      ? 'radial-gradient(circle at 35% 35%, var(--color-accent-2), var(--color-accent))'
                      : 'var(--color-day-ink)',
                  }}
                />
                <span className="font-display">StelPay</span>
              </Link>

              <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
                {[
                  { href: '#rails', label: 'Rails' },
                  { href: '/ai', label: 'AI guard' },
                  { href: '/shops', label: 'Merchants' },
                  { href: '/proof', label: 'Proof' },
                ].map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="text-[0.9375rem] font-medium transition-opacity hover:opacity-75"
                    style={{ color: scrolled ? 'var(--color-ink-2)' : 'var(--color-day-ink)' }}
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>

              <div className="flex items-center gap-3">
                {address ? (
                  <Link href="/app" className="dusk-btn-primary">
                    <span>Open dashboard</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/app"
                      className="hidden text-[0.9375rem] font-medium transition-opacity hover:opacity-75 sm:inline"
                      style={{ color: scrolled ? 'var(--color-ink-2)' : 'var(--color-day-ink)' }}
                    >
                      Explore app
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setConnectModalOpen(true);
                      }}
                      className="dusk-btn-primary"
                    >
                      Connect wallet
                    </button>
                  </>
                )}
              </div>
            </div>
          </header>

          <main className="flex-1">{children}</main>
        </div>
      ) : isCheckout ? (
        /* FOCUSED GUEST CHECKOUT SHELL */
        <div className="flex min-h-screen flex-col" style={{ background: 'var(--color-paper)' }}>
          <header
            className="no-print border-b"
            style={{ borderColor: 'var(--color-rule)', background: 'var(--color-paper-2)' }}
          >
            <div className="dusk-container flex h-16 items-center justify-between gap-4">
              <Link href="/" className="flex items-center gap-2.5 text-base font-semibold">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle at 35% 35%, var(--color-accent-2), var(--color-accent))',
                  }}
                />
                <span className="font-display">StelPay checkout</span>
              </Link>
              <div className="flex items-center gap-3">
                <div
                  role="group"
                  aria-label="Network switcher"
                  className="flex rounded-full p-0.5 text-xs font-medium"
                  style={{
                    background: 'var(--color-paper)',
                    border: '1px solid var(--color-rule)',
                  }}
                >
                  {(['mainnet', 'testnet'] as const).map((netKey) => (
                    <button
                      key={netKey}
                      type="button"
                      onClick={() => setNetwork(netKey)}
                      className="rounded-full px-3 py-1 capitalize transition-colors"
                      style={{
                        background: network === netKey ? 'var(--color-accent)' : 'transparent',
                        color: network === netKey ? 'var(--color-accent-ink)' : 'var(--color-muted)',
                      }}
                    >
                      {netKey}
                    </button>
                  ))}
                </div>
                {address ? (
                  <Link
                    href="/app"
                    className="rounded-full px-3.5 py-1.5 font-mono text-xs"
                    style={{
                      background: 'var(--color-paper)',
                      border: '1px solid var(--color-rule)',
                      color: 'var(--color-ink)',
                    }}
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
                    className="dusk-btn-primary"
                    style={{ minHeight: 38, padding: '0 16px', fontSize: '0.875rem' }}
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
        /* OPERATE-MODE DUSK DASHBOARD SHELL (/app, /ai, /shops, /proof) */
        <div className="flex min-h-screen" style={{ background: 'var(--color-paper)' }}>
          {/* Desktop Sidebar */}
          <aside
            className="no-print sticky top-0 hidden h-screen w-[256px] shrink-0 flex-col justify-between border-r px-5 py-6 lg:flex"
            style={{
              background: 'var(--color-paper-2)',
              borderColor: 'var(--color-rule)',
            }}
          >
            <div>
              <Link
                href="/"
                aria-label="StelPay home"
                className="flex items-center gap-2.5 px-2 text-[1.125rem] font-semibold"
                style={{ color: 'var(--color-ink)' }}
              >
                <span
                  className="h-3 w-3 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle at 35% 35%, var(--color-accent-2), var(--color-accent))',
                  }}
                />
                <span className="font-display">StelPay</span>
              </Link>

              <nav aria-label="Workspace navigation" className="mt-8 space-y-1">
                {WORKSPACE_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[0.9375rem] font-medium transition-colors"
                      style={{
                        background: active
                          ? 'color-mix(in oklab, var(--color-accent) 14%, transparent)'
                          : 'transparent',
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
                      {active ? (
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ background: 'var(--color-accent)' }}
                        />
                      ) : null}
                    </Link>
                  );
                })}
              </nav>

              <div
                className="mt-6 border-t pt-5"
                style={{ borderColor: 'var(--color-rule)' }}
              >
                <Link
                  href="/pay/kola-provisions"
                  className="flex items-center justify-between rounded-xl px-3.5 py-2 text-sm transition-colors hover:opacity-90"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <span>Guest checkout preview</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {/* Sidebar Account Footer */}
            <div
              className="space-y-3 border-t pt-5"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <div
                role="group"
                aria-label="Stellar network switcher"
                className="grid grid-cols-2 rounded-full p-0.5 text-xs font-medium"
                style={{
                  background: 'var(--color-paper)',
                  border: '1px solid var(--color-rule)',
                }}
              >
                {(['mainnet', 'testnet'] as const).map((netKey) => (
                  <button
                    key={netKey}
                    type="button"
                    onClick={() => setNetwork(netKey)}
                    className="rounded-full py-1.5 capitalize transition-colors"
                    style={{
                      background: network === netKey ? 'var(--color-accent)' : 'transparent',
                      color: network === netKey ? 'var(--color-accent-ink)' : 'var(--color-muted)',
                    }}
                  >
                    {netKey}
                  </button>
                ))}
              </div>

              {address ? (
                <div
                  className="rounded-xl p-3"
                  style={{
                    background: 'var(--color-paper)',
                    border: '1px solid var(--color-rule)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={copyAddress}
                      className="flex items-center gap-1.5 font-mono text-xs"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {shortKey(address, 5, 4)}
                      {copiedKey ? (
                        <Check className="h-3.5 w-3.5" style={{ color: 'var(--color-accent)' }} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" style={{ color: 'var(--color-muted)' }} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      aria-label="Disconnect wallet"
                      title="Disconnect wallet"
                      className="rounded-md p-1 transition-opacity hover:opacity-75"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between text-xs num">
                    <span style={{ color: 'var(--color-muted)' }}>
                      {walletMode === 'freighter' ? 'Freighter' : 'Testnet session'}
                    </span>
                    <span style={{ color: 'var(--color-ink-2)' }}>{balances.xlm} XLM</span>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setConnectModalOpen(true);
                  }}
                  className="dusk-btn-primary w-full"
                  style={{ minHeight: 42, fontSize: '0.875rem' }}
                >
                  Connect wallet
                </button>
              )}
            </div>
          </aside>

          {/* Main Dashboard Column */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Mobile Topbar */}
            <header
              className="no-print sticky top-0 z-[200] flex h-16 items-center justify-between border-b px-4 lg:hidden"
              style={{
                background: 'var(--color-paper-2)',
                borderColor: 'var(--color-rule)',
              }}
            >
              <Link href="/" className="flex items-center gap-2 font-display text-base font-semibold">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle at 35% 35%, var(--color-accent-2), var(--color-accent))',
                  }}
                />
                StelPay
              </Link>
              <div className="flex items-center gap-2">
                {address ? (
                  <button
                    type="button"
                    onClick={copyAddress}
                    className="rounded-full px-3 py-1 font-mono text-xs"
                    style={{
                      background: 'var(--color-paper)',
                      border: '1px solid var(--color-rule)',
                    }}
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
                    className="dusk-btn-primary"
                    style={{ minHeight: 34, padding: '0 14px', fontSize: '0.8125rem' }}
                  >
                    Connect
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Toggle navigation menu"
                  onClick={() => setMobileNavOpen((v) => !v)}
                  className="rounded-lg p-2"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
              </div>
            </header>

            {mobileNavOpen ? (
              <div
                className="no-print border-b px-4 py-3 lg:hidden"
                style={{
                  background: 'var(--color-paper-2)',
                  borderColor: 'var(--color-rule)',
                }}
              >
                <div className="flex flex-col gap-1">
                  {WORKSPACE_NAV.map((item) => {
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="rounded-lg px-3 py-2 text-sm font-medium"
                        style={{
                          background: active ? 'var(--color-paper-3)' : 'transparent',
                          color: active ? 'var(--color-ink)' : 'var(--color-muted)',
                        }}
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

      {/* CONNECT WALLET MODAL */}
      {connectModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-modal-title"
          className="fixed inset-0 z-[400] flex items-center justify-center p-4"
          style={{
            background: 'color-mix(in oklab, var(--color-shade) 72%, transparent)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <div className="dusk-glass w-full max-w-md p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="connect-modal-title"
                  className="font-display text-2xl font-medium"
                  style={{ color: 'var(--color-ink)' }}
                >
                  Connect to Stellar
                </h2>
                <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                  Sign non-custodially on Mainnet or Testnet. Connecting takes you straight to your
                  wallet dashboard.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConnectModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5"
                style={{ color: 'var(--color-muted)' }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error ? (
              <div
                className="mt-4 rounded-xl px-3.5 py-2.5 text-sm"
                style={{
                  background: 'color-mix(in oklab, var(--color-accent-2) 15%, transparent)',
                  color: 'var(--color-accent-2)',
                  border: '1px solid color-mix(in oklab, var(--color-accent-2) 32%, transparent)',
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
                className="flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left transition-colors disabled:opacity-55"
                style={{
                  background: 'color-mix(in oklab, var(--color-light) 6%, transparent)',
                  border: '1px solid var(--color-rule)',
                }}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-10 w-10 items-center justify-center rounded-lg"
                    style={{
                      background: 'color-mix(in oklab, var(--color-accent) 16%, transparent)',
                      color: 'var(--color-accent)',
                    }}
                  >
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                      Freighter browser wallet
                    </div>
                    <div className="text-xs" style={{ color: 'var(--color-muted)' }}>
                      Stellar Mainnet USDC &amp; XLM
                    </div>
                  </div>
                </div>
                <span className="text-xs font-semibold" style={{ color: 'var(--color-accent)' }}>
                  Connect
                </span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreateEmbedded()}
                className="flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left transition-colors disabled:opacity-55"
                style={{
                  background: 'color-mix(in oklab, var(--color-accent) 12%, transparent)',
                  border: '1px solid color-mix(in oklab, var(--color-accent) 34%, transparent)',
                }}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-10 w-10 items-center justify-center rounded-lg"
                    style={{ background: 'var(--color-accent)', color: 'var(--color-accent-ink)' }}
                  >
                    <KeyRound className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                      Testnet demo wallet (+10,000 XLM)
                    </div>
                    <div className="text-xs" style={{ color: 'var(--color-ink-2)' }}>
                      Ephemeral session key auto-funded by Friendbot
                    </div>
                  </div>
                </div>
                <span className="text-xs font-semibold" style={{ color: 'var(--color-accent)' }}>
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
                    className="dusk-input font-mono text-xs"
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
                      className="dusk-btn-primary"
                      style={{ minHeight: 34, padding: '0 14px', fontSize: '0.8125rem' }}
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
