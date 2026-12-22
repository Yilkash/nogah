'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { QrCodeBox } from '@/components/qr-code-box';
import { PaginationBar } from '@/components/pagination-bar';
import { buildSep7Uri, shortKey } from '@/lib/stellar';

type WalletTab = 'deposit' | 'send' | 'withdraw' | 'activity';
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
  minFiat: number;
  defaultFiat: number;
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

function WalletAppInner() {
  const searchParams = useSearchParams();
  const {
    network,
    setNetwork,
    address,
    walletMode,
    exportEmbeddedSecret,
    funded,
    balances,
    transactions,
    loadingAccount,
    setConnectModalOpen,
    refreshAccount,
    fundTestnetFriendbot,
    ensureUsdcTrustline,
    sendPayment,
  } = useStellarWallet();

  const initialTabParam = searchParams.get('tab');
  const initialCountryParam = (searchParams.get('country') || '').toUpperCase();
  const initialAmountParam = searchParams.get('amount') || '';

  const [tab, setTab] = useState<WalletTab>(
    initialTabParam === 'send' || initialTabParam === 'withdraw' || initialTabParam === 'activity'
      ? initialTabParam
      : 'deposit'
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [friendbotMsg, setFriendbotMsg] = useState<string | null>(null);
  const [trustMsg, setTrustMsg] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Claim SEP-2 Handle
  const [showClaimTag, setShowClaimTag] = useState(false);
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
    currency: string;
    channel: string;
    settlement: string;
  } | null>(null);
  const [depResult, setDepResult] = useState<DepositInstructions | null>(null);
  const [depMonitor, setDepMonitor] = useState<{
    state: 'idle' | 'monitoring' | 'completed' | 'failed';
    switchStatus: string | null;
    intentStatus: string | null;
  }>({ state: 'idle', switchStatus: null, intentStatus: null });
  const [depError, setDepError] = useState<string | null>(null);
  const [depBusy, setDepBusy] = useState(false);

  // Send + Horizon DEX Path Payment
  const [recipientInput, setRecipientInput] = useState('kola_shop');
  const [resolvedPayee, setResolvedPayee] = useState<{
    displayName: string;
    stellarAddress: string;
    accountId: string;
    verified: boolean;
  } | null>(null);
  const [sendAsset, setSendAsset] = useState<'XLM' | 'USDC'>('XLM');
  const [sendAmount, setSendAmount] = useState('5');
  const [sendMemo, setSendMemo] = useState('Nogah Transfer');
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
  const TX_PAGE_SIZE = 4;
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

  // Live Deposit Quote
  useEffect(() => {
    const num = Number(depAmount);
    if (!Number.isFinite(num) || num <= 0) return;
    let active = true;
    fetch(`/api/switch/quote?direction=onramp&country=${depCountry}&asset=${depAsset}&amount=${num}`)
      .then((r) => r.json())
      .then((d) => {
        if (!active || !d.ok) return;
        if (Array.isArray(d.countries)) setCountries(d.countries);
        if (d.quote) setDepQuote(d.quote);
      })
      .catch(() => {});
    return () => {
      active = false;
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

  // Live SEP-2 Payee Resolution
  useEffect(() => {
    const q = recipientInput.trim();
    if (!q) {
      setResolvedPayee(null);
      return;
    }
    if (/^G[A-Z2-7]{55}$/.test(q)) {
      setResolvedPayee({
        displayName: 'Direct Stellar Address',
        stellarAddress: shortKey(q, 8, 6),
        accountId: q,
        verified: false,
      });
      return;
    }
    let active = true;
    fetch(`/api/federation?q=${encodeURIComponent(q)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!active) return;
        if (r.ok && d.account_id) {
          setResolvedPayee({
            displayName: d.display_name || q,
            stellarAddress: d.stellar_address,
            accountId: d.account_id,
            verified: Boolean(d.verified),
          });
        } else {
          setResolvedPayee(null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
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
    setClaimStatus(null);
    const res = await fetch('/api/federation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        handle: claimHandle,
        displayName: claimName || claimHandle,
        accountId: address,
        network,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      setClaimStatus(`Registered ${data.record.federationAddress}`);
      setClaimHandle('');
      setClaimName('');
    } else {
      setClaimStatus(data.error || 'Could not claim handle.');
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

          if (isStatusDone(it)) {
            stopDepPolling();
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

  async function handleCreateDeposit(e: React.FormEvent) {
    e.preventDefault();
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    stopDepPolling();
    setDepBusy(true);
    setDepResult(null);
    setDepError(null);
    setDepMonitor({ state: 'idle', switchStatus: null, intentStatus: null });
    try {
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
      } else {
        setDepError(d.error || 'Could not generate deposit details.');
      }
    } catch {
      setDepError('Network error while requesting deposit instructions.');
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
        error: 'Enter a registered @handle or valid Stellar G… address.',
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
    if (network !== 'mainnet' || walletMode !== 'freighter') {
      setWdError(
        'Real Nigerian bank payouts require Stellar Mainnet with Freighter wallet. Switch to Mainnet in the sidebar or connect Freighter.'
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
    setWdStep('Locking live Switch payout & Stellar settlement route…');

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
      setWdStep(`Confirm ${route.stellarAmountIn} ${wdAsset} in Freighter to pay ${route.bankName}…`);
      const txRes = await sendPayment({
        destination: route.stellarDepositAddress,
        amount: route.stellarAmountIn,
        asset: wdAsset,
        memo: route.stellarDepositMemo,
        tryFeeBumpSponsor: false,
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

  const sep7ReceiveUri = address
    ? buildSep7Uri({
        destination: address,
        assetCode: balances.hasUsdcTrustline ? 'USDC' : 'XLM',
        network,
        memo: 'Nogah Deposit',
      })
    : '';

  return (
    <div className="mx-auto max-w-6xl px-5 py-4 sm:px-7 sm:py-5">
      {/* Compact Account Header / Balance Strip */}
      {!address ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl" style={{ color: 'var(--color-ink)' }}>
              Wallet
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm" style={{ color: 'var(--color-muted)' }}>
              Connect Freighter for Stellar Mainnet, or launch an instant Testnet wallet.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConnectModalOpen(true)}
            className="coral-btn-ink shrink-0"
            style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
          >
            <Wallet className="h-3.5 w-3.5" />
            Connect wallet
          </button>
        </div>
      ) : (
        <section className="coral-stock px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="coral-outline-tag capitalize">Stellar {network}</span>
                  <button
                    type="button"
                    onClick={() => copyValue('wallet-addr', address)}
                    className="fig inline-flex items-center gap-1 text-xs"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    {shortKey(address, 6, 5)}
                    {copiedKey === 'wallet-addr' ? (
                      <Check className="h-3 w-3" style={{ color: 'var(--color-accent-2)' }} />
                    ) : (
                      <Copy className="h-3 w-3" style={{ color: 'var(--color-muted)' }} />
                    )}
                  </button>
                  <span className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
                    {balances.hasUsdcTrustline ? 'USDC ready' : 'XLM ready'}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-baseline gap-x-6 gap-y-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                      USDC
                    </span>
                    <span className="fig text-2xl font-semibold" style={{ color: 'var(--color-print)' }}>
                      ${balances.usdc}
                    </span>
                  </div>
                  <div
                    className="flex items-baseline gap-2 sm:border-l sm:pl-6"
                    style={{ borderColor: 'var(--color-rule)' }}
                  >
                    <span className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                      XLM
                    </span>
                    <span className="fig text-2xl font-semibold" style={{ color: 'var(--color-ink-2)' }}>
                      {balances.xlm}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTab('send')}
                className="coral-btn-ink"
                style={{ minHeight: 34, padding: '0 12px', fontSize: '0.8125rem' }}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Send
              </button>
              <button
                type="button"
                onClick={() => void refreshAccount()}
                disabled={loadingAccount}
                className="coral-btn-card"
                style={{ minHeight: 34, padding: '0 12px', fontSize: '0.8125rem' }}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingAccount ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => setShowClaimTag((v) => !v)}
                className="coral-btn-card"
                style={{ minHeight: 34, padding: '0 12px', fontSize: '0.8125rem' }}
              >
                {showClaimTag ? 'Hide tag' : 'Claim tag'}
              </button>
              {network === 'testnet' && !funded ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleFriendbot()}
                  className="coral-btn-card"
                  style={{ minHeight: 34, padding: '0 12px', fontSize: '0.8125rem' }}
                >
                  <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--color-accent-2)' }} />
                  Fund 10k XLM
                </button>
              ) : null}
              {funded && !balances.hasUsdcTrustline ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleEnableUsdc()}
                  className="coral-btn-card"
                  style={{ minHeight: 34, padding: '0 12px', fontSize: '0.8125rem' }}
                >
                  Enable USDC
                </button>
              ) : null}
            </div>
          </div>

          {friendbotMsg ? (
            <div
              className="mt-2.5 rounded-[6px] border px-3 py-1.5 text-xs"
              style={{
                background: 'var(--color-paper)',
                borderColor: 'var(--color-rule-2)',
                color: 'var(--color-print)',
              }}
            >
              {friendbotMsg}
            </div>
          ) : null}
          {trustMsg ? (
            <div
              className="mt-2.5 rounded-[6px] border px-3 py-1.5 text-xs"
              style={{
                background: 'var(--color-paper)',
                borderColor: 'var(--color-rule-2)',
                color: 'var(--color-print)',
              }}
            >
              {trustMsg}
            </div>
          ) : null}

          {showClaimTag ? (
            <form
              onSubmit={(e) => void handleClaimHandle(e)}
              className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <span className="text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                SEP-2 handle
              </span>
              <div
                className="flex items-center rounded-[6px] border px-2.5"
                style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule-2)' }}
              >
                <input
                  type="text"
                  value={claimHandle}
                  onChange={(e) => setClaimHandle(e.target.value)}
                  placeholder="yourname"
                  className="fig w-28 bg-transparent py-1.5 text-xs focus:outline-none"
                  style={{ color: 'var(--color-print)' }}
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
                style={{ minHeight: 34, fontSize: '0.8125rem' }}
              />
              <button
                type="submit"
                disabled={!claimHandle.trim()}
                className="coral-btn-ink"
                style={{ minHeight: 34, padding: '0 14px', fontSize: '0.8125rem' }}
              >
                Register
              </button>
              {claimStatus ? (
                <span className="text-xs font-medium" style={{ color: 'var(--color-accent-2)' }}>
                  {claimStatus}
                </span>
              ) : null}
            </form>
          ) : null}
        </section>
      )}

      {/* Segmented Tab Switcher */}
      <div className="mt-3.5 overflow-x-auto pb-0.5">
        <div className="coral-groove" role="tablist" aria-label="Wallet operations">
          {(
            [
              { id: 'deposit', label: 'Deposit', icon: ArrowDownLeft },
              { id: 'send', label: 'Send & DEX path', icon: ArrowUpRight },
              { id: 'withdraw', label: 'Withdraw to bank', icon: Building2 },
              { id: 'activity', label: 'Ledger activity', icon: RefreshCw },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-active={active}
                onClick={() => setTab(item.id)}
                className="coral-groove-item inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Icon
                  className="h-3.5 w-3.5"
                  style={{ color: active ? 'var(--color-accent-2)' : 'var(--color-muted)' }}
                />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: DEPOSIT */}
      {tab === 'deposit' ? (
        <div className="mt-3.5 grid gap-4 lg:grid-cols-12 lg:items-start">
          <section className={`coral-stock p-4 sm:p-5 ${address ? 'lg:col-span-7' : 'lg:col-span-8'}`}>
            <h2 className="font-display text-lg" style={{ color: 'var(--color-print)' }}>
              Deposit from bank or mobile money
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
              10 African corridors settled directly into native Stellar Mainnet USDC or XLM.
            </p>

            {address && network === 'testnet' ? (
              <div
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border px-3 py-2 text-xs"
                style={{
                  background: 'var(--color-paper)',
                  borderColor: 'var(--color-rule-2)',
                  color: 'var(--color-ink-2)',
                }}
              >
                <span>Real bank deposits settle to Stellar Mainnet via Freighter.</span>
                {walletMode === 'freighter' ? (
                  <button
                    type="button"
                    onClick={() => setNetwork('mainnet')}
                    className="coral-btn-card shrink-0"
                    style={{ minHeight: 28, padding: '0 10px', fontSize: '0.75rem' }}
                  >
                    Switch to Mainnet
                  </button>
                ) : null}
              </div>
            ) : null}

            <form onSubmit={(e) => void handleCreateDeposit(e)} className="mt-3.5 space-y-3">
              <div>
                <span className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                  Receive asset on Stellar Mainnet
                </span>
                <div className="coral-groove-full mt-1" role="group" aria-label="Receive asset">
                  {(
                    [
                      { id: 'USDC' as const, label: 'Circle USDC' },
                      { id: 'XLM' as const, label: 'Native XLM' },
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
                      style={{ minHeight: 32, fontSize: '0.8125rem' }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {address && network === 'mainnet' && depAsset === 'USDC' && !balances.hasUsdcTrustline ? (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border px-3 py-1.5 text-xs"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-paid)',
                    color: 'var(--color-paid)',
                  }}
                >
                  <span>Needs Circle USDC trustline — enable it or receive XLM directly.</span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {funded ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleEnableUsdc()}
                        className="coral-btn-card"
                        style={{ minHeight: 26, padding: '0 8px', fontSize: '0.75rem' }}
                      >
                        Enable USDC
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setDepAsset('XLM')}
                      className="coral-btn-card"
                      style={{ minHeight: 26, padding: '0 8px', fontSize: '0.75rem' }}
                    >
                      Use XLM
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="dep-country"
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    Country
                  </label>
                  <select
                    id="dep-country"
                    value={depCountry}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      setDepCountry(nextCode);
                      setDepResult(null);
                      const match = countries.find((c) => c.code === nextCode);
                      if (match) setDepAmount(String(match.defaultFiat));
                    }}
                    className="coral-input mt-1"
                  >
                    {(countries.length > 0
                      ? countries
                      : [
                          {
                            code: 'NG',
                            name: 'Nigeria',
                            currency: 'NGN',
                            symbol: '₦',
                            channelLabel: 'Bank Transfer',
                            minFiat: 1600,
                            defaultFiat: 16000,
                          },
                        ]
                    ).map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name} ({c.currency})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dep-amount"
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    Amount ({depQuote?.currency || 'NGN'})
                  </label>
                  <input
                    id="dep-amount"
                    type="number"
                    min={1}
                    value={depAmount}
                    onChange={(e) => {
                      setDepAmount(e.target.value);
                      setDepResult(null);
                    }}
                    className="coral-input fig mt-1"
                  />
                </div>
              </div>

              {depCountry !== 'NG' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="dep-momo-net"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      Mobile money network
                    </label>
                    <select
                      id="dep-momo-net"
                      value={depMobileNetwork}
                      onChange={(e) => {
                        setDepMobileNetwork(e.target.value);
                        setDepResult(null);
                      }}
                      className="coral-input mt-1"
                    >
                      {momoProviders.length > 0 ? (
                        momoProviders.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.name}
                          </option>
                        ))
                      ) : (
                        <option value="">Loading networks…</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="dep-momo-phone"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      Mobile money phone
                    </label>
                    <input
                      id="dep-momo-phone"
                      type="tel"
                      value={depMobileNumber}
                      onChange={(e) => {
                        setDepMobileNumber(e.target.value);
                        setDepResult(null);
                      }}
                      placeholder={`${countries.find((c) => c.code === depCountry)?.dialCode || '+233'}712345678`}
                      className="coral-input fig mt-1"
                    />
                  </div>
                </div>
              ) : null}

              {depQuote ? (
                <div
                  className="flex items-baseline justify-between border-t pt-3"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div>
                    <div className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                      Estimated Mainnet {depAsset}
                    </div>
                    <div
                      className="fig mt-0.5 text-2xl font-semibold"
                      style={{ color: 'var(--color-print)' }}
                    >
                      {depAsset === 'XLM'
                        ? `${depQuote.destinationAmount.toFixed(2)} XLM`
                        : `${depQuote.destinationAmount.toFixed(2)} USDC`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                      1 USD ≈ {depQuote.rate.toLocaleString()} {depQuote.currency}
                    </div>
                    <div className="mt-0.5 text-[11px]" style={{ color: 'var(--color-muted)' }}>
                      {depQuote.live ? 'Live Switch rate' : 'Reference rate'}
                    </div>
                  </div>
                </div>
              ) : null}

              {depError ? (
                <div
                  className="rounded-[6px] border px-3 py-2 text-xs"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-paid)',
                    color: 'var(--color-paid)',
                  }}
                >
                  {depError}
                </div>
              ) : null}

              <button type="submit" disabled={depBusy} className="coral-btn-ink w-full">
                {depBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creating live bank account & Stellar route…
                  </>
                ) : address ? (
                  `Generate ${depQuote?.currency || 'fiat'} deposit instructions`
                ) : (
                  'Connect wallet to deposit'
                )}
              </button>
            </form>

            {depResult ? (
              <div
                className="mt-4 space-y-3 rounded-[6px] border p-3.5 text-sm"
                style={{
                  background: 'var(--color-paper)',
                  borderColor: 'var(--color-rule-2)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium" style={{ color: 'var(--color-print)' }}>
                    Ref <span className="fig">{depResult.reference.slice(0, 10)}</span>
                  </span>
                  {depMonitor.state === 'completed' ? (
                    <span className="coral-stamp text-xs">Settled</span>
                  ) : (
                    <span className="coral-outline-tag">
                      {depResult.live ? 'Live Switch + 1Click' : 'Sandbox preview'}
                    </span>
                  )}
                </div>

                {depResult.accountNumber ? (
                  <dl className="grid gap-3 text-xs sm:grid-cols-3">
                    <div>
                      <dt style={{ color: 'var(--color-muted)' }}>Bank</dt>
                      <dd className="mt-0.5 font-medium" style={{ color: 'var(--color-print)' }}>
                        {depResult.bankName}
                      </dd>
                    </div>
                    <div>
                      <dt style={{ color: 'var(--color-muted)' }}>Account number</dt>
                      <dd className="mt-0.5 flex items-center gap-1.5">
                        <span className="fig font-semibold" style={{ color: 'var(--color-print)' }}>
                          {depResult.accountNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyValue('dep-acct', depResult.accountNumber)}
                          aria-label="Copy deposit account number"
                          style={{ color: 'var(--color-accent-2)' }}
                        >
                          {copiedKey === 'dep-acct' ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </dd>
                    </div>
                    <div>
                      <dt style={{ color: 'var(--color-muted)' }}>Account name</dt>
                      <dd className="mt-0.5" style={{ color: 'var(--color-print)' }}>
                        {depResult.accountName}
                      </dd>
                    </div>
                  </dl>
                ) : null}

                {depResult.notes && depResult.notes.length > 0 && !depResult.accountNumber ? (
                  <div className="space-y-1.5 text-xs">
                    <div className="font-medium" style={{ color: 'var(--color-print)' }}>
                      {depResult.channelLabel || 'Mobile Money'} prompt sent
                      {depResult.mobileNumber ? ` to ${depResult.mobileNumber}` : ''}
                    </div>
                    <ul className="space-y-1" style={{ color: 'var(--color-muted)' }}>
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
                    className="coral-btn-ink w-full"
                    style={{ minHeight: 38, fontSize: '0.8125rem' }}
                  >
                    Open {depResult.channelLabel || 'mobile money'} payment link
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : null}

                {depResult.live ? (
                  <div
                    className="space-y-2 border-t pt-2.5 text-xs"
                    style={{ borderColor: 'var(--color-rule)' }}
                  >
                    {depMonitor.state !== 'idle' ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span style={{ color: 'var(--color-muted)' }}>
                          Bank rail: <strong style={{ color: 'var(--color-print)' }}>{depMonitor.switchStatus || 'Checking…'}</strong>
                        </span>
                        <span style={{ color: 'var(--color-muted)' }}>
                          Stellar delivery:{' '}
                          <strong style={{ color: 'var(--color-print)' }}>
                            {depMonitor.intentStatus || 'Waiting…'}
                          </strong>
                        </span>
                      </div>
                    ) : null}
                    {depMonitor.state !== 'completed' ? (
                      <button
                        type="button"
                        disabled={depMonitor.state === 'monitoring'}
                        onClick={() => startDepositMonitor(depResult)}
                        className="coral-btn-card w-full"
                        style={{ minHeight: 36, fontSize: '0.8125rem' }}
                      >
                        {depMonitor.state === 'monitoring' ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Tracking bank transfer → Stellar Mainnet…
                          </>
                        ) : (
                          "I've sent the transfer — track settlement"
                        )}
                      </button>
                    ) : (
                      <p className="font-medium" style={{ color: 'var(--color-print)' }}>
                        Settled directly into your Stellar Mainnet wallet ({shortKey(depResult.destinationStellar, 6, 4)}).
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className={`coral-stock p-4 sm:p-5 ${address ? 'lg:col-span-5' : 'lg:col-span-4'}`}>
            <h2 className="font-display text-lg" style={{ color: 'var(--color-print)' }}>
              Direct Stellar QR
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
              Scan from Lobstr, Freighter, or any SEP-7 wallet.
            </p>
            <div className="mt-4 flex flex-col items-center">
              {address ? (
                <>
                  <QrCodeBox
                    value={sep7ReceiveUri}
                    size={140}
                    label={`${shortKey(address, 7, 5)} (${network})`}
                  />
                  <button
                    type="button"
                    onClick={() => copyValue('qr-addr', address)}
                    className="fig mt-2.5 inline-flex items-center gap-1.5 break-all text-center text-[11px] hover:underline"
                    style={{ color: 'var(--color-muted)' }}
                  >
                    <span>{shortKey(address, 14, 10)}</span>
                    {copiedKey === 'qr-addr' ? (
                      <Check className="h-3 w-3 shrink-0" style={{ color: 'var(--color-accent-2)' }} />
                    ) : (
                      <Copy className="h-3 w-3 shrink-0" />
                    )}
                  </button>
                </>
              ) : (
                <div
                  className="w-full rounded-[8px] border border-dashed px-4 py-6 text-center text-xs"
                  style={{ borderColor: 'var(--color-rule-2)', color: 'var(--color-muted)' }}
                >
                  Connect a wallet to show your receive QR.
                </div>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 2: SEND & HORIZON DEX */}
      {tab === 'send' ? (
        <section className="coral-stock mt-3.5 max-w-3xl p-4 sm:p-5">
          <h2 className="font-display text-lg" style={{ color: 'var(--color-print)' }}>
            Send with Confirmation of Payee
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
            Resolve Nogah tags before signing, or pay USDC invoices from XLM via Stellar Horizon DEX.
          </p>

          <form onSubmit={(e) => void handleSendSubmit(e)} className="mt-3.5 space-y-3">
            <div>
              <label
                htmlFor="send-to"
                className="block text-xs font-medium"
                style={{ color: 'var(--color-ink-2)' }}
              >
                Recipient tag or Stellar key
              </label>
              <input
                id="send-to"
                type="text"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                placeholder="kola_shop or G…"
                className="coral-input fig mt-1 text-sm"
              />
              {resolvedPayee ? (
                <div
                  className="mt-2 flex items-center justify-between rounded-[6px] border px-3 py-1.5 text-xs"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: resolvedPayee.verified
                      ? 'var(--color-rule-2)'
                      : 'var(--color-paid)',
                    color: resolvedPayee.verified ? 'var(--color-print)' : 'var(--color-paid)',
                  }}
                >
                  <span className="flex items-center gap-2">
                    {resolvedPayee.verified ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: 'var(--color-accent-2)' }}
                      />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      <strong>{resolvedPayee.displayName}</strong>{' '}
                      <span className="fig opacity-80">
                        {shortKey(resolvedPayee.accountId, 7, 5)}
                      </span>
                    </span>
                  </span>
                  <span className="font-medium">
                    {resolvedPayee.verified ? 'Verified' : 'Unverified'}
                  </span>
                </div>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="send-asset"
                  className="block text-xs font-medium"
                  style={{ color: 'var(--color-ink-2)' }}
                >
                  Asset
                </label>
                <select
                  id="send-asset"
                  value={sendAsset}
                  onChange={(e) => setSendAsset(e.target.value as 'XLM' | 'USDC')}
                  className="coral-input mt-1"
                >
                  <option value="XLM">XLM (Native)</option>
                  <option value="USDC">USDC (Circle)</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="send-amt"
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    Amount ({sendAsset})
                  </label>
                  {address ? (
                    <button
                      type="button"
                      onClick={() =>
                        setSendAmount(
                          sendAsset === 'USDC' ? String(usdcBalanceNum) : String(spendableXlm)
                        )
                      }
                      className="fig text-[11px] font-medium underline underline-offset-2"
                      style={{ color: 'var(--color-accent-2)' }}
                    >
                      Max: {sendAsset === 'USDC' ? `$${balances.usdc}` : `${spendableXlm}`}
                    </button>
                  ) : null}
                </div>
                <input
                  id="send-amt"
                  type="number"
                  step="any"
                  min="0.01"
                  value={sendAmount}
                  onChange={(e) => setSendAmount(e.target.value)}
                  className="coral-input fig mt-1"
                />
              </div>

              <div>
                <label
                  htmlFor="send-memo"
                  className="block text-xs font-medium"
                  style={{ color: 'var(--color-ink-2)' }}
                >
                  Ledger memo (28B)
                </label>
                <input
                  id="send-memo"
                  type="text"
                  maxLength={28}
                  value={sendMemo}
                  onChange={(e) => setSendMemo(e.target.value)}
                  className="coral-input mt-1"
                />
              </div>
            </div>

            {sendAsset === 'USDC' ? (
              <div className="border-t pt-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                <label className="flex cursor-pointer items-center gap-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={usePathAutoFx}
                    onChange={(e) => setUsePathAutoFx(e.target.checked)}
                    className="h-4 w-4"
                    style={{ accentColor: 'var(--color-accent-2)' }}
                  />
                  <span style={{ color: 'var(--color-print)' }}>
                    <strong>Pay with XLM</strong> so recipient gets exact {sendAmount} USDC via Horizon DEX
                  </span>
                </label>
                {usePathAutoFx && pathQuote ? (
                  <p className="fig mt-1.5 pl-6 text-xs" style={{ color: 'var(--color-accent-2)' }}>
                    {pathQuote.available && pathQuote.sourceXlm
                      ? `Live DEX quote: ~${pathQuote.sourceXlm} XLM (max ${pathQuote.maxSourceXlmWithSlippage} XLM)`
                      : pathQuote.note || 'Checking Horizon DEX…'}
                  </p>
                ) : null}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={sendBusy || (usePathAutoFx && sendAsset === 'USDC' && !pathQuote?.available)}
              className="coral-btn-ink w-full"
            >
              {sendBusy
                ? 'Signing and broadcasting…'
                : address
                  ? `Send ${sendAmount} ${sendAsset} on ${network}`
                  : 'Connect wallet to send'}
            </button>

            {sendFeedback ? (
              <div
                className="rounded-[6px] border px-3.5 py-2.5 text-xs"
                style={{
                  background: 'var(--color-paper)',
                  borderColor: sendFeedback.ok ? 'var(--color-rule-2)' : 'var(--color-paid)',
                  color: sendFeedback.ok ? 'var(--color-print)' : 'var(--color-paid)',
                }}
              >
                {sendFeedback.ok && sendFeedback.txHash ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className="coral-stamp text-xs">Settled</span>
                      <span>Confirmed on Stellar ledger.</span>
                    </span>
                    <a
                      href={sendFeedback.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="fig inline-flex items-center gap-1 underline"
                      style={{ textDecorationColor: 'var(--color-accent-2)' }}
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
          </form>
        </section>
      ) : null}

      {/* TAB 3: WITHDRAW (1-CLICK STELLAR USDC OR XLM -> NIGERIAN BANK NGN) */}
      {tab === 'withdraw' ? (
        <section className="coral-stock mt-3.5 max-w-3xl p-4 sm:p-5">
          {wdReceipt ? (
            <div className="space-y-4">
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
                  <span className="coral-stamp">Paid</span>
                ) : wdMonitor.state === 'failed' ? (
                  <span className="coral-stamp">Failed</span>
                ) : (
                  <span className="coral-outline-tag">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--color-accent-2)' }} />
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
                        textDecorationColor: 'var(--color-accent-2)',
                      }}
                    >
                      {wdReceipt.sentAmount} {wdReceipt.originAsset} ·{' '}
                      {shortKey(wdReceipt.stellarTxHash, 8, 6)}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </dd>
                </div>
                <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--color-rule)' }}>
                  <dt style={{ color: 'var(--color-muted)' }}>Step 1 · 1Click intent</dt>
                  <dd className="fig font-medium" style={{ color: 'var(--color-print)' }}>
                    {wdMonitor.intentStatus || 'PROCESSING'}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt style={{ color: 'var(--color-muted)' }}>Step 2 · Switch bank payout</dt>
                  <dd className="fig font-medium" style={{ color: 'var(--color-print)' }}>
                    {wdMonitor.switchStatus || 'AWAITING_DEPOSIT'}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-3">
                {wdMonitor.state !== 'completed' && wdMonitor.state !== 'failed' ? (
                  <button
                    type="button"
                    onClick={() => startWithdrawMonitor(wdReceipt)}
                    className="coral-btn-ink flex-1"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${wdMonitor.state === 'monitoring' ? 'animate-spin' : ''}`}
                    />
                    {wdMonitor.state === 'monitoring' ? 'Tracking live…' : 'Check status now'}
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
                  className={wdMonitor.state === 'completed' ? 'coral-btn-ink w-full' : 'coral-btn-card'}
                >
                  New withdrawal
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg" style={{ color: 'var(--color-print)' }}>
                    Withdraw to {banks.length > 0 ? `${banks.length}` : '360+'} Nigerian banks
                  </h2>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                    One Freighter signature sends Stellar Mainnet USDC or XLM straight to your verified NUBAN.
                  </p>
                </div>
              </div>

              {network !== 'mainnet' || walletMode !== 'freighter' ? (
                <div
                  className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border px-3 py-2 text-xs"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-rule-2)',
                    color: 'var(--color-ink-2)',
                  }}
                >
                  <span>
                    Real NGN bank payouts require <strong>Stellar Mainnet</strong> via Freighter.
                  </span>
                  {walletMode === 'freighter' ? (
                    <button
                      type="button"
                      onClick={() => setNetwork('mainnet')}
                      className="coral-btn-card shrink-0"
                      style={{ minHeight: 28, padding: '0 10px', fontSize: '0.75rem' }}
                    >
                      Switch to Mainnet
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConnectModalOpen(true)}
                      className="coral-btn-card shrink-0"
                      style={{ minHeight: 28, padding: '0 10px', fontSize: '0.75rem' }}
                    >
                      Connect Freighter
                    </button>
                  )}
                </div>
              ) : null}

              <form onSubmit={(e) => void handleWithdrawSubmit(e)} className="mt-3.5 space-y-3">
                {/* Source Asset + Amount side-by-side */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                        Withdraw from
                      </span>
                      {address ? (
                        <span className="fig text-[11px]" style={{ color: 'var(--color-muted)' }}>
                          Avail: {wdAsset === 'USDC' ? `$${balances.usdc}` : `${spendableXlm} XLM`}
                        </span>
                      ) : null}
                    </div>
                    <div className="coral-groove-full mt-1" role="group" aria-label="Withdraw asset">
                      {(
                        [
                          { id: 'USDC' as const, label: 'Circle USDC' },
                          { id: 'XLM' as const, label: 'Native XLM' },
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
                          style={{ minHeight: 32, fontSize: '0.8125rem' }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="wd-amount"
                        className="block text-xs font-medium"
                        style={{ color: 'var(--color-ink-2)' }}
                      >
                        Amount ({wdAsset})
                      </label>
                      {address && activeWdBalance > 0 ? (
                        <button
                          type="button"
                          onClick={() => setWdAmount(String(activeWdBalance))}
                          className="fig text-[11px] font-medium underline underline-offset-2"
                          style={{ color: 'var(--color-accent-2)' }}
                        >
                          Max ({activeWdBalance})
                        </button>
                      ) : null}
                    </div>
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
                      className="coral-input fig mt-1"
                    />
                  </div>
                </div>

                {wdExceedsBalance ? (
                  <p className="text-xs" style={{ color: 'var(--color-paid)' }}>
                    Exceeds your Mainnet {wdAsset} balance ({activeWdBalance} {wdAsset} spendable).
                  </p>
                ) : wdBelowMinUsd ? (
                  <p className="text-xs" style={{ color: 'var(--color-paid)' }}>
                    Minimum Nigerian bank payout is roughly $1.05 equivalent after routing fees.
                  </p>
                ) : null}

                {/* Searchable Bank Combobox + 10-digit NUBAN */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div ref={bankBoxRef} className="relative">
                    <label
                      htmlFor="wd-bank-search"
                      className="block text-xs font-medium"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      Bank {banksLive ? `(${banks.length} live)` : ''}
                    </label>
                    <div
                      className="mt-1 flex items-center gap-2 rounded-[6px] border px-3"
                      style={{
                        background: 'var(--color-cotton)',
                        borderColor: 'var(--color-rule-2)',
                        minHeight: 40,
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
                        style={{ color: 'var(--color-print)' }}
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
                        className="absolute left-0 right-0 top-full z-30 mt-1 rounded-[8px] border shadow-sm"
                        style={{
                          background: 'var(--color-cotton)',
                          borderColor: 'var(--color-rule-2)',
                        }}
                      >
                        <div className="p-1">
                          {filteredBanks.length === 0 ? (
                            <p className="px-3 py-2.5 text-center text-xs" style={{ color: 'var(--color-muted)' }}>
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
                                    className="flex w-full items-center justify-between rounded-[6px] px-3 py-1.5 text-left text-xs"
                                    style={{
                                      background: active ? 'var(--color-paper-2)' : 'transparent',
                                      color: 'var(--color-print)',
                                      fontWeight: active ? 600 : 400,
                                    }}
                                  >
                                    <span className="truncate">{b.name}</span>
                                    {active ? (
                                      <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-accent-2)' }} />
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
                          style={{ color: 'var(--color-accent-2)' }}
                        >
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Checking…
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
                      className="coral-input fig mt-1"
                    />
                  </div>
                </div>

                {acctHolder && selectedBank ? (
                  <div
                    className="flex items-center justify-between gap-3 rounded-[6px] border px-3.5 py-2 text-xs"
                    style={{
                      background: 'var(--color-paper)',
                      borderColor: 'var(--color-rule-2)',
                      color: 'var(--color-print)',
                    }}
                  >
                    <div>
                      <div className="font-semibold">{acctHolder}</div>
                      <div className="fig text-[11px]" style={{ color: 'var(--color-muted)' }}>
                        {selectedBank.name} · {acctNumber}
                      </div>
                    </div>
                    <span className="coral-outline-tag">
                      <Check className="h-3 w-3" style={{ color: 'var(--color-accent-2)' }} />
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
                    className="flex flex-wrap items-baseline justify-between gap-2 border-t pt-3"
                    style={{ borderColor: 'var(--color-rule)' }}
                  >
                    <div>
                      <div className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                        Recipient receives in bank
                      </div>
                      <div
                        className="fig mt-0.5 text-2xl font-semibold"
                        style={{ color: 'var(--color-print)' }}
                      >
                        ₦{wdQuote.destinationAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                        1 USD ≈ ₦{wdQuote.rate.toLocaleString()}
                      </div>
                      <div className="mt-0.5 text-[11px]" style={{ color: 'var(--color-muted)' }}>
                        {wdQuote.live ? 'Live Switch + 1Click rail' : 'Reference quote'}
                      </div>
                    </div>
                  </div>
                ) : null}

                {wdError ? (
                  <div
                    className="rounded-[6px] border px-3.5 py-2 text-xs"
                    style={{
                      background: 'var(--color-paper)',
                      borderColor: 'var(--color-paid)',
                      color: 'var(--color-paid)',
                    }}
                  >
                    {wdError}
                  </div>
                ) : null}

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
                    walletMode !== 'freighter'
                  }
                  className="coral-btn-ink w-full"
                >
                  {wdBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {wdStep || 'Executing 1-click bank payout…'}
                    </>
                  ) : acctHolder && selectedBank ? (
                    `Withdraw ₦${wdQuote ? wdQuote.destinationAmount.toLocaleString() : '—'} to ${selectedBank.name}`
                  ) : (
                    'Select bank & verify 10-digit NUBAN'
                  )}
                </button>
              </form>
            </>
          )}
        </section>
      ) : null}

      {/* TAB 4: ACTIVITY & SELF-CUSTODY */}
      {tab === 'activity' ? (
        <div className="mt-3.5 grid gap-4 lg:grid-cols-12">
          <section className="coral-stock p-4 sm:p-5 lg:col-span-8">
            <h2 className="font-display text-lg" style={{ color: 'var(--color-print)' }}>
              Recent Horizon transactions
            </h2>
            {transactions.length === 0 ? (
              <p className="mt-3 text-sm" style={{ color: 'var(--color-muted)' }}>
                {address
                  ? 'No transactions found on this network yet.'
                  : 'Connect a wallet to inspect Horizon history.'}
              </p>
            ) : (
              <>
                <div className="mt-3 divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                  {transactions
                    .slice((txPage - 1) * TX_PAGE_SIZE, txPage * TX_PAGE_SIZE)
                    .map((tx) => (
                      <div
                        key={tx.hash}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                        style={{ borderColor: 'var(--color-rule)' }}
                      >
                        <div>
                          <div className="font-medium num" style={{ color: 'var(--color-print)' }}>
                            Ledger #{tx.ledger.toLocaleString()} ({tx.operationCount} op
                            {tx.operationCount > 1 ? 's' : ''})
                            {tx.memo ? `, ${tx.memo}` : ''}
                          </div>
                          <div className="text-xs" style={{ color: 'var(--color-muted)' }}>
                            {new Date(tx.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <a
                          href={tx.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="fig inline-flex items-center gap-1 text-xs underline underline-offset-4"
                          style={{
                            color: 'var(--color-print)',
                            textDecorationColor: 'var(--color-accent-2)',
                          }}
                        >
                          {shortKey(tx.hash, 8, 6)}
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    ))}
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

          <section className="coral-stock p-4 sm:p-5 lg:col-span-4">
            <h2 className="font-display text-lg" style={{ color: 'var(--color-print)' }}>
              Key custody
            </h2>
            {walletMode === 'embedded' ? (
              <div className="mt-2.5 space-y-2.5">
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                  Your ephemeral Testnet demo key lives only in this tab&apos;s sessionStorage and
                  is restricted to Testnet. Use Freighter for Mainnet funds.
                </p>
                <div
                  className="fig rounded-[6px] border p-2.5 text-xs break-all"
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-rule)',
                    color: 'var(--color-print)',
                  }}
                >
                  {showSecret
                    ? exportEmbeddedSecret() || 'No active session key.'
                    : 'S•••••••••••••••••••••••••••••••••••••••••••••••••••••••'}
                </div>
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="coral-btn-card"
                  style={{ minHeight: 34, padding: '0 12px', fontSize: '0.8125rem' }}
                >
                  {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showSecret ? 'Hide secret' : 'Reveal Testnet secret'}
                </button>
              </div>
            ) : (
              <p className="mt-2.5 text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                {walletMode === 'freighter'
                  ? 'Signing keys stay inside your Freighter extension.'
                  : 'Connect Freighter or create a Testnet demo wallet.'}
              </p>
            )}
          </section>
        </div>
      ) : null}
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
