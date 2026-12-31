'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Copy,
  Home,
  Loader2,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  PlusCircle,
  QrCode,
  Send,
  Settings,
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

const ACCOUNT_WORKSPACE_NAV: SidebarNavItem[] = [
  {
    id: 'settings',
    href: '/app?tab=settings',
    label: 'Settings',
    icon: Settings,
    match: (p, t) => p === '/app' && t === 'settings',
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

function getWorkspaceGateMeta(pathname: string, tab: string): {
  label: string;
  title: string;
  description: string;
  showGuestCheckoutPreview?: boolean;
} {
  if (pathname === '/ai' || pathname.startsWith('/ai/')) {
    return {
      label: 'Ask Nogah',
      title: 'Sign in to open Ask Nogah',
      description:
        'Check live rates, scan invoices, deposit from seven chains or African banks, and pay 367 Nigerian banks from your own wallet.',
    };
  }
  if (pathname === '/shops' || pathname.startsWith('/shops/')) {
    return {
      label: tab === 'till' ? 'QR Till' : 'Merchant Studio',
      title: 'Sign in to manage your shops',
      description:
        'Create storefronts, print SEP-7 counter QR tills, and embed one-button USDC checkout on your site.',
      showGuestCheckoutPreview: true,
    };
  }
  if (tab === 'deposit') {
    return {
      label: 'Deposit',
      title: 'Sign in to deposit funds',
      description:
        'Fund your zero-XLM Stellar USDC wallet from African banks, mobile money, or seven blockchains.',
    };
  }
  if (tab === 'send') {
    return {
      label: 'Send & Pay',
      title: 'Sign in to send payments',
      description:
        'Send USDC or XLM to any @handle, email, or Stellar address with zero XLM gas required.',
    };
  }
  if (tab === 'withdraw') {
    return {
      label: 'Withdraw',
      title: 'Sign in to withdraw to a bank',
      description:
        'Convert your Stellar USDC straight to Naira across 367 Nigerian banks.',
    };
  }
  if (tab === 'settings') {
    return {
      label: 'Settings',
      title: 'Sign in to view account settings',
      description:
        'Manage your @handle, wallet recovery, and spending policy limits.',
    };
  }
  return {
    label: 'Nogah Account',
    title: 'Sign in to your Nogah account',
    description:
      'Access your zero-XLM Stellar USDC wallet, multi-chain and bank deposits, and instant Nigerian bank payouts.',
  };
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const activeTabParam = searchParams.get('tab') || '';

  const {
    address,
    email,
    walletMode,
    authReady,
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
    disconnect,
  } = useStellarWallet();

  // Public marketing & proof shell (Proof ledger stays on public landing side, not inside logged-in sidebar)
  const isPublicPage = pathname === '/' || pathname === '/proof' || pathname.startsWith('/proof/');
  const isCheckout = pathname.startsWith('/pay/');
  const currentWorkspaceUrl = activeTabParam ? `${pathname}?tab=${activeTabParam}` : pathname;
  const gateMeta = getWorkspaceGateMeta(pathname, activeTabParam);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [publicMenuOpen, setPublicMenuOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  // Connect modal & gate state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMobileNavOpen(false);
    setPublicMenuOpen(false);
    setError(null);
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

  function handleDisconnect() {
    disconnect();
    if (!isPublicPage && !isCheckout) {
      router.push('/');
    }
  }

  const allMobileNav = [
    ...PRIMARY_WORKSPACE_NAV,
    ...MERCHANT_WORKSPACE_NAV,
    ...ACCOUNT_WORKSPACE_NAV,
  ];

  return (
    <>
      {isPublicPage ? (
        /* PUBLIC MARKETING + PROOF LEDGER SHELL (/, /proof) */
        <div className="flex min-h-screen flex-col" style={{ background: 'var(--color-paper)' }}>
          <header
            className="no-print sticky top-0 z-[300] border-b"
            style={{
              background: 'color-mix(in oklab, var(--color-paper) 92%, transparent)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              borderColor: 'var(--color-rule)',
            }}
          >
            <div className="coral-container flex h-[68px] items-center justify-between gap-4">
              <Link
                href="/"
                rel="home"
                aria-label="Nogah home"
                className="inline-flex min-h-[44px] items-center gap-2 font-display text-[1.2rem] font-semibold tracking-tight"
                style={{ color: 'var(--color-ink)' }}
              >
                <NogahMark />
                <span>Nogah</span>
              </Link>

              <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
                {[
                  { href: '/#corridors', label: 'Corridors' },
                  { href: '/#ask-nogah', label: 'Ask Nogah' },
                  { href: '/#merchants', label: 'Merchants' },
                  { href: '/proof', label: 'Proof ledger' },
                ].map((link) => {
                  const active = link.href === '/proof' && pathname.startsWith('/proof');
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="inline-flex min-h-[40px] items-center rounded-full px-3.5 text-[0.9375rem] font-medium transition-colors hover:bg-[#f0eee8]"
                      style={{
                        background: active ? 'var(--color-paper-2)' : undefined,
                        color: active ? 'var(--color-ink)' : 'var(--color-ink-2)',
                      }}
                    >
                      {link.label}
                    </Link>
                  );
                })}
              </nav>

              <div className="flex items-center gap-2">
                {address || privyAuthenticated ? (
                  <Link
                    href="/app"
                    className="coral-btn-ink"
                    style={{ minHeight: 40, padding: '0 18px', fontSize: '0.875rem' }}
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
                    style={{ minHeight: 40, padding: '0 18px', fontSize: '0.875rem' }}
                  >
                    Sign in
                  </button>
                )}

                <button
                  type="button"
                  aria-label="Toggle site menu"
                  aria-expanded={publicMenuOpen}
                  onClick={() => setPublicMenuOpen((v) => !v)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-[#f0eee8] md:hidden cursor-pointer"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {publicMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
              </div>
            </div>

            {publicMenuOpen ? (
              <nav
                aria-label="Mobile menu"
                className="border-t px-4 py-3 md:hidden"
                style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule)' }}
              >
                <div className="flex flex-col gap-1">
                  {[
                    { href: '/#corridors', label: 'Corridors' },
                    { href: '/#ask-nogah', label: 'Ask Nogah' },
                    { href: '/#merchants', label: 'Merchants' },
                    { href: '/proof', label: 'Proof ledger' },
                  ].map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setPublicMenuOpen(false)}
                      className="flex min-h-[44px] items-center rounded-xl px-3.5 text-[0.9375rem] font-medium transition-colors hover:bg-[#f0eee8]"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      {link.label}
                    </Link>
                  ))}
                </div>
              </nav>
            ) : null}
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
      ) : !address ? (
        /* PRIVATE WORKSPACE AUTH GATE (/app, /ai, /shops) — Never expose sidebar or workspace data while signed out */
        <div className="flex min-h-screen flex-col" style={{ background: 'var(--color-paper)' }}>
          <header
            className="no-print sticky top-0 z-[300] border-b"
            style={{
              background: 'color-mix(in oklab, var(--color-paper) 92%, transparent)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              borderColor: 'var(--color-rule)',
            }}
          >
            <div className="coral-container flex h-[68px] items-center justify-between gap-4">
              <Link
                href="/"
                rel="home"
                aria-label="Nogah home"
                className="inline-flex min-h-[44px] items-center gap-2 font-display text-[1.2rem] font-semibold tracking-tight"
                style={{ color: 'var(--color-ink)' }}
              >
                <NogahMark />
                <span>Nogah</span>
              </Link>

              <div className="flex items-center gap-2">
                {privyAuthenticated ? (
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="coral-btn-card"
                    style={{ minHeight: 38, padding: '0 14px', fontSize: '0.8125rem' }}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </button>
                ) : (
                  <>
                    <Link
                      href="/proof"
                      className="hidden min-h-[40px] items-center rounded-full px-3.5 text-[0.875rem] font-medium transition-colors hover:bg-[#f0eee8] sm:inline-flex"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      Proof ledger
                    </Link>
                    <Link
                      href="/"
                      className="coral-btn-card"
                      style={{ minHeight: 38, padding: '0 14px', fontSize: '0.8125rem' }}
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Back to home</span>
                    </Link>
                  </>
                )}
              </div>
            </div>
          </header>

          <main className="flex flex-1 items-center justify-center px-4 py-12 sm:py-16">
            <div className="w-full max-w-[460px]">
              <div
                className="rounded-[28px] border p-2.5 sm:p-3"
                style={{ background: 'var(--color-paper-2)', borderColor: 'var(--color-rule)' }}
              >
                <div
                  className="rounded-[20px] border p-6 sm:p-8"
                  style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule)' }}
                >
                  {!authReady ? (
                    <div className="flex flex-col items-center py-6 text-center">
                      <Loader2
                        className="h-6 w-6 animate-spin"
                        style={{ color: 'var(--color-ink)' }}
                      />
                      <h1
                        className="mt-4 font-display text-xl font-semibold tracking-tight"
                        style={{ color: 'var(--color-ink)' }}
                      >
                        Checking your session
                      </h1>
                      <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
                        Confirming your wallet status before opening {gateMeta.label}.
                      </p>
                    </div>
                  ) : privyProvisioning || privyAuthenticated ? (
                    <div className="py-2">
                      <div
                        className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium"
                        style={{
                          background: 'var(--color-paper)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink-2)',
                        }}
                      >
                        {privyProvisioning ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        )}
                        <span>{email || 'Signed in'}</span>
                      </div>

                      <h1
                        className="mt-4 font-display text-2xl font-semibold tracking-tight"
                        style={{ color: 'var(--color-ink)' }}
                      >
                        {privyProvisioning
                          ? 'Setting up your Stellar wallet'
                          : 'Finish setting up your wallet'}
                      </h1>
                      <p
                        className="mt-2 text-sm leading-relaxed"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        {privyProvisioning
                          ? 'Creating your non-custodial Ed25519 wallet on Stellar Mainnet. Zero XLM is required to start.'
                          : 'Your account is signed in, but your Stellar wallet did not finish initializing.'}
                      </p>

                      {privyError ? (
                        <div
                          className="mt-4 rounded-xl border px-3.5 py-2.5 text-sm"
                          style={{
                            borderColor: 'var(--color-paid)',
                            color: 'var(--color-paid)',
                            background: 'var(--color-paper)',
                          }}
                        >
                          {privyError}
                        </div>
                      ) : null}

                      {!privyProvisioning ? (
                        <div className="mt-6 flex flex-col gap-2.5">
                          <button
                            type="button"
                            onClick={retryPrivyWallet}
                            className="coral-btn-ink w-full"
                            style={{ minHeight: 48, borderRadius: 14 }}
                          >
                            Retry wallet setup
                          </button>
                          <button
                            type="button"
                            onClick={handleDisconnect}
                            className="coral-btn-card w-full"
                            style={{ minHeight: 44, borderRadius: 14 }}
                          >
                            Sign out
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div>
                      <h1
                        className="font-display text-[1.65rem] font-semibold leading-tight tracking-tight"
                        style={{ color: 'var(--color-ink)' }}
                      >
                        {gateMeta.title}
                      </h1>
                      <p
                        className="mt-2.5 text-sm leading-relaxed"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        {gateMeta.description}
                      </p>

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

                      <div className="mt-6 space-y-3">
                        {privyConfigured ? (
                          <button
                            type="button"
                            disabled={busy || !privyReady}
                            onClick={() => connectPrivy(currentWorkspaceUrl)}
                            className="coral-btn-ink flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left"
                            style={{ minHeight: 62, borderRadius: 16 }}
                          >
                            <span className="flex min-w-0 items-center gap-3">
                              <Mail className="h-5 w-5 shrink-0" />
                              <span className="min-w-0 leading-snug">
                                <span className="block text-sm font-medium">
                                  Continue with Email or Google
                                </span>
                                <span className="mt-0.5 block text-xs opacity-75">
                                  Instant Stellar wallet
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
                          className={`${
                            privyConfigured ? 'coral-btn-card' : 'coral-btn-ink'
                          } flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left`}
                          style={{ minHeight: 62, borderRadius: 16 }}
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <ShieldCheck
                              className="h-5 w-5 shrink-0"
                              style={privyConfigured ? { color: 'var(--color-ink)' } : undefined}
                            />
                            <span className="min-w-0 leading-snug">
                              <span
                                className="block text-sm font-medium"
                                style={privyConfigured ? { color: 'var(--color-ink)' } : undefined}
                              >
                                Freighter / Varial wallet
                              </span>
                              <span
                                className={`mt-0.5 block text-xs ${privyConfigured ? '' : 'opacity-75'}`}
                                style={
                                  privyConfigured ? { color: 'var(--color-muted)' } : undefined
                                }
                              >
                                Stellar browser extension
                              </span>
                            </span>
                          </span>
                          <span
                            className="shrink-0 whitespace-nowrap text-xs font-medium"
                            style={privyConfigured ? { color: 'var(--color-ink)' } : undefined}
                          >
                            {busy ? 'Connecting…' : 'Connect'}
                          </span>
                        </button>
                      </div>

                      <div
                        className="mt-6 border-t pt-4 text-xs"
                        style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}
                      >
                        <p>Non-custodial Stellar wallet · 0 XLM required to start.</p>
                        {gateMeta.showGuestCheckoutPreview ? (
                          <p className="mt-2">
                            Customers pay without signing up.{' '}
                            <Link
                              href="/pay/kola-provisions"
                              className="font-medium underline underline-offset-4"
                              style={{ color: 'var(--color-ink)' }}
                            >
                              Preview guest checkout
                            </Link>
                          </p>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </main>
        </div>
      ) : (
        /* AUTHENTICATED BANKING WORKSPACE SHELL (/app, /ai, /shops) */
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
                        active ? '' : 'hover:bg-[#f0eee8]'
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
                          active ? '' : 'hover:bg-[#f0eee8]'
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

              <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--color-rule)' }}>
                <div
                  className="px-3.5 pb-1.5 text-[11px] font-medium"
                  style={{ color: 'var(--color-muted)' }}
                >
                  Account
                </div>
                <div className="space-y-1">
                  {ACCOUNT_WORKSPACE_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = item.match(pathname, activeTabParam);
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        className={`flex items-center gap-3 rounded-full px-3.5 py-2 text-[13.5px] transition-colors ${
                          active ? '' : 'hover:bg-[#f0eee8]'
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

            {/* Sidebar Account Footer */}
            <div className="border-t pt-4" style={{ borderColor: 'var(--color-rule)' }}>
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
                        ${balances.usdc} USDC
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDisconnect}
                    aria-label="Sign out"
                    title="Sign out"
                    className="rounded-full p-1.5 transition-colors hover:bg-[#f0eee8] cursor-pointer"
                    style={{ color: 'var(--color-muted)' }}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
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
                <button
                  type="button"
                  onClick={copyAddress}
                  className="coral-btn-card fig"
                  style={{ minHeight: 34, padding: '0 12px', fontSize: '0.75rem' }}
                >
                  {copiedKey ? 'Copied' : shortKey(address, 4, 4)}
                </button>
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
                  <div className="mt-2 border-t pt-2" style={{ borderColor: 'var(--color-rule)' }}>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-[#f0eee8] cursor-pointer"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Sign out</span>
                    </button>
                  </div>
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
                  Sign in with email or connect your Stellar wallet to open your dashboard.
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
                      Stellar wallet extension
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
