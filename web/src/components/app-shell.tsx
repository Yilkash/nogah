'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  Home,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  PlusCircle,
  QrCode,
  Send,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import { useStellarWallet } from './stellar-wallet-provider';
import { shortKey } from '@/lib/stellar';

type SidebarNavItem = {
  id: string;
  href: string;
  label: string;
  icon: typeof Home;
  match: (pathname: string, tab: string) => boolean;
};

const PRIMARY_WORKSPACE_NAV: SidebarNavItem[] = [
  {
    id: 'overview',
    href: '/app',
    label: 'Overview',
    icon: Home,
    match: (p, t) => p === '/app' && (t === '' || t === 'overview' || t === 'activity'),
  },
  {
    id: 'ai',
    href: '/ai',
    label: 'Ask Nogah',
    icon: MessageCircle,
    match: (p) => p === '/ai' || p.startsWith('/ai/'),
  },
  {
    id: 'deposit',
    href: '/app?tab=deposit',
    label: 'Deposit',
    icon: PlusCircle,
    match: (p, t) => p === '/app' && t === 'deposit',
  },
  {
    id: 'send',
    href: '/app?tab=send',
    label: 'Send & Pay',
    icon: Send,
    match: (p, t) => p === '/app' && t === 'send',
  },
  {
    id: 'withdraw',
    href: '/app?tab=withdraw',
    label: 'Withdraw',
    icon: Building2,
    match: (p, t) => p === '/app' && t === 'withdraw',
  },
];

