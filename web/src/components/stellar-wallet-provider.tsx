'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { PrivyProvider, useLogin, useModalStatus, usePrivy } from '@privy-io/react-auth';
import {
  useCreateWallet,
  useExportWallet,
  useSignRawHash,
} from '@privy-io/react-auth/extended-chains';
import {
  Asset,
  Horizon,
  Keypair,
  Memo,
  Operation,
  Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import {
  STELLAR_NETWORKS,
  type StellarNetworkKey,
  explorerTxUrl,
} from '@/lib/stellar';
import { DISPOSABLE_EMAIL_ERROR, isDisposableEmail } from '@/lib/abuse-guards';

export type WalletMode = 'privy' | 'freighter' | 'embedded' | null;

export interface AccountBalances {
  xlm: string;
  usdc: string;
  eurc: string;
  hasUsdcTrustline: boolean;
}

export interface AccountTx {
  hash: string;
  ledger: number;
  createdAt: string;
  successful: boolean;
  memo: string;
  operationCount: number;
  explorerUrl: string;
  direction?: 'in' | 'out';
  amount?: string;
  asset?: string;
  counterparty?: string;
  title?: string;
  subtitle?: string;
  isDust?: boolean;
}

export interface SendPaymentInput {
  destination: string;
  amount: string;
  asset: 'XLM' | 'USDC';
  memo?: string;
  usePathFromXlm?: boolean;
  maxXlmSource?: string;
  tryFeeBumpSponsor?: boolean;
}

export interface SendPaymentResult {
  txHash: string;
  explorerUrl: string;
  sponsored: boolean;
  network: StellarNetworkKey;
}

interface StellarWalletContextValue {
  network: StellarNetworkKey;
  setNetwork: (net: StellarNetworkKey) => void;
  address: string | null;
  email: string | null;
  userHandle: string | null;
  setUserHandle: (handle: string | null) => void;
  walletMode: WalletMode;
  authReady: boolean;
  privyConfigured: boolean;
  privyReady: boolean;
  privyModalOpen: boolean;
  privyAuthenticated: boolean;
  privyProvisioning: boolean;
  privyError: string | null;
  retryPrivyWallet: () => void;
  funded: boolean;
  accountLoaded: boolean;
  sponsorEnabled: boolean;
  activatingWallet: boolean;
  activationError: string | null;
  activateSponsoredWallet: () => Promise<SendPaymentResult | null>;
  balances: AccountBalances;
  transactions: AccountTx[];
  loadingAccount: boolean;
  connectModalOpen: boolean;
  setConnectModalOpen: (open: boolean, redirectTo?: string) => void;
  connectPrivy: (redirectTo?: string) => void;
  connectFreighter: () => Promise<void>;
  createEmbeddedWallet: (autoFundTestnet?: boolean) => Promise<void>;
  importEmbeddedWallet: (secret: string) => Promise<void>;
  exportEmbeddedSecret: () => string | null;
  exportPrivyWallet: () => Promise<void>;
  disconnect: () => void;
  refreshAccount: () => Promise<void>;
  fundTestnetFriendbot: () => Promise<{ ok: boolean; txHash?: string | null; error?: string }>;
  ensureUsdcTrustline: () => Promise<SendPaymentResult>;
  sendPayment: (input: SendPaymentInput) => Promise<SendPaymentResult>;
}

const SESSION_SECRET_KEY = 'nogah.testnet.ephemeral.secret.v1';
const STORAGE_NET_KEY = 'nogah.network.v1';
const STORAGE_MODE_KEY = 'nogah.mode.v1';
const STORAGE_ADDR_KEY = 'nogah.address.v1';
const STORAGE_ACCT_CACHE_PREFIX = 'nogah.acct.v1:';
const STORAGE_POST_LOGIN_REDIRECT_KEY = 'nogah.post_login_redirect.v1';

let inMemoryPendingRedirect: string | null = null;

function isPublicRoute(pathname: string | null): boolean {
  return pathname === '/' || pathname === '/proof' || Boolean(pathname?.startsWith('/proof/'));
}

function savePendingRedirect(target: string | null): void {
  inMemoryPendingRedirect = target;
  if (typeof window === 'undefined') return;
  try {
    if (target) {
      sessionStorage.setItem(STORAGE_POST_LOGIN_REDIRECT_KEY, target);
    } else {
      sessionStorage.removeItem(STORAGE_POST_LOGIN_REDIRECT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function consumePendingRedirect(): string | null {
  const mem = inMemoryPendingRedirect;
  inMemoryPendingRedirect = null;
  if (typeof window === 'undefined') return mem;
  try {
    const val = sessionStorage.getItem(STORAGE_POST_LOGIN_REDIRECT_KEY);
    if (val) {
      sessionStorage.removeItem(STORAGE_POST_LOGIN_REDIRECT_KEY);
      return val;
    }
  } catch {
    // Ignore storage errors
  }
  return mem;
}

function clearPendingRedirect(): void {
  savePendingRedirect(null);
}

const EMPTY_BALANCES: AccountBalances = {
  xlm: '0.0000',
  usdc: '0.00',
  eurc: '0.00',
  hasUsdcTrustline: false,
};

interface CachedAccountSnapshot {
  funded: boolean;
  balances: AccountBalances;
  updatedAt: number;
}

function readCachedAccount(
  addr: string,
  net: StellarNetworkKey
): CachedAccountSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${STORAGE_ACCT_CACHE_PREFIX}${net}:${addr}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAccountSnapshot>;
    if (typeof parsed.funded !== 'boolean' || !parsed.balances) return null;
    return {
      funded: parsed.funded,
      balances: {
        xlm: String(parsed.balances.xlm || '0.0000'),
        usdc: String(parsed.balances.usdc || '0.00'),
        eurc: String(parsed.balances.eurc || '0.00'),
        hasUsdcTrustline: Boolean(parsed.balances.hasUsdcTrustline),
      },
      updatedAt: Number(parsed.updatedAt || 0),
    };
  } catch {
    return null;
  }
}

function writeCachedAccount(
  addr: string,
  net: StellarNetworkKey,
  funded: boolean,
  balances: AccountBalances
) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      `${STORAGE_ACCT_CACHE_PREFIX}${net}:${addr}`,
      JSON.stringify({ funded, balances, updatedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function bytesToHex(bytes: Uint8Array): `0x${string}` {
  let out = '0x';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out as `0x${string}`;
}

function hexToBase64(hex: string): string {
  const clean = hex.replace(/^0x/i, '').trim();
  let binary = '';
  for (let i = 0; i < clean.length; i += 2) {
    binary += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
  }
  return btoa(binary);
}

function extractWalletError(raw: unknown, fallback: string): string {
  let msg = '';
  if (typeof raw === 'string') {
    msg = raw.trim();
  } else if (raw && typeof raw === 'object') {
    const obj = raw as { message?: unknown; error?: unknown; code?: unknown };
    if (typeof obj.message === 'string' && obj.message.trim()) {
      msg = obj.message.trim();
    } else if (typeof obj.error === 'string' && obj.error.trim()) {
      msg = obj.error.trim();
    } else if (obj.code !== undefined) {
      msg = `Wallet returned error code ${String(obj.code)}.`;
    }
  }
  if (!msg || msg === '[object Object]') {
    msg = fallback;
  }
  const isHttpLocal =
    typeof window !== 'undefined' && window.location.protocol === 'http:';
  if (isHttpLocal && /ssl|secure|certificate|declin|reject|cancel|not allowed|code -?\d/i.test(msg)) {
    return `${msg} (Note: Varial blocks signing on non-HTTPS localhost by default — use Privy email/Google login or open the live HTTPS URL.)`;
  }
  return msg;
}

function truncateUtf8Bytes(input: string, maxBytes: number): string {
  const encoder = new TextEncoder();
  let out = '';
  let byteLen = 0;
  for (const ch of input.trim()) {
    const chBytes = encoder.encode(ch).length;
    if (byteLen + chBytes > maxBytes) break;
    out += ch;
    byteLen += chBytes;
  }
  return out;
}

function parsePositiveAmount(raw: string): string {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,7})?$/.test(trimmed)) {
    throw new Error('Enter a valid positive amount (up to 7 decimal places).');
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Amount must be greater than zero.');
  }
  return num.toFixed(7);
}

const StellarWalletContext = createContext<StellarWalletContextValue | null>(null);

interface CoreWalletBridgeProps {
  children: React.ReactNode;
  configReady: boolean;
  privyConfigured: boolean;
  privyReady: boolean;
  privyModalOpen: boolean;
  privyAuthenticated: boolean;
  privyAddress: string | null;
  privyEmail: string | null;
  privyProvisioning: boolean;
  privyError: string | null;
  privyLogin: (() => void) | null;
  privyLogout: (() => Promise<void>) | null;
  privySignRawHash: ((walletAddress: string, hashHex: `0x${string}`) => Promise<string>) | null;
  privyExportWallet: ((walletAddress: string) => Promise<void>) | null;
  privyRetryWallet: (() => void) | null;
}

function CoreStellarWalletProvider({
  children,
  configReady,
  privyConfigured,
  privyReady,
  privyModalOpen,
  privyAuthenticated,
  privyAddress,
  privyEmail,
  privyProvisioning,
  privyError,
  privyLogin,
  privyLogout,
  privySignRawHash,
  privyExportWallet,
  privyRetryWallet,
}: CoreWalletBridgeProps) {
  const router = useRouter();
  const pathname = usePathname();
  const defaultNet: StellarNetworkKey =
    process.env.NEXT_PUBLIC_STELLAR_DEFAULT_NETWORK === 'testnet' ? 'testnet' : 'mainnet';

  const [network, setNetworkState] = useState<StellarNetworkKey>(defaultNet);
  const [localAddress, setLocalAddress] = useState<string | null>(null);
  const [localMode, setLocalMode] = useState<'freighter' | 'embedded' | null>(null);
  const [localHydrated, setLocalHydrated] = useState(false);
  // Keep ephemeral Testnet secret inside a private ref closure — never expose in React Context state.
  const embeddedSecretRef = useRef<string | null>(null);
  const fetchSeqRef = useRef(0);
  const activeFetchCtrlRef = useRef<AbortController | null>(null);

  const [funded, setFunded] = useState(false);
  const [accountLoaded, setAccountLoaded] = useState(false);
  const [sponsorConfig, setSponsorConfig] = useState<{ mainnet: boolean; testnet: boolean }>({
    mainnet: false,
    testnet: false,
  });
  const [activatingWallet, setActivatingWallet] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);
  const autoActivateAttemptedRef = useRef<Set<string>>(new Set());
  const autoHandleRegisteredRef = useRef<Set<string>>(new Set());
  const [userHandle, setUserHandle] = useState<string | null>(null);
  const [balances, setBalances] = useState<AccountBalances>(EMPTY_BALANCES);
  const [transactions, setTransactions] = useState<AccountTx[]>([]);
  const [loadingAccount, setLoadingAccount] = useState(false);
  const [connectModalOpen, setConnectModalOpenState] = useState(false);
  const pendingPrivyOpenRef = useRef(false);
  const pendingPrivyOpenTargetRef = useRef<string | undefined>(undefined);
  const cameFromPrivyOAuthRef = useRef(
    typeof window !== 'undefined' && window.location.search.includes('privy_oauth_')
  );

  // Restore saved session on mount (always live Stellar Mainnet in production consumer UX)
  useEffect(() => {
    try {
      localStorage.removeItem('stelpay.embedded.secret.v1');
      localStorage.setItem(STORAGE_NET_KEY, 'mainnet');
      setNetworkState('mainnet');

      const savedMode =
        sessionStorage.getItem(STORAGE_MODE_KEY) || localStorage.getItem(STORAGE_MODE_KEY);
      const savedAddr = localStorage.getItem(STORAGE_ADDR_KEY);

      if (savedMode === 'freighter' && savedAddr) {
        setLocalAddress(savedAddr);
        setLocalMode('freighter');
      }
    } catch {
      // Ignore storage errors
    } finally {
      setLocalHydrated(true);
    }
  }, []);

  const authReady = configReady && localHydrated && (!privyConfigured || privyReady);

  // Derive active wallet (explicit Freighter/embedded takes priority when selected; otherwise Privy)
  const usePrivySession = !localMode && privyAuthenticated && Boolean(privyAddress);
  const walletMode: WalletMode = localMode
    ? localMode
    : usePrivySession
      ? 'privy'
      : null;
  const address: string | null = localMode
    ? localAddress
    : usePrivySession
      ? privyAddress
      : null;
  const email: string | null = walletMode === 'privy' ? privyEmail : null;

  // Auto-link every signed-in user's email & personal @tag so friends can send directly by email or @handle
  useEffect(() => {
    if (!address) {
      setUserHandle(null);
      return;
    }
    let active = true;
    const key = `${address}:${email || ''}`;
    if (email && !autoHandleRegisteredRef.current.has(key)) {
      autoHandleRegisteredRef.current.add(key);
      fetch('/api/federation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: address, email, autoRegister: true }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (active && d?.ok && d.record?.handle) {
            setUserHandle(String(d.record.handle));
          }
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }

    fetch(`/api/federation?type=id&q=${encodeURIComponent(address)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.stellar_address) {
          setUserHandle(String(d.stellar_address).split('*')[0] || null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [address, email]);

  // Check whether server-side CAP-33 Reserve & Fee-Bump Sponsorship is enabled
  useEffect(() => {
    let active = true;
    fetch('/api/config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { sponsorEnabled?: { mainnet?: boolean; testnet?: boolean } }) => {
        if (!active || !d?.sponsorEnabled) return;
        setSponsorConfig({
          mainnet: Boolean(d.sponsorEnabled.mainnet),
          testnet: Boolean(d.sponsorEnabled.testnet),
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const sponsorEnabled = sponsorConfig[network];

  // Close connect modal & enter /app immediately after Privy sign-in completes
  // (including full-page Google OAuth redirects where sessionStorage or privy_oauth_ persists the flow).
  useEffect(() => {
    if (privyAuthenticated && !localMode) {
      setConnectModalOpenState(false);
      const pendingTarget = consumePendingRedirect();
      if (pendingTarget) {
        cameFromPrivyOAuthRef.current = false;
        router.replace(pendingTarget);
      } else if (cameFromPrivyOAuthRef.current && isPublicRoute(pathname)) {
        cameFromPrivyOAuthRef.current = false;
        router.replace('/app');
      }
    }
  }, [privyAuthenticated, localMode, pathname, router]);

  const setNetwork = useCallback((net: StellarNetworkKey) => {
    setNetworkState(net);
    try {
      localStorage.setItem(STORAGE_NET_KEY, net);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const refreshAccount = useCallback(async () => {
    activeFetchCtrlRef.current?.abort();
    const seq = ++fetchSeqRef.current;

    if (!address) {
      setFunded(false);
      setAccountLoaded(false);
      setBalances(EMPTY_BALANCES);
      setTransactions([]);
      setLoadingAccount(false);
      return;
    }

    const cached = readCachedAccount(address, network);
    if (cached) {
      setFunded(cached.funded);
      setBalances(cached.balances);
      setAccountLoaded(true);
    } else {
      setAccountLoaded(false);
    }

    const ctrl = new AbortController();
    activeFetchCtrlRef.current = ctrl;
    setLoadingAccount(true);
    try {
      const res = await fetch(
        `/api/stellar/account?account=${encodeURIComponent(address)}&network=${network}`,
        { cache: 'no-store', signal: ctrl.signal }
      );
      const data = await res.json();
      if (seq !== fetchSeqRef.current) return;
      if (data.ok) {
        const nextFunded = Boolean(data.funded);
        const nextBalances: AccountBalances = data.balances || EMPTY_BALANCES;
        setFunded(nextFunded);
        setBalances(nextBalances);
        setTransactions(data.transactions || []);
        setAccountLoaded(true);
        writeCachedAccount(address, network, nextFunded, nextBalances);
      }
    } catch {
      // Ignore aborted or transient network errors; keep cached/previous balances stable
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoadingAccount(false);
      }
    }
  }, [address, network]);

  useEffect(() => {
    void refreshAccount();
    return () => {
      activeFetchCtrlRef.current?.abort();
    };
  }, [refreshAccount]);

  const connectPrivy = useCallback(
    (redirectTo?: string) => {
      const target = redirectTo || (isPublicRoute(pathname) ? '/app' : null);

      // If already signed in via Privy, jump straight to the dashboard instead of re-opening Privy login
      if (privyAuthenticated && !localMode) {
        setConnectModalOpenState(false);
        clearPendingRedirect();
        if (target) {
          router.push(target);
        }
        return;
      }

      if (!privyLogin) return;
      // Clear any local Freighter/embedded override so Privy takes over seamlessly
      embeddedSecretRef.current = null;
      setLocalAddress(null);
      setLocalMode(null);
      savePendingRedirect(target);
      try {
        sessionStorage.removeItem(SESSION_SECRET_KEY);
        sessionStorage.removeItem(STORAGE_MODE_KEY);
        localStorage.removeItem(STORAGE_MODE_KEY);
        localStorage.removeItem(STORAGE_ADDR_KEY);
      } catch {
        // Ignore
      }
      setConnectModalOpenState(false);
      privyLogin();
    },
    [privyAuthenticated, localMode, privyLogin, pathname, router]
  );

  // Open Privy's default native sign-in modal directly whenever Privy is configured (no intermediate modal!)
  const setConnectModalOpen = useCallback(
    (open: boolean, redirectTo?: string) => {
      if (!open) {
        pendingPrivyOpenRef.current = false;
        pendingPrivyOpenTargetRef.current = undefined;
        clearPendingRedirect();
        setConnectModalOpenState(false);
        return;
      }
      const target = redirectTo || (isPublicRoute(pathname) ? '/app' : null);
      if (address || (privyAuthenticated && !localMode)) {
        if (target) {
          router.push(target);
        }
        return;
      }
      if (privyConfigured) {
        if (privyReady && privyLogin) {
          connectPrivy(redirectTo);
        } else {
          pendingPrivyOpenRef.current = true;
          pendingPrivyOpenTargetRef.current = redirectTo;
          savePendingRedirect(target);
        }
        return;
      }
      savePendingRedirect(target);
      setConnectModalOpenState(true);
    },
    [
      address,
      privyAuthenticated,
      localMode,
      privyConfigured,
      privyReady,
      privyLogin,
      connectPrivy,
      pathname,
      router,
    ]
  );

  // If the user clicked Sign in while Privy SDK was still hydrating, open Privy the instant it's ready
  useEffect(() => {
    if (pendingPrivyOpenRef.current && privyConfigured && privyReady && privyLogin) {
      pendingPrivyOpenRef.current = false;
      const target = pendingPrivyOpenTargetRef.current;
      pendingPrivyOpenTargetRef.current = undefined;
      connectPrivy(target);
    }
  }, [privyConfigured, privyReady, privyLogin, connectPrivy]);

  const connectFreighter = useCallback(async () => {
    const freighter = await import('@stellar/freighter-api');
    const conn = await freighter.isConnected();
    if (!conn.isConnected) {
      throw new Error(
        'Freighter / Varial wallet extension was not detected. Sign in with Privy (Email or Google) or create a Testnet Demo Wallet below.'
      );
    }
    const access = await freighter.requestAccess();
    if (access.error || !access.address) {
      throw new Error(extractWalletError(access.error, 'Freighter connection was cancelled.'));
    }
    embeddedSecretRef.current = null;
    setLocalAddress(access.address);
    setLocalMode('freighter');
    setConnectModalOpenState(false);

    let detectedNet: StellarNetworkKey | null = null;
    try {
      const details = await freighter.getNetworkDetails();
      if (details?.network === 'PUBLIC' || details?.networkPassphrase?.includes('Public')) {
        detectedNet = 'mainnet';
      } else if (details?.network === 'TESTNET' || details?.networkPassphrase?.includes('Test')) {
        detectedNet = 'testnet';
      }
      if (detectedNet) setNetworkState(detectedNet);
    } catch {
      // Ignore network detection failure
    }
    try {
      sessionStorage.removeItem(SESSION_SECRET_KEY);
      localStorage.setItem(STORAGE_MODE_KEY, 'freighter');
      localStorage.setItem(STORAGE_ADDR_KEY, access.address);
      if (detectedNet) localStorage.setItem(STORAGE_NET_KEY, detectedNet);
    } catch {
      // Ignore
    }
    const pending = consumePendingRedirect();
    if (pending) {
      router.push(pending);
    } else if (isPublicRoute(pathname)) {
      router.push('/app');
    }
  }, [pathname, router]);

  const createEmbeddedWallet = useCallback(
    async (autoFundTestnet = true) => {
      const kp = Keypair.random();
      const secret = kp.secret();
      const pub = kp.publicKey();
      embeddedSecretRef.current = secret;
      setLocalAddress(pub);
      setLocalMode('embedded');
      setNetworkState('testnet');
      setConnectModalOpenState(false);
      try {
        sessionStorage.setItem(SESSION_SECRET_KEY, secret);
        sessionStorage.setItem(STORAGE_MODE_KEY, 'embedded');
        localStorage.setItem(STORAGE_NET_KEY, 'testnet');
        localStorage.removeItem(STORAGE_ADDR_KEY);
      } catch {
        // Ignore
      }

      if (autoFundTestnet) {
        try {
          await fetch('/api/stellar/account', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ account: pub }),
          });
        } catch {
          // User can retry funding manually
        }
      }
      const pending = consumePendingRedirect();
      if (pending) {
        router.push(pending);
      } else if (isPublicRoute(pathname)) {
        router.push('/app');
      }
    },
    [pathname, router]
  );

  const importEmbeddedWallet = useCallback(
    async (secret: string) => {
      const trimmed = secret.trim();
      const kp = Keypair.fromSecret(trimmed);
      embeddedSecretRef.current = trimmed;
      setLocalAddress(kp.publicKey());
      setLocalMode('embedded');
      setNetworkState('testnet');
      setConnectModalOpenState(false);
      try {
        sessionStorage.setItem(SESSION_SECRET_KEY, trimmed);
        sessionStorage.setItem(STORAGE_MODE_KEY, 'embedded');
        localStorage.setItem(STORAGE_NET_KEY, 'testnet');
      } catch {
        // Ignore
      }
      const pending = consumePendingRedirect();
      if (pending) {
        router.push(pending);
      } else if (isPublicRoute(pathname)) {
        router.push('/app');
      }
    },
    [pathname, router]
  );

  const exportEmbeddedSecret = useCallback(() => {
    return walletMode === 'embedded' ? embeddedSecretRef.current : null;
  }, [walletMode]);

  const exportPrivyWallet = useCallback(async () => {
    if (walletMode !== 'privy' || !address || !privyExportWallet) {
      throw new Error('Privy wallet export is only available when signed in with Privy.');
    }
    await privyExportWallet(address);
  }, [walletMode, address, privyExportWallet]);

  const retryPrivyWallet = useCallback(() => {
    privyRetryWallet?.();
  }, [privyRetryWallet]);

  const disconnect = useCallback(() => {
    activeFetchCtrlRef.current?.abort();
    fetchSeqRef.current += 1;
    clearPendingRedirect();
    embeddedSecretRef.current = null;
    setLocalAddress(null);
    setLocalMode(null);
    setFunded(false);
    setAccountLoaded(false);
    setBalances(EMPTY_BALANCES);
    setTransactions([]);
    try {
      sessionStorage.removeItem(SESSION_SECRET_KEY);
      sessionStorage.removeItem(STORAGE_MODE_KEY);
      localStorage.removeItem('stelpay.embedded.secret.v1');
      localStorage.removeItem('nogah.ask.threads.v2');
      localStorage.removeItem(STORAGE_MODE_KEY);
      localStorage.removeItem(STORAGE_ADDR_KEY);
    } catch {
      // Ignore
    }
    if (privyAuthenticated && privyLogout) {
      void privyLogout();
    }
  }, [privyAuthenticated, privyLogout]);

  const fundTestnetFriendbot = useCallback(async () => {
    if (!address) return { ok: false, error: 'Connect or create a wallet first.' };
    const res = await fetch('/api/stellar/account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: address }),
    });
    const data = await res.json();
    if (data.ok) {
      await refreshAccount();
      return { ok: true, txHash: data.txHash };
    }
    return { ok: false, error: data.error || 'Friendbot request failed.' };
  }, [address, refreshAccount]);

  const signAndSubmitTx = useCallback(
    async (
      tx: ReturnType<TransactionBuilder['build']>,
      trySponsor = false
    ): Promise<SendPaymentResult> => {
      if (walletMode === 'embedded' && network === 'mainnet') {
        throw new Error(
          'Sign in with Privy or connect Freighter for Stellar Mainnet transactions. The ephemeral browser wallet is restricted to Testnet.'
        );
      }

      const net = STELLAR_NETWORKS[network];
      let signedXdr: string;

      if (walletMode === 'embedded' && embeddedSecretRef.current) {
        const kp = Keypair.fromSecret(embeddedSecretRef.current);
        tx.sign(kp);
        signedXdr = tx.toXDR();
      } else if (walletMode === 'privy') {
        if (!privySignRawHash || !address) {
          throw new Error('Privy Stellar signer is still initializing. Try again in a moment.');
        }
        const txHashHex = bytesToHex(tx.hash());
        const rawSigHex = await privySignRawHash(address, txHashHex);
        tx.addSignature(address, hexToBase64(rawSigHex));
        signedXdr = tx.toXDR();
      } else if (walletMode === 'freighter') {
        const freighter = await import('@stellar/freighter-api');
        try {
          const details = await freighter.getNetworkDetails();
          if (details?.networkPassphrase && details.networkPassphrase !== net.networkPassphrase) {
            const walletNetLabel = details.network === 'PUBLIC' ? 'Main Net' : 'Test Net';
            const neededLabel = network === 'mainnet' ? 'Main Net' : 'Test Net';
            throw new Error(
              `Your wallet extension is set to ${walletNetLabel}, but this action is on ${neededLabel}. Open your Freighter/Varial extension, switch it to ${neededLabel}, and try again.`
            );
          }
        } catch (netErr) {
          if (netErr instanceof Error && netErr.message.includes('wallet extension is set to')) {
            throw netErr;
          }
        }
        const signed = await freighter.signTransaction(tx.toXDR(), {
          networkPassphrase: net.networkPassphrase,
        });
        if (signed.error || !signed.signedTxXdr) {
          throw new Error(
            extractWalletError(
              signed.error,
              'Transaction signing was cancelled or blocked by your wallet.'
            )
          );
        }
        signedXdr = signed.signedTxXdr;
      } else {
        throw new Error('Sign in with Privy or connect Freighter before signing.');
      }

      if (trySponsor) {
        try {
          const sponsorRes = await fetch('/api/stellar/sponsor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ xdr: signedXdr, network }),
          });
          const sponsorJson = await sponsorRes.json();
          if (sponsorRes.ok && sponsorJson.ok && sponsorJson.txHash) {
            await refreshAccount();
            return {
              txHash: sponsorJson.txHash,
              explorerUrl: sponsorJson.explorerUrl,
              sponsored: true,
              network,
            };
          }
        } catch {
          // Gracefully fall back to direct Horizon submission
        }
      }

      const server = new Horizon.Server(net.horizonUrl);
      const parsed = TransactionBuilder.fromXDR(signedXdr, net.networkPassphrase);
      const submitted = await server.submitTransaction(parsed);
      await refreshAccount();
      return {
        txHash: submitted.hash,
        explorerUrl: explorerTxUrl(submitted.hash, network),
        sponsored: false,
        network,
      };
    },
    [address, network, privySignRawHash, refreshAccount, walletMode]
  );

  const activateSponsoredWallet = useCallback(async (): Promise<SendPaymentResult | null> => {
    if (!address) throw new Error('Sign in to activate your Stellar wallet.');
    if (walletMode === 'embedded' && network === 'mainnet') {
      throw new Error('Sign in with Privy or connect Freighter for Stellar Mainnet.');
    }

    setActivatingWallet(true);
    setActivationError(null);
    try {
      const res = await fetch('/api/stellar/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: address, network, email: privyEmail }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        const msg = data.error || 'Sponsored wallet activation failed.';
        setActivationError(msg);
        throw new Error(msg);
      }
      if (data.alreadyActive) {
        await refreshAccount();
        return null;
      }

      const net = STELLAR_NETWORKS[network];
      const parsed = TransactionBuilder.fromXDR(String(data.xdr), net.networkPassphrase);
      if (!(parsed instanceof Transaction)) {
        throw new Error('Unexpected activation transaction envelope.');
      }

      let signedXdr: string;
      if (walletMode === 'privy') {
        if (!privySignRawHash) {
          throw new Error('Privy Stellar signer is still initializing. Try again in a moment.');
        }
        const txHashHex = bytesToHex(parsed.hash());
        const rawSigHex = await privySignRawHash(address, txHashHex);
        parsed.addSignature(address, hexToBase64(rawSigHex));
        signedXdr = parsed.toXDR();
      } else if (walletMode === 'freighter') {
        const freighter = await import('@stellar/freighter-api');
        const signed = await freighter.signTransaction(parsed.toXDR(), {
          networkPassphrase: net.networkPassphrase,
        });
        if (signed.error || !signed.signedTxXdr) {
          throw new Error(
            extractWalletError(signed.error, 'Activation signing was cancelled by your wallet.')
          );
        }
        signedXdr = signed.signedTxXdr;
      } else if (walletMode === 'embedded' && embeddedSecretRef.current) {
        const kp = Keypair.fromSecret(embeddedSecretRef.current);
        parsed.sign(kp);
        signedXdr = parsed.toXDR();
      } else {
        throw new Error('Sign in before activating your Stellar wallet.');
      }

      const server = new Horizon.Server(net.horizonUrl);
      const finalTx = TransactionBuilder.fromXDR(signedXdr, net.networkPassphrase);
      const submitted = await server.submitTransaction(finalTx);
      await refreshAccount();
      return {
        txHash: submitted.hash,
        explorerUrl: explorerTxUrl(submitted.hash, network),
        sponsored: true,
        network,
      };
    } catch (err) {
      const msg = extractWalletError(err, 'Wallet activation failed.');
      setActivationError(msg);
      throw new Error(msg);
    } finally {
      setActivatingWallet(false);
    }
  }, [address, network, privySignRawHash, refreshAccount, walletMode]);

  // Auto-activate brand-new Privy wallets silently via CAP-33 sponsored reserves (zero XLM required!)
  useEffect(() => {
    if (
      walletMode !== 'privy' ||
      !address ||
      !accountLoaded ||
      !sponsorEnabled ||
      !privySignRawHash ||
      activatingWallet
    ) {
      return;
    }
    if (funded && balances.hasUsdcTrustline) {
      setActivationError(null);
      return;
    }

    const key = `${network}:${address}`;
    if (autoActivateAttemptedRef.current.has(key)) return;
    autoActivateAttemptedRef.current.add(key);

    void activateSponsoredWallet().catch(() => {
      // Error surfaced cleanly via activationError; user can still retry or use XLM
    });
  }, [
    walletMode,
    address,
    accountLoaded,
    sponsorEnabled,
    privySignRawHash,
    activatingWallet,
    funded,
    balances.hasUsdcTrustline,
    network,
    activateSponsoredWallet,
  ]);

  const ensureUsdcTrustline = useCallback(async (): Promise<SendPaymentResult> => {
    if (!address) throw new Error('Sign in first.');
    if (sponsorEnabled) {
      const sponsoredRes = await activateSponsoredWallet();
      if (sponsoredRes) return sponsoredRes;
      return {
        txHash: 'already-active',
        explorerUrl: explorerTxUrl('', network),
        sponsored: true,
        network,
      };
    }
    const net = STELLAR_NETWORKS[network];
    const server = new Horizon.Server(net.horizonUrl);
    const source = await server.loadAccount(address);
    const fee = await server.fetchBaseFee();
    const usdcAsset = new Asset(net.usdcAssetCode, net.usdcIssuer);

    const tx = new TransactionBuilder(source, {
      fee: String(Math.max(fee, 1000)),
      networkPassphrase: net.networkPassphrase,
    })
      .addOperation(Operation.changeTrust({ asset: usdcAsset }))
      .setTimeout(60)
      .build();

    return signAndSubmitTx(tx, false);
  }, [address, network, sponsorEnabled, activateSponsoredWallet, signAndSubmitTx]);

  const sendPayment = useCallback(
    async (input: SendPaymentInput): Promise<SendPaymentResult> => {
      if (!address) throw new Error('Sign in first.');
      const formattedAmount = parsePositiveAmount(input.amount);
      const net = STELLAR_NETWORKS[network];
      const server = new Horizon.Server(net.horizonUrl);
      const source = await server.loadAccount(address);
      const fee = await server.fetchBaseFee();

      const usdcAsset = new Asset(net.usdcAssetCode, net.usdcIssuer);
      const builder = new TransactionBuilder(source, {
        fee: String(Math.max(fee, 1000)),
        networkPassphrase: net.networkPassphrase,
      });

      if (input.usePathFromXlm && input.asset === 'USDC') {
        if (!input.maxXlmSource) {
          throw new Error(
            'A live Horizon DEX path quote is required before submitting an XLM → USDC path payment.'
          );
        }
        const sendMax = parsePositiveAmount(input.maxXlmSource);
        builder.addOperation(
          Operation.pathPaymentStrictReceive({
            sendAsset: Asset.native(),
            sendMax,
            destination: input.destination,
            destAsset: usdcAsset,
            destAmount: formattedAmount,
            path: [],
          })
        );
      } else {
        builder.addOperation(
          Operation.payment({
            destination: input.destination,
            asset: input.asset === 'USDC' ? usdcAsset : Asset.native(),
            amount: formattedAmount,
          })
        );
      }

      if (input.memo && input.memo.trim()) {
        const safeMemo = truncateUtf8Bytes(input.memo, 28);
        if (safeMemo) {
          builder.addMemo(Memo.text(safeMemo));
        }
      }

      const tx = builder.setTimeout(60).build();
      // Automatically use gasless fee-bump sponsorship for zero-XLM / low-XLM sponsored wallets
      const shouldSponsorFee =
        Boolean(input.tryFeeBumpSponsor) ||
        (sponsorEnabled && Number(balances.xlm || '0') < 0.25);
      return signAndSubmitTx(tx, shouldSponsorFee);
    },
    [address, balances.xlm, network, signAndSubmitTx, sponsorEnabled]
  );

  const value = useMemo<StellarWalletContextValue>(
    () => ({
      network,
      setNetwork,
      address,
      email,
      userHandle,
      setUserHandle,
      walletMode,
      authReady,
      privyConfigured,
      privyReady,
      privyModalOpen,
      privyAuthenticated,
      privyProvisioning,
      privyError,
      retryPrivyWallet,
      funded,
      accountLoaded,
      sponsorEnabled,
      activatingWallet,
      activationError,
      activateSponsoredWallet,
      balances,
      transactions,
      loadingAccount,
      connectModalOpen,
      setConnectModalOpen,
      connectPrivy,
      connectFreighter,
      createEmbeddedWallet,
      importEmbeddedWallet,
      exportEmbeddedSecret,
      exportPrivyWallet,
      disconnect,
      refreshAccount,
      fundTestnetFriendbot,
      ensureUsdcTrustline,
      sendPayment,
    }),
    [
      network,
      setNetwork,
      address,
      email,
      userHandle,
      setUserHandle,
      walletMode,
      authReady,
      privyConfigured,
      privyReady,
      privyModalOpen,
      privyAuthenticated,
      privyProvisioning,
      privyError,
      retryPrivyWallet,
      funded,
      accountLoaded,
      sponsorEnabled,
      activatingWallet,
      activationError,
      activateSponsoredWallet,
      balances,
      transactions,
      loadingAccount,
      connectModalOpen,
      setConnectModalOpen,
      connectPrivy,
      connectFreighter,
      createEmbeddedWallet,
      importEmbeddedWallet,
      exportEmbeddedSecret,
      exportPrivyWallet,
      disconnect,
      refreshAccount,
      fundTestnetFriendbot,
      ensureUsdcTrustline,
      sendPayment,
    ]
  );

  return <StellarWalletContext.Provider value={value}>{children}</StellarWalletContext.Provider>;
}

function PrivyStellarBridge({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { ready, authenticated, user, logout } = usePrivy();
  const { isOpen: privyModalOpen } = useModalStatus();
  const { createWallet } = useCreateWallet();
  const { signRawHash } = useSignRawHash();
  const { exportWallet } = useExportWallet();

  const [loggedOutLocally, setLoggedOutLocally] = useState(false);
  const [createdStellarAddr, setCreatedStellarAddr] = useState<string | null>(null);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const [blockedEmailNotice, setBlockedEmailNotice] = useState<string | null>(null);
  const provisioningRef = useRef(false);

  const rawUserEmail = user?.email?.address || user?.google?.email || null;
  const isBlockedDisposable = Boolean(rawUserEmail && isDisposableEmail(rawUserEmail));

  const { login } = useLogin({
    onComplete: ({ user: loggedInUser }) => {
      const email = loggedInUser?.email?.address || loggedInUser?.google?.email || null;
      if (email && isDisposableEmail(email)) {
        setLoggedOutLocally(true);
        setCreatedStellarAddr(null);
        setBlockedEmailNotice(DISPOSABLE_EMAIL_ERROR);
        clearPendingRedirect();
        void logout();
        return;
      }
      setBlockedEmailNotice(null);
      setLoggedOutLocally(false);
      const pending = consumePendingRedirect();
      if (pending) {
        router.replace(pending);
      } else if (isPublicRoute(pathname)) {
        router.replace('/app');
      }
    },
    onError: (err) => {
      clearPendingRedirect();
      if (
        err === 'exited_auth_flow' &&
        pathname &&
        !isPublicRoute(pathname) &&
        !pathname.startsWith('/pay/')
      ) {
        router.replace('/');
      }
    },
  });

  // Safety net: auto-logout any session using a disposable or server-blocked email domain
  useEffect(() => {
    if (!ready || !authenticated || !rawUserEmail) return;
    if (isBlockedDisposable) {
      setLoggedOutLocally(true);
      setCreatedStellarAddr(null);
      setBlockedEmailNotice(DISPOSABLE_EMAIL_ERROR);
      void logout();
      return;
    }
    let cancelled = false;
    fetch('/api/auth/check-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: rawUserEmail }),
    })
      .then((r) => r.json().catch(() => null))
      .then((data: { allowed?: boolean; error?: string } | null) => {
        if (cancelled || !data) return;
        if (data.allowed === false) {
          setLoggedOutLocally(true);
          setCreatedStellarAddr(null);
          setBlockedEmailNotice(data.error || DISPOSABLE_EMAIL_ERROR);
          void logout();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [ready, authenticated, rawUserEmail, isBlockedDisposable, logout]);

  // Reset local logout guard whenever Privy reports signed out
  useEffect(() => {
    if (ready && !authenticated) {
      setLoggedOutLocally(false);
      setCreatedStellarAddr(null);
      setProvisionError(null);
    }
  }, [ready, authenticated]);

  const linkedStellarAddress = useMemo(() => {
    const accounts = user?.linkedAccounts ?? [];
    for (const acc of accounts) {
      if (
        acc.type === 'wallet' &&
        'chainType' in acc &&
        (acc as { chainType?: string }).chainType === 'stellar' &&
        'address' in acc &&
        typeof (acc as { address?: unknown }).address === 'string' &&
        (acc as { address: string }).address.startsWith('G')
      ) {
        return (acc as { address: string }).address;
      }
    }
    return null;
  }, [user]);

  const provisionStellarWallet = useCallback(() => {
    if (!ready || !authenticated || !user || loggedOutLocally || isBlockedDisposable) return;
    if (linkedStellarAddress || createdStellarAddr) return;
    if (provisioningRef.current) return;

    provisioningRef.current = true;
    setProvisioning(true);
    setProvisionError(null);

    createWallet({ chainType: 'stellar' })
      .then(({ wallet }) => {
        if (wallet?.address && wallet.address.startsWith('G')) {
          setCreatedStellarAddr(wallet.address);
        }
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/already\s+(has|exists)/i.test(msg)) {
          setProvisionError(msg || 'Could not initialize your Stellar wallet.');
        }
      })
      .finally(() => {
        provisioningRef.current = false;
        setProvisioning(false);
      });
  }, [
    ready,
    authenticated,
    user,
    loggedOutLocally,
    isBlockedDisposable,
    linkedStellarAddress,
    createdStellarAddr,
    createWallet,
  ]);

  // Automatically create a non-custodial Stellar Ed25519 wallet on first Privy login
  useEffect(() => {
    provisionStellarWallet();
  }, [provisionStellarWallet]);

  const isPrivyAuthed = authenticated && !loggedOutLocally && !isBlockedDisposable;
  const privyAddress = isPrivyAuthed ? linkedStellarAddress || createdStellarAddr : null;
  const privyEmail = isPrivyAuthed
    ? user?.email?.address || user?.google?.email || null
    : null;

  const handlePrivyLogin = useCallback(() => {
    setLoggedOutLocally(false);
    setProvisionError(null);
    login();
  }, [login]);

  const handlePrivyLogout = useCallback(async () => {
    setLoggedOutLocally(true);
    setCreatedStellarAddr(null);
    if (authenticated) {
      await logout();
    }
  }, [authenticated, logout]);

  const handleSignRawHash = useCallback(
    async (walletAddress: string, hashHex: `0x${string}`): Promise<string> => {
      const { signature } = await signRawHash({
        address: walletAddress,
        chainType: 'stellar',
        hash: hashHex,
      });
      return signature;
    },
    [signRawHash]
  );

  const handleExportWallet = useCallback(
    async (walletAddress: string) => {
      await exportWallet({ address: walletAddress });
    },
    [exportWallet]
  );

  return (
    <>
      {blockedEmailNotice ? (
        <div
          role="alert"
          className="fixed inset-x-4 top-4 z-[999] mx-auto flex max-w-lg items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium shadow-lg"
          style={{
            background: '#fff8f8',
            borderColor: '#fca5a5',
            color: '#991b1b',
          }}
        >
          <span>{blockedEmailNotice}</span>
          <button
            type="button"
            onClick={() => setBlockedEmailNotice(null)}
            className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold hover:bg-red-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}
      <CoreStellarWalletProvider
      configReady={true}
      privyConfigured={true}
      privyReady={ready}
      privyModalOpen={privyModalOpen}
      privyAuthenticated={isPrivyAuthed}
      privyAddress={privyAddress}
      privyEmail={privyEmail}
      privyProvisioning={provisioning}
      privyError={provisionError}
      privyLogin={handlePrivyLogin}
      privyLogout={handlePrivyLogout}
      privySignRawHash={handleSignRawHash}
      privyExportWallet={handleExportWallet}
      privyRetryWallet={provisionStellarWallet}
    >
      {children}
    </CoreStellarWalletProvider>
    </>
  );
}

export function StellarWalletProvider({
  children,
  initialPrivyAppId,
}: {
  children: React.ReactNode;
  initialPrivyAppId?: string | null;
}) {
  const buildTimeAppId = (
    initialPrivyAppId ||
    process.env.NEXT_PUBLIC_PRIVY_APP_ID ||
    ''
  ).trim();
  const [resolvedAppId, setResolvedAppId] = useState<string>(buildTimeAppId);
  const [configChecked, setConfigChecked] = useState<boolean>(Boolean(buildTimeAppId));

  // Runtime fallback for Docker/Railway deployments where NEXT_PUBLIC_PRIVY_APP_ID is injected at runtime
  useEffect(() => {
    if (resolvedAppId) {
      setConfigChecked(true);
      return;
    }
    let active = true;
    fetch('/api/config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { privyAppId?: string | null }) => {
        if (active && d?.privyAppId) {
          setResolvedAppId(d.privyAppId.trim());
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setConfigChecked(true);
      });
    return () => {
      active = false;
    };
  }, [resolvedAppId]);

  if (resolvedAppId) {
    return (
      <PrivyProvider
        appId={resolvedAppId}
        config={{
          loginMethods: ['email', 'google', 'wallet'],
          appearance: {
            theme: 'light',
            accentColor: '#15171A',
            logo: '/icon.svg',
          },
        }}
      >
        <PrivyStellarBridge>{children}</PrivyStellarBridge>
      </PrivyProvider>
    );
  }

  return (
    <CoreStellarWalletProvider
      configReady={configChecked}
      privyConfigured={false}
      privyReady={true}
      privyModalOpen={false}
      privyAuthenticated={false}
      privyAddress={null}
      privyEmail={null}
      privyProvisioning={false}
      privyError={null}
      privyLogin={null}
      privyLogout={null}
      privySignRawHash={null}
      privyExportWallet={null}
      privyRetryWallet={null}
    >
      {children}
    </CoreStellarWalletProvider>
  );
}

export function useStellarWallet(): StellarWalletContextValue {
  const ctx = useContext(StellarWalletContext);
  if (!ctx) {
    throw new Error('useStellarWallet must be used inside StellarWalletProvider');
  }
  return ctx;
}
