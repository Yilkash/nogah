'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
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
  embeddedSecret: string | null;
  funded: boolean;
  balances: AccountBalances;
  transactions: AccountTx[];
  loadingAccount: boolean;
  connectModalOpen: boolean;
  setConnectModalOpen: (open: boolean) => void;
  connectFreighter: () => Promise<void>;
  createEmbeddedWallet: (autoFundTestnet?: boolean) => Promise<void>;
  importEmbeddedWallet: (secret: string) => Promise<void>;
  disconnect: () => void;
  refreshAccount: () => Promise<void>;
  fundTestnetFriendbot: () => Promise<{ ok: boolean; txHash?: string | null; error?: string }>;
  ensureUsdcTrustline: () => Promise<SendPaymentResult>;
  sendPayment: (input: SendPaymentInput) => Promise<SendPaymentResult>;
}

const STORAGE_SECRET_KEY = 'stelpay.embedded.secret.v1';
const STORAGE_NET_KEY = 'stelpay.network.v1';
const STORAGE_MODE_KEY = 'stelpay.mode.v1';
const STORAGE_ADDR_KEY = 'stelpay.address.v1';

const EMPTY_BALANCES: AccountBalances = {
  xlm: '0.0000',
  usdc: '0.00',
  eurc: '0.00',
  hasUsdcTrustline: false,
};

const StellarWalletContext = createContext<StellarWalletContextValue | null>(null);

