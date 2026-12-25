'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  ChevronRight,
  Copy,
  FileCheck2,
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
  User,
  X,
} from 'lucide-react';
import { useStellarWallet } from './stellar-wallet-provider';
import { shortKey } from '@/lib/stellar';

type SidebarNavItem = {
  id: string;
  href: string;
  label: string;
  description?: string;
  icon: typeof Home;
  match: (pathname: string, tab: string) => boolean;
};

const MONEY_WORKSPACE_NAV: SidebarNavItem[] = [
  {
    id: 'overview',
    href: '/app',
    label: 'Overview',
    icon: Home,
    match: (p, t) => p === '/app' && (t === '' || t === 'overview' || t === 'activity'),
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

const TOOLS_BUSINESS_NAV: SidebarNavItem[] = [
  {
    id: 'ai',
    href: '/ai',
    label: 'Ask Nogah',
    description: 'AI payment assistant with spend guardrails',
    icon: MessageCircle,
    match: (p) => p === '/ai' || p.startsWith('/ai/'),
  },
  {
    id: 'shops',
    href: '/shops',
    label: 'My Shops',
    description: 'Storefronts, products, and guest checkout links',
    icon: Store,
    match: (p, t) => (p === '/shops' || p.startsWith('/shops/')) && t !== 'till',
  },
  {
    id: 'till',
    href: '/shops?tab=till',
    label: 'QR Till',
    description: 'Printable counter QR for walk-in USDC payments',
    icon: QrCode,
    match: (p, t) => p === '/shops' && t === 'till',
  },
];

const UTILITY_WORKSPACE_NAV: SidebarNavItem[] = [
  {
    id: 'settings',
    href: '/app?tab=settings',
    label: 'Settings',
    icon: Settings,
    match: (p, t) => p === '/app' && t === 'settings',
  },
  {
    id: 'proof',
    href: '/proof',
    label: 'Proof ledger',
    description: 'Verify live Stellar Mainnet settlements and contracts',
    icon: FileCheck2,
    match: (p) => p === '/proof' || p.startsWith('/proof/'),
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

function WorkspaceNavLink({
  item,
  active,
  mobile = false,
}: {
  item: SidebarNavItem;
  active: boolean;
  mobile?: boolean;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      title={item.description}
      className={`group relative flex items-center gap-2.5 rounded-xl border px-3 text-[13.5px] transition-colors ${
        mobile ? 'min-h-[44px] py-2.5' : 'py-2'
      } ${
        active
          ? ''
          : 'border-transparent hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]'
      }`}
      style={{
        background: active ? 'var(--color-paper-2)' : undefined,
        borderColor: active ? 'var(--color-rule-2)' : 'transparent',
        color: active ? 'var(--color-ink)' : 'var(--color-muted)',
        fontWeight: active ? 600 : 500,
        boxShadow: active ? '0 1px 2px rgba(15, 23, 42, 0.04)' : undefined,
      }}
    >
      {active ? (
        <span
          aria-hidden="true"
          className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full"
          style={{ background: 'var(--color-ink)' }}
        />
      ) : null}
      <Icon
        className={`h-4 w-4 shrink-0 transition-colors ${
          active ? '' : 'group-hover:text-[var(--color-ink)]'
        }`}
        style={{ color: active ? 'var(--color-ink)' : 'var(--color-muted)' }}
      />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const activeTabParam = searchParams.get('tab') || '';

  const {
    network,
    address,
    email,
    userHandle,
    walletMode,
    privyConfigured,
    privyReady,
    privyAuthenticated,
    privyProvisioning,
    privyError,
    retryPrivyWallet,
    accountLoaded,
    loadingAccount,
    activatingWallet,
    balances,
    connectModalOpen,
    setConnectModalOpen,
    connectPrivy,
    connectFreighter,
    disconnect,
  } = useStellarWallet();

  // Public marketing & proof shell (Proof ledger uses public header; workspace sidebar links cleanly to it)
  const isPublicPage = pathname === '/' || pathname === '/proof' || pathname.startsWith('/proof/');
  const isCheckout = pathname.startsWith('/pay/');

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copyNotice, setCopyNotice] = useState('');
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [hideBalances, setHideBalances] = useState(false);

  // Connect modal state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null);

  const readHideBalancesPref = useCallback(() => {
    try {
      setHideBalances(localStorage.getItem('nogah.hide_balances.v1') === '1');
    } catch {
      // Ignore storage access failures
    }
  }, []);

  useEffect(() => {
    readHideBalancesPref();
    const onPrefsChange = () => readHideBalancesPref();
    window.addEventListener('storage', onPrefsChange);
    window.addEventListener('nogah:prefs', onPrefsChange);
    return () => {
      window.removeEventListener('storage', onPrefsChange);
      window.removeEventListener('nogah:prefs', onPrefsChange);
    };
  }, [readHideBalancesPref]);

  useEffect(() => {
    setMobileNavOpen(false);
    setConfirmSignOut(false);
  }, [pathname, activeTabParam]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Close mobile drawer or connect modal on Escape; lock body scroll while mobile drawer is open
  useEffect(() => {
    if (!mobileNavOpen && !connectModalOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (connectModalOpen) {
        setConnectModalOpen(false);
        return;
      }
      if (mobileNavOpen) {
        setMobileNavOpen(false);
        mobileMenuBtnRef.current?.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, connectModalOpen, setConnectModalOpen]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileNavOpen]);

  async function copyAddress() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopiedKey(true);
      setCopyNotice('Wallet address copied to clipboard');
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedKey(false);
        setCopyNotice('');
      }, 1800);
    } catch {
      setCopiedKey(false);
      setCopyNotice('Could not copy wallet address');
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopyNotice(''), 2200);
    }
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

  function handleConfirmDisconnect() {
    setConfirmSignOut(false);
    setMobileNavOpen(false);
    disconnect();
    if (!isPublicPage && !isCheckout) {
      router.push('/');
    }
  }

  const emailLocalPart = email ? email.split('@')[0] : null;
  const displayIdentity = userHandle
    ? `@${userHandle}`
    : emailLocalPart || (walletMode === 'freighter' ? 'Freighter wallet' : 'Personal wallet');
  const avatarInitial = (userHandle?.[0] || emailLocalPart?.[0] || '').toUpperCase();
  const hasVisibleXlm = Number.isFinite(Number(balances.xlm)) && Number(balances.xlm) > 0.001;

  function renderBalanceSubtitle() {
    if (activatingWallet) {
      return (
        <span
          className="inline-flex items-center gap-1.5 text-xs leading-tight"
          style={{ color: 'var(--color-muted)' }}
        >
          <Loader2 className="h-3 w-3 animate-spin shrink-0" />
          <span>Activating wallet…</span>
        </span>
      );
    }
    if (!accountLoaded && loadingAccount) {
      return (
        <span
          aria-label="Loading balance"
          className="mt-1 block h-3 w-20 animate-pulse rounded"
          style={{ background: 'var(--color-paper-3)' }}
        />
      );
    }
    if (hideBalances) {
      return (
        <span className="fig block truncate text-xs leading-tight" style={{ color: 'var(--color-muted)' }}>
          •••• USDC
        </span>
      );
    }
    return (
      <span className="fig block truncate text-xs font-medium leading-tight" style={{ color: 'var(--color-ink-2)' }}>
        ${balances.usdc} USDC{hasVisibleXlm ? ` · ${balances.xlm} XLM` : ''}
      </span>
    );
  }

  function renderSignOutControl(mobile = false) {
    if (confirmSignOut) {
      return (
        <div
          className="flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5"
          style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule-2)' }}
        >
          <span className="text-xs font-medium" style={{ color: 'var(--color-ink)' }}>
            Sign out?
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmSignOut(false)}
              className={`rounded-lg px-2.5 text-xs font-medium transition-colors hover:bg-[var(--color-paper-2)] cursor-pointer ${
                mobile ? 'min-h-[36px]' : 'min-h-[28px]'
              }`}
              style={{ color: 'var(--color-muted)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDisconnect}
              className={`rounded-lg px-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer ${
                mobile ? 'min-h-[36px]' : 'min-h-[28px]'
              }`}
              style={{ background: 'var(--color-cta)' }}
            >
              Confirm
            </button>
          </div>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => setConfirmSignOut(true)}
        className={`flex w-full items-center gap-2 rounded-xl px-2.5 text-xs font-medium transition-colors hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)] cursor-pointer ${
          mobile ? 'min-h-[44px]' : 'min-h-[34px]'
        }`}
        style={{ color: 'var(--color-muted)' }}
      >
        <LogOut className="h-3.5 w-3.5 shrink-0" />
        <span>Sign out</span>
      </button>
    );
  }

  function renderAccountFooter(mobile = false) {
    if (address) {
      return (
        <div className="space-y-2">
          <div
            className="overflow-hidden rounded-2xl border"
            style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
          >
            <Link
              href="/app?tab=settings"
              className={`group flex items-center justify-between gap-2.5 px-3 transition-colors hover:bg-[var(--color-paper-2)] ${
                mobile ? 'min-h-[56px] py-2.5' : 'py-2.5'
              }`}
              title={email ? `${displayIdentity} (${email})` : displayIdentity}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                  style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
                >
                  {avatarInitial || <User className="h-3.5 w-3.5" />}
                </span>
                <div className="min-w-0">
                  <p
                    className="truncate text-[13px] font-semibold leading-snug"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    {displayIdentity}
                  </p>
                  {renderBalanceSubtitle()}
                </div>
              </div>
              <ChevronRight
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                style={{ color: 'var(--color-muted)' }}
              />
            </Link>

            <div className="border-t" style={{ borderColor: 'var(--color-rule)' }}>
              <button
                type="button"
                onClick={() => void copyAddress()}
                aria-label="Copy Stellar wallet address"
                className={`flex w-full items-center justify-between gap-2 px-3 text-xs transition-colors hover:bg-[var(--color-paper-2)] cursor-pointer ${
                  mobile ? 'min-h-[44px]' : 'min-h-[34px]'
                }`}
              >
                <span className="font-mono font-medium" style={{ color: 'var(--color-ink-2)' }}>
                  {shortKey(address, 5, 4)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    copiedKey ? 'text-emerald-700' : ''
                  }`}
                  style={copiedKey ? undefined : { color: 'var(--color-muted)' }}
                >
                  {copiedKey ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </span>
              </button>
            </div>
          </div>

          {renderSignOutControl(mobile)}
        </div>
      );
    }

    if (privyProvisioning) {
      return (
        <div
          className="flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium"
          style={{
            background: 'var(--color-paper)',
            borderColor: 'var(--color-rule)',
            color: 'var(--color-ink-2)',
          }}
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          <span>Creating Stellar wallet…</span>
        </div>
      );
    }

    if (privyAuthenticated) {
      return (
        <div className="space-y-2">
          <div
            className="space-y-2.5 rounded-2xl border p-3"
            style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
          >
            <p
              className="truncate text-xs font-semibold"
              style={{ color: 'var(--color-ink)' }}
              title={email || undefined}
            >
              {displayIdentity}
            </p>
            {privyError ? (
              <p className="text-xs leading-snug text-rose-700" role="alert">
                {privyError}
              </p>
            ) : null}
            <button
              type="button"
              onClick={retryPrivyWallet}
              className="coral-btn-card w-full"
              style={{ minHeight: mobile ? 44 : 36, fontSize: '0.8125rem' }}
            >
              Setup Stellar wallet
            </button>
          </div>
          {renderSignOutControl(mobile)}
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => {
          setError(null);
          setMobileNavOpen(false);
          setConnectModalOpen(true);
        }}
        className="coral-btn-ink w-full"
        style={{ minHeight: mobile ? 44 : 40, fontSize: '0.875rem' }}
      >
        Sign in
      </button>
    );
  }

  return (
    <>
      <span className="sr-only" role="status" aria-live="polite">
        {copyNotice}
      </span>

      {isPublicPage ? (
        /* PUBLIC MARKETING + PROOF LEDGER SHELL (/, /proof) */
        <div className="flex min-h-screen flex-col">
          <a
            href="#main-content"
            className="fixed left-4 top-4 z-[500] -translate-y-24 rounded-xl px-4 py-2 text-sm font-semibold transition-transform focus:translate-y-0"
            style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
          >
            Skip to main content
          </a>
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
                  { href: '/shops', label: 'My Shops' },
                  { href: '/proof', label: 'Proof ledger' },
                ].map((link) => {
                  const active = link.href === '/proof' && pathname.startsWith('/proof');
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={active ? 'page' : undefined}
                      className="rounded-full px-3.5 py-1.5 text-[0.875rem] font-medium transition-colors hover:bg-[var(--color-paper)]"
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

          <main id="main-content" className="flex-1">
            {children}
          </main>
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
                    style={{ minHeight: 38, padding: '0 14px', fontSize: '0.75rem' }}
                  >
                    {userHandle ? `@${userHandle}` : shortKey(address, 5, 4)}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setConnectModalOpen(true);
                    }}
                    className="coral-btn-ink"
                    style={{ minHeight: 38, padding: '0 16px', fontSize: '0.8125rem' }}
                  >
                    Sign in
                  </button>
                )}
              </div>
            </div>
          </header>
          <main id="main-content" className="flex-1">
            {children}
          </main>
        </div>
      ) : (
        /* CONSUMER BANKING WORKSPACE SHELL (/app, /ai, /shops) */
        <div className="flex min-h-screen" style={{ background: 'var(--color-paper)' }}>
          <a
            href="#main-content"
            className="fixed left-4 top-4 z-[500] -translate-y-24 rounded-xl px-4 py-2 text-sm font-semibold transition-transform focus:translate-y-0"
            style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
          >
            Skip to main content
          </a>

          {/* Desktop Docked Left Sidebar */}
          <aside
            aria-label="Workspace sidebar"
            className="no-print sticky top-0 hidden h-dvh max-h-dvh w-[244px] shrink-0 flex-col border-r lg:flex"
            style={{
              background: 'var(--color-cotton)',
              borderColor: 'var(--color-rule)',
            }}
          >
            {/* Brand Header — Plumb-aligned with nav icons via px-3 */}
            <div className="shrink-0 px-3.5 pt-5 pb-3">
              <div className="flex items-center justify-between gap-2 px-3">
                <Link
                  href="/app"
                  aria-label="Nogah overview"
                  className="inline-flex items-center gap-2.5 font-display text-[1.15rem] font-semibold tracking-tight"
                  style={{ color: 'var(--color-ink)' }}
                >
                  <NogahMark />
                  <span>Nogah</span>
                </Link>
                {network === 'testnet' ? (
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                    Testnet
                  </span>
                ) : null}
              </div>
            </div>

            {/* Scrollable Workspace Navigation */}
            <nav
              aria-label="Workspace navigation"
              className="min-h-0 flex-1 overflow-y-auto px-3.5 py-2"
            >
              <ul className="space-y-1">
                {MONEY_WORKSPACE_NAV.map((item) => (
                  <li key={item.id}>
                    <WorkspaceNavLink item={item} active={item.match(pathname, activeTabParam)} />
                  </li>
                ))}
              </ul>

              <div
                className="mt-5 border-t pt-4"
                style={{ borderColor: 'var(--color-rule)' }}
              >
                <p
                  id="desktop-nav-tools-label"
                  className="px-3 pb-2 text-xs font-medium"
                  style={{ color: 'var(--color-muted)' }}
                >
                  Tools &amp; shops
                </p>
                <ul aria-labelledby="desktop-nav-tools-label" className="space-y-1">
                  {TOOLS_BUSINESS_NAV.map((item) => (
                    <li key={item.id}>
                      <WorkspaceNavLink
                        item={item}
                        active={item.match(pathname, activeTabParam)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </nav>

            {/* Bottom Utility Links + Human-First Account Footer */}
            <div
              className="shrink-0 space-y-3 border-t px-3.5 pt-3 pb-4"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <nav aria-label="Account and verification">
                <ul className="space-y-0.5">
                  {UTILITY_WORKSPACE_NAV.map((item) => (
                    <li key={item.id}>
                      <WorkspaceNavLink
                        item={item}
                        active={item.match(pathname, activeTabParam)}
                      />
                    </li>
                  ))}
                </ul>
              </nav>

              <div className="border-t pt-3" style={{ borderColor: 'var(--color-rule)' }}>
                {renderAccountFooter(false)}
              </div>
            </div>
          </aside>

          {/* Main Dashboard Column */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Mobile Sticky Header */}
            <header
              className="no-print sticky top-0 z-[200] flex h-[60px] items-center justify-between border-b px-4 lg:hidden"
              style={{
                background: 'var(--color-cotton)',
                borderColor: 'var(--color-rule)',
              }}
            >
              <div className="flex items-center gap-2">
                <Link
                  href="/app"
                  aria-label="Nogah overview"
                  className="inline-flex items-center gap-2 font-display text-lg font-semibold"
                  style={{ color: 'var(--color-ink)' }}
                >
                  <NogahMark />
                  <span>Nogah</span>
                </Link>
                {network === 'testnet' ? (
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                    Testnet
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                {address ? (
                  <button
                    type="button"
                    onClick={() => void copyAddress()}
                    aria-label="Copy Stellar wallet address"
                    className="coral-btn-card fig inline-flex items-center gap-1.5"
                    style={{ minHeight: 40, padding: '0 12px', fontSize: '0.75rem' }}
                  >
                    {copiedKey ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Copied</span>
                      </>
                    ) : (
                      <>
                        <span>{shortKey(address, 4, 4)}</span>
                        <Copy className="h-3.5 w-3.5" style={{ color: 'var(--color-muted)' }} />
                      </>
                    )}
                  </button>
                ) : privyProvisioning ? (
                  <span
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 text-xs font-medium"
                    style={{
                      background: 'var(--color-paper)',
                      borderColor: 'var(--color-rule)',
                      color: 'var(--color-ink-2)',
                    }}
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Setting up…
                  </span>
                ) : privyAuthenticated ? (
                  <button
                    type="button"
                    onClick={retryPrivyWallet}
                    className="coral-btn-card"
                    style={{ minHeight: 40, padding: '0 12px', fontSize: '0.75rem' }}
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
                    style={{ minHeight: 40, padding: '0 14px', fontSize: '0.8125rem' }}
                  >
                    Sign in
                  </button>
                )}

                <button
                  ref={mobileMenuBtnRef}
                  type="button"
                  aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
                  aria-expanded={mobileNavOpen}
                  aria-controls="mobile-workspace-nav"
                  onClick={() => setMobileNavOpen((v) => !v)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl transition-colors hover:bg-[var(--color-paper)]"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
              </div>
            </header>

            {/* Fixed Mobile Drawer Overlay — Always reachable regardless of scroll depth */}
            {mobileNavOpen ? (
              <>
                <div
                  aria-hidden="true"
                  onClick={() => setMobileNavOpen(false)}
                  className="no-print fixed inset-0 top-[60px] z-[185] lg:hidden"
                  style={{
                    background: 'color-mix(in oklab, var(--color-ink) 28%, transparent)',
                    backdropFilter: 'blur(2px)',
                  }}
                />
                <div
                  id="mobile-workspace-nav"
                  className="no-print fixed inset-x-0 top-[60px] z-[190] max-h-[calc(100dvh-60px)] overflow-y-auto border-b px-4 py-4 shadow-lg lg:hidden"
                  style={{
                    background: 'var(--color-cotton)',
                    borderColor: 'var(--color-rule)',
                  }}
                >
                  <nav aria-label="Mobile workspace navigation" className="space-y-4">
                    <ul className="space-y-1">
                      {MONEY_WORKSPACE_NAV.map((item) => (
                        <li key={item.id}>
                          <WorkspaceNavLink
                            item={item}
                            active={item.match(pathname, activeTabParam)}
                            mobile
                          />
                        </li>
                      ))}
                    </ul>

                    <div className="border-t pt-3" style={{ borderColor: 'var(--color-rule)' }}>
                      <p
                        id="mobile-nav-tools-label"
                        className="px-3 pb-1.5 text-xs font-medium"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        Tools &amp; shops
                      </p>
                      <ul aria-labelledby="mobile-nav-tools-label" className="space-y-1">
                        {TOOLS_BUSINESS_NAV.map((item) => (
                          <li key={item.id}>
                            <WorkspaceNavLink
                              item={item}
                              active={item.match(pathname, activeTabParam)}
                              mobile
                            />
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-t pt-3" style={{ borderColor: 'var(--color-rule)' }}>
                      <ul className="space-y-1">
                        {UTILITY_WORKSPACE_NAV.map((item) => (
                          <li key={item.id}>
                            <WorkspaceNavLink
                              item={item}
                              active={item.match(pathname, activeTabParam)}
                              mobile
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  </nav>

                  <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--color-rule)' }}>
                    {renderAccountFooter(true)}
                  </div>
                </div>
              </>
            ) : null}

            <main id="main-content" className="flex-1">
              {children}
            </main>
          </div>
        </div>
      )}

      {/* CONNECT WALLET MODAL */}
      {connectModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-modal-title"
          onClick={() => setConnectModalOpen(false)}
          className="fixed inset-0 z-[400] flex items-center justify-center p-4"
          style={{
            background: 'color-mix(in oklab, var(--color-ink) 40%, transparent)',
            backdropFilter: 'blur(4px)',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="coral-stock w-full max-w-md p-6 sm:p-7"
          >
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
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-[var(--color-paper)]"
                style={{ color: 'var(--color-muted)' }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error || privyError ? (
              <div
                role="alert"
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
