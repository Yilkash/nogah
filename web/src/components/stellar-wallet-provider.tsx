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
import {
  Asset,
  Horizon,
  Keypair,
  Memo,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import {
  STELLAR_NETWORKS,
  type StellarNetworkKey,
  explorerTxUrl,
} from '@/lib/stellar';

export type WalletMode = 'freighter' | 'embedded' | null;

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
  walletMode: WalletMode;
  funded: boolean;
  accountLoaded: boolean;
  balances: AccountBalances;
  transactions: AccountTx[];
  loadingAccount: boolean;
  connectModalOpen: boolean;
  setConnectModalOpen: (open: boolean) => void;
  connectFreighter: () => Promise<void>;
  createEmbeddedWallet: (autoFundTestnet?: boolean) => Promise<void>;
  importEmbeddedWallet: (secret: string) => Promise<void>;
  exportEmbeddedSecret: () => string | null;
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
    return `${msg} (Note: Varial blocks signing on non-HTTPS localhost by default — deploy to HTTPS or allow HTTP in Varial → Settings → Security → Advanced settings.)`;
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

export function StellarWalletProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [network, setNetworkState] = useState<StellarNetworkKey>('testnet');
  const [address, setAddress] = useState<string | null>(null);
  const [walletMode, setWalletMode] = useState<WalletMode>(null);
  // Keep ephemeral Testnet secret inside a private ref closure — never expose in React Context state.
  const embeddedSecretRef = useRef<string | null>(null);
  const fetchSeqRef = useRef(0);
  const activeFetchCtrlRef = useRef<AbortController | null>(null);
  const [funded, setFunded] = useState(false);
  const [accountLoaded, setAccountLoaded] = useState(false);
  const [balances, setBalances] = useState<AccountBalances>(EMPTY_BALANCES);
  const [transactions, setTransactions] = useState<AccountTx[]>([]);
  const [loadingAccount, setLoadingAccount] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  // Restore saved session on mount (ephemeral browser wallet uses sessionStorage only)
  useEffect(() => {
    try {
      // Remove any legacy localStorage plaintext secret key if present
      localStorage.removeItem('stelpay.embedded.secret.v1');

      const savedNet = localStorage.getItem(STORAGE_NET_KEY);
      if (savedNet === 'mainnet' || savedNet === 'testnet') {
        setNetworkState(savedNet);
      }
      const savedMode = sessionStorage.getItem(STORAGE_MODE_KEY) || localStorage.getItem(STORAGE_MODE_KEY);
      const savedSecret = sessionStorage.getItem(SESSION_SECRET_KEY);
      const savedAddr = localStorage.getItem(STORAGE_ADDR_KEY);

      if (savedMode === 'embedded' && savedSecret) {
        const kp = Keypair.fromSecret(savedSecret);
        embeddedSecretRef.current = savedSecret;
        setAddress(kp.publicKey());
        setWalletMode('embedded');
      } else if (savedMode === 'freighter' && savedAddr) {
        setAddress(savedAddr);
        setWalletMode('freighter');
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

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

    // Hydrate last-known cached state immediately so balances & trustline banners never flicker on reload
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
      // Ignore stale responses if user switched network/wallet while this request was in flight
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

  const connectFreighter = useCallback(async () => {
    const freighter = await import('@stellar/freighter-api');
    const conn = await freighter.isConnected();
    if (!conn.isConnected) {
      throw new Error(
        'Freighter wallet extension was not detected. Install Freighter or create a Testnet Demo Wallet below.'
      );
    }
    const access = await freighter.requestAccess();
    if (access.error || !access.address) {
      throw new Error(extractWalletError(access.error, 'Freighter connection was cancelled.'));
    }
    embeddedSecretRef.current = null;
    setAddress(access.address);
    setWalletMode('freighter');
    setConnectModalOpen(false);
    // Sync Nogah's network to match the Freighter/Varial extension's active network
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
    if (pathname === '/') {
      router.push('/app');
    }
  }, [pathname, router]);

  const createEmbeddedWallet = useCallback(async (autoFundTestnet = true) => {
    const kp = Keypair.random();
    const secret = kp.secret();
    const pub = kp.publicKey();
    embeddedSecretRef.current = secret;
    setAddress(pub);
    setWalletMode('embedded');
    setNetworkState('testnet');
    setConnectModalOpen(false);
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
    if (pathname === '/') {
      router.push('/app');
    }
  }, [pathname, router]);

  const importEmbeddedWallet = useCallback(async (secret: string) => {
    const trimmed = secret.trim();
    const kp = Keypair.fromSecret(trimmed);
    embeddedSecretRef.current = trimmed;
    setAddress(kp.publicKey());
    setWalletMode('embedded');
    setNetworkState('testnet');
    setConnectModalOpen(false);
    try {
      sessionStorage.setItem(SESSION_SECRET_KEY, trimmed);
      sessionStorage.setItem(STORAGE_MODE_KEY, 'embedded');
      localStorage.setItem(STORAGE_NET_KEY, 'testnet');
    } catch {
      // Ignore
    }
    if (pathname === '/') {
      router.push('/app');
    }
  }, [pathname, router]);

  const exportEmbeddedSecret = useCallback(() => {
    return walletMode === 'embedded' ? embeddedSecretRef.current : null;
  }, [walletMode]);

  const disconnect = useCallback(() => {
    activeFetchCtrlRef.current?.abort();
    fetchSeqRef.current += 1;
    embeddedSecretRef.current = null;
    setAddress(null);
    setWalletMode(null);
    setFunded(false);
    setAccountLoaded(false);
    setBalances(EMPTY_BALANCES);
    setTransactions([]);
    try {
      sessionStorage.removeItem(SESSION_SECRET_KEY);
      sessionStorage.removeItem(STORAGE_MODE_KEY);
      localStorage.removeItem('stelpay.embedded.secret.v1');
      localStorage.removeItem(STORAGE_MODE_KEY);
      localStorage.removeItem(STORAGE_ADDR_KEY);
    } catch {
      // Ignore
    }
  }, []);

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
          'Connect Freighter for Stellar Mainnet transactions. The ephemeral browser wallet is restricted to Stellar Testnet to protect your Mainnet keys.'
        );
      }

      const net = STELLAR_NETWORKS[network];
      let signedXdr: string;

      if (walletMode === 'embedded' && embeddedSecretRef.current) {
        const kp = Keypair.fromSecret(embeddedSecretRef.current);
        tx.sign(kp);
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
            extractWalletError(signed.error, 'Transaction signing was cancelled or blocked by your wallet.')
          );
        }
        signedXdr = signed.signedTxXdr;
      } else {
        throw new Error('Connect Freighter or create a Testnet Demo Wallet before signing.');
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
    [network, refreshAccount, walletMode]
  );

  const ensureUsdcTrustline = useCallback(async (): Promise<SendPaymentResult> => {
    if (!address) throw new Error('Connect a wallet first.');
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
  }, [address, network, signAndSubmitTx]);

  const sendPayment = useCallback(
    async (input: SendPaymentInput): Promise<SendPaymentResult> => {
      if (!address) throw new Error('Connect a wallet first.');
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
      return signAndSubmitTx(tx, Boolean(input.tryFeeBumpSponsor));
    },
    [address, network, signAndSubmitTx]
  );

  const value = useMemo<StellarWalletContextValue>(
    () => ({
      network,
      setNetwork,
      address,
      walletMode,
      funded,
      accountLoaded,
      balances,
      transactions,
      loadingAccount,
      connectModalOpen,
      setConnectModalOpen,
      connectFreighter,
      createEmbeddedWallet,
      importEmbeddedWallet,
      exportEmbeddedSecret,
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
      walletMode,
      funded,
      accountLoaded,
      balances,
      transactions,
      loadingAccount,
      connectModalOpen,
      connectFreighter,
      createEmbeddedWallet,
      importEmbeddedWallet,
      exportEmbeddedSecret,
      disconnect,
      refreshAccount,
      fundTestnetFriendbot,
      ensureUsdcTrustline,
      sendPayment,
    ]
  );

  return <StellarWalletContext.Provider value={value}>{children}</StellarWalletContext.Provider>;
}

export function useStellarWallet(): StellarWalletContextValue {
  const ctx = useContext(StellarWalletContext);
  if (!ctx) {
    throw new Error('useStellarWallet must be used inside StellarWalletProvider');
  }
  return ctx;
}