const MERCHANT_WORKSPACE_NAV: SidebarNavItem[] = [
  {
    id: 'shops',
    href: '/shops',
    label: 'My Shops',
    icon: Store,
    match: (p, t) => (p === '/shops' || p.startsWith('/shops/')) && t !== 'till',
  },
  {
    id: 'till',
    href: '/shops?tab=till',
    label: 'QR Till',
    icon: QrCode,
    match: (p, t) => p === '/shops' && t === 'till',
  },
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
        fill="var(--color-ink)"
      />
    </svg>
  );
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const activeTabParam = searchParams.get('tab') || '';

  const {
    network,
    setNetwork,
    address,
    email,
    walletMode,
    privyConfigured,
    privyReady,
    privyAuthenticated,
    privyProvisioning,
    privyError,
    retryPrivyWallet,
    balances,
    connectModalOpen,
    setConnectModalOpen,
    connectPrivy,
    connectFreighter,
    createEmbeddedWallet,
    importEmbeddedWallet,
    disconnect,
  } = useStellarWallet();

  // Public marketing & proof shell (Proof ledger stays on public landing side, not inside logged-in sidebar)
  const isPublicPage = pathname === '/' || pathname === '/proof' || pathname.startsWith('/proof/');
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
  }, [pathname, activeTabParam]);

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
    if (!isPublicPage && !isCheckout) {
      router.push('/');
    }
  }

  const allMobileNav = [...PRIMARY_WORKSPACE_NAV, ...MERCHANT_WORKSPACE_NAV];

  return (
    <>
      {isPublicPage ? (
        /* PUBLIC MARKETING + PROOF LEDGER SHELL (/, /proof) */
        <div className="flex min-h-screen flex-col">
          <header
            className="no-print sticky top-0 z-[300] border-b"
            style={{
              background: 'color-mix(in oklab, var(--color-cotton) 92%, transparent)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              borderColor: 'var(--color-rule)',
            }}
          >
            <div className="coral-container flex h-[68px] items-center justify-between gap-6">
              <Link
                href="/"
                aria-label="Nogah home"
                className="inline-flex items-center gap-2 font-display text-[1.2rem] font-semibold tracking-tight"
                style={{ color: 'var(--color-ink)' }}
              >
                <NogahMark />
                <span>Nogah</span>
              </Link>

              <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
                {[
                  { href: '/#how-it-works', label: 'How it settles' },
                  { href: '/ai', label: 'Ask Nogah' },
                  { href: '/shops', label: 'Merchants' },
                  { href: '/proof', label: 'Proof ledger' },
                ].map((link) => {
                  const active = link.href === '/proof' && pathname.startsWith('/proof');
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="rounded-full px-3.5 py-1.5 text-[0.875rem] font-medium transition-colors hover:bg-[#f8f9fb]"
                      style={{
                        background: active ? 'var(--color-paper-2)' : undefined,
                        color: active ? 'var(--color-ink)' : 'var(--color-muted)',
                      }}
                    >
                      {link.label}
                    </Link>
                  );
                })}
              </nav>

              <div className="flex items-center gap-3">
                {address || privyAuthenticated ? (
                  <Link
                    href="/app"
                    className="coral-btn-ink"
                    style={{ minHeight: 38, padding: '0 16px', fontSize: '0.875rem' }}
                  >
                    <span>Open app</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setConnectModalOpen(true, '/app');
                    }}
                    className="coral-btn-ink"
                    style={{ minHeight: 38, padding: '0 16px', fontSize: '0.875rem' }}
                  >
                    Sign in
                  </button>
                )}
              </div>
            </div>
          </header>

          <main className="flex-1">{children}</main>
        </div>
      ) : isCheckout ? (
        /* FOCUSED GUEST CHECKOUT SHELL (/pay/[id]) */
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
                    Sign in
                  </button>
                )}
              </div>
            </div>
          </header>
          <main className="flex-1">{children}</main>
        </div>
      ) : (
        /* CONSUMER BANKING WORKSPACE SHELL (/app, /ai, /shops) — Clean TekPay-style Sidebar */
        <div className="flex min-h-screen" style={{ background: 'var(--color-paper)' }}>
          {/* Desktop Docked Left Sidebar */}
          <aside
            className="no-print sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col justify-between border-r px-3.5 py-5 lg:flex"
            style={{
              background: 'var(--color-cotton)',
              borderColor: 'var(--color-rule)',
            }}
          >
            <div>
              <Link
                href="/"
                aria-label="Nogah home"
                className="inline-flex items-center gap-2 px-3 font-display text-[1.15rem] font-semibold"
                style={{ color: 'var(--color-ink)' }}
              >
                <NogahMark />
                <span>Nogah</span>
              </Link>

              <nav aria-label="Primary actions" className="mt-6 space-y-1">
                {PRIMARY_WORKSPACE_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = item.match(pathname, activeTabParam);
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      className={`flex items-center gap-3 rounded-full px-3.5 py-2 text-[13.5px] transition-colors ${
                        active ? '' : 'hover:bg-[#f8f9fb]'
                      }`}
                      style={{
                        background: active ? 'var(--color-paper-2)' : undefined,
                        color: active ? 'var(--color-ink)' : 'var(--color-muted)',
                        fontWeight: active ? 600 : 500,
                      }}
                    >
                      <Icon
                        className="h-4 w-4 shrink-0"
                        style={{ color: active ? 'var(--color-ink)' : 'var(--color-muted)' }}
                      />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>

              <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--color-rule)' }}>
                <div
                  className="px-3.5 pb-1.5 text-[11px] font-medium"
                  style={{ color: 'var(--color-muted)' }}
                >
                  Business
                </div>
                <div className="space-y-1">
                  {MERCHANT_WORKSPACE_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = item.match(pathname, activeTabParam);
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        className={`flex items-center gap-3 rounded-full px-3.5 py-2 text-[13.5px] transition-colors ${
                          active ? '' : 'hover:bg-[#f8f9fb]'
                        }`}
                        style={{
                          background: active ? 'var(--color-paper-2)' : undefined,
                          color: active ? 'var(--color-ink)' : 'var(--color-muted)',
                          fontWeight: active ? 600 : 500,
                        }}
                      >
                        <Icon
                          className="h-4 w-4 shrink-0"
                          style={{ color: active ? 'var(--color-ink)' : 'var(--color-muted)' }}
                        />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Sidebar Account Footer — Clean TekPay Minimal Profile Row */}
            <div className="border-t pt-4" style={{ borderColor: 'var(--color-rule)' }}>
              {address ? (
                <div className="space-y-2.5 px-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span style={{ color: 'var(--color-muted)' }}>Wallet</span>
                    <button
                      type="button"
                      onClick={copyAddress}
                      className="font-mono inline-flex items-center gap-1 font-medium transition-opacity hover:opacity-75 cursor-pointer"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      <span>{shortKey(address, 5, 4)}</span>
                      {copiedKey ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" style={{ color: 'var(--color-muted)' }} />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold uppercase"
                        style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
                      >
                        {walletMode === 'privy'
                          ? (email?.[0] || 'P')
                          : walletMode === 'freighter'
                            ? 'F'
                            : 'T'}
                      </span>
                      <div className="min-w-0">
                        <p
                          className="truncate text-xs font-semibold leading-tight"
                          style={{ color: 'var(--color-ink)' }}
                          title={email || undefined}
                        >
                          {walletMode === 'privy'
                            ? email || 'Privy wallet'
                            : walletMode === 'freighter'
                              ? 'Freighter'
                              : 'Testnet session'}
                        </p>
                        <p
                          className="fig truncate text-[11px] leading-tight"
                          style={{ color: 'var(--color-muted)' }}
                        >
                          {balances.xlm} XLM
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleDisconnect}
                      aria-label="Sign out"
                      title="Sign out"
                      className="rounded-full p-1.5 transition-colors hover:bg-[#f2f4f7] cursor-pointer"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : privyProvisioning ? (
                <div
                  className="flex items-center justify-center gap-2 rounded-full border px-3 py-2.5 text-xs font-medium"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-rule)',
                    color: 'var(--color-ink-2)',
                  }}
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Creating Stellar wallet…</span>
                </div>
              ) : privyAuthenticated ? (
                <div className="space-y-2 px-1">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className="truncate text-xs font-semibold"
                      style={{ color: 'var(--color-ink)' }}
                      title={email || undefined}
                    >
                      {email || 'Signed in'}
                    </p>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      aria-label="Sign out"
                      title="Sign out"
                      className="rounded-full p-1.5 transition-colors hover:bg-[#f2f4f7] cursor-pointer"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {privyError ? (
                    <p className="text-[11px] leading-snug text-rose-700">{privyError}</p>
                  ) : null}
                  <button
                    type="button"
                    onClick={retryPrivyWallet}
                    className="coral-btn-card w-full"
                    style={{ minHeight: 36, fontSize: '0.8125rem' }}
                  >
                    Setup Stellar wallet
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setConnectModalOpen(true);
                  }}
                  className="coral-btn-ink w-full"
                  style={{ minHeight: 40, fontSize: '0.875rem' }}
                >
                  Sign in
                </button>
              )}
            </div>
          </aside>

          {/* Main Dashboard Column */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Mobile Header */}
            <header
              className="no-print sticky top-0 z-[200] flex h-15 items-center justify-between border-b px-4 lg:hidden"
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
                ) : privyProvisioning ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium"
                    style={{
                      background: 'var(--color-paper)',
                      borderColor: 'var(--color-rule)',
                      color: 'var(--color-ink-2)',
                    }}
                  >
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Setting up…
                  </span>
                ) : privyAuthenticated ? (
                  <button
                    type="button"
                    onClick={retryPrivyWallet}
                    className="coral-btn-card"
                    style={{ minHeight: 34, padding: '0 12px', fontSize: '0.75rem' }}
                  >
                    Setup wallet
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
                    Sign in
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
                style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule)' }}
              >
                <div className="flex flex-col gap-1">
                  {allMobileNav.map((item) => {
                    const active = item.match(pathname, activeTabParam);
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        className="rounded-xl px-3 py-2 text-sm font-medium"
                        style={{
                          background: active ? 'var(--color-paper-2)' : 'transparent',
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
                  Non-custodial signing on Stellar Mainnet or Testnet. Connecting opens your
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

            {error || privyError ? (
              <div
                className="mt-4 rounded-xl border px-3.5 py-2.5 text-sm"
                style={{
                  borderColor: 'var(--color-paid)',
                  color: 'var(--color-paid)',
                  background: 'var(--color-paper)',
                }}
              >
                {error || privyError}
              </div>
            ) : null}

            <div className="mt-5 space-y-3">
              {privyConfigured ? (
                <button
                  type="button"
                  disabled={busy || !privyReady}
                  onClick={() => connectPrivy()}
                  className="coral-btn-ink flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left"
                  style={{ minHeight: 62, borderRadius: 16 }}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Mail className="h-5 w-5 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">Continue with Email or Google</span>
                      <span className="block text-xs opacity-75">
                        Instant Stellar wallet · no extension needed
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-xs font-medium">
                    {!privyReady ? 'Loading…' : 'Sign in'}
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFreighter()}
                className={`${privyConfigured ? 'coral-btn-card' : 'coral-btn-ink'} flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left`}
                style={{ minHeight: 62, borderRadius: 16 }}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <ShieldCheck
                    className="h-5 w-5 shrink-0"
                    style={privyConfigured ? { color: 'var(--color-ink)' } : undefined}
                  />
                  <span className="min-w-0">
                    <span
                      className="block text-sm font-medium"
                      style={privyConfigured ? { color: 'var(--color-ink)' } : undefined}
                    >
                      Freighter / Varial wallet
                    </span>
                    <span
                      className={`block text-xs ${privyConfigured ? '' : 'opacity-75'}`}
                      style={privyConfigured ? { color: 'var(--color-muted)' } : undefined}
                    >
                      Stellar Mainnet & Testnet extension
                    </span>
                  </span>
                </span>
                <span
                  className="shrink-0 whitespace-nowrap text-xs font-medium"
                  style={privyConfigured ? { color: 'var(--color-ink)' } : undefined}
                >
                  Connect
                </span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreateEmbedded()}
                className="coral-btn-card flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left"
                style={{ minHeight: 62, borderRadius: 16 }}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <KeyRound className="h-5 w-5 shrink-0" style={{ color: 'var(--color-accent)' }} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                      Testnet demo wallet (+10,000 XLM)
                    </span>
                    <span className="block text-xs" style={{ color: 'var(--color-muted)' }}>
                      Session key auto-funded by Friendbot
                    </span>
                  </span>
                </span>
                <span
                  className="shrink-0 whitespace-nowrap text-xs font-medium"
                  style={{ color: 'var(--color-accent)' }}
                >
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

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen" style={{ background: 'var(--color-paper)' }} />}>
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}
