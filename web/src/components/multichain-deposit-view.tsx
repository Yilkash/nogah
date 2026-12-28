'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';
import { CustomSelect } from '@/components/custom-select';
import { QrCodeBox } from '@/components/qr-code-box';
import {
  STELLAR_MULTICHAIN_RAILS,
  type StellarMultichainRail,
} from '@/lib/multichain-rails';

interface ActiveDepositSession {
  railId: string;
  chain: string;
  token: string;
  depositAddress: string;
  amountIn: string;
  expectedUsdc: number;
  timeEstimate: number;
  deadline: string;
  recipient: string;
  status: 'waiting' | 'processing' | 'completed' | 'failed';
  destinationTxHash: string | null;
  amountOutFormatted: string | null;
  refundReason: string | null;
}

export interface MultichainDepositViewProps {
  /** Logged-in user's Stellar Mainnet address (used in Deposit mode). */
  userStellarAddress?: string | null;
  /** Lock amount in USD for Checkout mode (hides amount input & presets). */
  lockedAmountUsd?: number;
  /** Lock recipient G… address for Checkout mode (merchant wallet). */
  lockedRecipient?: string;
  /** Called once USDC lands on Stellar Mainnet. */
  onSettled?: (info: {
    txHash: string;
    chain: string;
    token: string;
    amountUsdc: number;
  }) => void;
  /** Optional callback to jump straight back to dashboard after deposit. */
  onGoToDashboard?: () => void;
}