export function StellarWalletProvider({ children }: { children: React.ReactNode }) {
  const [network, setNetworkState] = useState<StellarNetworkKey>('testnet');
  const [address, setAddress] = useState<string | null>(null);
  const [walletMode, setWalletMode] = useState<WalletMode>(null);
  const [embeddedSecret, setEmbeddedSecret] = useState<string | null>(null);
  const [funded, setFunded] = useState(false);
  const [balances, setBalances] = useState<AccountBalances>(EMPTY_BALANCES);
  const [transactions, setTransactions] = useState<AccountTx[]>([]);
  const [loadingAccount, setLoadingAccount] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  // Restore saved session on mount
  useEffect(() => {
    try {
      const savedNet = localStorage.getItem(STORAGE_NET_KEY);
      if (savedNet === 'mainnet' || savedNet === 'testnet') {
        setNetworkState(savedNet);
      }
      const savedMode = localStorage.getItem(STORAGE_MODE_KEY) as WalletMode;
      const savedSecret = localStorage.getItem(STORAGE_SECRET_KEY);
      const savedAddr = localStorage.getItem(STORAGE_ADDR_KEY);

      if (savedMode === 'embedded' && savedSecret) {
        const kp = Keypair.fromSecret(savedSecret);
        setEmbeddedSecret(savedSecret);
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
    if (!address) {
      setFunded(false);
      setBalances(EMPTY_BALANCES);
      setTransactions([]);
      return;
    }
    setLoadingAccount(true);
    try {
      const res = await fetch(
        `/api/stellar/account?account=${encodeURIComponent(address)}&network=${network}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data.ok) {
        setFunded(Boolean(data.funded));
        setBalances(data.balances || EMPTY_BALANCES);
        setTransactions(data.transactions || []);
      }
    } catch {
      // Keep previous balances on transient network error
    } finally {
      setLoadingAccount(false);
    }
  }, [address, network]);

  useEffect(() => {
    void refreshAccount();
  }, [refreshAccount]);

  const connectFreighter = useCallback(async () => {
    const freighter = await import('@stellar/freighter-api');
    const conn = await freighter.isConnected();
    if (!conn.isConnected) {
      throw new Error(
        'Freighter wallet extension was not detected. Install Freighter or use an Instant Embedded Wallet below.'
      );
    }
    const access = await freighter.requestAccess();
    if (access.error || !access.address) {
      throw new Error(access.error || 'Freighter connection was cancelled.');
    }
    setAddress(access.address);
    setWalletMode('freighter');
    setEmbeddedSecret(null);
    setConnectModalOpen(false);
    try {
      localStorage.setItem(STORAGE_MODE_KEY, 'freighter');
      localStorage.setItem(STORAGE_ADDR_KEY, access.address);
    } catch {
      // Ignore
    }
  }, []);

  const createEmbeddedWallet = useCallback(async (autoFundTestnet = true) => {
    const kp = Keypair.random();
    const secret = kp.secret();
    const pub = kp.publicKey();
    setEmbeddedSecret(secret);
    setAddress(pub);
    setWalletMode('embedded');
    setConnectModalOpen(false);
    try {
      localStorage.setItem(STORAGE_SECRET_KEY, secret);
      localStorage.setItem(STORAGE_MODE_KEY, 'embedded');
      localStorage.setItem(STORAGE_ADDR_KEY, pub);
    } catch {
      // Ignore
    }

    if (autoFundTestnet) {
      setNetworkState('testnet');
      try {
        localStorage.setItem(STORAGE_NET_KEY, 'testnet');
        await fetch('/api/stellar/account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account: pub }),
        });
      } catch {
        // User can retry funding manually
      }
    }
  }, []);

  const importEmbeddedWallet = useCallback(async (secret: string) => {
    const trimmed = secret.trim();
    const kp = Keypair.fromSecret(trimmed);
    setEmbeddedSecret(trimmed);
    setAddress(kp.publicKey());
    setWalletMode('embedded');
    setConnectModalOpen(false);
    try {
      localStorage.setItem(STORAGE_SECRET_KEY, trimmed);
      localStorage.setItem(STORAGE_MODE_KEY, 'embedded');
      localStorage.setItem(STORAGE_ADDR_KEY, kp.publicKey());
    } catch {
      // Ignore
    }
  }, []);

  const disconnect = useCallback(() => {
    setAddress(null);
    setWalletMode(null);
    setEmbeddedSecret(null);
    setFunded(false);
    setBalances(EMPTY_BALANCES);
    setTransactions([]);
    try {
      localStorage.removeItem(STORAGE_SECRET_KEY);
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
    async (tx: ReturnType<TransactionBuilder['build']>, trySponsor = false): Promise<SendPaymentResult> => {
      const net = STELLAR_NETWORKS[network];
      let signedXdr: string;

      if (walletMode === 'embedded' && embeddedSecret) {
        const kp = Keypair.fromSecret(embeddedSecret);
        tx.sign(kp);
        signedXdr = tx.toXDR();
      } else if (walletMode === 'freighter') {
        const freighter = await import('@stellar/freighter-api');
        const signed = await freighter.signTransaction(tx.toXDR(), {
          networkPassphrase: net.networkPassphrase,
        });
        if (signed.error || !signed.signedTxXdr) {
          throw new Error(signed.error || 'Transaction signing was rejected in Freighter.');
        }
        signedXdr = signed.signedTxXdr;
      } else {
        throw new Error('Connect Freighter or create an Embedded Wallet before signing.');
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
    [embeddedSecret, network, refreshAccount, walletMode]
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
        const sendMax = input.maxXlmSource || String((Number(input.amount) * 15).toFixed(7));
        builder.addOperation(
          Operation.pathPaymentStrictReceive({
            sendAsset: Asset.native(),
            sendMax,
            destination: input.destination,
            destAsset: usdcAsset,
            destAmount: Number(input.amount).toFixed(7),
            path: [],
          })
        );
      } else {
        builder.addOperation(
          Operation.payment({
            destination: input.destination,
            asset: input.asset === 'USDC' ? usdcAsset : Asset.native(),
            amount: Number(input.amount).toFixed(7),
          })
        );
      }

      if (input.memo && input.memo.trim()) {
        builder.addMemo(Memo.text(input.memo.trim().slice(0, 28)));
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
      embeddedSecret,
      funded,
      balances,
      transactions,
      loadingAccount,
      connectModalOpen,
      setConnectModalOpen,
      connectFreighter,
      createEmbeddedWallet,
      importEmbeddedWallet,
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
      embeddedSecret,
      funded,
      balances,
      transactions,
      loadingAccount,
      connectModalOpen,
      connectFreighter,
      createEmbeddedWallet,
      importEmbeddedWallet,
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
