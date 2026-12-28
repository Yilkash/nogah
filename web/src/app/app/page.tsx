'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  Pencil,
  PlusCircle,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  X,
} from 'lucide-react';
import { type AccountTx, useStellarWallet } from '@/components/stellar-wallet-provider';
import { PaginationBar } from '@/components/pagination-bar';
import { CustomSelect } from '@/components/custom-select';
import { MultichainDepositView } from '@/components/multichain-deposit-view';
import { explorerAccountUrl, shortKey } from '@/lib/stellar';

type WalletTab = 'overview' | 'deposit' | 'send' | 'withdraw' | 'settings';
type RampAsset = 'USDC' | 'XLM';

interface BankItem {
  code: string;
  name: string;
}

interface CountryRail {
  code: string;
  name: string;
  currency: string;
  symbol: string;
  dialCode?: string;
  channel?: 'BANK' | 'MOBILEMONEY';
  channelLabel: string;
  minUsd?: number;
  minFiat: number;
  defaultFiat: number;
  phonePlaceholder?: string;
}

const LIVE_DEPOSIT_COUNTRIES = new Set(['NG', 'GH', 'TZ', 'RW']);

const CLIENT_MOMO_PHONE_RULES: Record<
  string,
  { dialDigits: string; nationalRegex: RegExp; example: string }
> = {
  GH: { dialDigits: '233', nationalRegex: /^[25]\d{8}$/, example: '0241234567 or +233241234567' },
  TZ: { dialDigits: '255', nationalRegex: /^[67]\d{8}$/, example: '0781234567 or +255781234567' },
  RW: { dialDigits: '250', nationalRegex: /^7\d{8}$/, example: '0781234567 or +250781234567' },
};

function validateClientMomoPhone(countryCode: string, rawInput: string): string | null {
  const rule = CLIENT_MOMO_PHONE_RULES[countryCode];
  if (!rule) return null;
  const cleaned = rawInput.replace(/[\s\-()]/g, '').trim();
  if (!cleaned) return null;
  let national = cleaned.replace(/^\+/, '');
  if (national.startsWith(rule.dialDigits)) {
    national = national.slice(rule.dialDigits.length);
  }
  national = national.replace(/^0+/, '');
  if (!rule.nationalRegex.test(national)) {
    return `Enter a valid number (e.g. ${rule.example}).`;
  }
  return null;
}

interface DepositInstructions {
  live: boolean;
  reference: string;
  targetAsset: RampAsset;
  country: string;
  currency: string;
  channel?: 'BANK' | 'MOBILEMONEY';
  channelLabel?: string;
  mobileNetwork?: string | null;
  mobileNumber?: string | null;
  notes?: string[];
  sourceAmount: number;
  estimatedOutput: number;
  estimatedUsdc: number;
  rate: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
  paymentUrl: string | null;
  destinationStellar: string;
  intentDepositAddress: string | null;
  timeEstimateSeconds?: number;
  expiresAt: string;
}

