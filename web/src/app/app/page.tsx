'use client';

import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { QrCodeBox } from '@/components/qr-code-box';
import { buildSep7Uri, shortKey } from '@/lib/stellar';

type WalletTab = 'deposit' | 'send' | 'withdraw' | 'activity';

interface BankItem {
  code: string;
  name: string;
}

interface CountryRail {
  code: string;
  name: string;
  currency: string;
  symbol: string;
  channelLabel: string;
  minFiat: number;
  defaultFiat: number;
}

export default function WalletAppPage() {
  const {
    network,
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

  const [tab, setTab] = useState<WalletTab>('deposit');
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [friendbotMsg, setFriendbotMsg] = useState<string | null>(null);
  const [trustMsg, setTrustMsg] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Handle claim state
  const [claimHandle, setClaimHandle] = useState('');
  const [claimName, setClaimName] = useState('');
  const [claimStatus, setClaimStatus] = useState<string | null>(null);

  // Deposit (Switch African Fiat -> Stellar Mainnet USDC)
  const [countries, setCountries] = useState<CountryRail[]>([]);
  const [depCountry, setDepCountry] = useState('NG');
  const [depAmount, setDepAmount] = useState('16000');
  const [depQuote, setDepQuote] = useState<{
    destinationAmount: number;
    rate: number;
    currency: string;
    channel: string;
    settlement: string;
  } | null>(null);
  const [depResult, setDepResult] = useState<{
    reference: string;
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
    destinationStellar?: string;
    estimatedUsdc: number;
    live: boolean;
  } | null>(null);
  const [depError, setDepError] = useState<string | null>(null);
  const [depBusy, setDepBusy] = useState(false);

  // Send (SEP-2 Federation + Horizon DEX XLM -> USDC Path Payment)
  const [recipientInput, setRecipientInput] = useState('kola_shop');
  const [resolvedPayee, setResolvedPayee] = useState<{
    displayName: string;
    stellarAddress: string;
    accountId: string;
    verified: boolean;
  } | null>(null);
  const [sendAsset, setSendAsset] = useState<'XLM' | 'USDC'>('XLM');
  const [sendAmount, setSendAmount] = useState('5');
  const [sendMemo, setSendMemo] = useState('StelPay Transfer');
  const [usePathAutoFx, setUsePathAutoFx] = useState(false);
  const [pathQuote, setPathQuote] = useState<{
    available: boolean;
    sourceXlm?: string;
    maxSourceXlmWithSlippage?: string;
    impliedXlmUsd?: string;
    note?: string;
  } | null>(null);
  const [sendBusy, setSendBusy] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    ok?: boolean;
    txHash?: string;
    explorerUrl?: string;
    error?: string;
  } | null>(null);

  // Withdraw (360+ Nigerian banks + account-name lookup)
  const [banks, setBanks] = useState<BankItem[]>([]);
  const [bankCode, setBankCode] = useState('058');
  const [acctNumber, setAcctNumber] = useState('');
  const [acctHolder, setAcctHolder] = useState<string | null>(null);
  const [acctLookupBusy, setAcctLookupBusy] = useState(false);
  const [wdUsdc, setWdUsdc] = useState('15');
  const [wdQuote, setWdQuote] = useState<{ destinationAmount: number; rate: number } | null>(null);
  const [wdSubmitted, setWdSubmitted] = useState<string | null>(null);

  // Load Deposit quote + countries
  useEffect(() => {
    const num = Number(depAmount);
    if (!Number.isFinite(num) || num <= 0) return;
    let active = true;
    fetch(`/api/switch/quote?direction=onramp&country=${depCountry}&amount=${num}`)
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
  }, [depCountry, depAmount]);

  // Resolve SEP-2 Payee on Send tab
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

  // Live Horizon DEX Path Quote when sending USDC funded from XLM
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
            impliedXlmUsd: d.impliedXlmUsd,
            note: d.note,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [usePathAutoFx, sendAsset, sendAmount, network]);

  // Load Nigerian banks & offramp quote
  useEffect(() => {
    fetch('/api/switch/banks')
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && Array.isArray(d.banks)) setBanks(d.banks);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const num = Number(wdUsdc);
    if (!Number.isFinite(num) || num <= 0) return;
    let active = true;
    fetch(`/api/switch/quote?direction=offramp&country=NG&amount=${num}`)
      .then((r) => r.json())
      .then((d) => {
        if (active && d.ok && d.quote) setWdQuote(d.quote);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [wdUsdc]);

  async function handleFriendbot() {
    setActionBusy(true);
    setFriendbotMsg(null);
    const res = await fundTestnetFriendbot();
    setActionBusy(false);
    setFriendbotMsg(
      res.ok
        ? 'Funded with 10,000 Testnet XLM via SDF Friendbot.'
        : res.error || 'Funding failed.'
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
      setClaimStatus(`Claimed ${data.record.federationAddress} → ${shortKey(address, 6, 5)}`);
      setClaimHandle('');
      setClaimName('');
    } else {
      setClaimStatus(data.error || 'Could not claim handle.');
    }
  }

  async function handleCreateDeposit(e: React.FormEvent) {
    e.preventDefault();
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    setDepBusy(true);
    setDepResult(null);
    setDepError(null);
    try {
      const res = await fetch('/api/switch/onramp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stellarAddress: address,
          country: depCountry,
          amount: Number(depAmount),
        }),
      });
      const d = await res.json();
      if (d.ok && d.instructions) {
        setDepResult(d.instructions);
      } else {
        setDepError(d.error || 'Could not generate deposit details.');
      }
    } catch {
      setDepError('Network error while requesting Switch deposit instructions.');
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
      setSendFeedback({ ok: false, error: 'Enter a registered @handle or valid Stellar G… address.' });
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

  async function handleBankLookup() {
    if (acctNumber.trim().length !== 10) return;
    setAcctLookupBusy(true);
    setAcctHolder(null);
    try {
      const res = await fetch('/api/switch/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankCode, accountNumber: acctNumber.trim() }),
      });
      const d = await res.json();
      if (d.ok && d.accountName) {
        setAcctHolder(d.accountName);
      } else {
        setAcctHolder(d.error || 'Account lookup failed.');
      }
    } finally {
      setAcctLookupBusy(false);
    }
  }

  const sep7ReceiveUri = address
    ? buildSep7Uri({
        destination: address,
        assetCode: balances.hasUsdcTrustline ? 'USDC' : 'XLM',
        network,
        memo: 'StelPay Deposit',
      })
    : '';

  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
      {/* Account Summary Band */}
      <section className="rounded-2xl border border-[#e6e4de] bg-white p-6 sm:p-8">
        {!address ? (
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#0a5c4a]">
                Non-Custodial Stellar Account
              </p>
              <h1 className="mt-1.5 font-display text-2xl font-semibold text-[#111315] sm:text-3xl">
                Connect Freighter or create an instant browser wallet.
              </h1>
              <p className="mt-2 max-w-xl text-sm text-[#4a5159]">
                Test live Stellar Testnet transfers in seconds with automatic Friendbot funding, or
                connect Freighter to settle real Circle USDC on Stellar Mainnet.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#0a5c4a] px-5 py-3 text-sm font-semibold text-white hover:bg-[#084839]"
            >
              <Wallet className="h-4 w-4" />
              Connect or Create Wallet
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5b626b]">
                  <span className="rounded-full bg-[#e8f5f1] px-2.5 py-0.5 font-semibold text-[#0a5c4a]">
                    {network === 'mainnet' ? 'Stellar Mainnet' : 'Stellar Testnet'}
                  </span>
                  <span>·</span>
                  <span>{walletMode === 'freighter' ? 'Freighter Wallet' : 'Browser Wallet'}</span>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(address).catch(() => {});
                      setCopiedAddr(true);
                      setTimeout(() => setCopiedAddr(false), 1600);
                    }}
                    className="inline-flex items-center gap-1 font-mono text-[#111315] hover:text-[#0a5c4a]"
                  >
                    {shortKey(address, 8, 6)}
                    {copiedAddr ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap items-baseline gap-8">
                  <div>
                    <div className="text-xs font-medium text-[#5b626b]">Circle USDC Balance</div>
                    <div className="mt-1 font-display text-3xl font-semibold text-[#111315] tabular-nums">
                      ${balances.usdc}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-[#5b626b]">Native XLM Balance</div>
                    <div className="mt-1 font-display text-3xl font-semibold text-[#4a5159] tabular-nums">
                      {balances.xlm} <span className="text-base font-normal">XLM</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshAccount()}
                  disabled={loadingAccount}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4d1c8] bg-white px-3 py-2 text-xs font-medium text-[#111315] hover:border-[#0a5c4a]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingAccount ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                {network === 'testnet' && !funded ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleFriendbot()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a5c4a] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#084839]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Fund 10,000 Testnet XLM
                  </button>
                ) : null}
                {funded && !balances.hasUsdcTrustline ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleEnableUsdc()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#111315] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0a5c4a]"
                  >
                    Enable Circle USDC Trustline
                  </button>
                ) : null}
              </div>
            </div>

            {friendbotMsg ? (
              <div className="rounded-xl border border-[#b8ded3] bg-[#e8f5f1] px-4 py-2.5 text-xs text-[#0a5c4a]">
                {friendbotMsg}
              </div>
            ) : null}
            {trustMsg ? (
              <div className="rounded-xl border border-[#e6e4de] bg-[#fbfbfa] px-4 py-2.5 text-xs text-[#111315]">
                {trustMsg}
              </div>
            ) : null}

            {/* Claim SEP-2 Handle bar */}
            <form
              onSubmit={(e) => void handleClaimHandle(e)}
              className="flex flex-col gap-2.5 border-t border-[#e6e4de] pt-5 sm:flex-row sm:items-center"
            >
              <span className="text-xs font-semibold text-[#4a5159]">Claim SEP-2 Tag:</span>
              <div className="flex items-center rounded-lg border border-[#d4d1c8] bg-[#fbfbfa] px-2.5">
                <input
                  type="text"
                  value={claimHandle}
                  onChange={(e) => setClaimHandle(e.target.value)}
                  placeholder="yourname"
                  className="w-32 bg-transparent py-1.5 font-mono text-xs text-[#111315] focus:outline-none"
                />
                <span className="font-mono text-xs text-[#5b626b]">*stelpay.xyz</span>
              </div>
              <input
                type="text"
                value={claimName}
                onChange={(e) => setClaimName(e.target.value)}
                placeholder="Display name"
                className="rounded-lg border border-[#d4d1c8] bg-[#fbfbfa] px-3 py-1.5 text-xs text-[#111315] focus:border-[#0a5c4a] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!claimHandle.trim()}
                className="rounded-lg bg-[#111315] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0a5c4a] disabled:opacity-50"
              >
                Register Tag
              </button>
              {claimStatus ? (
                <span className="text-xs font-medium text-[#0a5c4a]">{claimStatus}</span>
              ) : null}
            </form>
          </div>
        )}
      </section>

      {/* Main Wallet Tabs */}
      <div className="mt-8 flex flex-wrap gap-2 border-b border-[#e6e4de] pb-3">
        {(
          [
            { id: 'deposit', label: 'Deposit (Bank / QR)', icon: ArrowDownLeft },
            { id: 'send', label: 'Send & Path Pay', icon: ArrowUpRight },
            { id: 'withdraw', label: 'Withdraw to Bank', icon: Building2 },
            { id: 'activity', label: 'Activity & Keys', icon: RefreshCw },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                active
                  ? 'bg-[#0a5c4a] text-white'
                  : 'bg-white text-[#4a5159] border border-[#e6e4de] hover:text-[#111315]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: DEPOSIT */}
      {tab === 'deposit' ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-[#e6e4de] bg-white p-6 lg:col-span-7">
            <h2 className="font-display text-xl font-semibold text-[#111315]">
              African Bank &amp; Mobile Money → Native Stellar USDC
            </h2>
            <p className="mt-1 text-sm text-[#5b626b]">
              Powered by Switch&apos;s native <code className="font-mono text-xs">stellar:usdc</code>{' '}
              settlement rail across 10 African corridors — zero cross-chain bridge hops.
            </p>

            <form onSubmit={(e) => void handleCreateDeposit(e)} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="dep-country" className="block text-xs font-medium text-[#4a5159]">
                    Country &amp; Currency
                  </label>
                  <select
                    id="dep-country"
                    value={depCountry}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      setDepCountry(nextCode);
                      const match = countries.find((c) => c.code === nextCode);
                      if (match) setDepAmount(String(match.defaultFiat));
                    }}
                    className="mt-1.5 w-full rounded-xl border border-[#d4d1c8] bg-white px-3.5 py-2.5 text-sm text-[#111315] focus:border-[#0a5c4a] focus:outline-none"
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
                        {c.name} ({c.currency} · {c.channelLabel})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="dep-amount" className="block text-xs font-medium text-[#4a5159]">
                    Amount ({depQuote?.currency || 'NGN'})
                  </label>
                  <input
                    id="dep-amount"
                    type="number"
                    min={1}
                    value={depAmount}
                    onChange={(e) => setDepAmount(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#d4d1c8] px-3.5 py-2.5 font-mono text-sm font-medium tabular-nums focus:border-[#0a5c4a] focus:outline-none"
                  />
                </div>
              </div>

              {depQuote ? (
                <div className="flex items-center justify-between border-t border-[#e6e4de] pt-4">
                  <div>
                    <div className="text-xs text-[#5b626b]">Estimated Stellar Mainnet USDC</div>
                    <div className="font-display text-2xl font-semibold text-[#111315] tabular-nums">
                      {depQuote.destinationAmount.toFixed(2)} USDC
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs text-[#5b626b] tabular-nums">
                    1 USDC ≈ {depQuote.rate.toLocaleString()} {depQuote.currency}
                  </div>
                </div>
              ) : null}

              {depError ? (
                <div className="rounded-xl border border-[#fecaca] bg-[#fee2e2] px-4 py-2.5 text-xs font-medium text-[#991b1b]">
                  {depError}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={depBusy}
                className="w-full rounded-xl bg-[#0a5c4a] px-4 py-3 text-sm font-semibold text-white hover:bg-[#084839] disabled:opacity-60"
              >
                {depBusy
                  ? 'Generating Virtual Deposit Account…'
                  : address
                    ? 'Generate Bank / MoMo Deposit Details'
                    : 'Connect Wallet to Deposit'}
              </button>
            </form>

            {depResult ? (
              <div className="mt-5 rounded-xl border border-[#b8ded3] bg-[#e8f5f1]/60 p-4 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#111315]">
                    Deposit Reference: <span className="font-mono">{depResult.reference}</span>
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-[#0a5c4a]">
                    {depResult.live ? 'Live Switch Rail' : 'Sandbox Preview'}
                  </span>
                </div>
                {depResult.accountNumber ? (
                  <div className="mt-3 grid gap-2 font-mono text-xs text-[#111315] sm:grid-cols-3">
                    <div>
                      <span className="block font-sans text-[#5b626b]">Bank</span>
                      {depResult.bankName}
                    </div>
                    <div>
                      <span className="block font-sans text-[#5b626b]">Account Number</span>
                      {depResult.accountNumber}
                    </div>
                    <div>
                      <span className="block font-sans text-[#5b626b]">Beneficiary</span>
                      {depResult.accountName}
                    </div>
                  </div>
                ) : null}
                <p className="mt-3 text-xs text-[#4a5159]">
                  Settles ~{depResult.estimatedUsdc.toFixed(2)} USDC directly to{' '}
                  <span className="font-mono">{shortKey(depResult.destinationStellar || '', 8, 6)}</span> on
                  Stellar Mainnet.
                </p>
              </div>
            ) : null}
          </section>

          <section className="rounded-2xl border border-[#e6e4de] bg-white p-6 lg:col-span-5">
            <h2 className="font-display text-xl font-semibold text-[#111315]">
              Direct Stellar Receive QR (SEP-7)
            </h2>
            <p className="mt-1 text-sm text-[#5b626b]">
              Scan with Lobstr, Freighter Mobile, or any SEP-7 Stellar wallet to receive USDC or XLM.
            </p>
            <div className="mt-6 flex flex-col items-center">
              {address ? (
                <>
                  <QrCodeBox
                    value={sep7ReceiveUri}
                    size={196}
                    label={`${shortKey(address, 8, 6)} · ${network.toUpperCase()}`}
                  />
                  <p className="mt-4 break-all rounded-xl border border-[#e6e4de] bg-[#fbfbfa] px-3 py-2 text-center font-mono text-xs text-[#4a5159]">
                    {address}
                  </p>
                </>
              ) : (
                <div className="border-t border-[#e6e4de] pt-6 text-center text-sm text-[#5b626b]">
                  Connect or create a wallet to generate your scannable Stellar SEP-7 QR code.
                </div>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 2: SEND & HORIZON PATH PAYMENT */}
      {tab === 'send' ? (
        <section className="mt-6 max-w-2xl rounded-2xl border border-[#e6e4de] bg-white p-6">
          <h2 className="font-display text-xl font-semibold text-[#111315]">
            Send with Confirmation of Payee &amp; Auto-FX
          </h2>
          <p className="mt-1 text-sm text-[#5b626b]">
            Enter a human-readable <code className="font-mono text-xs">name*stelpay.xyz</code> tag
            or raw Stellar public key. Pay directly or convert XLM → USDC atomically via Stellar
            Horizon DEX.
          </p>

          <form onSubmit={(e) => void handleSendSubmit(e)} className="mt-5 space-y-4">
            <div>
              <label htmlFor="send-to" className="block text-xs font-medium text-[#4a5159]">
                Recipient Handle or Stellar Key (G…)
              </label>
              <input
                id="send-to"
                type="text"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                placeholder="kola_shop or G…"
                className="mt-1.5 w-full rounded-xl border border-[#d4d1c8] px-3.5 py-2.5 font-mono text-sm text-[#111315] focus:border-[#0a5c4a] focus:outline-none"
              />
              {resolvedPayee ? (
                <div
                  className={`mt-2 flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                    resolvedPayee.verified
                      ? 'border-[#b8ded3] bg-[#e8f5f1]/60 text-[#0a5c4a]'
                      : 'border-[#fde68a] bg-[#fef3c7]/60 text-[#9a4d09]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {resolvedPayee.verified ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      <strong>{resolvedPayee.displayName}</strong> ·{' '}
                      <span className="font-mono">{shortKey(resolvedPayee.accountId, 7, 5)}</span>
                    </span>
                  </div>
                  <span className="font-semibold">
                    {resolvedPayee.verified ? 'Verified Payee' : 'Unverified'}
                  </span>
                </div>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="send-asset" className="block text-xs font-medium text-[#4a5159]">
                  Destination Asset
                </label>
                <select
                  id="send-asset"
                  value={sendAsset}
                  onChange={(e) => setSendAsset(e.target.value as 'XLM' | 'USDC')}
                  className="mt-1.5 w-full rounded-xl border border-[#d4d1c8] bg-white px-3.5 py-2.5 text-sm text-[#111315] focus:border-[#0a5c4a] focus:outline-none"
                >
                  <option value="XLM">XLM (Native Stellar)</option>
                  <option value="USDC">USDC (Circle Stellar)</option>
                </select>
              </div>
              <div>
                <label htmlFor="send-amt" className="block text-xs font-medium text-[#4a5159]">
                  Amount ({sendAsset})
                </label>
                <input
                  id="send-amt"
                  type="number"
                  step="any"
                  min="0.01"
                  value={sendAmount}
                  onChange={(e) => setSendAmount(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#d4d1c8] px-3.5 py-2.5 font-mono text-sm font-medium tabular-nums focus:border-[#0a5c4a] focus:outline-none"
                />
              </div>
            </div>

            {sendAsset === 'USDC' ? (
              <div className="rounded-xl border border-[#e6e4de] bg-[#fbfbfa] p-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={usePathAutoFx}
                    onChange={(e) => setUsePathAutoFx(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#0a5c4a]"
                  />
                  <div>
                    <div className="text-sm font-semibold text-[#111315]">
                      Pay with XLM → Merchant receives exact {sendAmount} USDC (Horizon DEX Path
                      Payment)
                    </div>
                    <p className="mt-0.5 text-xs text-[#5b626b]">
                      Uses Stellar&apos;s native strict-receive DEX path so you don&apos;t need USDC
                      in your wallet first.
                    </p>
                  </div>
                </label>
                {usePathAutoFx && pathQuote ? (
                  <div className="mt-3 border-t border-[#e6e4de] pt-2.5 font-mono text-xs text-[#0a5c4a] tabular-nums">
                    {pathQuote.available && pathQuote.sourceXlm
                      ? `Live DEX Quote: ~${pathQuote.sourceXlm} XLM (max ${pathQuote.maxSourceXlmWithSlippage} XLM incl. 1% slippage)`
                      : pathQuote.note || 'Checking Horizon DEX path…'}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div>
              <label htmlFor="send-memo" className="block text-xs font-medium text-[#4a5159]">
                Memo (max 28 chars, recorded on Stellar ledger)
              </label>
              <input
                id="send-memo"
                type="text"
                maxLength={28}
                value={sendMemo}
                onChange={(e) => setSendMemo(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#d4d1c8] px-3.5 py-2 text-sm text-[#111315] focus:border-[#0a5c4a] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={sendBusy}
              className="w-full rounded-xl bg-[#0a5c4a] px-4 py-3 text-sm font-semibold text-white hover:bg-[#084839] disabled:opacity-60"
            >
              {sendBusy
                ? 'Signing & Broadcasting to Stellar…'
                : address
                  ? `Sign & Send ${sendAmount} ${sendAsset} on ${network === 'mainnet' ? 'Mainnet' : 'Testnet'}`
                  : 'Connect Wallet to Send'}
            </button>

            {sendFeedback ? (
              <div
                className={`rounded-xl border p-3.5 text-xs ${
                  sendFeedback.ok
                    ? 'border-[#b8ded3] bg-[#e8f5f1] text-[#0a5c4a]'
                    : 'border-[#fecaca] bg-[#fee2e2] text-[#991b1b]'
                }`}
              >
                {sendFeedback.ok && sendFeedback.txHash ? (
                  <div className="flex items-center justify-between gap-2">
                    <span>Confirmed on Stellar ledger!</span>
                    <a
                      href={sendFeedback.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono font-semibold underline"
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

      {/* TAB 3: WITHDRAW TO 360+ NIGERIAN BANKS */}
      {tab === 'withdraw' ? (
        <section className="mt-6 max-w-2xl rounded-2xl border border-[#e6e4de] bg-white p-6">
          <h2 className="font-display text-xl font-semibold text-[#111315]">
            Withdraw Stellar USDC to 360+ Nigerian Banks
          </h2>
          <p className="mt-1 text-sm text-[#5b626b]">
            Verify recipient bank account name live before initiating Switch&apos;s native Stellar
            USDC → NGN payout.
          </p>

          <div className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="wd-bank" className="block text-xs font-medium text-[#4a5159]">
                  Destination Bank
                </label>
                <select
                  id="wd-bank"
                  value={bankCode}
                  onChange={(e) => {
                    setBankCode(e.target.value);
                    setAcctHolder(null);
                  }}
                  className="mt-1.5 w-full rounded-xl border border-[#d4d1c8] bg-white px-3.5 py-2.5 text-sm text-[#111315] focus:border-[#0a5c4a] focus:outline-none"
                >
                  {banks.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="wd-acct" className="block text-xs font-medium text-[#4a5159]">
                  10-Digit NUBAN Account Number
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="wd-acct"
                    type="text"
                    maxLength={10}
                    value={acctNumber}
                    onChange={(e) => setAcctNumber(e.target.value.replace(/\D/g, ''))}
                    placeholder="0123456789"
                    className="w-full rounded-xl border border-[#d4d1c8] px-3.5 py-2.5 font-mono text-sm focus:border-[#0a5c4a] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={acctNumber.length !== 10 || acctLookupBusy}
                    onClick={() => void handleBankLookup()}
                    className="shrink-0 rounded-xl bg-[#111315] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0a5c4a] disabled:opacity-50"
                  >
                    {acctLookupBusy ? 'Checking…' : 'Verify'}
                  </button>
                </div>
              </div>
            </div>

            {acctHolder ? (
              <div className="rounded-xl border border-[#b8ded3] bg-[#e8f5f1]/60 px-4 py-2.5 text-xs font-semibold text-[#0a5c4a]">
                Account Name Verified: {acctHolder}
              </div>
            ) : null}

            <div>
              <label htmlFor="wd-usdc" className="block text-xs font-medium text-[#4a5159]">
                Amount to Cash Out (USDC)
              </label>
              <input
                id="wd-usdc"
                type="number"
                min="1"
                value={wdUsdc}
                onChange={(e) => setWdUsdc(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#d4d1c8] px-3.5 py-2.5 font-mono text-sm font-medium tabular-nums focus:border-[#0a5c4a] focus:outline-none"
              />
            </div>

            {wdQuote ? (
              <div className="flex items-center justify-between rounded-xl border border-[#e6e4de] bg-[#fbfbfa] px-4 py-3.5">
                <div>
                  <div className="text-xs text-[#5b626b]">Estimated Bank Payout</div>
                  <div className="font-display text-2xl font-semibold text-[#111315] tabular-nums">
                    ₦{wdQuote.destinationAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="font-mono text-xs text-[#5b626b] tabular-nums">
                  1 USDC ≈ ₦{wdQuote.rate.toLocaleString()}
                </div>
              </div>
            ) : null}

            <button
              type="button"
              disabled={!acctHolder || Number(wdUsdc) <= 0}
              onClick={() =>
                setWdSubmitted(
                  `Prepared NGN payout of ₦${wdQuote?.destinationAmount.toLocaleString() || '—'} to ${acctHolder}. Connect live SWITCH_API_KEY on production Mainnet to execute settlement.`
                )
              }
              className="w-full rounded-xl bg-[#0a5c4a] px-4 py-3 text-sm font-semibold text-white hover:bg-[#084839] disabled:opacity-50"
            >
              Prepare Nigerian Bank Cash-Out
            </button>

            {wdSubmitted ? (
              <div className="rounded-xl border border-[#e6e4de] bg-[#fbfbfa] p-3.5 text-xs text-[#4a5159]">
                {wdSubmitted}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* TAB 4: ACTIVITY & BACKUP */}
      {tab === 'activity' ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-[#e6e4de] bg-white p-6 lg:col-span-8">
            <h2 className="font-display text-xl font-semibold text-[#111315]">
              Recent Stellar Horizon Transactions
            </h2>
            {transactions.length === 0 ? (
              <p className="mt-4 text-sm text-[#5b626b]">
                {address
                  ? 'No transactions found on this network yet. Fund on Testnet or send a transfer to see live ledger entries.'
                  : 'Connect a wallet to inspect live Horizon transaction history.'}
              </p>
            ) : (
              <div className="mt-4 divide-y divide-[#e6e4de]">
                {transactions.map((tx) => (
                  <div
                    key={tx.hash}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                  >
                    <div>
                      <div className="font-medium text-[#111315]">
                        Ledger #{tx.ledger.toLocaleString()} · {tx.operationCount} op
                        {tx.operationCount > 1 ? 's' : ''}
                        {tx.memo ? ` · ${tx.memo}` : ''}
                      </div>
                      <div className="text-xs text-[#5b626b]">
                        {new Date(tx.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <a
                      href={tx.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[#0a5c4a] hover:underline"
                    >
                      {shortKey(tx.hash, 8, 6)}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#e6e4de] bg-white p-6 lg:col-span-4">
            <h2 className="font-display text-lg font-semibold text-[#111315]">
              Key Self-Custody
            </h2>
            {walletMode === 'embedded' ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs leading-relaxed text-[#5b626b]">
                  Your ephemeral Testnet demo key lives only in this tab&apos;s sessionStorage and
                  is restricted to Testnet. Use Freighter for Stellar Mainnet funds.
                </p>
                <div className="rounded-xl border border-[#e6e4de] bg-[#fbfbfa] p-3 font-mono text-xs break-all text-[#111315]">
                  {showSecret
                    ? exportEmbeddedSecret() || 'No active session key.'
                    : 'S•••••••••••••••••••••••••••••••••••••••••••••••••••••••'}
                </div>
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4d1c8] px-3 py-1.5 text-xs font-medium text-[#111315]"
                >
                  {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showSecret ? 'Hide Secret' : 'Reveal Testnet Secret'}
                </button>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-[#5b626b]">
                {walletMode === 'freighter'
                  ? 'Keys are managed securely inside your Freighter browser extension.'
                  : 'Connect Freighter or create an instant browser wallet to view self-custody options.'}
              </p>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