export function MultichainDepositView({
  userStellarAddress,
  lockedAmountUsd,
  lockedRecipient,
  onSettled,
  onGoToDashboard,
}: MultichainDepositViewProps) {
  const isCheckout = Boolean(lockedAmountUsd && lockedAmountUsd > 0);
  const [railId, setRailId] = useState<string>('base-usdc');
  const [amount, setAmount] = useState<string>(
    isCheckout ? Number(lockedAmountUsd).toFixed(2) : '10'
  );
  const [destInput, setDestInput] = useState<string>(
    lockedRecipient || userStellarAddress || ''
  );
  const [refundInput, setRefundInput] = useState<string>('');
  const [showRefundField, setShowRefundField] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<ActiveDepositSession | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const [sentClicked, setSentClicked] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const detectedAtRef = useRef<number | null>(null);
  const settledRef = useRef(false);

  const activeRail: StellarMultichainRail =
    STELLAR_MULTICHAIN_RAILS.find((r) => r.id === railId) ||
    STELLAR_MULTICHAIN_RAILS[0];

  useEffect(() => {
    if (lockedAmountUsd && lockedAmountUsd > 0) {
      setAmount(lockedAmountUsd.toFixed(2));
    }
  }, [lockedAmountUsd]);

  useEffect(() => {
    if (lockedRecipient) {
      setDestInput(lockedRecipient);
    } else if (userStellarAddress) {
      setDestInput(userStellarAddress);
    }
  }, [lockedRecipient, userStellarAddress]);

  useEffect(() => {
    if (!session) {
      detectedAtRef.current = null;
      return;
    }
    if (session.status === 'processing' && !detectedAtRef.current) {
      detectedAtRef.current = Date.now();
    }
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [session]);

  const pollStatus = useCallback(
    async (addr: string, expectedRecipient: string) => {
      setPolling(true);
      try {
        const qs = new URLSearchParams({
          depositAddress: addr,
          expectedRecipient,
        });
        const res = await fetch(
          `/api/stellar/multichain-deposit?${qs.toString()}`,
          { cache: 'no-store' }
        );
        const data = (await res.json()) as {
          ok?: boolean;
          normalized?: 'waiting' | 'processing' | 'completed' | 'failed';
          destinationTxHash?: string | null;
          amountOutFormatted?: string | null;
          refundReason?: string | null;
          recipientMatches?: boolean;
        };
        if (!res.ok || !data.ok || !data.normalized) return;

        // For checkout, never mark completed if recipient/asset mismatched or Stellar tx hash is still pending
        const hasRealStellarHash = Boolean(
          data.destinationTxHash && /^[a-f0-9]{64}$/i.test(data.destinationTxHash)
        );
        const effectiveStatus: ActiveDepositSession['status'] =
          data.normalized === 'completed' && data.recipientMatches === false
            ? 'failed'
            : data.normalized === 'completed' && isCheckout && !hasRealStellarHash
              ? 'processing'
              : data.normalized;

        setSession((prev) => {
          if (!prev || prev.depositAddress !== addr) return prev;
          return {
            ...prev,
            status: effectiveStatus,
            destinationTxHash: data.destinationTxHash ?? prev.destinationTxHash,
            amountOutFormatted: data.amountOutFormatted ?? prev.amountOutFormatted,
            refundReason:
              data.recipientMatches === false
                ? 'Destination recipient mismatch — please start a fresh payment.'
                : (data.refundReason ?? prev.refundReason),
          };
        });
      } catch {
        // Ignore transient polling errors
      } finally {
        setPolling(false);
      }
    },
    [isCheckout]
  );

  // Fire onSettled cleanly outside the React state updater
  useEffect(() => {
    if (!session || session.status !== 'completed' || settledRef.current) return;
    if (isCheckout && (!session.destinationTxHash || !/^[a-f0-9]{64}$/i.test(session.destinationTxHash))) {
      return;
    }
    settledRef.current = true;
    const outAmt =
      Number(session.amountOutFormatted || session.expectedUsdc) ||
      session.expectedUsdc;
    onSettled?.({
      txHash: session.destinationTxHash || '',
      chain: session.chain,
      token: session.token,
      amountUsdc: outAmt,
    });
  }, [session, isCheckout, onSettled]);

  useEffect(() => {
    if (!session) return;
    if (session.status === 'completed' || session.status === 'failed') return;
    const intervalMs = sentClicked || session.status === 'processing' ? 4000 : 8000;
    const id = window.setInterval(() => {
      void pollStatus(session.depositAddress, session.recipient);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [session, sentClicked, pollStatus]);

  async function copyVal(key: string, val: string) {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard error
    }
  }

  async function handleGenerateAddress() {
    setError(null);
    const num = Number(amount);
    if (!Number.isFinite(num) || num < activeRail.minUsd) {
      setError(`Minimum on ${activeRail.chain} (${activeRail.token}) is $${activeRail.minUsd}.`);
      return;
    }
    const targetRecipient = (lockedRecipient || destInput || userStellarAddress || '').trim();
    if (!targetRecipient) {
      setError('Connect your Stellar wallet first to receive USDC.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/stellar/multichain-deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          railId: activeRail.id,
          amount: Number(num.toFixed(2)),
          recipient: targetRecipient,
          refundAddress: refundInput.trim() || undefined,
          mode: isCheckout ? 'checkout' : 'deposit',
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        deposit?: {
          railId: string;
          chain: string;
          token: string;
          depositAddress: string;
          amountIn: string;
          expectedUsdc: number;
          timeEstimate: number;
          deadline: string;
          recipient: string;
        };
      };

      if (!res.ok || !data.ok || !data.deposit) {
        throw new Error(data.error || 'Could not generate deposit address.');
      }

      settledRef.current = false;
      setSentClicked(false);
      setSession({
        ...data.deposit,
        status: 'waiting',
        destinationTxHash: null,
        amountOutFormatted: null,
        refundReason: null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start deposit.');
    } finally {
      setBusy(false);
    }
  }

  function resetSession() {
    setSession(null);
    setSentClicked(false);
    setError(null);
    settledRef.current = false;
  }

  if (session) {
    if (session.status === 'completed') {
      const receivedUsdc =
        Number(session.amountOutFormatted || session.expectedUsdc) ||
        session.expectedUsdc;
      const explorerUrl = session.destinationTxHash
        ? `https://stellar.expert/explorer/public/tx/${session.destinationTxHash}`
        : `https://stellar.expert/explorer/public/account/${session.recipient}`;

      return (
        <div className="space-y-4 py-3 text-center">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
            style={{ background: '#ecfdf5', color: '#059669' }}
          >
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h3
              className="font-display text-xl font-semibold"
              style={{ color: 'var(--color-ink)' }}
            >
              {isCheckout ? 'Payment complete' : 'Deposit complete'}
            </h3>
            <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
              <strong className="fig" style={{ color: 'var(--color-ink)' }}>
                {receivedUsdc.toFixed(2)} USDC
              </strong>{' '}
              delivered from {session.chain} directly to Stellar Mainnet.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <a
              href={explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="coral-btn-card"
            >
              <span>View on Stellar Expert</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            {onGoToDashboard ? (
              <button
                type="button"
                onClick={onGoToDashboard}
                className="coral-btn-ink"
              >
                <span>Go to dashboard</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : !isCheckout ? (
              <button
                type="button"
                onClick={resetSession}
                className="coral-btn-ink"
              >
                New deposit
              </button>
            ) : null}
          </div>
        </div>
      );
    }

    let countdownLabel: string | null = null;
    if (session.status === 'processing' && detectedAtRef.current) {
      const estTotal = Math.max(25, session.timeEstimate || 35);
      const elapsed = Math.floor((nowMs - detectedAtRef.current) / 1000);
      const rem = Math.max(0, estTotal - elapsed);
      countdownLabel = rem > 0 ? `Est. ~${rem}s` : 'Finalizing…';
    } else if (session.deadline) {
      const remSec = Math.max(0, Math.floor((Date.parse(session.deadline) - nowMs) / 1000));
      if (Number.isFinite(remSec)) {
        const h = Math.floor(remSec / 3600);
        const m = Math.floor((remSec % 3600) / 60);
        const s = remSec % 60;
        const pad = (n: number) => String(n).padStart(2, '0');
        countdownLabel =
          remSec <= 0
            ? 'Expired'
            : h > 0
              ? `Expires ${h}:${pad(m)}:${pad(s)}`
              : `Expires ${pad(m)}:${pad(s)}`;
      }
    }

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={resetSession}
            className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:underline"
            style={{ color: 'var(--color-ink-2)' }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{isCheckout ? 'Change network' : 'Change network or amount'}</span>
          </button>

          <div className="flex items-center gap-1.5">
            {countdownLabel ? (
              <span
                className="rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
                style={{
                  borderColor: 'var(--color-rule)',
                  background: 'var(--color-cotton)',
                  color: 'var(--color-ink)',
                }}
              >
                {countdownLabel}
              </span>
            ) : null}
            <span
              className="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              style={{
                borderColor: 'var(--color-rule)',
                background: 'var(--color-paper)',
                color: 'var(--color-ink-2)',
              }}
            >
              {session.chain} · {session.token}
            </span>
          </div>
        </div>

        <div
          className="rounded-2xl border p-4 flex flex-col sm:flex-row items-center gap-4"
          style={{
            borderColor: 'var(--color-rule)',
            background: 'var(--color-paper)',
          }}
        >
          <div className="shrink-0">
            <QrCodeBox value={session.depositAddress} size={132} />
          </div>

          <div className="min-w-0 flex-1 space-y-3 w-full">
            <div>
              <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                Send exactly on {session.chain}
              </p>
              <div className="mt-0.5 flex items-center justify-between gap-2">
                <p
                  className="text-lg font-bold tabular-nums"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {session.amountIn} {session.token}
                </p>
                <button
                  type="button"
                  onClick={() => void copyVal('amt', session.amountIn)}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  style={{
                    borderColor: 'var(--color-rule)',
                    background: 'var(--color-cotton)',
                    color: 'var(--color-ink)',
                  }}
                >
                  {copiedKey === 'amt' ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedKey === 'amt' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <p className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
                {isCheckout ? 'Merchant receives' : 'You receive'} ≈{' '}
                <strong style={{ color: 'var(--color-ink)' }}>
                  {session.expectedUsdc.toFixed(2)} USDC
                </strong>{' '}
                on Stellar Mainnet
              </p>
            </div>

            <div
              className="border-t pt-2.5"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                One-time {session.chain} deposit address
              </p>
              <div
                className="mt-1 flex items-center justify-between gap-2 rounded-xl border px-3 py-2"
                style={{
                  borderColor: 'var(--color-rule)',
                  background: 'var(--color-cotton)',
                }}
              >
                <span
                  className="font-mono text-xs break-all"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {session.depositAddress}
                </span>
                <button
                  type="button"
                  onClick={() => void copyVal('addr', session.depositAddress)}
                  className="coral-btn-ink shrink-0"
                  style={{ minHeight: 28, padding: '0 10px', fontSize: '0.6875rem' }}
                >
                  {copiedKey === 'addr' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {session.status === 'failed' ? (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
            style={{
              background: '#fef2f2',
              borderColor: '#fecaca',
              color: '#991b1b',
            }}
          >
            <span>
              {session.refundReason ||
                'Deposit expired or could not be completed. Do not send to this address.'}
            </span>
            <button
              type="button"
              onClick={resetSession}
              className="coral-btn-ink"
              style={{ minHeight: 28, padding: '0 12px', fontSize: '0.75rem' }}
            >
              Start again
            </button>
          </div>
        ) : (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
            style={{
              borderColor: 'var(--color-rule)',
              background: 'var(--color-paper)',
              color: 'var(--color-ink-2)',
            }}
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>
                {session.status === 'processing'
                  ? 'Deposit detected — delivering USDC to Stellar…'
                  : sentClicked
                    ? 'Watching network for your transfer…'
                    : `Waiting for ${session.amountIn} ${session.token} on ${session.chain}…`}
              </span>
            </span>

            <div className="flex items-center gap-2">
              {session.status === 'waiting' ? (
                <button
                  type="button"
                  onClick={resetSession}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  style={{
                    borderColor: 'var(--color-rule)',
                    background: 'var(--color-cotton)',
                    color: 'var(--color-ink-2)',
                  }}
                >
                  <X className="h-3 w-3" />
                  <span>Cancel</span>
                </button>
              ) : null}
              <button
                type="button"
                disabled={polling}
                onClick={() => {
                  setSentClicked(true);
                  void pollStatus(session.depositAddress, session.recipient);
                }}
                className="coral-btn-ink"
                style={{ minHeight: 30, padding: '0 12px', fontSize: '0.75rem' }}
              >
                {polling ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>Checking…</span>
                  </>
                ) : session.status === 'waiting' ? (
                  <span>I have sent it</span>
                ) : (
                  <span>Refresh</span>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const numericAmt = Number(amount);
  const belowMin = !Number.isFinite(numericAmt) || numericAmt < activeRail.minUsd;
  const presets = [5, 10, 25, 50];

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between">
          <label
            htmlFor="stellar-multichain-rail"
            className="block text-xs font-medium"
            style={{ color: 'var(--color-ink-2)' }}
          >
            Source network &amp; token
          </label>
          <span className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
            {STELLAR_MULTICHAIN_RAILS.length} live rails · direct to Stellar
          </span>
        </div>
        <div className="mt-1.5">
          <CustomSelect
            id="stellar-multichain-rail"
            ariaLabel="Source network and token"
            value={railId}
            minHeight={48}
            onChange={(nextId) => {
              setRailId(nextId);
              setError(null);
            }}
            options={STELLAR_MULTICHAIN_RAILS.map((r) => ({
              value: r.id,
              badge: r.badge,
              label: `${r.chain} · ${r.token}`,
              sublabel: `${r.networkLabel} · ${r.etaLabel} · Min $${r.minUsd}`,
              rightTag: r.token,
            }))}
          />
        </div>
      </div>

      {!isCheckout ? (
        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="stellar-multichain-amount"
              className="block text-xs font-medium"
              style={{ color: 'var(--color-ink-2)' }}
            >
              Amount to deposit
            </label>
            <span className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
              Min ${activeRail.minUsd} · Settles as Circle USDC
            </span>
          </div>
          <div
            className="mt-1.5 flex items-center gap-2 rounded-xl border px-3.5 py-2.5"
            style={{
              borderColor: 'var(--color-rule)',
              background: 'var(--color-cotton)',
            }}
          >
            <span
              className="text-base font-semibold select-none"
              style={{ color: 'var(--color-muted)' }}
            >
              $
            </span>
            <input
              id="stellar-multichain-amount"
              type="number"
              inputMode="decimal"
              min={activeRail.minUsd}
              step="1"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError(null);
              }}
              placeholder={String(activeRail.defaultUsd)}
              className="w-full min-w-0 bg-transparent text-xl font-bold tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              style={{ color: 'var(--color-ink)' }}
            />
            <span
              className="rounded-md px-2 py-1 font-mono text-[11px] font-semibold"
              style={{
                background: 'var(--color-paper)',
                color: 'var(--color-ink-2)',
              }}
            >
              {activeRail.token}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {presets.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setAmount(String(p));
                  setError(null);
                }}
                className="rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer"
                style={
                  numericAmt === p
                    ? {
                        background: 'var(--color-ink)',
                        borderColor: 'var(--color-ink)',
                        color: 'var(--color-cotton)',
                      }
                    : {
                        background: 'var(--color-cotton)',
                        borderColor: 'var(--color-rule)',
                        color: 'var(--color-ink-2)',
                      }
                }
              >
                ${p}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div>
        {activeRail.chainShort === 'SOL' ? (
          <label className="block text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
            Solana refund address (required for refunds)
          </label>
        ) : (
          <button
            type="button"
            onClick={() => setShowRefundField((v) => !v)}
            className="text-[11px] font-medium hover:underline cursor-pointer"
            style={{ color: 'var(--color-muted)' }}
          >
            {showRefundField
              ? `Hide ${activeRail.chain} refund address`
              : `+ Add ${activeRail.chain} refund address (recommended)`}
          </button>
        )}
        {showRefundField || activeRail.chainShort === 'SOL' ? (
          <input
            type="text"
            value={refundInput}
            onChange={(e) => {
              setRefundInput(e.target.value);
              setError(null);
            }}
            placeholder={
              activeRail.isEvm
                ? '0x… (your address if swap refunds)'
                : activeRail.chainShort === 'TRON'
                  ? 'T… (your TRON address if swap refunds)'
                  : 'Your Solana address if swap refunds'
            }
            className="mt-1.5 w-full rounded-xl border px-3 py-2 font-mono text-xs focus:outline-none"
            style={{
              borderColor: 'var(--color-rule)',
              background: 'var(--color-cotton)',
              color: 'var(--color-ink)',
            }}
          />
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border px-3.5 py-2.5 text-xs"
          style={{
            background: '#fef2f2',
            borderColor: '#fecaca',
            color: '#991b1b',
          }}
        >
          {error}
        </div>
      ) : null}

      <button
        type="button"
        disabled={busy || belowMin}
        onClick={() => void handleGenerateAddress()}
        className="coral-btn-ink w-full"
        style={{ minHeight: 46 }}
      >
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>
              {isCheckout
                ? `Preparing ${activeRail.chain} payment…`
                : `Generating ${activeRail.chain} deposit address…`}
            </span>
          </>
        ) : (
          <>
            <span>
              {isCheckout
                ? `Pay ${Number(amount).toFixed(2)} ${activeRail.token} on ${activeRail.chain}`
                : `Get ${activeRail.chain} (${activeRail.token}) deposit address`}
            </span>
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>
    </div>
  );
}
