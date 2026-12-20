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

function splitNum(v: string): { whole: string; frac: string } {
  const [w, f = '00'] = v.split('.');
  return { whole: w, frac: f };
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
  const [sendMemo, setSendMemo] = useState('StelPay Transfer');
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
        memo: 'StelPay Deposit',
      })
    : '';

  const usdc = splitNum(balances.usdc);
  const xlm = splitNum(balances.xlm);

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
      {/* Header & Account Balances */}
      <section className="dusk-panel p-6 sm:p-8">
        {!address ? (
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <h1 className="font-display text-3xl font-medium" style={{ color: 'var(--color-ink)' }}>
                Wallet workspace
              </h1>
              <p className="mt-2 max-w-xl text-sm" style={{ color: 'var(--color-muted)' }}>
                Connect Freighter for Stellar Mainnet USDC and XLM, or open an ephemeral Testnet
                demo wallet pre-funded by Friendbot.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              className="dusk-btn-primary shrink-0"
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
                  <span
                    className="rounded-full px-3 py-0.5 text-xs font-medium capitalize"
                    style={{
                      background: 'color-mix(in oklab, var(--color-accent) 16%, transparent)',
                      color: 'var(--color-accent)',
                    }}
                  >
                    Stellar {network}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(address).catch(() => {});
                      setCopiedAddr(true);
                      setTimeout(() => setCopiedAddr(false), 1600);
                    }}
                    className="inline-flex items-center gap-1.5 font-mono text-xs"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    {shortKey(address, 8, 6)}
                    {copiedAddr ? (
                      <Check className="h-3.5 w-3.5" style={{ color: 'var(--color-accent)' }} />
                    ) : (
                      <Copy className="h-3.5 w-3.5" style={{ color: 'var(--color-muted)' }} />
                    )}
                  </button>
                </div>

                <div className="mt-5 flex flex-wrap items-baseline gap-10">
                  <div>
                    <div className="text-xs" style={{ color: 'var(--color-muted)' }}>
                      Circle USDC
                    </div>
                    <div className="mt-1 font-display text-4xl font-medium num" style={{ color: 'var(--color-ink)' }}>
                      ${usdc.whole}
                      <span className="text-2xl" style={{ color: 'var(--color-muted)' }}>.{usdc.frac}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs" style={{ color: 'var(--color-muted)' }}>
                      Native XLM
                    </div>
                    <div className="mt-1 font-display text-4xl font-medium num" style={{ color: 'var(--color-ink-2)' }}>
                      {xlm.whole}
                      <span className="text-2xl" style={{ color: 'var(--color-muted)' }}>.{xlm.frac}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void refreshAccount()}
                  disabled={loadingAccount}
                  className="dusk-btn-ghost"
                  style={{ minHeight: 38, padding: '0 14px', fontSize: '0.875rem' }}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingAccount ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                {network === 'testnet' && !funded ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleFriendbot()}
                    className="dusk-btn-primary"
                    style={{ minHeight: 38, padding: '0 16px', fontSize: '0.875rem' }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Fund 10,000 XLM
                  </button>
                ) : null}
                {funded && !balances.hasUsdcTrustline ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleEnableUsdc()}
                    className="dusk-btn-primary"
                    style={{ minHeight: 38, padding: '0 16px', fontSize: '0.875rem' }}
                  >
                    Enable USDC trustline
                  </button>
                ) : null}
              </div>
            </div>

            {friendbotMsg ? (
              <div
                className="rounded-xl px-4 py-2.5 text-xs"
                style={{
                  background: 'color-mix(in oklab, var(--color-accent) 12%, transparent)',
                  color: 'var(--color-accent)',
                }}
              >
                {friendbotMsg}
              </div>
            ) : null}
            {trustMsg ? (
              <div
                className="rounded-xl px-4 py-2.5 text-xs"
                style={{
                  background: 'color-mix(in oklab, var(--color-accent-2) 12%, transparent)',
                  color: 'var(--color-accent-2)',
                }}
              >
                {trustMsg}
              </div>
            ) : null}

            {/* SEP-2 Tag Registration Row */}
            <form
              onSubmit={(e) => void handleClaimHandle(e)}
              className="flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <span className="text-sm font-medium" style={{ color: 'var(--color-ink-2)' }}>
                Claim tag
              </span>
              <div
                className="flex items-center rounded-xl px-3"
                style={{ background: 'var(--color-paper)', border: '1px solid var(--color-rule)' }}
              >
                <input
                  type="text"
                  value={claimHandle}
                  onChange={(e) => setClaimHandle(e.target.value)}
                  placeholder="yourname"
                  className="w-32 bg-transparent py-2 font-mono text-xs focus:outline-none"
                  style={{ color: 'var(--color-ink)' }}
                />
                <span className="font-mono text-xs" style={{ color: 'var(--color-muted)' }}>
                  *stelpay.xyz
                </span>
              </div>
              <input
                type="text"
                value={claimName}
                onChange={(e) => setClaimName(e.target.value)}
                placeholder="Display name"
                className="dusk-input max-w-[200px]"
                style={{ minHeight: 38, fontSize: '0.875rem' }}
              />
              <button
                type="submit"
                disabled={!claimHandle.trim()}
                className="dusk-btn-ghost"
                style={{ minHeight: 38, padding: '0 16px', fontSize: '0.875rem' }}
              >
                Register
              </button>
              {claimStatus ? (
                <span className="text-xs" style={{ color: 'var(--color-accent)' }}>
                  {claimStatus}
                </span>
              ) : null}
            </form>
          </div>
        )}
      </section>

      {/* Dusk Ruled Tab Bar (never boxed segments) */}
      <div
        className="mt-8 flex gap-6 overflow-x-auto border-b"
        style={{ borderColor: 'var(--color-rule)' }}
      >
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
              onClick={() => setTab(item.id)}
              className="relative flex items-center gap-2 whitespace-nowrap pb-3.5 text-sm font-medium transition-colors"
              style={{ color: active ? 'var(--color-ink)' : 'var(--color-muted)' }}
            >
              <Icon
                className="h-4 w-4"
                style={{ color: active ? 'var(--color-accent)' : 'var(--color-muted)' }}
              />
              {item.label}
              {active ? (
                <span
                  className="absolute inset-x-0 bottom-0 h-[2px] rounded-full"
                  style={{ background: 'var(--color-accent)' }}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* TAB 1: DEPOSIT */}
      {tab === 'deposit' ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <section className="dusk-panel p-6 lg:col-span-7">
            <h2 className="font-display text-2xl font-medium" style={{ color: 'var(--color-ink)' }}>
              African bank and mobile money to USDC
            </h2>
            <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
              Direct settlement to native Stellar Mainnet Circle USDC via Switch stellar:usdc.
            </p>

            <form onSubmit={(e) => void handleCreateDeposit(e)} className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="dep-country" className="block text-sm" style={{ color: 'var(--color-ink-2)' }}>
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
                    className="dusk-input mt-1.5"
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
                      <option
                        key={c.code}
                        value={c.code}
                        style={{ background: '#181b24', color: '#f5f4f0' }}
                      >
                        {c.name} ({c.currency})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="dep-amount" className="block text-sm" style={{ color: 'var(--color-ink-2)' }}>
                    Amount ({depQuote?.currency || 'NGN'})
                  </label>
                  <input
                    id="dep-amount"
                    type="number"
                    min={1}
                    value={depAmount}
                    onChange={(e) => setDepAmount(e.target.value)}
                    className="dusk-input mt-1.5 font-mono num"
                  />
                </div>
              </div>

              {depQuote ? (
                <div
                  className="flex items-baseline justify-between border-t pt-4"
                  style={{ borderColor: 'var(--color-rule)' }}
                >
                  <div>
                    <div className="text-xs" style={{ color: 'var(--color-muted)' }}>
                      Estimated Mainnet USDC
                    </div>
                    <div className="mt-0.5 font-display text-3xl font-medium num" style={{ color: 'var(--color-ink)' }}>
                      {depQuote.destinationAmount.toFixed(2)} USDC
                    </div>
                  </div>
                  <div className="font-mono text-xs num" style={{ color: 'var(--color-muted)' }}>
                    1 USDC ≈ {depQuote.rate.toLocaleString()} {depQuote.currency}
                  </div>
                </div>
              ) : null}

              {depError ? (
                <div
                  className="rounded-xl px-4 py-2.5 text-sm"
                  style={{
                    background: 'color-mix(in oklab, var(--color-accent-2) 14%, transparent)',
                    color: 'var(--color-accent-2)',
                  }}
                >
                  {depError}
                </div>
              ) : null}

              <button type="submit" disabled={depBusy} className="dusk-btn-primary w-full">
                {depBusy
                  ? 'Generating deposit details…'
                  : address
                    ? 'Generate deposit instructions'
                    : 'Connect wallet to deposit'}
              </button>
            </form>

            {depResult ? (
              <div
                className="mt-5 rounded-xl p-4 text-sm"
                style={{
                  background: 'color-mix(in oklab, var(--color-accent) 10%, transparent)',
                  border: '1px solid color-mix(in oklab, var(--color-accent) 26%, transparent)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium" style={{ color: 'var(--color-ink)' }}>
                    Reference <span className="font-mono">{depResult.reference}</span>
                  </span>
                  <span className="text-xs" style={{ color: 'var(--color-accent)' }}>
                    {depResult.live ? 'Live Switch' : 'Sandbox preview'}
                  </span>
                </div>
                <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                  <div>
                    <dt style={{ color: 'var(--color-muted)' }}>Bank</dt>
                    <dd className="mt-0.5 font-medium" style={{ color: 'var(--color-ink)' }}>
                      {depResult.bankName}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: 'var(--color-muted)' }}>Account number</dt>
                    <dd className="mt-0.5 font-mono" style={{ color: 'var(--color-ink)' }}>
                      {depResult.accountNumber}
                    </dd>
                  </div>
                  <div>
                    <dt style={{ color: 'var(--color-muted)' }}>Beneficiary</dt>
                    <dd className="mt-0.5" style={{ color: 'var(--color-ink)' }}>
                      {depResult.accountName}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}
          </section>

          {/* Bone Well for Direct Stellar SEP-7 QR */}
          <section className="dusk-well p-6 lg:col-span-5">
            <h2 className="font-display text-2xl font-medium" style={{ color: 'var(--color-well-ink)' }}>
              Direct Stellar QR
            </h2>
            <p className="mt-1 text-sm" style={{ color: 'var(--color-well-muted)' }}>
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
                    className="mt-4 break-all text-center font-mono text-xs"
                    style={{ color: 'var(--color-well-muted)' }}
                  >
                    {address}
                  </p>
                </>
              ) : (
                <div className="py-10 text-center text-sm" style={{ color: 'var(--color-well-muted)' }}>
                  Connect a wallet to generate your Stellar receive QR.
                </div>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 2: SEND & HORIZON DEX */}
      {tab === 'send' ? (
        <section className="dusk-panel mt-6 max-w-2xl p-6 sm:p-7">
          <h2 className="font-display text-2xl font-medium" style={{ color: 'var(--color-ink)' }}>
            Send with Confirmation of Payee
          </h2>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
            Resolve human-readable tags before signing, or pay USDC invoices from your XLM balance
            through Stellar Horizon DEX.
          </p>

          <form onSubmit={(e) => void handleSendSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="send-to" className="block text-sm" style={{ color: 'var(--color-ink-2)' }}>
                Recipient tag or Stellar key
              </label>
              <input
                id="send-to"
                type="text"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                placeholder="kola_shop or G…"
                className="dusk-input mt-1.5 font-mono text-sm"
              />
              {resolvedPayee ? (
                <div
                  className="mt-2.5 flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs"
                  style={{
                    background: resolvedPayee.verified
                      ? 'color-mix(in oklab, var(--color-accent) 12%, transparent)'
                      : 'color-mix(in oklab, var(--color-accent-2) 12%, transparent)',
                    color: resolvedPayee.verified
                      ? 'var(--color-accent)'
                      : 'var(--color-accent-2)',
                  }}
                >
                  <span className="flex items-center gap-2">
                    {resolvedPayee.verified ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      <strong>{resolvedPayee.displayName}</strong>{' '}
                      <span className="font-mono opacity-80">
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
                <label htmlFor="send-asset" className="block text-sm" style={{ color: 'var(--color-ink-2)' }}>
                  Asset
                </label>
                <select
                  id="send-asset"
                  value={sendAsset}
                  onChange={(e) => setSendAsset(e.target.value as 'XLM' | 'USDC')}
                  className="dusk-input mt-1.5"
                >
                  <option value="XLM" style={{ background: '#181b24', color: '#f5f4f0' }}>
                    XLM (Native Stellar)
                  </option>
                  <option value="USDC" style={{ background: '#181b24', color: '#f5f4f0' }}>
                    USDC (Circle Stellar)
                  </option>
                </select>
              </div>

              <div>
                <label htmlFor="send-amt" className="block text-sm" style={{ color: 'var(--color-ink-2)' }}>
                  Amount ({sendAsset})
                </label>
                <input
                  id="send-amt"
                  type="number"
                  step="any"
                  min="0.01"
                  value={sendAmount}
                  onChange={(e) => setSendAmount(e.target.value)}
                  className="dusk-input mt-1.5 font-mono num"
                />
              </div>
            </div>

            {sendAsset === 'USDC' ? (
              <div
                className="border-t pt-4"
                style={{ borderColor: 'var(--color-rule)' }}
              >
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={usePathAutoFx}
                    onChange={(e) => setUsePathAutoFx(e.target.checked)}
                    className="mt-1 h-4 w-4"
                    style={{ accentColor: 'var(--color-accent)' }}
                  />
                  <div>
                    <div className="text-sm font-medium" style={{ color: 'var(--color-ink)' }}>
                      Pay with XLM so recipient gets exact {sendAmount} USDC
                    </div>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                      Uses Stellar Horizon DEX strict-receive path payment in one atomic ledger tx.
                    </p>
                  </div>
                </label>
                {usePathAutoFx && pathQuote ? (
                  <p className="mt-2.5 pl-7 font-mono text-xs num" style={{ color: 'var(--color-accent)' }}>
                    {pathQuote.available && pathQuote.sourceXlm
                      ? `Live DEX quote: ~${pathQuote.sourceXlm} XLM (max ${pathQuote.maxSourceXlmWithSlippage} XLM)`
                      : pathQuote.note || 'Checking Horizon DEX…'}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div>
              <label htmlFor="send-memo" className="block text-sm" style={{ color: 'var(--color-ink-2)' }}>
                Ledger memo (up to 28 bytes)
              </label>
              <input
                id="send-memo"
                type="text"
                maxLength={28}
                value={sendMemo}
                onChange={(e) => setSendMemo(e.target.value)}
                className="dusk-input mt-1.5"
              />
            </div>

            <button type="submit" disabled={sendBusy} className="dusk-btn-primary w-full">
              {sendBusy
                ? 'Signing and broadcasting…'
                : address
                  ? `Send ${sendAmount} ${sendAsset} on ${network}`
                  : 'Connect wallet to send'}
            </button>

            {sendFeedback ? (
              <div
                className="rounded-xl px-4 py-3 text-sm"
                style={{
                  background: sendFeedback.ok
                    ? 'color-mix(in oklab, var(--color-accent) 12%, transparent)'
                    : 'color-mix(in oklab, var(--color-accent-2) 14%, transparent)',
                  color: sendFeedback.ok ? 'var(--color-accent)' : 'var(--color-accent-2)',
                }}
              >
                {sendFeedback.ok && sendFeedback.txHash ? (
                  <div className="flex items-center justify-between gap-2">
                    <span>Confirmed on Stellar ledger.</span>
                    <a
                      href={sendFeedback.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs underline"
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
        <section className="dusk-panel mt-6 max-w-2xl p-6 sm:p-7">
          <h2 className="font-display text-2xl font-medium" style={{ color: 'var(--color-ink)' }}>
            Withdraw USDC to 360+ Nigerian banks
          </h2>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--color-muted)' }}>
            Verify NUBAN account holder name live before initiating Switch Stellar USDC cash-out.
          </p>

          <div className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="wd-bank" className="block text-sm" style={{ color: 'var(--color-ink-2)' }}>
                  Bank
                </label>
                <select
                  id="wd-bank"
                  value={bankCode}
                  onChange={(e) => {
                    setBankCode(e.target.value);
                    setAcctHolder(null);
                  }}
                  className="dusk-input mt-1.5"
                >
                  {banks.map((b) => (
                    <option
                      key={b.code}
                      value={b.code}
                      style={{ background: '#181b24', color: '#f5f4f0' }}
                    >
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="wd-acct" className="block text-sm" style={{ color: 'var(--color-ink-2)' }}>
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
                    className="dusk-input font-mono"
                  />
                  <button
                    type="button"
                    disabled={acctNumber.length !== 10 || acctLookupBusy}
                    onClick={() => void handleBankLookup()}
                    className="dusk-btn-ghost shrink-0"
                    style={{ minHeight: 46, padding: '0 16px' }}
                  >
                    {acctLookupBusy ? 'Checking…' : 'Verify'}
                  </button>
                </div>
              </div>
            </div>

            {acctHolder ? (
              <div
                className="rounded-xl px-4 py-2.5 text-xs font-medium"
                style={{
                  background: 'color-mix(in oklab, var(--color-accent) 12%, transparent)',
                  color: 'var(--color-accent)',
                }}
              >
                Account holder: {acctHolder}
              </div>
            ) : null}

            <div>
              <label htmlFor="wd-usdc" className="block text-sm" style={{ color: 'var(--color-ink-2)' }}>
                Amount (USDC)
              </label>
              <input
                id="wd-usdc"
                type="number"
                min="1"
                value={wdUsdc}
                onChange={(e) => setWdUsdc(e.target.value)}
                className="dusk-input mt-1.5 font-mono num"
              />
            </div>

            {wdQuote ? (
              <div
                className="flex items-baseline justify-between border-t pt-4"
                style={{ borderColor: 'var(--color-rule)' }}
              >
                <div>
                  <div className="text-xs" style={{ color: 'var(--color-muted)' }}>
                    Estimated bank payout
                  </div>
                  <div className="mt-0.5 font-display text-3xl font-medium num" style={{ color: 'var(--color-ink)' }}>
                    ₦{wdQuote.destinationAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="font-mono text-xs num" style={{ color: 'var(--color-muted)' }}>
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
              className="dusk-btn-primary w-full"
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
          <section className="dusk-panel p-6 lg:col-span-8">
            <h2 className="font-display text-2xl font-medium" style={{ color: 'var(--color-ink)' }}>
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
                      <div className="font-medium num" style={{ color: 'var(--color-ink)' }}>
                        Ledger #{tx.ledger.toLocaleString()} ({tx.operationCount} op
                        {tx.operationCount > 1 ? 's' : ''})
                        {tx.memo ? ` — ${tx.memo}` : ''}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--color-muted)' }}>
                        {new Date(tx.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <a
                      href={tx.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      {shortKey(tx.hash, 8, 6)}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="dusk-panel p-6 lg:col-span-4">
            <h2 className="font-display text-xl font-medium" style={{ color: 'var(--color-ink)' }}>
              Key custody
            </h2>
            {walletMode === 'embedded' ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-muted)' }}>
                  Your ephemeral Testnet demo key lives only in this tab&apos;s sessionStorage and
                  is restricted to Testnet. Use Freighter for Mainnet funds.
                </p>
                <div
                  className="rounded-xl p-3 font-mono text-xs break-all"
                  style={{
                    background: 'var(--color-paper)',
                    border: '1px solid var(--color-rule)',
                    color: 'var(--color-ink-2)',
                  }}
                >
                  {showSecret
                    ? exportEmbeddedSecret() || 'No active session key.'
                    : 'S•••••••••••••••••••••••••••••••••••••••••••••••••••••••'}
                </div>
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="dusk-btn-ghost"
                  style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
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
