'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  SquarePen,
  X,
} from 'lucide-react';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { CustomSelect } from '@/components/custom-select';
import { shortKey } from '@/lib/stellar';

interface ParsedResponse {
  ok: boolean;
  intent: {
    action: string;
    amount: number | null;
    currency: 'USDC' | 'XLM' | 'NGN';
    recipientHandle: string | null;
    summary: string;
  };
  payee: {
    handle: string;
    federationAddress: string;
    displayName: string;
    accountId: string;
    verified: boolean;
  } | null;
  guardrailVerdict: {
    allowed: boolean;
    violations: string[];
  };
}

interface ExecResult {
  busy: boolean;
  txHash?: string;
  explorerUrl?: string;
  error?: string;
}

type AssistantCard =
  | { type: 'capabilities' }
  | {
      type: 'live_rate';
      depositRate: number;
      withdrawRate: number | null;
    }
  | {
      type: 'shortcut';
      title: string;
      detail: string;
      href: string;
      cta: string;
    }
  | {
      type: 'proposal';
      parsed: ParsedResponse;
      exec?: ExecResult;
    };

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  card?: AssistantCard;
}

interface X402ChallengeState {
  busy: boolean;
  step: 'idle' | 'challenge' | 'quoted';
  httpStatus?: number;
  error?: string;
  resourceUrl?: string;
  payment?: {
    id: string;
    amountNgn: number;
    bankName: string;
    accountNumber: string;
    accountName: string;
    accountVerifiedLive?: boolean;
    rateNgnPerUsd: number;
    destinationBaseUsdc: number;
  };
  firstAccept?: Record<string, unknown>;
  quotedHint?: {
    errorReason: string;
    depositAddress: string;
    depositMemo?: string;
    amountInFormatted: string;
    symbol: string;
    timeEstimateSeconds: number;
    refundDeadline: string;
  };
}

const SUGGESTION_ROW_1 = [
  'What can you do?',
  "What's today's live rate?",
  'Deposit ₦16,000',
];

const SUGGESTION_ROW_2 = [
  'Pay 8 XLM to @kola_shop',
  'Hold 15 USDC in 60 min escrow for @mama_put',
];