interface WithdrawReceipt {
  switchReference: string;
  destinationNgn: number;
  rate: number;
  originAsset: RampAsset;
  sentAmount: string;
  stellarTxHash: string;
  stellarExplorerUrl: string;
  stellarDepositAddress: string;
  stellarDepositMemo: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

function isStatusDone(s?: string | null): boolean {
  return Boolean(s && /^(complete|completed|success|succeeded|settled|paid)$/i.test(s.trim()));
}

function isStatusFailed(s?: string | null): boolean {
  return Boolean(
    s && /\b(fail|failed|expire|expired|cancel|cancelled|canceled|reject|rejected|refund|refunded)\b/i.test(s)
  );
}

function formatDepositRailStatus(status?: string | null): string {
  if (!status) return 'Waiting for transfer';
  const s = status.trim().toUpperCase();
  if (/^(COMPLETE|COMPLETED|SUCCESS|SUCCEEDED|SETTLED|PAID)$/.test(s)) return 'Transfer received';
  if (/AWAIT|PENDING|INITIATED|CREATED/.test(s)) return 'Waiting for transfer';
  if (/PROCESS|CONFIRM/.test(s)) return 'Confirming transfer';
  if (/FAIL|EXPIRE|CANCEL|REJECT|REFUND/.test(s)) return 'Transfer expired';
  return 'Checking transfer';
}

function formatWalletDeliveryStatus(status?: string | null, asset = 'USDC'): string {
  if (!status) return 'Waiting for transfer';
  const s = status.trim().toUpperCase();
  if (/^(COMPLETE|COMPLETED|SUCCESS|SUCCEEDED|SETTLED|PAID)$/.test(s)) return `${asset} delivered`;
  if (/PROCESS|KNOWN_DEPOSIT|SWAP|INCOMPLETE/.test(s)) return `Delivering ${asset}…`;
  if (/FAIL|EXPIRE|CANCEL|REJECT|REFUND/.test(s)) return 'Not delivered';
  return 'Waiting for transfer';
}

function formatWithdrawTransferStatus(status?: string | null): string {
  if (!status) return 'Confirming…';
  const s = status.trim().toUpperCase();
  if (/^(COMPLETE|COMPLETED|SUCCESS|SUCCEEDED|SETTLED|PAID)$/.test(s)) return 'Confirmed';
  if (/FAIL|EXPIRE|CANCEL|REJECT|REFUND/.test(s)) return 'Failed';
  return 'Confirming…';
}

function formatBankPayoutStatus(status?: string | null): string {
  if (!status) return 'Preparing bank transfer';
  const s = status.trim().toUpperCase();
  if (/^(COMPLETE|COMPLETED|SUCCESS|SUCCEEDED|SETTLED|PAID)$/.test(s)) return 'Delivered to bank';
  if (/AWAIT|PENDING|INITIATED/.test(s)) return 'Preparing bank transfer';
  if (/PROCESS/.test(s)) return 'Sending to bank…';
  if (/FAIL|EXPIRE|CANCEL|REJECT|REFUND/.test(s)) return 'Failed';
  return 'In progress';
}

function WalletAppInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    network,
    address,
    email,
    userHandle,
    setUserHandle,
    walletMode,
    privyAuthenticated,
    privyProvisioning,
    retryPrivyWallet,
    exportEmbeddedSecret,
    exportPrivyWallet,
    funded,
    accountLoaded,
    sponsorEnabled,
    activatingWallet,
    activateSponsoredWallet,
    balances,
    transactions,
    loadingAccount,
    setConnectModalOpen,
    refreshAccount,
    fundTestnetFriendbot,
    ensureUsdcTrustline,
    sendPayment,
    disconnect,
  } = useStellarWallet();

  const initialTabParam = searchParams.get('tab');
  const rawCountryParam = (searchParams.get('country') || '').toUpperCase();
  const initialCountryParam = LIVE_DEPOSIT_COUNTRIES.has(rawCountryParam) ? rawCountryParam : '';
  const initialAmountParam = searchParams.get('amount') || '';

  const [tab, setTab] = useState<WalletTab>(() => {
    if (
      initialTabParam === 'deposit' ||
      initialTabParam === 'send' ||
      initialTabParam === 'withdraw' ||
      initialTabParam === 'settings'
    ) {
      return initialTabParam;
    }
    if (initialCountryParam || initialAmountParam) return 'deposit';
    return 'overview';
  });

  // Sync active screen immediately when sidebar link (?tab=...) changes
  useEffect(() => {
    if (
      initialTabParam === 'deposit' ||
      initialTabParam === 'send' ||
      initialTabParam === 'withdraw' ||
      initialTabParam === 'settings'
    ) {
      setTab(initialTabParam);
    } else if (initialCountryParam || initialAmountParam) {
      setTab('deposit');
    } else {
      setTab('overview');
    }
  }, [initialTabParam, initialCountryParam, initialAmountParam]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exportingKey, setExportingKey] = useState(false);
  const [exportKeyError, setExportKeyError] = useState<string | null>(null);
  const [hideBalances, setHideBalances] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState<'USD' | 'NGN'>('USD');
  const [editingTag, setEditingTag] = useState(false);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [showClaimTag, setShowClaimTag] = useState(false);

  // Persist user display preferences cleanly in localStorage
  useEffect(() => {
    try {
      const savedCurr = localStorage.getItem('nogah.currency.v1');
      if (savedCurr === 'USD' || savedCurr === 'NGN') setDisplayCurrency(savedCurr);
      const savedHide = localStorage.getItem('nogah.hide_balances.v1');
      if (savedHide === '1') setHideBalances(true);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const updateDisplayCurrency = useCallback((next: 'USD' | 'NGN') => {
    setDisplayCurrency(next);
    try {
      localStorage.setItem('nogah.currency.v1', next);
    } catch {
      // Ignore
    }
  }, []);

  const toggleHideBalances = useCallback((next?: boolean) => {
    setHideBalances((prev) => {
      const resolved = typeof next === 'boolean' ? next : !prev;
      try {
        localStorage.setItem('nogah.hide_balances.v1', resolved ? '1' : '0');
        window.dispatchEvent(new Event('nogah:prefs'));
      } catch {
        // Ignore
      }
      return resolved;
    });
  }, []);
  const [showSecret, setShowSecret] = useState(false);
  const [depositRailMode, setDepositRailMode] = useState<'fiat' | 'crypto'>('fiat');
  const [receiptTx, setReceiptTx] = useState<AccountTx | null>(null);
  const [copiedReceiptField, setCopiedReceiptField] = useState<string | null>(null);

  useEffect(() => {
    if (!receiptTx) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReceiptTx(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [receiptTx]);

  function copyReceiptField(key: string, val: string) {
    navigator.clipboard.writeText(val).catch(() => {});
    setCopiedReceiptField(key);
    setTimeout(() => setCopiedReceiptField(null), 1600);
  }
  const [friendbotMsg, setFriendbotMsg] = useState<string | null>(null);
  const [trustMsg, setTrustMsg] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [liveNgnRate, setLiveNgnRate] = useState<number>(1482.96);
  const [liveXlmUsd, setLiveXlmUsd] = useState<number>(0.12);

  // Claim SEP-2 Handle
  const [claimHandle, setClaimHandle] = useState('');
  const [claimName, setClaimName] = useState('');
  const [claimStatus, setClaimStatus] = useState<string | null>(null);

  // Deposit (Switch African Fiat -> 1Click Intent -> Stellar Mainnet USDC or XLM)
  const [countries, setCountries] = useState<CountryRail[]>([]);
  const [depCountry, setDepCountry] = useState(initialCountryParam || 'NG');
  const [depAmount, setDepAmount] = useState(initialAmountParam || '16000');
  const [depAsset, setDepAsset] = useState<RampAsset>('USDC');
  const [momoProviders, setMomoProviders] = useState<Array<{ code: string; name: string }>>([]);
  const [depMobileNetwork, setDepMobileNetwork] = useState('');
  const [depMobileNumber, setDepMobileNumber] = useState('');
  const [depQuote, setDepQuote] = useState<{
    live: boolean;
    destinationAmount: number;
    destinationCurrency: string;
    rate: number;
    minUsd?: number;
    minFiat?: number;
    currency: string;
    channel: string;
    settlement: string;
  } | null>(null);
  const [depResult, setDepResult] = useState<DepositInstructions | null>(null);
  const [depSentClicked, setDepSentClicked] = useState(false);
  const [depMonitor, setDepMonitor] = useState<{
    state: 'idle' | 'monitoring' | 'completed' | 'failed';
    switchStatus: string | null;
    intentStatus: string | null;
  }>({ state: 'idle', switchStatus: null, intentStatus: null });
  const [depError, setDepError] = useState<string | null>(null);
  const [depBusy, setDepBusy] = useState(false);

  // Send + Horizon DEX Path Payment
  const [recipientInput, setRecipientInput] = useState('');
  const [resolvedPayee, setResolvedPayee] = useState<{
    displayName: string;
    stellarAddress: string;
    accountId: string;
    verified: boolean;
    kind: 'person' | 'shop' | 'wallet';
    email?: string;
  } | null>(null);
  const [payeeSearching, setPayeeSearching] = useState(false);
  const [payeeNotFound, setPayeeNotFound] = useState(false);
  const [sendAsset, setSendAsset] = useState<'XLM' | 'USDC'>('USDC');
  const [sendAmount, setSendAmount] = useState('1');
  const [sendMemo, setSendMemo] = useState('');
  const [showSendNote, setShowSendNote] = useState(false);
  const [usePathAutoFx, setUsePathAutoFx] = useState(false);
  const [pathQuote, setPathQuote] = useState<{
    available: boolean;
    sourceXlm?: string;
    maxSourceXlmWithSlippage?: string;
    note?: string;
  } | null>(null);
  const [sendBusy, setSendBusy] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    ok?: boolean;
    txHash?: string;
    explorerUrl?: string;
    error?: string;
  } | null>(null);

  // Withdraw (1-Click Stellar USDC / XLM -> 1Click -> Switch -> 367 Nigerian Banks)
  const [banks, setBanks] = useState<BankItem[]>([]);
  const [banksLive, setBanksLive] = useState(false);
  const [bankQuery, setBankQuery] = useState('');
  const [bankOpen, setBankOpen] = useState(false);
  const [bankPage, setBankPage] = useState(1);
  const [txPage, setTxPage] = useState(1);
  const BANK_PAGE_SIZE = 6;
  const TX_PAGE_SIZE = 3;
  const [selectedBank, setSelectedBank] = useState<BankItem | null>(null);
  const [acctNumber, setAcctNumber] = useState('');
  const [acctHolder, setAcctHolder] = useState<string | null>(null);
  const [acctLiveVerified, setAcctLiveVerified] = useState(false);
  const [acctLookupBusy, setAcctLookupBusy] = useState(false);
  const [acctLookupErr, setAcctLookupErr] = useState<string | null>(null);
  const [wdAsset, setWdAsset] = useState<RampAsset>('USDC');
  const [wdAmount, setWdAmount] = useState('10');
  const [wdQuote, setWdQuote] = useState<{
    live: boolean;
    destinationAmount: number;
    rate: number;
    estimatedBaseUsdc?: number;
    xlmUsd?: number;
    settlement: string;
  } | null>(null);
  const [wdBusy, setWdBusy] = useState(false);
  const [wdStep, setWdStep] = useState<string | null>(null);
  const [wdError, setWdError] = useState<string | null>(null);
  const [wdReceipt, setWdReceipt] = useState<WithdrawReceipt | null>(null);
  const [wdMonitor, setWdMonitor] = useState<{
    state: 'idle' | 'monitoring' | 'completed' | 'failed';
    intentStatus: string | null;
    switchStatus: string | null;
  }>({ state: 'idle', intentStatus: null, switchStatus: null });

  const bankBoxRef = useRef<HTMLDivElement | null>(null);
  const lastLookupRef = useRef<string>('');
  const depPollTimerRef = useRef<number | null>(null);
  const depPollTokenRef = useRef<number>(0);
  const wdPollTimerRef = useRef<number | null>(null);
  const wdPollTokenRef = useRef<number>(0);

  function copyValue(key: string, value: string) {
    navigator.clipboard.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  }

  const stopDepPolling = useCallback(() => {
    if (depPollTimerRef.current !== null) {
      window.clearTimeout(depPollTimerRef.current);
      depPollTimerRef.current = null;
    }
    depPollTokenRef.current += 1;
  }, []);

  const stopWdPolling = useCallback(() => {
    if (wdPollTimerRef.current !== null) {
      window.clearTimeout(wdPollTimerRef.current);
      wdPollTimerRef.current = null;
    }
    wdPollTokenRef.current += 1;
  }, []);

  useEffect(() => {
    return () => {
      stopDepPolling();
      stopWdPolling();
    };
  }, [stopDepPolling, stopWdPolling]);

  // Close bank combobox on outside click / Escape
  useEffect(() => {
    if (!bankOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (bankBoxRef.current && !bankBoxRef.current.contains(e.target as Node)) {
        setBankOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setBankOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [bankOpen]);

  // Live Deposit Quote (always fetches live rate + Switch min even when input is cleared)
  useEffect(() => {
    const num = Number(depAmount);
    const queryAmount = Number.isFinite(num) && num > 0 ? num : 16000;
    let active = true;
    const timer = window.setTimeout(() => {
      fetch(
        `/api/switch/quote?direction=onramp&country=${depCountry}&asset=${depAsset}&amount=${queryAmount}`
      )
        .then((r) => r.json())
        .then((d) => {
          if (!active || !d.ok) return;
          if (Array.isArray(d.countries)) setCountries(d.countries);
          if (d.quote) {
            setDepQuote(d.quote);
            if (depCountry === 'NG' && d.quote.rate > 0) setLiveNgnRate(Number(d.quote.rate));
            if (d.quote.xlmUsd && d.quote.xlmUsd > 0 && depAsset === 'XLM')
              setLiveXlmUsd(Number(d.quote.xlmUsd));
          }
        })
        .catch(() => {});
    }, 140);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [depCountry, depAmount, depAsset]);

  // Live Mobile Money providers when a non-Nigeria corridor is selected
  useEffect(() => {
    if (depCountry === 'NG') {
      setMomoProviders([]);
      setDepMobileNetwork('');
      return;
    }
    let active = true;
    fetch(`/api/switch/providers?country=${encodeURIComponent(depCountry)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!active || !d.ok || !Array.isArray(d.providers)) return;
        setMomoProviders(d.providers);
        setDepMobileNetwork(d.providers[0]?.code || '');
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [depCountry]);

  // Live SEP-2 Payee Resolution (supports @tags, Nogah emails, and direct Stellar G… addresses)
  useEffect(() => {
    const q = recipientInput.trim();
    if (!q) {
      setResolvedPayee(null);
      setPayeeSearching(false);
      setPayeeNotFound(false);
      return;
    }
    if (/^G[A-Z2-7]{55}$/.test(q)) {
      setResolvedPayee({
        displayName: 'Stellar Wallet',
        stellarAddress: shortKey(q, 8, 6),
        accountId: q,
        verified: true,
        kind: 'wallet',
      });
      setPayeeSearching(false);
      setPayeeNotFound(false);
      return;
    }
    if (q.length < 2) {
      setResolvedPayee(null);
      setPayeeSearching(false);
      setPayeeNotFound(false);
      return;
    }
    let active = true;
    setPayeeSearching(true);
    setPayeeNotFound(false);
    const timer = window.setTimeout(() => {
      fetch(`/api/federation?q=${encodeURIComponent(q)}`)
        .then(async (r) => {
          const d = await r.json();
          if (!active) return;
          if (r.ok && d.account_id) {
            const isPersonal =
              String(d.category || '').toLowerCase() === 'personal' || Boolean(d.email);
            setResolvedPayee({
              displayName: d.display_name || q,
              stellarAddress: d.stellar_address,
              accountId: d.account_id,
              verified: Boolean(d.verified),
              kind: isPersonal ? 'person' : 'shop',
              email: d.email || undefined,
            });
            setPayeeNotFound(false);
          } else {
            setResolvedPayee(null);
            setPayeeNotFound(true);
          }
        })
        .catch(() => {
          if (active) {
            setResolvedPayee(null);
            setPayeeNotFound(false);
          }
        })
        .finally(() => {
          if (active) setPayeeSearching(false);
        });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [recipientInput]);

  // Live Horizon DEX Strict-Receive Path Quote
  useEffect(() => {
    if (!usePathAutoFx || sendAsset !== 'USDC') {
      setPathQuote(null);
      return;
    }
    const amt = Number(sendAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    let active = true;
    fetch(`/api/stellar/path-quote?amount=${amt}&network=${network}`)
      .then((r) => r.json())
      .then((d) => {
        if (active && d.ok) {
          setPathQuote({
            available: Boolean(d.available),
            sourceXlm: d.sourceXlm,
            maxSourceXlmWithSlippage: d.maxSourceXlmWithSlippage,
            note: d.note,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [usePathAutoFx, sendAsset, sendAmount, network]);

  // Load 367 live Nigerian banks
  useEffect(() => {
    fetch('/api/switch/banks')
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && Array.isArray(d.banks)) {
          setBanks(d.banks);
          setBanksLive(Boolean(d.live));
        }
      })
      .catch(() => {});
  }, []);

  const filteredBanks = useMemo(() => {
    const q = bankQuery.trim().toLowerCase();
    if (!q || (selectedBank && q === selectedBank.name.toLowerCase())) {
      return banks.slice(0, 60);
    }
    return banks
      .filter((b) => b.name.toLowerCase().includes(q) || b.code.toLowerCase().includes(q))
      .slice(0, 60);
  }, [banks, bankQuery, selectedBank]);

  // Live Off-Ramp Quote (Stellar USDC or XLM -> NGN Bank)
  useEffect(() => {
    const num = Number(wdAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setWdQuote(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      fetch(`/api/switch/quote?direction=offramp&country=NG&asset=${wdAsset}&amount=${num}`)
        .then((r) => r.json())
        .then((d) => {
          if (active && d.ok && d.quote) setWdQuote(d.quote);
        })
        .catch(() => {});
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [wdAmount, wdAsset]);

  // Live NUBAN Lookup
  const handleBankLookup = useCallback(async (bankCodeOverride?: string, acctOverride?: string) => {
    const code = (bankCodeOverride ?? selectedBank?.code ?? '').trim();
    const num = (acctOverride ?? acctNumber).trim();
    if (!code || num.length !== 10) return;
    const key = `${code}:${num}`;
    lastLookupRef.current = key;
    setAcctLookupBusy(true);
    setAcctLookupErr(null);
    setAcctHolder(null);
    setAcctLiveVerified(false);
    try {
      const res = await fetch('/api/switch/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankCode: code, accountNumber: num }),
      });
      const d = await res.json();
      if (lastLookupRef.current !== key) return;
      if (d.ok && d.accountName) {
        setAcctHolder(d.accountName);
        setAcctLiveVerified(Boolean(d.live));
      } else {
        setAcctLookupErr(d.error || 'Could not verify account number.');
      }
    } catch {
      if (lastLookupRef.current === key) {
        setAcctLookupErr('Network error verifying bank account.');
      }
    } finally {
      if (lastLookupRef.current === key) {
        setAcctLookupBusy(false);
      }
    }
  }, [selectedBank?.code, acctNumber]);

  // Auto-verify NUBAN once bank + 10 digits are entered
  useEffect(() => {
    if (tab !== 'withdraw') return;
    if (!selectedBank || acctNumber.length !== 10) return;
    const key = `${selectedBank.code}:${acctNumber}`;
    if (lastLookupRef.current === key) return;
    void handleBankLookup(selectedBank.code, acctNumber);
  }, [tab, selectedBank, acctNumber, handleBankLookup]);

  async function handleFriendbot() {
    setActionBusy(true);
    setFriendbotMsg(null);
    const res = await fundTestnetFriendbot();
    setActionBusy(false);
    setFriendbotMsg(
      res.ok ? 'Funded with 10,000 Testnet XLM via Friendbot.' : res.error || 'Funding failed.'
    );
  }

  async function handleEnableUsdc() {
    setActionBusy(true);
    setTrustMsg(null);
    try {
      const res = await ensureUsdcTrustline();
      setTrustMsg(`Circle USDC trustline active (${shortKey(res.txHash, 8, 6)}).`);
    } catch (err) {
      setTrustMsg(err instanceof Error ? err.message : 'Trustline creation failed.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleClaimHandle(e: React.FormEvent) {
    e.preventDefault();
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    setClaimBusy(true);
    setClaimStatus(null);
    setClaimError(null);
    try {
      const res = await fetch('/api/federation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: claimHandle,
          displayName: claimName.trim() || claimHandle.trim(),
          accountId: address,
          email: email || undefined,
          network,
        }),
      });
      const data = await res.json();
      if (data.ok && data.record?.handle) {
        setUserHandle(String(data.record.handle));
        setClaimStatus(`Tag updated to @${data.record.handle}`);
        setClaimHandle('');
        setClaimName('');
        setEditingTag(false);
      } else {
        setClaimError(data.error || 'Could not update your tag.');
      }
    } catch {
      setClaimError('Network error while saving tag.');
    } finally {
      setClaimBusy(false);
    }
  }

  const startDepositMonitor = useCallback(
    (inst: DepositInstructions) => {
      if (!inst.live) return;
      stopDepPolling();
      const token = depPollTokenRef.current;
      setDepMonitor({ state: 'monitoring', switchStatus: 'AWAITING_DEPOSIT', intentStatus: 'PENDING_DEPOSIT' });

      let attempts = 0;
      const step = async () => {
        if (depPollTokenRef.current !== token) return;
        try {
          const res = await fetch('/api/switch/status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'poll',
              switchReference: inst.reference,
              depositAddress: inst.intentDepositAddress,
            }),
          });
          const data = await res.json();
          if (depPollTokenRef.current !== token) return;
          const sw = data.switchStatus ?? null;
          const it = data.intentStatus ?? null;

          if (isStatusDone(sw)) {
            setDepSentClicked(true);
          }
          if (isStatusDone(it)) {
            stopDepPolling();
            setDepSentClicked(true);
            setDepMonitor({ state: 'completed', switchStatus: sw || 'COMPLETED', intentStatus: it });
            void refreshAccount();
            return;
          }
          if (isStatusFailed(sw) || isStatusFailed(it)) {
            stopDepPolling();
            setDepMonitor({ state: 'failed', switchStatus: sw, intentStatus: it });
            return;
          }
          setDepMonitor({ state: 'monitoring', switchStatus: sw, intentStatus: it });
        } catch {
          // Keep polling on transient error
        }
        attempts += 1;
        if (attempts >= 180) {
          stopDepPolling();
          setDepMonitor((prev) => ({ ...prev, state: 'idle' }));
          return;
        }
        depPollTimerRef.current = window.setTimeout(() => void step(), 5000);
      };
      void step();
    },
    [refreshAccount, stopDepPolling]
  );

  // Automatically return to the Overview dashboard right after a completed deposit settles
  const goToDashboardAfterDeposit = useCallback(() => {
    stopDepPolling();
    setDepResult(null);
    setDepSentClicked(false);
    setDepError(null);
    setDepMonitor({ state: 'idle', switchStatus: null, intentStatus: null });
    void refreshAccount();
    setTab('overview');
    router.replace('/app');
  }, [refreshAccount, router, stopDepPolling]);

  useEffect(() => {
    if (depMonitor.state !== 'completed' || tab !== 'deposit') return;
    const timer = window.setTimeout(() => {
      goToDashboardAfterDeposit();
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [depMonitor.state, tab, goToDashboardAfterDeposit]);

  const activeCountryObj = countries.find((c) => c.code === depCountry) || {
    code: 'NG',
    name: 'Nigeria',
    currency: 'NGN',
    symbol: '₦',
    dialCode: '+234',
    channelLabel: 'Bank Transfer',
    minUsd: 1,
    minFiat: 1500,
    defaultFiat: 16000,
  };
  const effectiveDepMinFiat =
    depQuote && depQuote.currency === activeCountryObj.currency && depQuote.minFiat
      ? depQuote.minFiat
      : activeCountryObj.minFiat;
  const effectiveDepMinUsd =
    depQuote && depQuote.currency === activeCountryObj.currency && depQuote.minUsd
      ? depQuote.minUsd
      : (activeCountryObj.minUsd ?? 1);
  const depAmountNum = Number(depAmount);
  const depBelowMin =
    Number.isFinite(depAmountNum) && depAmountNum > 0 && depAmountNum < effectiveDepMinFiat;
  const depInvalidAmount = !Number.isFinite(depAmountNum) || depAmountNum < effectiveDepMinFiat;
  const depMomoPhoneError =
    depCountry !== 'NG' ? validateClientMomoPhone(depCountry, depMobileNumber) : null;
  const depInvalidMomo =
    depCountry !== 'NG' &&
    (!depMobileNumber.trim() || Boolean(depMomoPhoneError));
  const depQuickAmounts =
    depCountry === 'NG'
      ? [effectiveDepMinFiat, 5000, 16000, 50000]
      : [
          effectiveDepMinFiat,
          activeCountryObj.defaultFiat,
          Math.round(activeCountryObj.defaultFiat * 3),
        ];

  async function handleCreateDeposit(e: React.FormEvent) {
    e.preventDefault();
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    if (depInvalidAmount) {
      setDepError(
        `Minimum deposit in ${activeCountryObj.name} is ${activeCountryObj.symbol}${effectiveDepMinFiat.toLocaleString()} ($${effectiveDepMinUsd}).`
      );
      return;
    }
    if (depCountry !== 'NG') {
      if (!depMobileNumber.trim()) {
        setDepError(
          `Enter your ${activeCountryObj.name} ${activeCountryObj.channelLabel} phone number.`
        );
        return;
      }
      if (depMomoPhoneError) {
        setDepError(depMomoPhoneError);
        return;
      }
    }
    stopDepPolling();
    setDepBusy(true);
    setDepResult(null);
    setDepSentClicked(false);
    setDepError(null);
    setDepMonitor({ state: 'idle', switchStatus: null, intentStatus: null });
    try {
      // Zero-XLM onboarding: if CAP-33 sponsorship is enabled and USDC isn't active yet, activate silently first
      if (network === 'mainnet' && depAsset === 'USDC' && !balances.hasUsdcTrustline && sponsorEnabled) {
        await activateSponsoredWallet();
      }
      const res = await fetch('/api/switch/onramp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stellarAddress: address,
          country: depCountry,
          targetAsset: depAsset,
          amount: Number(depAmount),
          mobileNetwork: depCountry !== 'NG' ? depMobileNetwork : undefined,
          mobileNumber: depCountry !== 'NG' ? depMobileNumber.trim() : undefined,
        }),
      });
      const d = await res.json();
      if (d.ok && d.instructions) {
        setDepResult(d.instructions);
        if (d.instructions.live) {
          startDepositMonitor(d.instructions);
        }
      } else {
        setDepError(d.error || 'Could not generate deposit details.');
      }
    } catch (err) {
      setDepError(
        err instanceof Error
          ? err.message
          : 'Network error while requesting deposit instructions.'
      );
    } finally {
      setDepBusy(false);
    }
  }

  async function handleSendSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    if (!resolvedPayee) {
      setSendFeedback({
        ok: false,
        error: 'Enter a Nogah @tag, email address, or valid Stellar G… wallet.',
      });
      return;
    }
    const amtNum = Number(sendAmount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setSendFeedback({
        ok: false,
        error: 'Enter an amount greater than zero.',
      });
      return;
    }
    const maxAvail = sendAsset === 'USDC' ? (usePathAutoFx ? Infinity : usdcBalanceNum) : spendableXlm;
    if (amtNum > maxAvail + 1e-6) {
      setSendFeedback({
        ok: false,
        error: `Insufficient ${sendAsset} balance (available: ${sendAsset === 'USDC' ? `$${balances.usdc}` : `${spendableXlm} XLM`}).`,
      });
      return;
    }
    if (usePathAutoFx && sendAsset === 'USDC' && !pathQuote?.available) {
      setSendFeedback({
        ok: false,
        error: pathQuote?.note || 'No Horizon DEX path available on this network for this amount.',
      });
      return;
    }
    setSendBusy(true);
    setSendFeedback(null);
    try {
      const result = await sendPayment({
        destination: resolvedPayee.accountId,
        amount: sendAmount,
        asset: sendAsset,
        memo: sendMemo,
        usePathFromXlm: usePathAutoFx && sendAsset === 'USDC',
        maxXlmSource: pathQuote?.maxSourceXlmWithSlippage,
        tryFeeBumpSponsor: true,
      });
      setSendFeedback({
        ok: true,
        txHash: result.txHash,
        explorerUrl: result.explorerUrl,
      });
    } catch (err) {
      setSendFeedback({
        ok: false,
        error: err instanceof Error ? err.message : 'Transaction failed.',
      });
    } finally {
      setSendBusy(false);
    }
  }

  const startWithdrawMonitor = useCallback(
    (receipt: WithdrawReceipt) => {
      stopWdPolling();
      const token = wdPollTokenRef.current;
      setWdMonitor({
        state: 'monitoring',
        intentStatus: 'PROCESSING',
        switchStatus: 'AWAITING_DEPOSIT',
      });

      let attempts = 0;
      const step = async () => {
        if (wdPollTokenRef.current !== token) return;
        try {
          const res = await fetch('/api/switch/status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'poll',
              switchReference: receipt.switchReference,
              depositAddress: receipt.stellarDepositAddress,
              depositMemo: receipt.stellarDepositMemo,
            }),
          });
          const data = await res.json();
          if (wdPollTokenRef.current !== token) return;
          const it = data.intentStatus ?? null;
          const sw = data.switchStatus ?? null;

          if (isStatusDone(sw)) {
            stopWdPolling();
            setWdMonitor({ state: 'completed', intentStatus: it || 'SUCCESS', switchStatus: sw });
            void refreshAccount();
            return;
          }
          if (isStatusFailed(sw) || isStatusFailed(it)) {
            stopWdPolling();
            setWdMonitor({ state: 'failed', intentStatus: it, switchStatus: sw });
            return;
          }
          setWdMonitor({ state: 'monitoring', intentStatus: it, switchStatus: sw });
        } catch {
          // Retry on next interval
        }
        attempts += 1;
        if (attempts >= 180) {
          stopWdPolling();
          setWdMonitor((prev) => ({ ...prev, state: 'idle' }));
          return;
        }
        wdPollTimerRef.current = window.setTimeout(() => void step(), 5000);
      };
      void step();
    },
    [refreshAccount, stopWdPolling]
  );

  // Derived balances for Send & Withdraw validation
  const canSignMainnet = walletMode === 'privy' || walletMode === 'freighter';
  const usdcBalanceNum = Number(balances.usdc) || 0;
  const xlmBalanceNum = Number(balances.xlm) || 0;
  // Reserve 1.5 XLM on Stellar so user doesn't hit minimum account reserve error
  const spendableXlm = Math.max(0, Number((xlmBalanceNum - 1.5).toFixed(4)));
  const activeWdBalance = wdAsset === 'USDC' ? usdcBalanceNum : spendableXlm;
  const wdAmountNum = Number(wdAmount) || 0;
  const wdExceedsBalance = Boolean(address) && network === 'mainnet' && wdAmountNum > activeWdBalance + 1e-6;
  const wdBelowMinUsd =
    wdAmountNum > 0 &&
    wdQuote?.estimatedBaseUsdc !== undefined &&
    wdQuote.estimatedBaseUsdc < 1;

  async function handleWithdrawSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    if (network !== 'mainnet' || !canSignMainnet) {
      setWdError(
        'Real Nigerian bank payouts require Stellar Mainnet with a Privy or Freighter wallet. Switch to Mainnet or sign in with Email / Google.'
      );
      return;
    }
    if (!selectedBank || !acctHolder) {
      setWdError('Select a Nigerian bank and verify your 10-digit NUBAN account first.');
      return;
    }
    if (wdAmountNum <= 0) {
      setWdError('Enter a withdrawal amount greater than zero.');
      return;
    }
    if (wdExceedsBalance) {
      setWdError(
        `Insufficient ${wdAsset} balance on Stellar Mainnet (available: ${activeWdBalance} ${wdAsset}).`
      );
      return;
    }

    stopWdPolling();
    setWdBusy(true);
    setWdError(null);
    setWdStep('Preparing bank payout…');

    try {
      // Step 1: Lock Switch NGN bank payout + 1Click MEMO Stellar route on backend
      const initRes = await fetch('/api/switch/offramp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originAsset: wdAsset,
          amount: wdAmountNum,
          bankCode: selectedBank.code,
          bankName: selectedBank.name,
          accountNumber: acctNumber.trim(),
          accountName: acctHolder,
          stellarAddress: address,
        }),
      });
      const initData = await initRes.json();
      if (!initRes.ok || !initData.ok || !initData.route) {
        throw new Error(initData.error || 'Could not prepare bank withdrawal route.');
      }

      const route = initData.route as {
        switchReference: string;
        destinationNgn: number;
        rate: number;
        originAsset: RampAsset;
        stellarDepositAddress: string;
        stellarDepositMemo: string;
        stellarAmountIn: string;
        bankName: string;
        accountNumber: string;
        accountName: string;
      };

      const requiredStellar = Number(route.stellarAmountIn);
      if (Number.isFinite(requiredStellar) && requiredStellar > activeWdBalance + 1e-6) {
        throw new Error(
          `Route requires ${route.stellarAmountIn} ${wdAsset}, which exceeds your spendable ${activeWdBalance} ${wdAsset}. Try a slightly lower amount.`
        );
      }

      // Step 2: Sign & submit ONE Stellar transaction straight to 1Click's Stellar address + MEMO_TEXT
      setWdStep(
        walletMode === 'privy'
          ? `Sending ${route.stellarAmountIn} ${wdAsset} to pay ${route.bankName}…`
          : `Confirm ${route.stellarAmountIn} ${wdAsset} in Freighter to pay ${route.bankName}…`
      );
      const txRes = await sendPayment({
        destination: route.stellarDepositAddress,
        amount: route.stellarAmountIn,
        asset: wdAsset,
        memo: route.stellarDepositMemo,
        tryFeeBumpSponsor: true,
      });

      // Step 3: Notify 1Click immediately for instant solver pickup
      setWdStep('Notifying settlement rail…');
      await fetch('/api/switch/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit-deposit',
          txHash: txRes.txHash,
          depositAddress: route.stellarDepositAddress,
          depositMemo: route.stellarDepositMemo,
        }),
      }).catch(() => {});

      const receipt: WithdrawReceipt = {
        switchReference: route.switchReference,
        destinationNgn: route.destinationNgn,
        rate: route.rate,
        originAsset: wdAsset,
        sentAmount: route.stellarAmountIn,
        stellarTxHash: txRes.txHash,
        stellarExplorerUrl: txRes.explorerUrl,
        stellarDepositAddress: route.stellarDepositAddress,
        stellarDepositMemo: route.stellarDepositMemo,
        bankName: route.bankName,
        accountNumber: route.accountNumber,
        accountName: route.accountName,
      };
      setWdReceipt(receipt);
      startWithdrawMonitor(receipt);
    } catch (err) {
      setWdError(err instanceof Error ? err.message : 'Bank withdrawal failed.');
    } finally {
      setWdBusy(false);
      setWdStep(null);
    }
  }

  const pageHeading =
    tab === 'overview'
      ? { title: 'Overview', sub: 'Your Stellar balance, quick transfers, and recent activity.' }
      : tab === 'send'
        ? { title: 'Send & Pay', sub: 'Instant Stellar transfers to any person or verified shop.' }
        : tab === 'withdraw'
          ? { title: 'Withdraw', sub: '1-click payouts from Stellar straight to Nigerian banks.' }
          : tab === 'settings'
            ? { title: 'Settings', sub: 'Manage your Nogah tag, wallet recovery key, and preferences.' }
            : { title: 'Deposit', sub: 'Fund your account via African bank transfer or Mobile Money.' };

  const totalUsdValue = address ? usdcBalanceNum + xlmBalanceNum * liveXlmUsd : 0;
  const formattedHeroBalance = hideBalances
    ? '••••••'
    : displayCurrency === 'NGN'
      ? `₦${Math.round(totalUsdValue * liveNgnRate).toLocaleString()}`
      : `$${totalUsdValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="mx-auto max-w-[820px] px-5 py-5 sm:px-7 sm:py-6">
      {/* Top Page Header (Only shown on focused form pages Deposit / Send / Withdraw; Overview leads cleanly with Balance Card like TekPay) */}
      {tab !== 'overview' ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl" style={{ color: 'var(--color-ink)' }}>
              {pageHeading.title}
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--color-muted)' }}>
              {pageHeading.sub}
            </p>
          </div>

          {address ? (
            <div
              className="flex items-center gap-3 rounded-full border px-4 py-1.5 text-xs"
              style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule)' }}
            >
              <span className="fig">
                <span style={{ color: 'var(--color-muted)' }}>USDC </span>
                <strong style={{ color: 'var(--color-ink)' }}>${balances.usdc}</strong>
              </span>
              <span style={{ color: 'var(--color-rule-2)' }}>|</span>
              <span className="fig">
                <span style={{ color: 'var(--color-muted)' }}>XLM </span>
                <strong style={{ color: 'var(--color-ink)' }}>{balances.xlm}</strong>
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* OVERVIEW DASHBOARD HOME — Calm 3-Block TekPay Consumer Banking Architecture */}
      {tab === 'overview' ? (
        <div className="space-y-4">
          {/* Block 1: Single Calm Pure-White Balance Card */}
          <section className="coral-stock overflow-hidden">
            <div className="px-6 pt-5 pb-5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <p className="text-[13px] font-medium" style={{ color: 'var(--color-muted)' }}>
                  Available balance
                </p>

                <div className="flex items-center gap-2">
                  {/* USD / NGN display switcher */}
                  <div
                    className="flex items-center rounded-full p-0.5"
                    style={{ background: 'var(--color-paper-2)' }}
                    role="group"
                    aria-label="Display currency"
                  >
                    {(['USD', 'NGN'] as const).map((curr) => {
                      const active = displayCurrency === curr;
                      return (
                        <button
                          key={curr}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updateDisplayCurrency(curr)}
                          className="rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer"
                          style={{
                            background: active ? 'var(--color-cotton)' : 'transparent',
                            color: active ? 'var(--color-ink)' : 'var(--color-muted)',
                            boxShadow: active ? 'var(--shadow-key)' : 'none',
                          }}
                        >
                          {curr}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleHideBalances()}
                    aria-label="Toggle balance visibility"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-[#f3f5f8] cursor-pointer"
                    style={{ color: 'var(--color-muted)' }}
                  >
                    {hideBalances ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-3">
                <p
                  className="fig text-[38px] font-bold leading-none tracking-[-0.03em]"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {formattedHeroBalance}
                </p>

                {!address ? (
                  privyProvisioning ? (
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium"
                      style={{
                        background: 'var(--color-paper)',
                        borderColor: 'var(--color-rule)',
                        color: 'var(--color-ink-2)',
                      }}
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Setting up wallet…
                    </span>
                  ) : privyAuthenticated ? (
                    <button
                      type="button"
                      onClick={retryPrivyWallet}
                      className="coral-btn-card"
                      style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
                    >
                      Setup Stellar wallet
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConnectModalOpen(true)}
                      className="coral-btn-ink"
                      style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
                    >
                      Sign in
                    </button>
                  )
                ) : null}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] tabular-nums">
                {hideBalances ? (
                  <span style={{ color: 'var(--color-muted)' }}>
                    Stellar · •••• USDC · •••• XLM
                  </span>
                ) : (
                  <>
                    <span className="font-medium" style={{ color: 'var(--color-ink)' }}>
                      <span className="font-normal" style={{ color: 'var(--color-muted)' }}>
                        Stellar ·{' '}
                      </span>
                      {address
                        ? `${balances.usdc} USDC · ${balances.xlm} XLM`
                        : privyProvisioning
                          ? 'Creating your Stellar wallet…'
                          : 'Sign in to view live balance'}
                    </span>

                    {address && userHandle ? (
                      <button
                        type="button"
                        onClick={() => copyValue('my-tag', `@${userHandle}`)}
                        title="Copy your Nogah tag to receive payments"
                        className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer hover:bg-[#f2f4f7]"
                        style={{
                          background: 'var(--color-paper)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink-2)',
                        }}
                      >
                        <span className="fig">@{userHandle}</span>
                        {copiedKey === 'my-tag' ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3 opacity-60" />
                        )}
                      </button>
                    ) : null}

                    {address && activatingWallet ? (
                      <span
                        className="inline-flex items-center gap-1 text-xs font-medium"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Activating USDC wallet…</span>
                      </span>
                    ) : address && !balances.hasUsdcTrustline && (funded || sponsorEnabled) ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleEnableUsdc()}
                        className="inline-flex items-center gap-0.5 text-xs font-semibold hover:underline cursor-pointer"
                        style={{ color: 'var(--color-accent-deep)' }}
                      >
                        <span>{sponsorEnabled && !funded ? 'Activate USDC wallet' : 'Enable USDC'}</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    ) : null}

                    {address ? (
                      <button
                        type="button"
                        onClick={() => setShowClaimTag((v) => !v)}
                        className="inline-flex items-center gap-0.5 text-xs font-medium hover:underline cursor-pointer"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        <span>{showClaimTag ? 'Hide @tag' : 'Claim @tag'}</span>
                      </button>
                    ) : null}
                  </>
                )}
              </div>

              {friendbotMsg || trustMsg ? (
                <p className="mt-2 text-xs font-medium" style={{ color: 'var(--color-accent-deep)' }}>
                  {friendbotMsg || trustMsg}
                </p>
              ) : null}

              {showClaimTag ? (
                <form
                  onSubmit={(e) => void handleClaimHandle(e)}
                  className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div
                    className="flex items-center rounded-xl border px-3"
                    style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule-2)', minHeight: 36 }}
                  >
                    <input
                      type="text"
                      value={claimHandle}
                      onChange={(e) => setClaimHandle(e.target.value)}
                      placeholder="yourname"
                      className="fig w-28 bg-transparent text-xs focus:outline-none"
                      style={{ color: 'var(--color-ink)' }}
                    />
                    <span className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                      *nogah.xyz
                    </span>
                  </div>
                  <input
                    type="text"
                    value={claimName}
                    onChange={(e) => setClaimName(e.target.value)}
                    placeholder="Display name"
                    className="coral-input max-w-[180px]"
                    style={{ minHeight: 36, fontSize: '0.8125rem' }}
                  />
                  <button
                    type="submit"
                    disabled={!claimHandle.trim()}
                    className="coral-btn-ink"
                    style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
                  >
                    Register
                  </button>
                  {claimStatus ? (
                    <span className="text-xs font-medium" style={{ color: 'var(--color-accent-deep)' }}>
                      {claimStatus}
                    </span>
                  ) : null}
                </form>
              ) : null}
            </div>

            <div
              className="flex items-center justify-between gap-4 border-t px-6 py-3 text-[13px]"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <span style={{ color: 'var(--color-ink-2)' }}>Live exchange rate</span>
              <span className="fig font-semibold" style={{ color: 'var(--color-ink)' }}>
                ₦{liveNgnRate.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / USDC
              </span>
            </div>

            <div
              className="flex items-center justify-between gap-3 border-t px-6 py-3 text-[13px]"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <span style={{ color: 'var(--color-ink-2)' }}>AI spend guard cap</span>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="fig font-semibold" style={{ color: 'var(--color-ink)' }}>
                  10 / 50 XLM
                </span>
                <Link
                  href="/ai"
                  className="inline-flex items-center gap-0.5 text-[13px] font-medium hover:underline"
                  style={{ color: 'var(--color-ink)', textDecorationColor: 'var(--color-accent)' }}
                >
                  <span>Manage</span>
                  <ChevronRight className="h-3.5 w-3.5" style={{ color: 'var(--color-muted)' }} />
                </Link>
              </div>
            </div>
          </section>

          {/* Block 2: 4 Clean Quick-Action Shortcut Tiles */}
          <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            {[
              {
                title: 'Ask Nogah',
                sub: 'Pay in plain English',
                href: '/ai',
                icon: MessageCircle,
              },
              {
                title: 'Send & Pay',
                sub: 'Tags, DEX & transfers',
                href: '/app?tab=send',
                icon: CreditCard,
              },
              {
                title: 'Deposit',
                sub: 'Bank, MoMo & Stellar',
                href: '/app?tab=deposit',
                icon: PlusCircle,
              },
              {
                title: 'My Shops',
                sub: 'Create your storefront',
                href: '/shops',
                icon: Store,
              },
            ].map((tile) => {
              const Icon = tile.icon;
              return (
                <Link
                  key={tile.title}
                  href={tile.href}
                  className="coral-stock block p-4 transition-colors hover:border-[var(--color-rule-2)]"
                >
                  <span
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl"
                    style={{ background: 'var(--color-paper-2)', color: 'var(--color-ink)' }}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <p className="mt-3.5 text-[14px] font-semibold" style={{ color: 'var(--color-ink)' }}>
                    {tile.title}
                  </p>
                  <p className="mt-0.5 text-[12px]" style={{ color: 'var(--color-muted)' }}>
                    {tile.sub}
                  </p>
                </Link>
              );
            })}
          </section>

          {/* Block 3: Recent Activity Card */}
          <section className="coral-stock p-5 sm:px-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[15px] font-semibold" style={{ color: 'var(--color-ink)' }}>
                Recent activity
              </h2>
              <Link
                href="/proof"
                className="inline-flex items-center gap-0.5 text-[13px] font-medium hover:underline"
                style={{ color: 'var(--color-ink-2)', textDecorationColor: 'var(--color-accent)' }}
              >
                <span>Proof of payment</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {transactions.length === 0 ? (
              <p className="py-7 text-center text-[13px]" style={{ color: 'var(--color-muted)' }}>
                {address
                  ? 'No payments yet. Make a deposit or send your first transfer.'
                  : 'Sign in with Email, Google, or Freighter to see your live activity.'}
              </p>
            ) : (
              <>
                <div className="mt-3 divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                  {transactions
                    .slice((txPage - 1) * TX_PAGE_SIZE, txPage * TX_PAGE_SIZE)
                    .map((tx) => {
                      const isIn = tx.direction !== 'out';
                      const label = tx.title || tx.memo || (isIn ? 'Received transfer' : 'Sent transfer');
                      const shortDate = new Date(tx.createdAt).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                      const sub = tx.subtitle
                        ? `${tx.subtitle} · ${shortDate}`
                        : tx.counterparty
                          ? `${isIn ? 'From' : 'To'} ${shortKey(tx.counterparty, 5, 4)} · ${shortDate}`
                          : shortDate;
                      return (
                        <button
                          key={tx.hash}
                          type="button"
                          onClick={() => setReceiptTx(tx)}
                          className="group -mx-3 flex w-[calc(100%+1.5rem)] items-center justify-between gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-[#f8f9fb] cursor-pointer"
                          style={{ borderColor: 'var(--color-rule)' }}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                              style={{
                                background: 'var(--color-paper-2)',
                                color: isIn ? '#059669' : 'var(--color-ink)',
                              }}
                            >
                              {isIn ? (
                                <ArrowDownLeft className="h-4 w-4" />
                              ) : (
                                <ArrowUpRight className="h-4 w-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p
                                className="truncate text-[13.5px] font-medium"
                                style={{ color: 'var(--color-ink)' }}
                              >
                                {label}
                              </p>
                              <p
                                className="mt-0.5 truncate text-[12px]"
                                style={{ color: 'var(--color-muted)' }}
                              >
                                {sub}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-3">
                            <div className="text-right">
                              {tx.amount ? (
                                <p
                                  className="fig text-[13.5px] font-semibold"
                                  style={{ color: isIn ? '#059669' : 'var(--color-ink)' }}
                                >
                                  {isIn ? '+' : '−'}
                                  {tx.amount} {tx.asset || 'XLM'}
                                </p>
                              ) : (
                                <p
                                  className="text-[12.5px] font-semibold"
                                  style={{ color: '#059669' }}
                                >
                                  Active
                                </p>
                              )}
                              <p className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
                                {tx.successful ? 'Confirmed' : 'Failed'}
                              </p>
                            </div>

                            <span
                              className="hidden sm:inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors group-hover:border-[var(--color-rule-2)] group-hover:bg-white"
                              style={{
                                borderColor: 'var(--color-rule)',
                                background: 'var(--color-paper)',
                                color: 'var(--color-ink-2)',
                              }}
                            >
                              <span>View details</span>
                              <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                            </span>
                            <ChevronRight
                              className="h-4 w-4 sm:hidden transition-transform group-hover:translate-x-0.5"
                              style={{ color: 'var(--color-muted)' }}
                            />
                          </div>
                        </button>
                      );
                    })}
                </div>
                <PaginationBar
                  page={txPage}
                  pageSize={TX_PAGE_SIZE}
                  totalItems={transactions.length}
                  onPageChange={setTxPage}
                  label="transactions"
                />
              </>
            )}
          </section>
        </div>
      ) : null}

      {/* TAB 1: DEPOSIT — Clean Multi-Step Consumer Deposit Flow */}
      {tab === 'deposit' ? (
        <section className="coral-stock mt-4 overflow-hidden">
          {depResult ? (
            depMonitor.state === 'completed' ? (
              <div className="p-8 sm:p-10 text-center space-y-5">
                <div
                  className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
                  style={{ background: '#ecfdf5', color: '#059669' }}
                >
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-2xl font-semibold" style={{ color: 'var(--color-ink)' }}>
                    Deposit complete
                  </h2>
                  <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
                    <strong className="fig" style={{ color: 'var(--color-ink)' }}>
                      {depResult.estimatedOutput.toFixed(2)} {depResult.targetAsset}
                    </strong>{' '}
                    has been added to your Stellar wallet.
                  </p>
                  <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                    Redirecting to your dashboard…
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={goToDashboardAfterDeposit}
                    className="coral-btn-ink"
                  >
                    <span>Go to dashboard</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopDepPolling();
                      setDepResult(null);
                      setDepSentClicked(false);
                      setDepError(null);
                      setDepMonitor({ state: 'idle', switchStatus: null, intentStatus: null });
                    }}
                    className="coral-btn-card"
                  >
                    New deposit
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="p-6 sm:p-7 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        stopDepPolling();
                        setDepResult(null);
                        setDepSentClicked(false);
                        setDepError(null);
                        setDepMonitor({ state: 'idle', switchStatus: null, intentStatus: null });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer hover:bg-[#f2f4f7]"
                      style={{
                        borderColor: 'var(--color-rule)',
                        color: 'var(--color-ink-2)',
                        background: 'var(--color-cotton)',
                      }}
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Change amount</span>
                    </button>

                    {depMonitor.state === 'failed' ? (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
                        style={{ background: '#fef2f2', color: '#dc2626' }}
                      >
                        Transfer expired
                      </span>
                    ) : depSentClicked && depMonitor.state === 'monitoring' ? (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
                        style={{
                          background: 'var(--color-paper)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink)',
                        }}
                      >
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Checking payment…</span>
                      </span>
                    ) : !depResult.live ? (
                      <span className="coral-outline-tag">Sandbox preview</span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
                        style={{
                          background: 'var(--color-paper)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink-2)',
                        }}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        <span>Awaiting transfer</span>
                      </span>
                    )}
                  </div>

                  {/* Hero Amount Summary */}
                  <div
                    className="rounded-2xl border p-5 space-y-2"
                    style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                  >
                    <p className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Send exact amount
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="fig text-3xl font-semibold tracking-tight" style={{ color: 'var(--color-ink)' }}>
                        {activeCountryObj.symbol}
                        {depResult.sourceAmount.toLocaleString()}
                        <span className="ml-1.5 text-sm font-medium" style={{ color: 'var(--color-muted)' }}>
                          {depResult.currency}
                        </span>
                      </p>
                      <button
                        type="button"
                        onClick={() => copyValue('dep-amt', String(depResult.sourceAmount))}
                        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer hover:bg-[#f2f4f7]"
                        style={{
                          background: 'var(--color-cotton)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink-2)',
                        }}
                      >
                        {copiedKey === 'dep-amt' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy amount</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                      You receive ~{depResult.estimatedOutput.toFixed(2)} {depResult.targetAsset} · Rate 1 USD ={' '}
                      {depResult.rate.toLocaleString()} {depResult.currency}
                    </p>
                  </div>

                  {/* Bank Transfer Details */}
                  {depResult.accountNumber ? (
                    <dl
                      className="divide-y rounded-2xl border overflow-hidden text-sm"
                      style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule)' }}
                    >
                      <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                        <dt className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                          Bank name
                        </dt>
                        <dd className="text-right font-semibold" style={{ color: 'var(--color-ink)' }}>
                          {depResult.bankName}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                        <dt className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                          Account number
                        </dt>
                        <dd className="flex items-center gap-2.5">
                          <span className="fig text-base font-semibold tracking-wider" style={{ color: 'var(--color-ink)' }}>
                            {depResult.accountNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyValue('dep-acct', depResult.accountNumber)}
                            aria-label="Copy deposit account number"
                            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer hover:bg-[#e7ebf0]"
                            style={{
                              background: 'var(--color-paper)',
                              borderColor: 'var(--color-rule)',
                              color: 'var(--color-ink-2)',
                            }}
                          >
                            {copiedKey === 'dep-acct' ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                        <dt className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                          Account name
                        </dt>
                        <dd className="text-right font-medium" style={{ color: 'var(--color-ink)' }}>
                          {depResult.accountName}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 px-5 py-3">
                        <dt className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                          Reference
                        </dt>
                        <dd className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                          {depResult.reference.slice(0, 10)}
                        </dd>
                      </div>
                    </dl>
                  ) : null}

                  {/* Mobile Money Details */}
                  {depResult.notes && depResult.notes.length > 0 && !depResult.accountNumber ? (
                    <div
                      className="rounded-2xl border p-5 space-y-2 text-xs"
                      style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule)' }}
                    >
                      <div className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                        {depResult.channelLabel || 'Mobile Money'} prompt sent
                        {depResult.mobileNumber ? ` to ${depResult.mobileNumber}` : ''}
                      </div>
                      <ul className="space-y-1.5" style={{ color: 'var(--color-muted)' }}>
                        {depResult.notes.map((n) => (
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {depResult.paymentUrl ? (
                    <a
                      href={depResult.paymentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="coral-btn-ink w-full justify-center"
                    >
                      Open {depResult.channelLabel || 'mobile money'} payment link
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : null}

                  {depResult.live && (depSentClicked || depMonitor.state === 'failed') ? (
                    <div
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 text-xs"
                      style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                    >
                      <span style={{ color: 'var(--color-muted)' }}>
                        Bank transfer:{' '}
                        <strong
                          style={{
                            color: isStatusDone(depMonitor.switchStatus)
                              ? '#047857'
                              : isStatusFailed(depMonitor.switchStatus)
                                ? 'var(--color-error)'
                                : 'var(--color-ink)',
                          }}
                        >
                          {formatDepositRailStatus(depMonitor.switchStatus)}
                        </strong>
                      </span>
                      <span style={{ color: 'var(--color-muted)' }}>
                        Wallet credit:{' '}
                        <strong
                          style={{
                            color: isStatusDone(depMonitor.intentStatus)
                              ? '#047857'
                              : isStatusFailed(depMonitor.intentStatus)
                                ? 'var(--color-error)'
                                : 'var(--color-ink)',
                          }}
                        >
                          {formatWalletDeliveryStatus(depMonitor.intentStatus, depResult.targetAsset)}
                        </strong>
                      </span>
                    </div>
                  ) : null}
                </div>

                <div
                  className="flex flex-col gap-3 rounded-b-2xl border-t px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                  style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                >
                  <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-ink-2)' }} />
                    <span>Transfers usually settle in 45 to 60 seconds</span>
                  </span>

                  {depResult.live ? (
                    depMonitor.state === 'failed' ? (
                      <button
                        type="button"
                        onClick={() => {
                          stopDepPolling();
                          setDepResult(null);
                          setDepSentClicked(false);
                          setDepError(null);
                          setDepMonitor({ state: 'idle', switchStatus: null, intentStatus: null });
                        }}
                        className="coral-btn-ink shrink-0"
                      >
                        Try again
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={depSentClicked && depMonitor.state === 'monitoring'}
                        onClick={() => {
                          setDepSentClicked(true);
                          startDepositMonitor(depResult);
                        }}
                        className="coral-btn-ink shrink-0"
                      >
                        {depSentClicked && depMonitor.state === 'monitoring' ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Checking payment…</span>
                          </>
                        ) : (
                          <>
                            <span>I&apos;ve sent the payment</span>
                            <ArrowRight className="h-4 w-4" />
                          </>
                        )}
                      </button>
                    )
                  ) : null}
                </div>
              </div>
            )
          ) : (
            <div className="overflow-x-clip">
              <div className="px-6 pt-6 sm:px-7 sm:pt-7">
                <div className="coral-groove-full coral-groove-sliding" role="tablist" aria-label="Deposit method">
                  <span
                    aria-hidden="true"
                    className="coral-groove-thumb"
                    style={{
                      width: 'calc(50% - 4px)',
                      transform: depositRailMode === 'crypto' ? 'translateX(100%)' : 'translateX(0%)',
                    }}
                  />
                  <button
                    type="button"
                    role="tab"
                    aria-selected={depositRailMode === 'fiat'}
                    data-active={depositRailMode === 'fiat'}
                    onClick={() => setDepositRailMode('fiat')}
                    className="coral-groove-item"
                    style={{ minHeight: 38, fontSize: '0.8125rem' }}
                  >
                    Bank &amp; Mobile Money
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={depositRailMode === 'crypto'}
                    data-active={depositRailMode === 'crypto'}
                    onClick={() => setDepositRailMode('crypto')}
                    className="coral-groove-item"
                    style={{ minHeight: 38, fontSize: '0.8125rem' }}
                  >
                    Crypto (Any Chain)
                  </button>
                </div>
              </div>

              {depositRailMode === 'crypto' ? (
                <div key="deposit-crypto" className="nogah-tab-panel-right p-6 pt-5 sm:p-7 sm:pt-5">
                  <MultichainDepositView
                    userStellarAddress={address}
                    onSettled={() => {
                      void refreshAccount();
                    }}
                    onGoToDashboard={goToDashboardAfterDeposit}
                  />
                </div>
              ) : (
              <form key="deposit-fiat" onSubmit={(e) => void handleCreateDeposit(e)} className="nogah-tab-panel-left">
                <div className="p-6 pt-5 sm:p-7 sm:pt-5 space-y-5">

              {address && accountLoaded && network === 'mainnet' && depAsset === 'USDC' && !balances.hasUsdcTrustline ? (
                activatingWallet ? (
                  <div
                    className="flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium"
                    style={{
                      background: 'var(--color-paper)',
                      borderColor: 'var(--color-rule)',
                      color: 'var(--color-ink-2)',
                    }}
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    <span>Activating your Stellar USDC wallet (sponsored, zero XLM needed)…</span>
                  </div>
                ) : sponsorEnabled ? (
                  walletMode === 'privy' ? null : (
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
                      style={{
                        background: 'var(--color-paper)',
                        borderColor: 'var(--color-rule)',
                        color: 'var(--color-ink-2)',
                      }}
                    >
                      <span>Activate Circle USDC on your Stellar wallet for free (reserve sponsored by Nogah).</span>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleEnableUsdc()}
                        className="coral-btn-ink shrink-0"
                        style={{ minHeight: 28, padding: '0 12px', fontSize: '0.75rem' }}
                      >
                        Activate USDC (free)
                      </button>
                    </div>
                  )
                ) : (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
                    style={{
                      background: 'var(--color-paper)',
                      borderColor: 'var(--color-rule)',
                      color: 'var(--color-ink-2)',
                    }}
                  >
                    <span>
                      {funded
                        ? 'Enable Circle USDC on your Stellar account first, or deposit directly as XLM.'
                        : 'New Stellar wallet: deposit as XLM first to activate your account (1 XLM reserve), then enable USDC anytime.'}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {funded ? (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleEnableUsdc()}
                          className="coral-btn-ink"
                          style={{ minHeight: 28, padding: '0 12px', fontSize: '0.75rem' }}
                        >
                          Enable USDC
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setDepAsset('XLM')}
                        className="coral-btn-card"
                        style={{ minHeight: 28, padding: '0 12px', fontSize: '0.75rem' }}
                      >
                        Use XLM
                      </button>
                    </div>
                  </div>
                )
              ) : null}

              {trustMsg || friendbotMsg ? (
                <div
                  className="rounded-xl border px-3.5 py-2.5 text-xs font-medium"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-rule-2)',
                    color: 'var(--color-ink)',
                  }}
                >
                  {trustMsg || friendbotMsg}
                </div>
              ) : null}

              {/* Full-Width Stacked Country & Payment Rail (Custom TekPay-Grade Dropdown) */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="dep-country"
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    Country &amp; payment rail
                  </label>
                  <span className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
                    4 live African markets
                  </span>
                </div>
                <div className="mt-1.5">
                  <CustomSelect
                    id="dep-country"
                    ariaLabel="Country and payment rail"
                    value={depCountry}
                    minHeight={56}
                    searchable
                    onChange={(nextCode) => {
                      setDepCountry(nextCode);
                      setDepMobileNumber('');
                      setDepResult(null);
                      setDepError(null);
                      const match = countries.find((c) => c.code === nextCode);
                      if (match) setDepAmount(String(match.defaultFiat));
                    }}
                    options={(countries.length > 0 ? countries : [activeCountryObj]).map((c) => ({
                      value: c.code,
                      badge: c.code,
                      label: c.name,
                      sublabel: c.channelLabel || 'Local rail',
                      rightTag: c.currency,
                      searchText: `${c.code} ${c.currency} ${c.channelLabel || ''}`,
                    }))}
                  />
                </div>
              </div>

              {/* Full-Width Stacked You Pay Input */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="dep-amount"
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    You pay
                  </label>
                  <span
                    className="fig text-[11px]"
                    style={{ color: depBelowMin ? 'var(--color-error)' : 'var(--color-muted)' }}
                  >
                    Min {activeCountryObj.symbol}
                    {effectiveDepMinFiat.toLocaleString()} (${effectiveDepMinUsd})
                  </span>
                </div>
                <div
                  className="nogah-amount-well mt-1.5"
                  style={{
                    minHeight: 54,
                    borderColor: depBelowMin ? 'var(--color-error)' : undefined,
                  }}
                >
                  <span
                    className="shrink-0 text-base font-medium select-none"
                    style={{ color: 'var(--color-muted)' }}
                  >
                    {activeCountryObj.symbol}
                  </span>
                  <input
                    id="dep-amount"
                    type="number"
                    min={effectiveDepMinFiat}
                    step="any"
                    value={depAmount}
                    onChange={(e) => {
                      setDepAmount(e.target.value);
                      setDepResult(null);
                      setDepError(null);
                    }}
                    className="fig w-full min-w-0 bg-transparent text-2xl font-semibold focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    style={{ color: 'var(--color-ink)' }}
                  />
                  <span
                    className="shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
                    style={{
                      background: 'var(--color-paper)',
                      borderColor: 'var(--color-rule)',
                      color: 'var(--color-ink-2)',
                    }}
                  >
                    {depQuote?.currency || activeCountryObj.currency}
                  </span>
                </div>

                {depBelowMin ? (
                  <p className="fig mt-1.5 text-xs font-medium" style={{ color: 'var(--color-error)' }}>
                    Minimum deposit is {activeCountryObj.symbol}
                    {effectiveDepMinFiat.toLocaleString()} (${effectiveDepMinUsd}).
                  </p>
                ) : null}

                {/* Quick amount pills */}
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {depQuickAmounts.map((preset) => {
                    const active = Number(depAmount) === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setDepAmount(String(preset));
                          setDepResult(null);
                          setDepError(null);
                        }}
                        className="fig rounded-full border px-3.5 py-1 text-xs font-medium transition-colors cursor-pointer"
                        style={{
                          background: active ? 'var(--color-paper-2)' : 'var(--color-cotton)',
                          borderColor: active ? 'var(--color-ink-2)' : 'var(--color-rule)',
                          color: active ? 'var(--color-ink)' : 'var(--color-muted)',
                        }}
                      >
                        {activeCountryObj.symbol}
                        {preset.toLocaleString()}
                      </button>
                    );
                  })}
                </div>
              </div>

              {depCountry !== 'NG' ? (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="dep-momo-net"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      Mobile Money network
                    </label>
                    <div className="mt-1.5">
                      <CustomSelect
                        id="dep-momo-net"
                        ariaLabel="Mobile Money network"
                        value={depMobileNetwork}
                        placeholder="Loading networks…"
                        onChange={(nextNet) => {
                          setDepMobileNetwork(nextNet);
                          setDepResult(null);
                        }}
                        options={momoProviders.map((p) => ({
                          value: p.code,
                          label: p.name,
                        }))}
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="dep-momo-phone"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      Mobile Money phone
                    </label>
                    <input
                      id="dep-momo-phone"
                      type="tel"
                      value={depMobileNumber}
                      onChange={(e) => {
                        setDepMobileNumber(e.target.value);
                        setDepResult(null);
                        setDepError(null);
                      }}
                      placeholder={
                        activeCountryObj.phonePlaceholder ||
                        `${activeCountryObj.dialCode || '+233'}241234567`
                      }
                      className="coral-input fig mt-1.5"
                      style={depMomoPhoneError ? { borderColor: 'var(--color-error)' } : undefined}
                    />
                    {depMomoPhoneError ? (
                      <p className="mt-1 text-[11px] font-medium" style={{ color: 'var(--color-error)' }}>
                        {depMomoPhoneError}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div
                className="rounded-xl border px-4 py-3.5 space-y-2.5"
                style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                      You receive
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
                      Stellar Mainnet · {depAsset === 'USDC' ? 'Circle USDC' : 'Native XLM'}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="fig text-2xl font-semibold tracking-tight" style={{ color: 'var(--color-ink)' }}>
                      {depQuote && !depInvalidAmount
                        ? depQuote.destinationAmount.toFixed(2)
                        : '—'}
                    </div>
                    <div className="coral-groove" role="group" aria-label="Receive asset">
                      {(
                        [
                          { id: 'USDC' as const, label: 'USDC' },
                          { id: 'XLM' as const, label: 'XLM' },
                        ]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-active={depAsset === opt.id}
                          onClick={() => {
                            setDepAsset(opt.id);
                            setDepResult(null);
                            setDepError(null);
                          }}
                          className="coral-groove-item"
                          style={{ minHeight: 26, padding: '0 10px', fontSize: '0.7rem' }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {depQuote ? (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs"
                    style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}
                  >
                    <span className="fig">
                      Rate:{' '}
                      <strong style={{ color: 'var(--color-ink)' }}>
                        1 USD = {depQuote.rate.toLocaleString()} {depQuote.currency}
                      </strong>
                    </span>
                    <span>{depQuote.live ? 'Est. arrival 45–60 seconds' : 'Reference rate'}</span>
                  </div>
                ) : null}
              </div>

              {depError ? (
                <div
                  className="rounded-xl border px-3.5 py-2.5 text-xs"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-paid)',
                    color: 'var(--color-paid)',
                  }}
                >
                  {depError}
                </div>
              ) : null}
            </div>

            <div
              className="flex flex-col gap-3 rounded-b-2xl border-t px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
              style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
            >
              <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-ink-2)' }} />
                <span>Rate locks when payment details are generated</span>
              </span>

              <button
                type="submit"
                disabled={depBusy || (Boolean(address) && (depInvalidAmount || depInvalidMomo))}
                className="coral-btn-ink shrink-0"
              >
                {depBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Preparing deposit…
                  </>
                ) : address ? (
                  <>
                    <span>
                      {depCountry !== 'NG'
                        ? `Pay with ${activeCountryObj.name} Mobile Money`
                        : 'Get transfer account'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  'Sign in to deposit'
                )}
              </button>
            </div>
              </form>
              )}
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 2: SEND & PAY */}
      {tab === 'send' ? (
        <section className="coral-stock mt-4 overflow-hidden">
          <form onSubmit={(e) => void handleSendSubmit(e)}>
            <div className="p-6 sm:p-7 space-y-5">
              {/* Recipient + Confirmation of Payee */}
              <div>
                <label
                  htmlFor="send-to"
                  className="block text-xs font-medium"
                  style={{ color: 'var(--color-ink-2)' }}
                >
                  Send to (person or shop)
                </label>
                <input
                  id="send-to"
                  type="text"
                  value={recipientInput}
                  onChange={(e) => {
                    setRecipientInput(e.target.value);
                    setSendFeedback(null);
                  }}
                  placeholder="@username, email, or Stellar address (G…)"
                  className="coral-input fig mt-1.5 text-sm"
                />
                {payeeSearching ? (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Looking up recipient…</span>
                  </p>
                ) : resolvedPayee ? (
                  <div
                    className="mt-2 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs"
                    style={{
                      background: resolvedPayee.verified ? '#ecfdf5' : '#fef2f2',
                      borderColor: resolvedPayee.verified ? '#a7f3d0' : '#fecaca',
                      color: resolvedPayee.verified ? '#065f46' : '#dc2626',
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {resolvedPayee.verified ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                      )}
                      <span className="truncate">
                        <strong>{resolvedPayee.displayName}</strong>{' '}
                        <span className="fig opacity-80">
                          {resolvedPayee.email
                            ? `${resolvedPayee.email} · ${shortKey(resolvedPayee.accountId, 5, 4)}`
                            : shortKey(resolvedPayee.accountId, 6, 4)}
                        </span>
                      </span>
                    </span>
                    <span
                      className={`shrink-0 ${resolvedPayee.verified ? 'coral-stamp' : 'coral-stamp-error'}`}
                      style={resolvedPayee.verified ? { background: '#ffffff' } : undefined}
                    >
                      {resolvedPayee.kind === 'wallet'
                        ? 'Stellar wallet'
                        : resolvedPayee.kind === 'person'
                          ? 'Verified person'
                          : resolvedPayee.verified
                            ? 'Verified shop'
                            : 'Unverified'}
                    </span>
                  </div>
                ) : payeeNotFound ? (
                  <p className="mt-1.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    No Nogah account found for &ldquo;{recipientInput.trim()}&rdquo;. Try their Nogah email, @tag, or paste any Stellar G… wallet address.
                  </p>
                ) : null}
              </div>

              {/* Prominent Amount Well + Quick Presets */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="send-amt"
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    Amount to send
                  </label>
                  {address ? (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="fig" style={{ color: 'var(--color-muted)' }}>
                        Available: {sendAsset === 'USDC' ? `$${balances.usdc} USDC` : `${spendableXlm} XLM`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSendAmount(
                            sendAsset === 'USDC' ? String(usdcBalanceNum) : String(spendableXlm)
                          )
                        }
                        className="rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors hover:bg-[#e7ebf0] cursor-pointer"
                        style={{
                          background: 'var(--color-paper-2)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink)',
                        }}
                      >
                        Max
                      </button>
                    </div>
                  ) : null}
                </div>
                <div
                  className="nogah-amount-well mt-2"
                  style={
                    address &&
                    !usePathAutoFx &&
                    Number(sendAmount) >
                      (sendAsset === 'USDC' ? usdcBalanceNum : spendableXlm) + 1e-6
                      ? { borderColor: '#fca5a5', background: '#fffafa' }
                      : undefined
                  }
                >
                  <input
                    id="send-amt"
                    type="number"
                    step="any"
                    min="0.01"
                    value={sendAmount}
                    onChange={(e) => {
                      setSendAmount(e.target.value);
                      setSendFeedback(null);
                    }}
                    className="fig w-full min-w-0 bg-transparent text-2xl font-bold focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    style={{ color: 'var(--color-ink)' }}
                  />
                  <div
                    className="coral-groove coral-groove-sliding shrink-0"
                    role="group"
                    aria-label="Send asset"
                  >
                    <span
                      aria-hidden="true"
                      className="coral-groove-thumb"
                      style={{
                        width: 'calc(50% - 4px)',
                        transform: sendAsset === 'XLM' ? 'translateX(100%)' : 'translateX(0%)',
                      }}
                    />
                    {(
                      [
                        { id: 'USDC' as const, label: 'USDC' },
                        { id: 'XLM' as const, label: 'XLM' },
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-active={sendAsset === opt.id}
                        onClick={() => {
                          setSendAsset(opt.id);
                          setSendFeedback(null);
                        }}
                        className="coral-groove-item"
                        style={{ minHeight: 30, minWidth: 56, padding: '0 12px', fontSize: '0.75rem' }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                {address &&
                !usePathAutoFx &&
                Number(sendAmount) >
                  (sendAsset === 'USDC' ? usdcBalanceNum : spendableXlm) + 1e-6 ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="fig font-medium" style={{ color: '#b91c1c' }}>
                      Insufficient {sendAsset} balance (available:{' '}
                      {sendAsset === 'USDC' ? `$${balances.usdc}` : `${spendableXlm} XLM`}).
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab('deposit')}
                      className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      <span>Deposit funds</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                ) : null}
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {(sendAsset === 'USDC' ? ['1', '5', '10', '25'] : ['5', '10', '25', '50']).map((val) => {
                    const active = sendAmount === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setSendAmount(val);
                          setSendFeedback(null);
                        }}
                        className="fig rounded-full border px-3.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                        style={
                          active
                            ? {
                                background: 'var(--color-cta)',
                                borderColor: 'var(--color-cta-edge)',
                                color: 'var(--color-cta-ink)',
                              }
                            : {
                                background: 'var(--color-cotton)',
                                borderColor: 'var(--color-rule)',
                                color: 'var(--color-ink-2)',
                              }
                        }
                      >
                        {val} {sendAsset}
                      </button>
                    );
                  })}
                </div>
              </div>

              {sendAsset === 'USDC' && spendableXlm > 0 ? (
                <div
                  className="rounded-xl border px-3.5 py-2.5"
                  style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                >
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={usePathAutoFx}
                      onChange={(e) => setUsePathAutoFx(e.target.checked)}
                      className="h-4 w-4"
                      style={{ accentColor: 'var(--color-accent)' }}
                    />
                    <span style={{ color: 'var(--color-ink)' }}>
                      <strong>Auto-convert from XLM</strong> so recipient gets exact {sendAmount} USDC via Horizon DEX
                    </span>
                  </label>
                  {usePathAutoFx && pathQuote ? (
                    <p className="fig mt-1.5 pl-6 text-xs" style={{ color: 'var(--color-accent-deep)' }}>
                      {pathQuote.available && pathQuote.sourceXlm
                        ? `Live DEX quote: ~${pathQuote.sourceXlm} XLM (max ${pathQuote.maxSourceXlmWithSlippage} XLM)`
                        : pathQuote.note || 'Checking Horizon DEX…'}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div>
                <button
                  type="button"
                  onClick={() => setShowSendNote((v) => !v)}
                  className="text-xs font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {showSendNote || sendMemo
                    ? 'Hide note / reference'
                    : '+ Add a note or reference (optional)'}
                </button>
                {showSendNote || sendMemo ? (
                  <input
                    id="send-memo"
                    type="text"
                    maxLength={28}
                    value={sendMemo}
                    onChange={(e) => setSendMemo(e.target.value)}
                    placeholder="What is this payment for?"
                    className="coral-input mt-2"
                  />
                ) : null}
              </div>

              {sendFeedback ? (
                <div
                  className="rounded-xl border px-3.5 py-2.5 text-xs"
                  style={{
                    background: sendFeedback.ok ? '#ecfdf5' : '#fef2f2',
                    borderColor: sendFeedback.ok ? '#a7f3d0' : '#fecaca',
                    color: sendFeedback.ok ? '#065f46' : '#dc2626',
                  }}
                >
                  {sendFeedback.ok && sendFeedback.txHash ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <span className="coral-stamp text-xs" style={{ background: '#ffffff' }}>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          Settled
                        </span>
                        <span className="font-medium">Confirmed on Stellar ledger.</span>
                      </span>
                      <a
                        href={sendFeedback.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="fig inline-flex items-center gap-1 font-medium underline"
                        style={{ color: '#047857', textDecorationColor: '#a7f3d0' }}
                      >
                        {shortKey(sendFeedback.txHash, 10, 8)}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  ) : (
                    sendFeedback.error
                  )}
                </div>
              ) : null}
            </div>

            <div
              className="flex flex-col gap-3 border-t px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
            >
              <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-accent)' }} />
                <span>Instant ~5s settlement on Stellar</span>
              </span>

              <button
                type="submit"
                disabled={
                  sendBusy ||
                  (Boolean(address) &&
                    (!resolvedPayee ||
                      !Number.isFinite(Number(sendAmount)) ||
                      Number(sendAmount) <= 0 ||
                      (!usePathAutoFx &&
                        Number(sendAmount) >
                          (sendAsset === 'USDC' ? usdcBalanceNum : spendableXlm) + 1e-6))) ||
                  (usePathAutoFx && sendAsset === 'USDC' && !pathQuote?.available)
                }
                className="coral-btn-ink shrink-0"
              >
                {sendBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Sending…
                  </>
                ) : address ? (
                  <>
                    <span>Send {sendAmount || '0'} {sendAsset}</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  'Sign in to send'
                )}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {/* TAB 3: WITHDRAW (1-CLICK STELLAR USDC OR XLM -> NIGERIAN BANK NGN) */}
      {tab === 'withdraw' ? (
        <section className="coral-stock mt-4">
          {wdReceipt ? (
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl" style={{ color: 'var(--color-print)' }}>
                    {wdMonitor.state === 'completed'
                      ? `₦${Math.round(wdReceipt.destinationNgn).toLocaleString()} delivered`
                      : wdMonitor.state === 'failed'
                        ? 'Bank payout interrupted'
                        : `₦${Math.round(wdReceipt.destinationNgn).toLocaleString()} on the way`}
                  </h2>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    {wdMonitor.state === 'completed'
                      ? `Settled directly to ${wdReceipt.accountName} (${wdReceipt.bankName} · ${wdReceipt.accountNumber}).`
                      : `Sent ${wdReceipt.sentAmount} ${wdReceipt.originAsset} on Stellar Mainnet. Tracking live settlement to ${wdReceipt.bankName}.`}
                  </p>
                </div>
                {wdMonitor.state === 'completed' ? (
                  <span className="coral-stamp">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Paid
                  </span>
                ) : wdMonitor.state === 'failed' ? (
                  <span className="coral-stamp-error">Failed</span>
                ) : (
                  <span className="coral-outline-tag">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--color-accent)' }} />
                    Settling
                  </span>
                )}
              </div>

              <dl className="divide-y border-y text-xs" style={{ borderColor: 'var(--color-rule)' }}>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>Recipient</dt>
                  <dd className="font-medium text-right" style={{ color: 'var(--color-print)' }}>
                    {wdReceipt.accountName}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>Bank account</dt>
                  <dd className="fig text-right" style={{ color: 'var(--color-print)' }}>
                    {wdReceipt.bankName} · {wdReceipt.accountNumber}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>Stellar transaction</dt>
                  <dd>
                    <a
                      href={wdReceipt.stellarExplorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="fig inline-flex items-center gap-1 underline underline-offset-4"
                      style={{
                        color: 'var(--color-print)',
                        textDecorationColor: 'var(--color-accent)',
                      }}
                    >
                      {wdReceipt.sentAmount} {wdReceipt.originAsset} ·{' '}
                      {shortKey(wdReceipt.stellarTxHash, 8, 6)}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </dd>
                </div>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>Stellar transfer</dt>
                  <dd
                    className="inline-flex items-center gap-1.5 font-semibold"
                    style={{
                      color: isStatusDone(wdMonitor.intentStatus)
                        ? '#047857'
                        : isStatusFailed(wdMonitor.intentStatus)
                          ? 'var(--color-error)'
                          : 'var(--color-print)',
                    }}
                  >
                    {isStatusDone(wdMonitor.intentStatus) ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : null}
                    {formatWithdrawTransferStatus(wdMonitor.intentStatus)}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt style={{ color: 'var(--color-muted)' }}>Bank payout</dt>
                  <dd
                    className="inline-flex items-center gap-1.5 font-semibold"
                    style={{
                      color: isStatusDone(wdMonitor.switchStatus)
                        ? '#047857'
                        : isStatusFailed(wdMonitor.switchStatus)
                          ? 'var(--color-error)'
                          : 'var(--color-print)',
                    }}
                  >
                    {isStatusDone(wdMonitor.switchStatus) ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : null}
                    {formatBankPayoutStatus(wdMonitor.switchStatus)}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-3">
                {wdMonitor.state === 'completed' ? (
                  <button
                    type="button"
                    onClick={() => {
                      stopWdPolling();
                      setWdReceipt(null);
                      setWdError(null);
                      setWdMonitor({ state: 'idle', intentStatus: null, switchStatus: null });
                      void refreshAccount();
                      setTab('overview');
                      router.replace('/app');
                    }}
                    className="coral-btn-ink flex-1"
                  >
                    <span>Go to dashboard</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : wdMonitor.state !== 'failed' ? (
                  <button
                    type="button"
                    onClick={() => startWithdrawMonitor(wdReceipt)}
                    className="coral-btn-ink flex-1"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${wdMonitor.state === 'monitoring' ? 'animate-spin' : ''}`}
                    />
                    {wdMonitor.state === 'monitoring' ? 'Checking status…' : 'Check status now'}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    stopWdPolling();
                    setWdReceipt(null);
                    setWdError(null);
                    setWdMonitor({ state: 'idle', intentStatus: null, switchStatus: null });
                    void refreshAccount();
                  }}
                  className="coral-btn-card"
                >
                  New withdrawal
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleWithdrawSubmit(e)}>
              <div className="p-6 sm:p-7 space-y-5">
                {!canSignMainnet ? (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs"
                    style={{
                      background: 'var(--color-paper)',
                      borderColor: 'var(--color-rule)',
                      color: 'var(--color-ink-2)',
                    }}
                  >
                    <span>
                      Sign in to withdraw directly to any verified Nigerian bank account.
                    </span>
                    <button
                      type="button"
                      onClick={() => setConnectModalOpen(true)}
                      className="coral-btn-card shrink-0"
                      style={{ minHeight: 28, padding: '0 10px', fontSize: '0.75rem' }}
                    >
                      Sign in
                    </button>
                  </div>
                ) : null}

                {/* Prominent Amount Well */}
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="wd-amount"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      You withdraw
                    </label>
                    {address ? (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="fig" style={{ color: 'var(--color-muted)' }}>
                          Available: {wdAsset === 'USDC' ? `$${balances.usdc} USDC` : `${spendableXlm} XLM`}
                        </span>
                        {activeWdBalance > 0 ? (
                          <button
                            type="button"
                            onClick={() => setWdAmount(String(activeWdBalance))}
                            className="rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors hover:bg-[#e7ebf0] cursor-pointer"
                            style={{
                              background: 'var(--color-paper-2)',
                              borderColor: 'var(--color-rule)',
                              color: 'var(--color-ink)',
                            }}
                          >
                            Max
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div
                    className="nogah-amount-well mt-2"
                    style={
                      wdExceedsBalance
                        ? { borderColor: '#fca5a5', background: '#fffafa' }
                        : undefined
                    }
                  >
                    <input
                      id="wd-amount"
                      type="number"
                      step="any"
                      min="0.01"
                      value={wdAmount}
                      onChange={(e) => {
                        setWdAmount(e.target.value);
                        setWdError(null);
                      }}
                      className="fig w-full min-w-0 bg-transparent text-2xl font-bold focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      style={{ color: 'var(--color-ink)' }}
                    />
                    <div
                      className="coral-groove coral-groove-sliding shrink-0"
                      role="group"
                      aria-label="Withdraw asset"
                    >
                      <span
                        aria-hidden="true"
                        className="coral-groove-thumb"
                        style={{
                          width: 'calc(50% - 4px)',
                          transform: wdAsset === 'XLM' ? 'translateX(100%)' : 'translateX(0%)',
                        }}
                      />
                      {(
                        [
                          { id: 'USDC' as const, label: 'USDC' },
                          { id: 'XLM' as const, label: 'XLM' },
                        ]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-active={wdAsset === opt.id}
                          onClick={() => {
                            setWdAsset(opt.id);
                            setWdError(null);
                            setWdAmount(opt.id === 'USDC' ? '10' : '50');
                          }}
                          className="coral-groove-item"
                          style={{ minHeight: 30, minWidth: 56, padding: '0 12px', fontSize: '0.75rem' }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {wdExceedsBalance ? (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="fig font-medium" style={{ color: '#b91c1c' }}>
                        Insufficient {wdAsset} balance ({activeWdBalance} {wdAsset} spendable).
                      </span>
                      <button
                        type="button"
                        onClick={() => setTab('deposit')}
                        className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
                        style={{ color: 'var(--color-ink)' }}
                      >
                        <span>Deposit funds</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  ) : wdBelowMinUsd ? (
                    <p className="mt-2 text-xs" style={{ color: '#b91c1c' }}>
                      Minimum Nigerian bank payout is roughly $1.05 equivalent after routing fees.
                    </p>
                  ) : null}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {(wdAsset === 'USDC' ? ['5', '10', '25', '50'] : ['50', '100', '250', '500']).map((val) => {
                      const active = wdAmount === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            setWdAmount(val);
                            setWdError(null);
                          }}
                          className="fig rounded-full border px-3.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                          style={
                            active
                              ? {
                                  background: 'var(--color-cta)',
                                  borderColor: 'var(--color-cta-edge)',
                                  color: 'var(--color-cta-ink)',
                                }
                              : {
                                  background: 'var(--color-cotton)',
                                  borderColor: 'var(--color-rule)',
                                  color: 'var(--color-ink-2)',
                                }
                          }
                        >
                          {wdAsset === 'USDC' ? `$${val}` : `${val} XLM`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Searchable Bank Combobox + 10-digit NUBAN */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div ref={bankBoxRef} className="relative">
                    <label
                      htmlFor="wd-bank-search"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      Bank
                    </label>
                    <div
                      className="mt-1.5 flex items-center gap-2 rounded-xl border px-3.5"
                      style={{
                        background: 'var(--color-cotton)',
                        borderColor: 'var(--color-rule-2)',
                        minHeight: 44,
                      }}
                    >
                      <input
                        id="wd-bank-search"
                        type="text"
                        role="combobox"
                        aria-expanded={bankOpen}
                        aria-autocomplete="list"
                        value={bankQuery}
                        onFocus={() => setBankOpen(true)}
                        onChange={(e) => {
                          setBankQuery(e.target.value);
                          setBankPage(1);
                          setBankOpen(true);
                          if (selectedBank && e.target.value !== selectedBank.name) {
                            setSelectedBank(null);
                            setAcctHolder(null);
                            lastLookupRef.current = '';
                          }
                        }}
                        placeholder="Search Opay, GTBank, Kuda…"
                        className="w-full min-w-0 bg-transparent text-sm focus:outline-none"
                        style={{ color: 'var(--color-ink)' }}
                      />
                      {bankQuery ? (
                        <button
                          type="button"
                          aria-label="Clear bank"
                          onClick={() => {
                            setBankQuery('');
                            setBankPage(1);
                            setSelectedBank(null);
                            setAcctHolder(null);
                            lastLookupRef.current = '';
                            setBankOpen(true);
                          }}
                          style={{ color: 'var(--color-muted)' }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        aria-label="Toggle bank list"
                        onClick={() => setBankOpen((v) => !v)}
                        style={{ color: 'var(--color-muted)' }}
                      >
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${bankOpen ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </div>

                    {bankOpen ? (
                      <div
                        className="absolute left-0 right-0 top-full z-[320] mt-1.5 overflow-hidden rounded-2xl border"
                        style={{
                          background: 'var(--color-cotton)',
                          borderColor: 'var(--color-rule)',
                          boxShadow: '0 14px 36px rgba(15, 23, 42, 0.12)',
                        }}
                      >
                        <div className="p-1.5 space-y-0.5">
                          {filteredBanks.length === 0 ? (
                            <p className="px-3 py-4 text-center text-xs" style={{ color: 'var(--color-muted)' }}>
                              No matching bank
                            </p>
                          ) : (
                            filteredBanks
                              .slice((bankPage - 1) * BANK_PAGE_SIZE, bankPage * BANK_PAGE_SIZE)
                              .map((b) => {
                                const active = selectedBank?.code === b.code;
                                return (
                                  <button
                                    key={b.code}
                                    type="button"
                                    onClick={() => {
                                      setSelectedBank(b);
                                      setBankQuery(b.name);
                                      setBankOpen(false);
                                      setAcctHolder(null);
                                      lastLookupRef.current = '';
                                    }}
                                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] transition-colors hover:bg-[#f2f4f7] cursor-pointer"
                                    style={{
                                      background: active ? 'var(--color-paper-2)' : undefined,
                                      color: 'var(--color-ink)',
                                      fontWeight: active ? 600 : 500,
                                    }}
                                  >
                                    <span className="truncate">{b.name}</span>
                                    {active ? (
                                      <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-ink)' }} />
                                    ) : null}
                                  </button>
                                );
                              })
                          )}
                        </div>
                        <PaginationBar
                          page={bankPage}
                          pageSize={BANK_PAGE_SIZE}
                          totalItems={filteredBanks.length}
                          onPageChange={setBankPage}
                          compact
                          label="banks"
                        />
                      </div>
                    ) : null}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="wd-acct"
                        className="block text-xs font-medium"
                        style={{ color: 'var(--color-ink-2)' }}
                      >
                        10-digit NUBAN account
                      </label>
                      {acctLookupBusy ? (
                        <span
                          className="inline-flex items-center gap-1 text-[11px] font-medium"
                          style={{ color: 'var(--color-accent)' }}
                        >
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Verifying…
                        </span>
                      ) : null}
                    </div>
                    <input
                      id="wd-acct"
                      type="text"
                      maxLength={10}
                      value={acctNumber}
                      onChange={(e) => {
                        const next = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setAcctNumber(next);
                        if (next.length < 10) {
                          setAcctHolder(null);
                          setAcctLookupErr(null);
                          lastLookupRef.current = '';
                        }
                      }}
                      placeholder="0123456789"
                      className="coral-input fig mt-1.5"
                    />
                  </div>
                </div>

                {acctHolder && selectedBank ? (
                  <div
                    className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs"
                    style={{
                      background: '#ecfdf5',
                      borderColor: '#a7f3d0',
                      color: '#065f46',
                    }}
                  >
                    <div>
                      <div className="text-sm font-semibold" style={{ color: '#065f46' }}>
                        {acctHolder}
                      </div>
                      <div className="fig text-[11px]" style={{ color: '#047857' }}>
                        {selectedBank.name} · {acctNumber}
                      </div>
                    </div>
                    <span className="coral-stamp shrink-0" style={{ background: '#ffffff' }}>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      {acctLiveVerified ? 'NUBAN verified' : 'Sandbox'}
                    </span>
                  </div>
                ) : null}

                {acctLookupErr ? (
                  <div className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--color-paid)' }}>
                    <span>{acctLookupErr}</span>
                    {selectedBank && acctNumber.length === 10 ? (
                      <button
                        type="button"
                        onClick={() => void handleBankLookup()}
                        className="shrink-0 font-medium underline underline-offset-2"
                      >
                        Retry
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {wdQuote ? (
                  <div
                    className="rounded-xl border px-4 py-3 space-y-2"
                    style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <div>
                        <div className="text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                          Recipient receives in bank
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
                          Nigerian Naira (NGN) · Direct bank credit
                        </div>
                      </div>
                      <div className="fig text-2xl font-bold" style={{ color: 'var(--color-ink)' }}>
                        ₦{wdQuote.destinationAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11.5px]"
                      style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}
                    >
                      <span className="fig">
                        Rate: <strong style={{ color: 'var(--color-ink)' }}>1 USD = ₦{wdQuote.rate.toLocaleString()}</strong>
                      </span>
                      <span>{wdQuote.live ? 'Est. arrival 30 to 90 seconds' : 'Reference rate'}</span>
                    </div>
                  </div>
                ) : null}

                {wdError ? (
                  <div
                    className="rounded-xl border px-3.5 py-2.5 text-xs"
                    style={{
                      background: 'var(--color-paper)',
                      borderColor: 'var(--color-paid)',
                      color: 'var(--color-paid)',
                    }}
                  >
                    {wdError}
                  </div>
                ) : null}
              </div>

              <div
                className="flex flex-col gap-3 rounded-b-2xl border-t px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:px-6"
                style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
              >
                <button
                  type="submit"
                  disabled={
                    wdBusy ||
                    !selectedBank ||
                    !acctHolder ||
                    wdAmountNum <= 0 ||
                    wdExceedsBalance ||
                    wdBelowMinUsd ||
                    network !== 'mainnet' ||
                    !canSignMainnet
                  }
                  className="coral-btn-ink shrink-0"
                >
                  {wdBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {wdStep || 'Sending payout…'}
                    </>
                  ) : acctHolder && selectedBank ? (
                    <>
                      <span>
                        Withdraw ₦{wdQuote ? wdQuote.destinationAmount.toLocaleString() : '—'}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  ) : (
                    'Select bank & NUBAN'
                  )}
                </button>
              </div>
            </form>
          )}
        </section>
      ) : null}

      {/* TAB 4: SETTINGS — Account, Tag Management, Wallet Recovery & Preferences */}
      {tab === 'settings' ? (
        <div className="mt-4 space-y-5">
          {/* Card 1: Profile Summary + Receiving Details */}
          <section className="coral-stock overflow-hidden">
            {!address ? (
              <div className="flex flex-wrap items-center justify-between gap-4 p-6">
                <div>
                  <h2 className="font-display text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                    Sign in to manage settings
                  </h2>
                  <p className="mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
                    Access your Nogah tag, Stellar address, recovery key, and display preferences.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true)}
                  className="coral-btn-ink shrink-0"
                >
                  Sign in
                </button>
              </div>
            ) : (
              <>
                {/* Profile Identity Header Band */}
                <div
                  className="flex flex-wrap items-center justify-between gap-4 border-b px-6 py-5"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-display text-sm font-semibold uppercase"
                      style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
                      aria-hidden="true"
                    >
                      {(userHandle || email || address).replace(/^@/, '').slice(0, 2)}
                    </span>
                    <div className="min-w-0">
                      <h2
                        className="truncate font-display text-base font-semibold leading-snug"
                        style={{ color: 'var(--color-ink)' }}
                      >
                        {userHandle ? `@${userHandle}` : email || shortKey(address, 6, 4)}
                      </h2>
                      <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--color-muted)' }}>
                        {email ? email : 'Connected via Stellar wallet extension'}
                      </p>
                    </div>
                  </div>

                  {funded && balances.hasUsdcTrustline ? (
                    <span className="coral-stamp shrink-0">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      Wallet active
                    </span>
                  ) : activatingWallet ? (
                    <span className="coral-outline-tag shrink-0">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Activating…
                    </span>
                  ) : (
                    <span className="coral-outline-tag shrink-0">Stellar Mainnet</span>
                  )}
                </div>

                {/* Uniform Receiving Details Rows */}
                <dl className="divide-y text-sm" style={{ borderColor: 'var(--color-rule)' }}>
                  {/* Nogah Tag Row + Progressive Disclosure Edit Panel */}
                  <div className="px-6 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <dt className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                          Nogah tag
                        </dt>
                        <dd className="fig mt-0.5 text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                          {userHandle ? `@${userHandle}` : 'Not claimed yet'}
                        </dd>
                      </div>
                      <div className="flex items-center gap-2">
                        {userHandle ? (
                          <button
                            type="button"
                            onClick={() => copyValue('settings-tag', `@${userHandle}`)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer hover:bg-[#f2f4f7]"
                            style={{
                              background: 'var(--color-cotton)',
                              borderColor: 'var(--color-rule)',
                              color: 'var(--color-ink-2)',
                            }}
                          >
                            {copiedKey === 'settings-tag' ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>{copiedKey === 'settings-tag' ? 'Copied' : 'Copy'}</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTag((prev) => {
                              const next = !prev;
                              if (next && userHandle) setClaimHandle(userHandle);
                              return next;
                            });
                            setClaimStatus(null);
                            setClaimError(null);
                          }}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer hover:bg-[#f2f4f7]"
                          style={{
                            background: editingTag ? 'var(--color-paper-2)' : 'var(--color-cotton)',
                            borderColor: editingTag ? 'var(--color-ink-2)' : 'var(--color-rule)',
                            color: 'var(--color-ink)',
                          }}
                        >
                          <Pencil className="h-3 w-3" />
                          <span>{editingTag ? 'Close' : userHandle ? 'Edit' : 'Claim'}</span>
                        </button>
                      </div>
                    </div>

                    {editingTag ? (
                      <form
                        onSubmit={(e) => void handleClaimHandle(e)}
                        className="mt-4 rounded-xl border p-4 space-y-3"
                        style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                      >
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="settings-tag-input"
                              className="block text-xs font-medium"
                              style={{ color: 'var(--color-ink-2)' }}
                            >
                              Username
                            </label>
                            <div className="relative mt-1">
                              <span
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium"
                                style={{ color: 'var(--color-muted)' }}
                              >
                                @
                              </span>
                              <input
                                id="settings-tag-input"
                                type="text"
                                value={claimHandle}
                                onChange={(e) => {
                                  setClaimHandle(e.target.value.replace(/^@+/, ''));
                                  setClaimError(null);
                                }}
                                placeholder="dimka"
                                className="coral-input fig"
                                style={{ minHeight: 38, paddingLeft: 26, fontSize: '0.8125rem' }}
                                required
                              />
                            </div>
                          </div>
                          <div>
                            <label
                              htmlFor="settings-name-input"
                              className="block text-xs font-medium"
                              style={{ color: 'var(--color-ink-2)' }}
                            >
                              Display name
                            </label>
                            <input
                              id="settings-name-input"
                              type="text"
                              value={claimName}
                              onChange={(e) => setClaimName(e.target.value)}
                              placeholder="Your full name"
                              className="coral-input mt-1"
                              style={{ minHeight: 38, fontSize: '0.8125rem' }}
                            />
                          </div>
                        </div>

                        {claimError ? (
                          <p className="text-xs font-medium" style={{ color: 'var(--color-error)' }}>
                            {claimError}
                          </p>
                        ) : null}

                        <div className="flex items-center justify-end gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTag(false);
                              setClaimError(null);
                            }}
                            className="coral-btn-card"
                            style={{ minHeight: 34, padding: '0 14px', fontSize: '0.8125rem' }}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={claimBusy || !claimHandle.trim()}
                            className="coral-btn-ink"
                            style={{ minHeight: 34, padding: '0 16px', fontSize: '0.8125rem' }}
                          >
                            {claimBusy ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Saving…</span>
                              </>
                            ) : (
                              'Save tag'
                            )}
                          </button>
                        </div>
                      </form>
                    ) : null}

                    {claimStatus ? (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: '#047857' }}>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <span>{claimStatus}</span>
                      </p>
                    ) : null}
                  </div>

                  {/* Email Row */}
                  {email ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                      <div className="min-w-0">
                        <dt className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                          Email address
                        </dt>
                        <dd className="mt-0.5 truncate text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                          {email}
                        </dd>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyValue('settings-email', email)}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer hover:bg-[#f2f4f7]"
                        style={{
                          background: 'var(--color-cotton)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink-2)',
                        }}
                      >
                        {copiedKey === 'settings-email' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === 'settings-email' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  ) : null}

                  {/* Stellar Address Row */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                    <div className="min-w-0">
                      <dt className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                        Stellar wallet address
                      </dt>
                      <dd className="fig mt-0.5 text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                        {shortKey(address, 10, 8)}
                      </dd>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyValue('settings-addr', address)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer hover:bg-[#f2f4f7]"
                        style={{
                          background: 'var(--color-cotton)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink-2)',
                        }}
                      >
                        {copiedKey === 'settings-addr' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === 'settings-addr' ? 'Copied' : 'Copy'}</span>
                      </button>
                      <a
                        href={explorerAccountUrl(address, network)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors hover:bg-[#f2f4f7]"
                        style={{
                          background: 'var(--color-cotton)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink-2)',
                        }}
                      >
                        <span>Explorer</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </dl>
              </>
            )}
          </section>

          {/* Card 2: Wallet Security & Recovery */}
          {address ? (
            <section className="coral-stock overflow-hidden">
              <div
                className="flex items-center gap-3 border-b px-6 py-4"
                style={{ borderColor: 'var(--color-rule)' }}
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: 'var(--color-paper-2)', color: 'var(--color-ink)' }}
                  aria-hidden="true"
                >
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-display text-[15px] font-semibold" style={{ color: 'var(--color-ink)' }}>
                    Wallet &amp; security
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                    Self-custodial protection, gas sponsorship, and key backup.
                  </p>
                </div>
              </div>

              <div className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                {/* Zero-XLM Sponsorship Status */}
                <div className="flex items-center justify-between gap-4 px-6 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                      Zero-XLM gas sponsorship
                    </p>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      Stellar reserve and transaction fees are covered by Nogah so you only need USDC.
                    </p>
                  </div>
                  <span className={sponsorEnabled ? 'coral-stamp shrink-0' : 'coral-outline-tag shrink-0'}>
                    {sponsorEnabled ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Active
                      </>
                    ) : (
                      'Standard'
                    )}
                  </span>
                </div>

                {/* AI Spend Guardrails */}
                <div className="flex items-center justify-between gap-4 px-6 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                      AI spend guardrails
                    </p>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      Set per-transaction caps, daily limits, and verified-payee checks for Ask Nogah.
                    </p>
                  </div>
                  <Link
                    href="/ai"
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors hover:bg-[#f2f4f7]"
                    style={{
                      background: 'var(--color-cotton)',
                      borderColor: 'var(--color-rule)',
                      color: 'var(--color-ink)',
                    }}
                  >
                    <span>Manage</span>
                    <ChevronRight className="h-3.5 w-3.5" style={{ color: 'var(--color-muted)' }} />
                  </Link>
                </div>

                {/* Private Key Export (Anchored Subtle Footer Band) */}
                <div
                  className="px-6 py-4 space-y-3"
                  style={{ background: 'var(--color-paper)' }}
                >
                  {walletMode === 'privy' ? (
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0 flex-1 max-w-md space-y-0.5">
                        <p className="text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                          Recovery key
                        </p>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                          Export your Stellar private key to back it up or import into Freighter or Lobstr. Never share it with anyone.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={exportingKey}
                        onClick={async () => {
                          setExportingKey(true);
                          setExportKeyError(null);
                          try {
                            await exportPrivyWallet();
                          } catch (err) {
                            setExportKeyError(
                              err instanceof Error ? err.message : 'Could not open key export.'
                            );
                          } finally {
                            setExportingKey(false);
                          }
                        }}
                        className="coral-btn-card shrink-0"
                        style={{ minHeight: 38, padding: '0 16px', fontSize: '0.8125rem' }}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>{exportingKey ? 'Opening…' : 'Export wallet key'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                          Recovery key
                        </p>
                        <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                          Managed directly inside your Freighter wallet extension.
                        </p>
                      </div>
                      <span className="coral-outline-tag shrink-0">Freighter</span>
                    </div>
                  )}

                  {exportKeyError ? (
                    <p className="text-xs font-medium" style={{ color: 'var(--color-error)' }}>
                      {exportKeyError}
                    </p>
                  ) : null}
                </div>
              </div>
            </section>
          ) : null}

          {/* Card 3: Preferences & Session */}
          <section className="coral-stock overflow-hidden">
            <div
              className="flex items-center gap-3 border-b px-6 py-4"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                style={{ background: 'var(--color-paper-2)', color: 'var(--color-ink)' }}
                aria-hidden="true"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </span>
              <div>
                <h2 className="font-display text-[15px] font-semibold" style={{ color: 'var(--color-ink)' }}>
                  Preferences
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                  Display currency, balance privacy, and session controls.
                </p>
              </div>
            </div>

            <div className="divide-y" style={{ borderColor: 'var(--color-rule)' }}>
              {/* Display Currency */}
              <div className="flex items-center justify-between gap-4 px-6 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                    Display currency
                  </p>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    Show your dashboard balance in US Dollars or Nigerian Naira.
                  </p>
                </div>
                <div
                  className="flex shrink-0 items-center rounded-full p-0.5"
                  style={{ background: 'var(--color-paper-2)' }}
                  role="group"
                  aria-label="Settings display currency"
                >
                  {(['USD', 'NGN'] as const).map((curr) => {
                    const active = displayCurrency === curr;
                    return (
                      <button
                        key={curr}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateDisplayCurrency(curr)}
                        className="rounded-full px-3.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                        style={{
                          background: active ? 'var(--color-cotton)' : 'transparent',
                          color: active ? 'var(--color-ink)' : 'var(--color-muted)',
                          boxShadow: active ? 'var(--shadow-key)' : 'none',
                        }}
                      >
                        {curr}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Balance Privacy Switch */}
              <div className="flex items-center justify-between gap-4 px-6 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                    Hide balances
                  </p>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    Mask your dollar and token balances on the Overview screen.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hideBalances}
                  aria-label="Hide balances"
                  onClick={() => toggleHideBalances()}
                  className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer"
                  style={{
                    background: hideBalances ? 'var(--color-cta)' : 'var(--color-rule-2)',
                  }}
                >
                  <span
                    className="inline-block h-4 w-4 rounded-full bg-white transition-transform duration-200"
                    style={{
                      transform: hideBalances ? 'translateX(24px)' : 'translateX(4px)',
                      boxShadow: '0 1px 2px rgba(13, 17, 23, 0.18)',
                    }}
                  />
                </button>
              </div>

              {/* Sign Out Row (Subtle Footer Separation) */}
              {address ? (
                <div
                  className="flex items-center justify-between gap-4 px-6 py-4"
                  style={{ background: 'var(--color-paper)' }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                      Sign out
                    </p>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      End your current session on this browser.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      disconnect();
                      router.push('/');
                    }}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors cursor-pointer hover:bg-[#fef2f2]"
                    style={{
                      background: 'var(--color-cotton)',
                      borderColor: '#fecaca',
                      color: '#dc2626',
                    }}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      {/* TRANSACTION RECEIPT MODAL */}
      {receiptTx ? (() => {
        const isIn = receiptTx.direction !== 'out';
        const title =
          receiptTx.title || receiptTx.memo || (isIn ? 'Received transfer' : 'Sent transfer');
        const fullDate = new Date(receiptTx.createdAt).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
        const numericAmt = receiptTx.amount ? Number(receiptTx.amount.replace(/,/g, '')) : 0;
        const ngnApprox =
          receiptTx.asset === 'USDC' && Number.isFinite(numericAmt) && numericAmt > 0
            ? Math.round(numericAmt * liveNgnRate)
            : null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tx-receipt-title"
            onClick={() => setReceiptTx(null)}
            className="fixed inset-0 z-[450] flex items-center justify-center p-4"
            style={{
              background: 'color-mix(in oklab, var(--color-ink) 40%, transparent)',
              backdropFilter: 'blur(4px)',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md overflow-hidden rounded-3xl border bg-white shadow-2xl"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              {/* Receipt Header */}
              <div
                className="flex items-center justify-between border-b px-6 py-4"
                style={{ borderColor: 'var(--color-rule)' }}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-[11px] font-bold"
                    style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
                  >
                    ✦
                  </span>
                  <span
                    id="tx-receipt-title"
                    className="text-sm font-semibold"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    Transaction receipt
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptTx(null)}
                  aria-label="Close receipt"
                  className="no-print inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--color-paper-2)] cursor-pointer"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Hero Amount + Status */}
              <div className="px-6 pt-6 pb-5 text-center">
                <div className="flex justify-center">
                  <span
                    className={
                      receiptTx.successful ? 'coral-stamp text-xs' : 'coral-stamp-error text-xs'
                    }
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        receiptTx.successful ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    />
                    <span>{receiptTx.successful ? 'Confirmed' : 'Failed'}</span>
                  </span>
                </div>

                <p
                  className="fig mt-3 font-display text-3xl font-bold tracking-tight"
                  style={{
                    color: !receiptTx.amount
                      ? '#059669'
                      : isIn
                        ? '#059669'
                        : 'var(--color-ink)',
                  }}
                >
                  {receiptTx.amount
                    ? `${isIn ? '+' : '−'}${receiptTx.amount} ${receiptTx.asset || 'XLM'}`
                    : 'Active'}
                </p>

                <p className="mt-1 text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                  {title}
                </p>
                {ngnApprox ? (
                  <p className="fig mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    ≈ ₦{ngnApprox.toLocaleString()} NGN
                  </p>
                ) : null}
              </div>

              {/* Receipt Ledger Rows */}
              <div className="px-6 pb-5">
                <dl
                  className="divide-y rounded-2xl border px-4 text-xs"
                  style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                >
                  <div
                    className="flex items-center justify-between gap-4 py-2.5"
                    style={{ borderColor: 'var(--color-rule)' }}
                  >
                    <dt style={{ color: 'var(--color-muted)' }}>Date &amp; time</dt>
                    <dd className="text-right font-medium" style={{ color: 'var(--color-ink)' }}>
                      {fullDate}
                    </dd>
                  </div>

                  {receiptTx.subtitle || receiptTx.memo ? (
                    <div
                      className="flex items-center justify-between gap-4 py-2.5"
                      style={{ borderColor: 'var(--color-rule)' }}
                    >
                      <dt style={{ color: 'var(--color-muted)' }}>Reference</dt>
                      <dd
                        className="max-w-[210px] truncate text-right font-medium"
                        style={{ color: 'var(--color-ink)' }}
                        title={receiptTx.subtitle || receiptTx.memo}
                      >
                        {receiptTx.subtitle || receiptTx.memo}
                      </dd>
                    </div>
                  ) : null}

                  {receiptTx.counterparty ? (
                    <div
                      className="flex items-center justify-between gap-4 py-2.5"
                      style={{ borderColor: 'var(--color-rule)' }}
                    >
                      <dt style={{ color: 'var(--color-muted)' }}>{isIn ? 'From' : 'To'}</dt>
                      <dd>
                        <button
                          type="button"
                          onClick={() => copyReceiptField('counterparty', receiptTx.counterparty!)}
                          className="font-mono inline-flex items-center gap-1.5 font-medium cursor-pointer"
                          style={{ color: 'var(--color-ink)' }}
                        >
                          <span>{shortKey(receiptTx.counterparty, 6, 5)}</span>
                          {copiedReceiptField === 'counterparty' ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" style={{ color: 'var(--color-muted)' }} />
                          )}
                        </button>
                      </dd>
                    </div>
                  ) : null}

                  <div
                    className="flex items-center justify-between gap-4 py-2.5"
                    style={{ borderColor: 'var(--color-rule)' }}
                  >
                    <dt style={{ color: 'var(--color-muted)' }}>Network</dt>
                    <dd className="text-right font-medium" style={{ color: 'var(--color-ink)' }}>
                      Stellar Mainnet
                    </dd>
                  </div>

                  {receiptTx.ledger ? (
                    <div
                      className="flex items-center justify-between gap-4 py-2.5"
                      style={{ borderColor: 'var(--color-rule)' }}
                    >
                      <dt style={{ color: 'var(--color-muted)' }}>Ledger</dt>
                      <dd className="fig text-right font-medium" style={{ color: 'var(--color-ink-2)' }}>
                        #{receiptTx.ledger.toLocaleString()}
                      </dd>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-4 py-2.5">
                    <dt style={{ color: 'var(--color-muted)' }}>Transaction ID</dt>
                    <dd>
                      <button
                        type="button"
                        onClick={() => copyReceiptField('hash', receiptTx.hash)}
                        className="font-mono inline-flex items-center gap-1.5 font-medium cursor-pointer"
                        style={{ color: 'var(--color-ink)' }}
                      >
                        <span>{shortKey(receiptTx.hash, 7, 6)}</span>
                        {copiedReceiptField === 'hash' ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" style={{ color: 'var(--color-muted)' }} />
                        )}
                      </button>
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Footer Actions */}
              <div
                className="no-print flex items-center gap-2.5 border-t px-6 py-4"
                style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
              >
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="coral-btn-card flex-1"
                  style={{ minHeight: 40, fontSize: '0.8125rem' }}
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print receipt</span>
                </button>
                <a
                  href={receiptTx.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="coral-btn-ink flex-1"
                  style={{ minHeight: 40, fontSize: '0.8125rem' }}
                >
                  <span>Explorer</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        );
      })() : null}

    </div>
  );
}

export default function WalletAppPage() {
  return (
    <Suspense
      fallback={
        <div
          className="mx-auto max-w-5xl px-5 py-14 text-center text-sm"
          style={{ color: 'var(--color-muted)' }}
        >
          Loading Nogah treasury…
        </div>
      }
    >
      <WalletAppInner />
    </Suspense>
  );
}
