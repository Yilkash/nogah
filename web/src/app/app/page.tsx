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

  // Claim SEP-2 Handle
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

  // Withdraw (360+ Nigerian banks)
  const [banks, setBanks] = useState<BankItem[]>([]);
  const [bankCode, setBankCode] = useState('058');
  const [acctNumber, setAcctNumber] = useState('');
  const [acctHolder, setAcctHolder] = useState<string | null>(null);
  const [acctLookupBusy, setAcctLookupBusy] = useState(false);
  const [wdUsdc, setWdUsdc] = useState('15');
  const [wdQuote, setWdQuote] = useState<{ destinationAmount: number; rate: number } | null>(null);
  const [wdSubmitted, setWdSubmitted] = useState<string | null>(null);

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
      setSendFeedback({
        ok: false,
        error: 'Enter a registered @handle or valid Stellar G… address.',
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
      setAcctHolder(d.ok && d.accountName ? d.accountName : d.error || 'Lookup failed.');
    } finally {
      setAcctLookupBusy(false);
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
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
      {/* Mercury-Calm Account Balance Sheet */}
      <section className="coral-stock p-6 sm:p-8">
        {!address ? (
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <h1 className="font-display text-3xl" style={{ color: 'var(--color-print)' }}>
                Nogah treasury
              </h1>
              <p className="mt-2 max-w-xl text-sm" style={{ color: 'var(--color-muted)' }}>
                Connect Freighter for Stellar Mainnet USDC and XLM, or start a Testnet demo wallet
                auto-funded by Friendbot.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              className="coral-btn-ink shrink-0"
            >
              <Wallet className="h-4 w-4" />
              Connect wallet
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
              <div>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="coral-outline-tag capitalize">Stellar {network}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(address).catch(() => {});
                      setCopiedAddr(true);
                      setTimeout(() => setCopiedAddr(false), 1600);
                    }}
                    className="fig inline-flex items-center gap-1.5 text-xs"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    {shortKey(address, 8, 6)}
                    {copiedAddr ? (
                      <Check className="h-3.5 w-3.5" style={{ color: 'var(--color-accent-2)' }} />
                    ) : (
                      <Copy className="h-3.5 w-3.5" style={{ color: 'var(--color-muted)' }} />
                    )}
                  </button>
                  <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                    {balances.hasUsdcTrustline ? 'USDC trustline active' : 'XLM ready'}
                  </span>
                </div>

                {/* Mercury-style Clean Asset Hierarchy */}
                <div className="mt-5 grid gap-6 sm:grid-cols-2 sm:gap-10">
                  <div>
                    <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Circle USDC balance
                    </div>
                    <div
                      className="fig mt-1 text-4xl font-semibold"
                      style={{ color: 'var(--color-print)' }}
                    >
                      ${balances.usdc}
                    </div>
                  </div>
                  <div className="sm:border-l sm:pl-8" style={{ borderColor: 'var(--color-rule)' }}>
                    <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Native Stellar XLM
                    </div>
                    <div
                      className="fig mt-1 text-4xl font-semibold"
                      style={{ color: 'var(--color-ink-2)' }}
                    >
                      {balances.xlm}
                    </div>
                  </div>
                </div>
              </div>

              {/* Mercury Quick Action Bar */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setTab('send')}
                  className="coral-btn-ink"
                  style={{ minHeight: 40, padding: '0 16px', fontSize: '0.875rem' }}
                >
                  <ArrowUpRight className="h-4 w-4" />
                  Send
                </button>
                <button
                  type="button"
                  onClick={() => void refreshAccount()}
                  disabled={loadingAccount}
                  className="coral-btn-card"
                  style={{ minHeight: 40, padding: '0 14px', fontSize: '0.875rem' }}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingAccount ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                {network === 'testnet' && !funded ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleFriendbot()}
                    className="coral-btn-card"
                    style={{ minHeight: 40, padding: '0 14px', fontSize: '0.875rem' }}
                  >
                    <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--color-accent-2)' }} />
                    Fund 10,000 XLM
                  </button>
                ) : null}
                {funded && !balances.hasUsdcTrustline ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleEnableUsdc()}
                    className="coral-btn-card"
                    style={{ minHeight: 40, padding: '0 14px', fontSize: '0.875rem' }}
                  >
                    Enable USDC trustline
                  </button>
                ) : null}
              </div>
            </div>

            {friendbotMsg ? (
              <div
                className="rounded-[6px] border px-4 py-2.5 text-xs"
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
                className="rounded-[6px] border px-4 py-2.5 text-xs"
                style={{
                  background: 'var(--color-paper)',
                  borderColor: 'var(--color-paid)',
                  color: 'var(--color-paid)',
                }}
              >
                {trustMsg}
              </div>
            ) : null}

            {/* SEP-2 Handle Registration Row */}
            <form
              onSubmit={(e) => void handleClaimHandle(e)}
              className="flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <span className="text-sm font-medium" style={{ color: 'var(--color-ink-2)' }}>
                Claim tag
              </span>
              <div
                className="flex items-center rounded-[6px] border px-3"
                style={{ background: 'var(--color-cotton)', borderColor: 'var(--color-rule-2)' }}
              >
                <input
                  type="text"
                  value={claimHandle}
                  onChange={(e) => setClaimHandle(e.target.value)}
                  placeholder="yourname"
                  className="fig w-28 bg-transparent py-2 text-xs focus:outline-none"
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
                className="coral-input max-w-[200px]"
                style={{ minHeight: 38, fontSize: '0.875rem' }}
              />
              <button
                type="submit"
                disabled={!claimHandle.trim()}
                className="coral-btn-card"
                style={{ minHeight: 38, padding: '0 16px', fontSize: '0.875rem' }}
              >
                Register
              </button>
              {claimStatus ? (
                <span className="text-xs font-medium" style={{ color: 'var(--color-accent-2)' }}>
                  {claimStatus}
                </span>
              ) : null}
            </form>
          </div>
        )}
      </section>

      {/* Coral Pressed Groove Tab Switcher */}
      <div className="mt-7 overflow-x-auto pb-1">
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
                className="coral-groove-item inline-flex items-center gap-2 whitespace-nowrap"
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
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <section className="coral-stock p-6 sm:p-7 lg:col-span-7">
            <h2 className="font-display text-2xl" style={{ color: 'var(--color-print)' }}>
              African bank and mobile money to USDC
            </h2>
            <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
              Direct settlement into native Stellar Mainnet Circle USDC via Switch stellar:usdc.
            </p>

            <form onSubmit={(e) => void handleCreateDeposit(e)} className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="dep-country"
                    className="block text-sm font-medium"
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
                      const match = countries.find((c) => c.code === nextCode);
                      if (match) setDepAmount(String(match.defaultFiat));
                    }}
                    className="coral-input mt-1.5"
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
                    className="block text-sm font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    Amount ({depQuote?.currency || 'NGN'})
                  </label>
                  <input
                    id="dep-amount"
                    type="number"
                    min={1}
                    value={depAmount}
                    onChange={(e) => setDepAmount(e.target.value)}
                    className="coral-input fig mt-1.5"
                  />
                </div>
              </div>

              {depQuote ? (
                <div
                  className="flex items-baseline justify-between border-t pt-4"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div>
                    <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Estimated Mainnet USDC
                    </div>
                    <div
                      className="fig mt-0.5 text-3xl font-semibold"
                      style={{ color: 'var(--color-print)' }}
                    >
                      {depQuote.destinationAmount.toFixed(2)} USDC
                    </div>
                  </div>
                  <div className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                    1 USDC ≈ {depQuote.rate.toLocaleString()} {depQuote.currency}
                  </div>
                </div>
              ) : null}

              {depError ? (
                <div
                  className="rounded-[6px] border px-4 py-2.5 text-sm"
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
                {depBusy
                  ? 'Generating deposit details…'
                  : address
                    ? 'Generate deposit instructions'
                    : 'Connect wallet to deposit'}
              </button>
            </form>

            {depResult ? (
              <div
                className="mt-5 rounded-[6px] border p-4 text-sm"
                style={{
                  background: 'var(--color-paper)',
                  borderColor: 'var(--color-rule-2)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium" style={{ color: 'var(--color-print)' }}>
                    Reference <span className="fig">{depResult.reference}</span>
                  </span>
                  <span className="coral-outline-tag">
                    {depResult.live ? 'Live Switch' : 'Sandbox preview'}
                  </span>
                </div>
                <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                  <div>
                    <dt style={{ color: 'var(--color-muted)' }}>Bank</dt>
                    <dd className="mt-0.5 font-medium" style={{ color: 'var(--color-print)' }}>
                      {depResult.bankName}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: 'var(--color-muted)' }}>Account number</dt>
                    <dd className="fig mt-0.5" style={{ color: 'var(--color-print)' }}>
                      {depResult.accountNumber}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: 'var(--color-muted)' }}>Beneficiary</dt>
                    <dd className="mt-0.5" style={{ color: 'var(--color-print)' }}>
                      {depResult.accountName}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}
          </section>

          <section className="coral-stock p-6 sm:p-7 lg:col-span-5">
            <h2 className="font-display text-2xl" style={{ color: 'var(--color-print)' }}>
              Direct Stellar QR
            </h2>
            <p className="mt-1 text-sm" style={{ color: 'var(--color-muted)' }}>
              Scan from Lobstr, Freighter, or any SEP-7 wallet.
            </p>
            <div className="mt-6 flex flex-col items-center">
              {address ? (
                <>
                  <QrCodeBox
                    value={sep7ReceiveUri}
                    size={188}
                    label={`${shortKey(address, 7, 5)} (${network})`}
                  />
                  <p
                    className="fig mt-4 break-all text-center text-xs"
                    style={{ color: 'var(--color-muted)' }}
                  >
                    {address}
                  </p>
                </>
              ) : (
                <div className="py-10 text-center text-sm" style={{ color: 'var(--color-muted)' }}>
                  Connect a wallet to generate your Stellar receive QR.
                </div>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 2: SEND & HORIZON DEX */}
      {tab === 'send' ? (
        <section className="coral-stock mt-6 max-w-2xl p-6 sm:p-7">
          <h2 className="font-display text-2xl" style={{ color: 'var(--color-print)' }}>
            Send with Confirmation of Payee
          </h2>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
            Resolve human-readable Nogah tags before signing, or pay USDC invoices from your XLM
            balance through Stellar Horizon DEX.
          </p>

          <form onSubmit={(e) => void handleSendSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="send-to"
                className="block text-sm font-medium"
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
                className="coral-input fig mt-1.5 text-sm"
              />
              {resolvedPayee ? (
                <div
                  className="mt-2.5 flex items-center justify-between rounded-[6px] border px-3.5 py-2.5 text-xs"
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
                        className="h-4 w-4 shrink-0"
                        style={{ color: 'var(--color-accent-2)' }}
                      />
                    ) : (
                      <ShieldAlert className="h-4 w-4 shrink-0" />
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

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="send-asset"
                  className="block text-sm font-medium"
                  style={{ color: 'var(--color-ink-2)' }}
                >
                  Asset
                </label>
                <select
                  id="send-asset"
                  value={sendAsset}
                  onChange={(e) => setSendAsset(e.target.value as 'XLM' | 'USDC')}
                  className="coral-input mt-1.5"
                >
                  <option value="XLM">XLM (Native Stellar)</option>
                  <option value="USDC">USDC (Circle Stellar)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="send-amt"
                  className="block text-sm font-medium"
                  style={{ color: 'var(--color-ink-2)' }}
                >
                  Amount ({sendAsset})
                </label>
                <input
                  id="send-amt"
                  type="number"
                  step="any"
                  min="0.01"
                  value={sendAmount}
                  onChange={(e) => setSendAmount(e.target.value)}
                  className="coral-input fig mt-1.5"
                />
              </div>
            </div>

            {sendAsset === 'USDC' ? (
              <div className="border-t pt-4" style={{ borderColor: 'var(--color-rule)' }}>
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={usePathAutoFx}
                    onChange={(e) => setUsePathAutoFx(e.target.checked)}
                    className="mt-1 h-4 w-4"
                    style={{ accentColor: 'var(--color-accent-2)' }}
                  />
                  <div>
                    <div className="text-sm font-medium" style={{ color: 'var(--color-print)' }}>
                      Pay with XLM so recipient gets exact {sendAmount} USDC
                    </div>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      Uses Stellar Horizon DEX strict-receive path payment in one atomic ledger tx.
                    </p>
                  </div>
                </label>
                {usePathAutoFx && pathQuote ? (
                  <p className="fig mt-2.5 pl-7 text-xs" style={{ color: 'var(--color-accent-2)' }}>
                    {pathQuote.available && pathQuote.sourceXlm
                      ? `Live DEX quote: ~${pathQuote.sourceXlm} XLM (max ${pathQuote.maxSourceXlmWithSlippage} XLM)`
                      : pathQuote.note || 'Checking Horizon DEX…'}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="send-memo"
                className="block text-sm font-medium"
                style={{ color: 'var(--color-ink-2)' }}
              >
                Ledger memo (up to 28 bytes)
              </label>
              <input
                id="send-memo"
                type="text"
                maxLength={28}
                value={sendMemo}
                onChange={(e) => setSendMemo(e.target.value)}
                className="coral-input mt-1.5"
              />
            </div>

            <button type="submit" disabled={sendBusy} className="coral-btn-ink w-full">
              {sendBusy
                ? 'Signing and broadcasting…'
                : address
                  ? `Send ${sendAmount} ${sendAsset} on ${network}`
                  : 'Connect wallet to send'}
            </button>

            {sendFeedback ? (
              <div
                className="rounded-[6px] border px-4 py-3 text-sm"
                style={{
                  background: 'var(--color-paper)',
                  borderColor: sendFeedback.ok ? 'var(--color-rule-2)' : 'var(--color-paid)',
                  color: sendFeedback.ok ? 'var(--color-print)' : 'var(--color-paid)',
                }}
              >
                {sendFeedback.ok && sendFeedback.txHash ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-3">
                      <span className="coral-stamp text-sm">Settled</span>
                      <span>Confirmed on Stellar ledger.</span>
                    </span>
                    <a
                      href={sendFeedback.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="fig inline-flex items-center gap-1 text-xs underline"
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

      {/* TAB 3: WITHDRAW */}
      {tab === 'withdraw' ? (
        <section className="coral-stock mt-6 max-w-2xl p-6 sm:p-7">
          <h2 className="font-display text-2xl" style={{ color: 'var(--color-print)' }}>
            Withdraw USDC to 360+ Nigerian banks
          </h2>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
            Verify NUBAN account holder name live before initiating Switch Stellar USDC cash-out.
          </p>

          <div className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="wd-bank"
                  className="block text-sm font-medium"
                  style={{ color: 'var(--color-ink-2)' }}
                >
                  Bank
                </label>
                <select
                  id="wd-bank"
                  value={bankCode}
                  onChange={(e) => {
                    setBankCode(e.target.value);
                    setAcctHolder(null);
                  }}
                  className="coral-input mt-1.5"
                >
                  {banks.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="wd-acct"
                  className="block text-sm font-medium"
                  style={{ color: 'var(--color-ink-2)' }}
                >
                  10-digit NUBAN account
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="wd-acct"
                    type="text"
                    maxLength={10}
                    value={acctNumber}
                    onChange={(e) => setAcctNumber(e.target.value.replace(/\D/g, ''))}
                    placeholder="0123456789"
                    className="coral-input fig"
                  />
                  <button
                    type="button"
                    disabled={acctNumber.length !== 10 || acctLookupBusy}
                    onClick={() => void handleBankLookup()}
                    className="coral-btn-card shrink-0"
                    style={{ minHeight: 48, padding: '0 16px' }}
                  >
                    {acctLookupBusy ? 'Checking…' : 'Verify'}
                  </button>
                </div>
              </div>
            </div>

            {acctHolder ? (
              <div
                className="rounded-[6px] border px-4 py-2.5 text-xs font-medium"
                style={{
                  background: 'var(--color-paper)',
                  borderColor: 'var(--color-rule-2)',
                  color: 'var(--color-print)',
                }}
              >
                Account holder: {acctHolder}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="wd-usdc"
                className="block text-sm font-medium"
                style={{ color: 'var(--color-ink-2)' }}
              >
                Amount (USDC)
              </label>
              <input
                id="wd-usdc"
                type="number"
                min="1"
                value={wdUsdc}
                onChange={(e) => setWdUsdc(e.target.value)}
                className="coral-input fig mt-1.5"
              />
            </div>

            {wdQuote ? (
              <div
                className="flex items-baseline justify-between border-t pt-4"
                style={{ borderColor: 'var(--color-rule)' }}
              >
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                    Estimated bank payout
                  </div>
                  <div
                    className="fig mt-0.5 text-3xl font-semibold"
                    style={{ color: 'var(--color-print)' }}
                  >
                    ₦{wdQuote.destinationAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                  1 USDC ≈ ₦{wdQuote.rate.toLocaleString()}
                </div>
              </div>
            ) : null}

            <button
              type="button"
              disabled={!acctHolder || Number(wdUsdc) <= 0}
              onClick={() =>
                setWdSubmitted(
                  `Prepared NGN payout of ₦${wdQuote?.destinationAmount.toLocaleString() || '—'} to ${acctHolder}. Configure SWITCH_API_KEY on production Mainnet to execute.`
                )
              }
              className="coral-btn-ink w-full"
            >
              Prepare Nigerian bank cash-out
            </button>

            {wdSubmitted ? (
              <p className="text-xs" style={{ color: 'var(--color-ink-2)' }}>
                {wdSubmitted}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* TAB 4: ACTIVITY & SELF-CUSTODY */}
      {tab === 'activity' ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <section className="coral-stock p-6 sm:p-7 lg:col-span-8">
            <h2 className="font-display text-2xl" style={{ color: 'var(--color-print)' }}>
              Recent Horizon transactions
            </h2>
            {transactions.length === 0 ? (
              <p className="mt-4 text-sm" style={{ color: 'var(--color-muted)' }}>
                {address
                  ? 'No transactions found on this network yet.'
                  : 'Connect a wallet to inspect Horizon history.'}
              </p>
            ) : (
              <div className="mt-4 divide-y" style={{ borderColor: 'var(--color-rule)' }}>
                {transactions.map((tx) => (
                  <div
                    key={tx.hash}
                    className="flex flex-wrap items-center justify-between gap-2 py-3.5 text-sm"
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
            )}
          </section>

          <section className="coral-stock p-6 sm:p-7 lg:col-span-4">
            <h2 className="font-display text-xl" style={{ color: 'var(--color-print)' }}>
              Key custody
            </h2>
            {walletMode === 'embedded' ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                  Your ephemeral Testnet demo key lives only in this tab&apos;s sessionStorage and
                  is restricted to Testnet. Use Freighter for Mainnet funds.
                </p>
                <div
                  className="fig rounded-[6px] border p-3 text-xs break-all"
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
                  style={{ minHeight: 38, padding: '0 14px', fontSize: '0.8125rem' }}
                >
                  {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showSecret ? 'Hide secret' : 'Reveal Testnet secret'}
                </button>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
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