const X402_ORIGIN_OPTIONS = [
  { id: 'stellar-xlm', label: 'Stellar XLM (MEMO)', sampleRefund: 'GBNYBOHANBEPFPXCPK2WDP4I6BV5XHIS5XNAQDCMRMO72B52V4MYJSED' },
  { id: 'stellar-usdc', label: 'Stellar USDC (MEMO)', sampleRefund: 'GBNYBOHANBEPFPXCPK2WDP4I6BV5XHIS5XNAQDCMRMO72B52V4MYJSED' },
  { id: 'arbitrum-usdc', label: 'Arbitrum USDC', sampleRefund: '0xc2eC7f941DA344A70203Efd433185A92641E4C1d' },
  { id: 'base-usdc', label: 'Base USDC', sampleRefund: '0xc2eC7f941DA344A70203Efd433185A92641E4C1d' },
  { id: 'solana-usdc', label: 'Solana USDC', sampleRefund: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
  { id: 'near-usdc', label: 'NEAR USDC', sampleRefund: 'nogah-agent.near' },
] as const;

const X402_SAMPLE_BANKS = [
  { code: '100004', name: 'OPay' },
  { code: '000013', name: 'GTBank' },
  { code: '090267', name: 'Kuda Bank' },
  { code: '000014', name: 'Access Bank' },
  { code: '000015', name: 'Zenith Bank' },
];

const INITIAL_SPENT_TODAY_XLM = 10;

export default function AiGuardPage() {
  const { address, network, setConnectModalOpen, sendPayment } = useStellarWallet();

  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);

  // Soroban spend policy state (editable via Sliders modal)
  const [maxPerTx, setMaxPerTx] = useState(25);
  const [dailyCap, setDailyCap] = useState(50);
  const [spentToday, setSpentToday] = useState(INITIAL_SPENT_TODAY_XLM);
  const [requireVerified, setRequireVerified] = useState(true);
  const [limitsModalOpen, setLimitsModalOpen] = useState(false);

  // Optional Cross-Chain x402 v2 Modal
  const [x402Open, setX402Open] = useState(false);
  const [x402Origin, setX402Origin] = useState<(typeof X402_ORIGIN_OPTIONS)[number]['id']>('stellar-xlm');
  const [x402BankCode, setX402BankCode] = useState('100004');
  const [x402AccountNumber, setX402AccountNumber] = useState('0000000000');
  const [x402AmountNgn, setX402AmountNgn] = useState('3500');
  const [x402RefundTo, setX402RefundTo] = useState(
    'GBNYBOHANBEPFPXCPK2WDP4I6BV5XHIS5XNAQDCMRMO72B52V4MYJSED'
  );
  const [x402State, setX402State] = useState<X402ChallengeState>({ busy: false, step: 'idle' });
  const [copiedCurl, setCopiedCurl] = useState(false);

  const scrollAnchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (messages.length > 0) {
      scrollAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, busy]);

  useEffect(() => {
    if (!limitsModalOpen && !x402Open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLimitsModalOpen(false);
        setX402Open(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [limitsModalOpen, x402Open]);

  async function handleSend(overridePrompt?: string) {
    const text = (overridePrompt ?? input).trim();
    if (!text || busy) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now().toString(36)}`,
      role: 'user',
      text,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setBusy(true);

    const lower = text.toLowerCase();

    try {
      // 1. Capabilities overview
      if (lower.includes('what can you do') || lower === 'help') {
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: 'I help you send Stellar USDC or XLM to verified tags, check live African FX rates, deposit via bank or Mobile Money, withdraw to Nigerian banks, and enforce your on-chain Soroban spend limits.',
            card: { type: 'capabilities' },
          },
        ]);
        return;
      }

      // 2. Live exchange rate lookup
      if (lower.includes('live rate') || lower.includes('exchange rate') || lower.includes('today')) {
        const [onRes, offRes] = await Promise.all([
          fetch('/api/switch/quote?direction=onramp&country=NG&asset=USDC&amount=16000')
            .then((r) => r.json())
            .catch(() => null),
          fetch('/api/switch/quote?direction=offramp&country=NG&asset=USDC&amount=10')
            .then((r) => r.json())
            .catch(() => null),
        ]);
        const depositRate = Number(onRes?.quote?.rate) || 1482.96;
        const withdrawRate = Number(offRes?.quote?.rate) || null;
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: `Here is today's live Stellar USDC settlement rate via Switch:`,
            card: { type: 'live_rate', depositRate, withdrawRate },
          },
        ]);
        return;
      }

      // 3. Deposit shortcut
      if (lower.startsWith('deposit') || lower.includes('fund my')) {
        const amtMatch = text.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
        const amt = amtMatch ? amtMatch[1] : '16000';
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: `Ready to fund your Stellar account with ₦${Number(amt).toLocaleString()} via Nigerian bank transfer or African Mobile Money.`,
            card: {
              type: 'shortcut',
              title: `Deposit ₦${Number(amt).toLocaleString()} to Stellar`,
              detail: 'Instant virtual bank account or Mobile Money STK push into native USDC or XLM.',
              href: `/app?tab=deposit&country=NG&amount=${encodeURIComponent(amt)}`,
              cta: 'Open Deposit',
            },
          },
        ]);
        return;
      }

      // 4. Withdraw / Cash out shortcut
      if (lower.includes('cash out') || lower.includes('withdraw')) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: 'You can send USDC or XLM directly from Freighter straight to any of 367 Nigerian banks with instant NUBAN name verification.',
            card: {
              type: 'shortcut',
              title: 'Withdraw to Nigerian bank',
              detail: '1-click Freighter signature to OPay, GTBank, Kuda, Access, Zenith, and 360+ more.',
              href: '/app?tab=withdraw',
              cta: 'Open Withdraw',
            },
          },
        ]);
        return;
      }

      // 5. Cross-chain x402 trigger
      if (lower.includes('x402') || lower.includes('402')) {
        setX402Open(true);
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: 'Opened the Cross-Chain x402 v2 payout drawer — test live HTTP 402 bank payouts from Stellar, Arbitrum, Base, Solana, or NEAR.',
          },
        ]);
        return;
      }

      // 6. Natural-language Stellar payment & Soroban spend-policy parser
      const res = await fetch('/api/ai/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: text,
          policy: { maxPerTx, dailyCap, spentToday, requireVerified },
        }),
      });
      const data = (await res.json()) as ParsedResponse;
      if (data.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: data.guardrailVerdict.allowed
              ? data.intent.summary
              : `Blocked by your Soroban spend guardrails before signing.`,
            card: { type: 'proposal', parsed: data },
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: 'I could not parse that instruction yet. Try something like "Pay 8 XLM to @kola_shop" or "Deposit ₦16,000".',
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now().toString(36)}`,
          role: 'assistant',
          text: 'Connection issue while checking your request. Please try again.',
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveProposal(msgId: string, parsed: ParsedResponse) {
    if (!parsed.guardrailVerdict.allowed || !parsed.payee || !parsed.intent.amount) return;
    if (!address) {
      setConnectModalOpen(true);
      return;
    }

    const patchExec = (exec: ExecResult) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId && m.card?.type === 'proposal'
            ? { ...m, card: { ...m.card, exec } }
            : m
        )
      );
    };

    patchExec({ busy: true });
    try {
      const asset = parsed.intent.currency === 'USDC' ? 'USDC' : 'XLM';
      const result = await sendPayment({
        destination: parsed.payee.accountId,
        amount: String(parsed.intent.amount),
        asset,
        memo: `AI:${parsed.payee.handle}`.slice(0, 28),
        tryFeeBumpSponsor: true,
      });
      patchExec({
        busy: false,
        txHash: result.txHash,
        explorerUrl: result.explorerUrl,
      });
      setSpentToday((prev) => Number((prev + Number(parsed.intent.amount || 0)).toFixed(2)));
    } catch (err) {
      patchExec({
        busy: false,
        error: err instanceof Error ? err.message : 'Payment execution failed.',
      });
    }
  }

  async function handleX402Challenge(e: React.FormEvent) {
    e.preventDefault();
    setX402State({ busy: true, step: 'idle' });
    try {
      const res = await fetch('/api/x402/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountNgn: Number(x402AmountNgn),
          bankCode: x402BankCode,
          accountNumber: x402AccountNumber.trim(),
          origin: x402Origin,
        }),
      });
      const data = await res.json();
      if (res.status !== 402 || !Array.isArray(data.accepts)) {
        setX402State({
          busy: false,
          step: 'idle',
          httpStatus: res.status,
          error: data.error || 'Could not create x402 challenge.',
        });
        return;
      }
      setX402State({
        busy: false,
        step: 'challenge',
        httpStatus: res.status,
        resourceUrl: data.resource?.url,
        payment: data.payment,
        firstAccept: data.accepts[0],
      });
    } catch (err) {
      setX402State({
        busy: false,
        step: 'idle',
        error: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  }

  async function handleX402MintQuote() {
    if (!x402State.payment?.id || !x402State.resourceUrl || !x402State.firstAccept) return;
    setX402State((prev) => ({ ...prev, busy: true, error: undefined }));
    try {
      const sigObj = {
        x402Version: 2,
        resource: { url: x402State.resourceUrl },
        accepted: x402State.firstAccept,
        payload: {
          type: 'quote',
          refundTo: x402RefundTo.trim(),
          slippageTolerance: 100,
        },
      };
      const sigB64 = btoa(JSON.stringify(sigObj));
      const res = await fetch(`/api/x402/pay/${x402State.payment.id}`, {
        method: 'POST',
        headers: { 'PAYMENT-SIGNATURE': sigB64 },
      });
      const data = await res.json();
      if (res.status !== 402 || !data.settlementHint) {
        setX402State((prev) => ({
          ...prev,
          busy: false,
          httpStatus: res.status,
          error: data.message || data.error || data.errorReason || 'Failed to mint live deposit quote.',
        }));
        return;
      }
      setX402State((prev) => ({
        ...prev,
        busy: false,
        step: 'quoted',
        httpStatus: res.status,
        quotedHint: data.settlementHint,
      }));
    } catch (err) {
      setX402State((prev) => ({
        ...prev,
        busy: false,
        error: err instanceof Error ? err.message : 'Quote request failed.',
      }));
    }
  }

  const safeDailyCap = Math.max(1, dailyCap);
  const usedPct = Math.min(100, Math.round((spentToday / safeDailyCap) * 100));
  const remainingToday = Math.max(0, safeDailyCap - spentToday);
  const hasMessages = messages.length > 0;

  return (
    <div className="flex min-h-[calc(100svh-1rem)] flex-col">
      {!hasMessages ? (
        /* EMPTY STATE — Serene Centered Ask TekPay Conversational Composer */
        <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col items-center justify-center px-5 py-10 text-center">
          <h1
            className="font-display text-[28px] sm:text-[32px] font-semibold tracking-[-0.025em]"
            style={{ color: 'var(--color-ink)' }}
          >
            What would you like to do?
          </h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--color-muted)' }}>
            Type it the way you would say it.
          </p>

          {/* Floating Pill Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="mt-7 w-full max-w-[560px]"
          >
            <div
              className="flex items-center gap-2 rounded-full border bg-white pl-3.5 pr-2 py-2 transition-[border-color,box-shadow] duration-150 focus-within:ring-[4px] focus-within:ring-[#242b38]/[0.06]"
              style={{
                borderColor: 'var(--color-rule-2)',
                boxShadow: '0 8px 30px rgba(15, 23, 42, 0.05)',
              }}
            >
              <button
                type="button"
                onClick={() => setLimitsModalOpen(true)}
                title="On-chain Soroban spend limits"
                aria-label="Open on-chain spend limits"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[#f2f4f7] cursor-pointer"
                style={{ color: 'var(--color-muted)' }}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Tell me what to pay"
                aria-label="Ask Nogah what to pay"
                className="flex-1 min-w-0 border-0 bg-transparent py-1 text-[14.5px] outline-none focus:outline-none focus-visible:outline-none"
                style={{ color: 'var(--color-ink)' }}
              />
              <button
                type="submit"
                disabled={busy}
                aria-label="Send message"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer disabled:opacity-50"
                style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4" />
                )}
              </button>
            </div>
          </form>

          {/* Clean Two-Row Floating Suggestion Pills */}
          <div className="mt-5 flex flex-col items-center gap-2.5">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {SUGGESTION_ROW_1.map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => void handleSend(label)}
                  className="rounded-full border bg-white px-4 py-2 text-xs font-medium transition-colors hover:bg-[#f2f4f7] cursor-pointer"
                  style={{
                    borderColor: 'var(--color-rule)',
                    color: 'var(--color-ink-2)',
                    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {SUGGESTION_ROW_2.map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => void handleSend(label)}
                  className="rounded-full border bg-white px-4 py-2 text-xs font-medium transition-colors hover:bg-[#f2f4f7] cursor-pointer"
                  style={{
                    borderColor: 'var(--color-rule)',
                    color: 'var(--color-ink-2)',
                    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Subtle On-Chain Limits Footer Caption */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs">
            <button
              type="button"
              onClick={() => setLimitsModalOpen(true)}
              className="inline-flex items-center gap-1.5 transition-colors hover:underline cursor-pointer"
              style={{ color: 'var(--color-muted)' }}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>
                On-chain spend limits: {maxPerTx} XLM/tx · {dailyCap} XLM/day
              </span>
            </button>
            <button
              type="button"
              onClick={() => setX402Open(true)}
              className="inline-flex items-center gap-1 transition-colors hover:underline cursor-pointer"
              style={{ color: 'var(--color-muted)' }}
            >
              <span>Cross-chain x402</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      ) : (
        /* ACTIVE CONVERSATION THREAD */
        <div className="mx-auto flex w-full max-w-[700px] flex-1 flex-col px-5 pt-4 pb-5">
          {/* Minimal Thread Header */}
          <div className="flex items-center justify-between gap-3 pb-3">
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setInput('');
              }}
              className="coral-btn-card"
              style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
            >
              <SquarePen className="h-3.5 w-3.5" />
              <span>New chat</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLimitsModalOpen(true)}
                className="coral-btn-card"
                style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>
                  {maxPerTx} / {dailyCap} XLM
                </span>
              </button>
              <button
                type="button"
                onClick={() => setX402Open(true)}
                className="coral-btn-card"
                style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
              >
                <span>x402</span>
              </button>
            </div>
          </div>

          {/* Messages List */}
          <div className="flex-1 space-y-4 py-2">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user' ? 'rounded-br-sm' : 'rounded-bl-sm border'
                  }`}
                  style={
                    msg.role === 'user'
                      ? { background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }
                      : {
                          background: 'var(--color-cotton)',
                          borderColor: 'var(--color-rule)',
                          color: 'var(--color-ink)',
                        }
                  }
                >
                  {msg.text}
                </div>

                {/* Rich Assistant Cards */}
                {msg.card?.type === 'capabilities' ? (
                  <div className="coral-stock mt-2.5 w-full max-w-[540px] p-4 space-y-3">
                    <p className="text-xs font-medium" style={{ color: 'var(--color-muted)' }}>
                      Try any of these right here:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        'Pay 8 XLM to @kola_shop',
                        'Hold 15 USDC in 60 min escrow for @mama_put',
                        "What's today's live rate?",
                        'Deposit ₦16,000',
                        'Withdraw to Nigerian bank',
                      ].map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => void handleSend(q)}
                          className="coral-btn-card"
                          style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {msg.card?.type === 'live_rate' ? (
                  <div className="coral-stock mt-2.5 w-full max-w-[500px] overflow-hidden">
                    <div className="grid grid-cols-2 divide-x p-4" style={{ borderColor: 'var(--color-rule)' }}>
                      <div className="pr-4">
                        <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                          Deposit rate (NGN → USDC)
                        </p>
                        <p className="fig mt-1 text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
                          ₦{msg.card.depositRate.toLocaleString()}
                        </p>
                      </div>
                      <div className="pl-4">
                        <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                          Withdraw rate (USDC → NGN)
                        </p>
                        <p className="fig mt-1 text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
                          {msg.card.withdrawRate ? `₦${msg.card.withdrawRate.toLocaleString()}` : 'Live in app'}
                        </p>
                      </div>
                    </div>
                    <div
                      className="flex items-center justify-end gap-2 border-t px-4 py-3"
                      style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                    >
                      <Link
                        href="/app?tab=withdraw"
                        className="coral-btn-card"
                        style={{ minHeight: 32, padding: '0 14px', fontSize: '0.75rem' }}
                      >
                        Withdraw
                      </Link>
                      <Link
                        href="/app?tab=deposit"
                        className="coral-btn-ink"
                        style={{ minHeight: 32, padding: '0 14px', fontSize: '0.75rem' }}
                      >
                        <span>Deposit</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                ) : null}

                {msg.card?.type === 'shortcut' ? (
                  <div className="coral-stock mt-2.5 flex w-full max-w-[520px] flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                        {msg.card.title}
                      </p>
                      <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                        {msg.card.detail}
                      </p>
                    </div>
                    <Link
                      href={msg.card.href}
                      className="coral-btn-ink shrink-0"
                      style={{ minHeight: 34, padding: '0 14px', fontSize: '0.75rem' }}
                    >
                      <span>{msg.card.cta}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ) : null}

                {msg.card?.type === 'proposal' ? (() => {
                  const { parsed, exec } = msg.card;
                  const allowed = parsed.guardrailVerdict.allowed;
                  return (
                    <div
                      className="coral-stock mt-2.5 w-full max-w-[540px] overflow-hidden"
                      style={{ borderColor: allowed ? 'var(--color-rule)' : 'var(--color-paid)' }}
                    >
                      <div className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            {allowed ? (
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                            ) : (
                              <ShieldAlert
                                className="mt-0.5 h-4 w-4 shrink-0"
                                style={{ color: 'var(--color-paid)' }}
                              />
                            )}
                            <div>
                              <p className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                                {parsed.payee ? parsed.payee.displayName : 'Payment proposal'}
                              </p>
                              <p className="fig mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
                                {parsed.payee
                                  ? `${parsed.payee.federationAddress} · ${shortKey(parsed.payee.accountId, 6, 4)}`
                                  : parsed.intent.summary}
                              </p>
                            </div>
                          </div>

                          {parsed.intent.amount ? (
                            <span
                              className="fig text-base font-semibold shrink-0"
                              style={{ color: 'var(--color-ink)' }}
                            >
                              {parsed.intent.amount} {parsed.intent.currency}
                            </span>
                          ) : null}
                        </div>

                        {!allowed && parsed.guardrailVerdict.violations.length > 0 ? (
                          <div
                            className="rounded-xl border px-3 py-2 text-xs space-y-1"
                            style={{
                              background: 'var(--color-paper)',
                              borderColor: 'var(--color-paid)',
                              color: 'var(--color-paid)',
                            }}
                          >
                            {parsed.guardrailVerdict.violations.map((v) => (
                              <div key={v}>• {v}</div>
                            ))}
                          </div>
                        ) : null}

                        {exec?.txHash && exec.explorerUrl ? (
                          <div className="flex items-center justify-between text-xs pt-1">
                            <span className="coral-stamp">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              <span>Settled on Stellar</span>
                            </span>
                            <a
                              href={exec.explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="fig inline-flex items-center gap-1 underline"
                              style={{ color: 'var(--color-ink)' }}
                            >
                              {shortKey(exec.txHash, 8, 6)}
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        ) : null}

                        {exec?.error ? (
                          <p className="text-xs" style={{ color: 'var(--color-paid)' }}>
                            {exec.error}
                          </p>
                        ) : null}
                      </div>

                      {allowed && parsed.payee && parsed.intent.amount && parsed.intent.currency !== 'NGN' && !exec?.txHash ? (
                        <div
                          className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3"
                          style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                        >
                          <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                            {parsed.payee.verified ? 'Verified on-chain · Nothing moves until you confirm' : 'Nothing moves until you confirm'}
                          </span>
                          <button
                            type="button"
                            disabled={Boolean(exec?.busy)}
                            onClick={() => void handleApproveProposal(msg.id, parsed)}
                            className="coral-btn-ink"
                            style={{ minHeight: 34, padding: '0 16px', fontSize: '0.75rem' }}
                          >
                            <span>
                              {exec?.busy
                                ? 'Signing…'
                                : address
                                  ? `Approve ${parsed.intent.amount} ${parsed.intent.currency} (${network})`
                                  : 'Connect wallet to pay'}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })() : null}
              </div>
            ))}

            {busy ? (
              <div className="flex items-center">
                <div
                  className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border bg-white px-4 py-2.5 text-xs"
                  style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Checking Soroban spend policy…</span>
                </div>
              </div>
            ) : null}
            <div ref={scrollAnchorRef} />
          </div>

          {/* Sticky Bottom Pill Composer */}
          <div className="sticky bottom-2 pt-3" style={{ background: 'linear-gradient(to top, var(--color-paper) 70%, transparent)' }}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
            >
              <div
                className="flex items-center gap-2 rounded-full border bg-white pl-3.5 pr-2 py-2 transition-[border-color,box-shadow] duration-150 focus-within:ring-[4px] focus-within:ring-[#242b38]/[0.06]"
                style={{
                  borderColor: 'var(--color-rule-2)',
                  boxShadow: '0 8px 30px rgba(15, 23, 42, 0.05)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setLimitsModalOpen(true)}
                  title="On-chain Soroban spend limits"
                  aria-label="Open on-chain spend limits"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[#f2f4f7] cursor-pointer"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Tell me what to pay"
                  aria-label="Ask Nogah what to pay"
                  className="flex-1 min-w-0 border-0 bg-transparent py-1 text-[14.5px] outline-none focus:outline-none focus-visible:outline-none"
                  style={{ color: 'var(--color-ink)' }}
                />
                <button
                  type="submit"
                  disabled={busy}
                  aria-label="Send message"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer disabled:opacity-50"
                  style={{ background: 'var(--color-cta)', color: 'var(--color-cta-ink)' }}
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ON-CHAIN SOROBAN SPEND LIMITS MODAL */}
      {limitsModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="On-chain Soroban spend limits"
          onClick={() => setLimitsModalOpen(false)}
          className="fixed inset-0 z-[400] flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="coral-stock w-full max-w-[440px] overflow-hidden"
          >
            <div
              className="flex items-center justify-between border-b px-5 py-4"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <div>
                <h2 className="font-display text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                  On-chain spend limits
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                  Enforced by Soroban SpendPolicyVault
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLimitsModalOpen(false)}
                aria-label="Close spend limits"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-[#f2f4f7] cursor-pointer"
                style={{ color: 'var(--color-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <div className="flex items-baseline justify-between text-xs font-medium">
                  <span style={{ color: 'var(--color-muted)' }}>24-hour spending budget</span>
                  <span className="fig" style={{ color: 'var(--color-ink)' }}>
                    {spentToday.toFixed(2)} / {safeDailyCap.toFixed(2)} XLM
                  </span>
                </div>
                <div
                  className="mt-1.5 h-2 w-full overflow-hidden rounded-full"
                  style={{ background: 'var(--color-paper-3)' }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${usedPct}%`,
                      background: usedPct >= 90 ? 'var(--color-paid)' : 'var(--color-cta)',
                    }}
                  />
                </div>
                <p className="fig mt-1 text-[11px]" style={{ color: 'var(--color-muted)' }}>
                  {remainingToday.toFixed(2)} XLM remaining today
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="lim-tx" className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                    Max per payment (XLM)
                  </label>
                  <input
                    id="lim-tx"
                    type="number"
                    min={1}
                    value={maxPerTx}
                    onChange={(e) => setMaxPerTx(Math.max(1, Number(e.target.value) || 1))}
                    className="coral-input fig mt-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="lim-24h" className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                    24h daily cap (XLM)
                  </label>
                  <input
                    id="lim-24h"
                    type="number"
                    min={1}
                    value={dailyCap}
                    onChange={(e) => setDailyCap(Math.max(1, Number(e.target.value) || 1))}
                    className="coral-input fig mt-1.5 text-sm"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium" style={{ color: 'var(--color-ink)' }}>
                <input
                  type="checkbox"
                  checked={requireVerified}
                  onChange={(e) => setRequireVerified(e.target.checked)}
                  className="h-4 w-4 accent-[#242b38]"
                />
                <span>Only allow SEP-2 verified payees</span>
              </label>
            </div>

            <div
              className="flex items-center justify-end border-t px-5 py-3.5"
              style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
            >
              <button
                type="button"
                onClick={() => setLimitsModalOpen(false)}
                className="coral-btn-ink"
                style={{ minHeight: 36, padding: '0 18px', fontSize: '0.8125rem' }}
              >
                Save limits
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* CROSS-CHAIN x402 v2 PAYOUT MODAL */}
      {x402Open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cross-chain x402 agent payouts"
          onClick={() => setX402Open(false)}
          className="fixed inset-0 z-[400] flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="coral-stock w-full max-w-[540px]"
          >
            <div
              className="flex items-center justify-between border-b px-5 py-4"
              style={{ borderColor: 'var(--color-rule)' }}
            >
              <div>
                <h2 className="font-display text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                  Cross-chain x402 v2 payouts
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                  Pay any verified Nigerian bank from Stellar, Arbitrum, Base, Solana, or NEAR via HTTP 402.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setX402Open(false)}
                aria-label="Close x402 drawer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-[#f2f4f7] cursor-pointer"
                style={{ color: 'var(--color-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleX402Challenge(e)} className="p-5 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                    Origin chain
                  </label>
                  <div className="mt-1">
                    <CustomSelect
                      ariaLabel="Origin chain"
                      value={x402Origin}
                      onChange={(val) => {
                        const nextId = val as (typeof X402_ORIGIN_OPTIONS)[number]['id'];
                        setX402Origin(nextId);
                        const found = X402_ORIGIN_OPTIONS.find((o) => o.id === nextId);
                        if (found) setX402RefundTo(found.sampleRefund);
                        setX402State({ busy: false, step: 'idle' });
                      }}
                      options={X402_ORIGIN_OPTIONS.map((o) => ({
                        value: o.id,
                        label: o.label,
                      }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                    Amount (NGN)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    value={x402AmountNgn}
                    onChange={(e) => setX402AmountNgn(e.target.value)}
                    className="coral-input fig mt-1 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                    Nigerian bank
                  </label>
                  <div className="mt-1">
                    <CustomSelect
                      ariaLabel="Nigerian bank"
                      value={x402BankCode}
                      onChange={(val) => setX402BankCode(val)}
                      options={X402_SAMPLE_BANKS.map((b) => ({
                        value: b.code,
                        label: b.name,
                      }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
                    10-digit NUBAN
                  </label>
                  <input
                    value={x402AccountNumber}
                    onChange={(e) => setX402AccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="coral-input fig mt-1 text-xs"
                  />
                </div>
              </div>

              {x402State.error ? (
                <p className="text-xs" style={{ color: 'var(--color-paid)' }}>
                  {x402State.error}
                </p>
              ) : null}

              {x402State.step !== 'idle' && x402State.payment ? (
                <div
                  className="rounded-xl border p-3.5 text-xs space-y-2"
                  style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold" style={{ color: 'var(--color-ink)' }}>
                      HTTP 402 · ₦{x402State.payment.amountNgn.toLocaleString()} → {x402State.payment.bankName}
                    </span>
                    <span className="fig" style={{ color: 'var(--color-muted)' }}>
                      {x402State.payment.destinationBaseUsdc} USDC
                    </span>
                  </div>
                  {x402State.step === 'challenge' ? (
                    <button
                      type="button"
                      disabled={x402State.busy}
                      onClick={() => void handleX402MintQuote()}
                      className="coral-btn-ink w-full"
                      style={{ minHeight: 34, fontSize: '0.75rem' }}
                    >
                      {x402State.busy ? 'Minting live deposit quote…' : 'Mint live 1Click deposit address'}
                    </button>
                  ) : null}
                  {x402State.step === 'quoted' && x402State.quotedHint ? (
                    <div className="fig space-y-1 pt-1 border-t" style={{ borderColor: 'var(--color-rule)' }}>
                      <div>
                        Send: <strong>{x402State.quotedHint.amountInFormatted} {x402State.quotedHint.symbol}</strong>
                      </div>
                      <div className="break-all">
                        Address: {x402State.quotedHint.depositAddress}
                      </div>
                      {x402State.quotedHint.depositMemo ? (
                        <div>Memo: {x402State.quotedHint.depositMemo}</div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://nogah.xyz';
                    const cmd = `curl -sS -X POST ${origin}/api/x402/pay -H "Content-Type: application/json" -d '{"amountNgn":${Number(x402AmountNgn) || 3500},"bankCode":"${x402BankCode}","accountNumber":"${x402AccountNumber}","origin":"${x402Origin}"}'`;
                    navigator.clipboard.writeText(cmd).catch(() => {});
                    setCopiedCurl(true);
                    setTimeout(() => setCopiedCurl(false), 1600);
                  }}
                  className="coral-btn-card"
                  style={{ minHeight: 34, padding: '0 12px', fontSize: '0.75rem' }}
                >
                  {copiedCurl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedCurl ? 'Copied cURL' : 'Copy cURL'}</span>
                </button>
                <button
                  type="submit"
                  disabled={x402State.busy}
                  className="coral-btn-ink"
                  style={{ minHeight: 36, padding: '0 16px', fontSize: '0.8125rem' }}
                >
                  {x402State.busy ? 'Creating 402…' : 'Create HTTP 402 challenge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
