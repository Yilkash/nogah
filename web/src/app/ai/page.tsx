'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  History,
  Loader2,
  Paperclip,
  ShieldCheck,
  SlidersHorizontal,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { CustomSelect } from '@/components/custom-select';
import {
  ATTACHMENT_ACCEPT,
  BalanceCard,
  CapabilitiesCard,
  FormattedChatText,
  InlineDepositCard,
  InlinePolicyCard,
  InlineQuickSendCard,
  InlineShopCard,
  InlineWithdrawCard,
  LiveRateCard,
  PaymentProposalCard,
  PendingAttachmentBar,
  prepareAttachmentFile,
  rememberAttachmentPreview,
  SentAttachmentView,
  splitAttachmentBlock,
} from '@/components/ask-nogah-cards';
import type { NogahChatCard } from '@/app/api/ai/chat/route';
import type { FileReadingResult } from '@/lib/openserv-ai';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  card?: NogahChatCard | null;
  engine?: 'openserv' | 'fast' | 'fallback';
  model?: string;
  latencySeconds?: number;
}

interface StoredThread {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

interface PendingAttachment {
  name: string;
  reading: FileReadingResult | null;
  error: string | null;
  preview?: string | null;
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

const THREADS_STORAGE_KEY = 'nogah.ask.threads.v2';

const SUGGESTION_ROW_1 = [
  'What can you do?',
  "What's today's live rate?",
  'Deposit ₦16,000',
];

const SUGGESTION_ROW_2 = [
  'Pay 8 XLM to @kola_shop',
  'Withdraw to a Nigerian bank',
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

const INITIAL_SPENT_TODAY = 10;

function loadThreads(): StoredThread[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(THREADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredThread[]).slice(0, 12) : [];
  } catch {
    return [];
  }
}

function saveThreads(threads: StoredThread[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(threads.slice(0, 12)));
  } catch {
    // Ignore quota errors
  }
}

function makeThreadTitle(text: string): string {
  const clean = splitAttachmentBlock(text).text || 'Invoice check';
  return clean.replace(/\s+/g, ' ').trim().slice(0, 44) || 'New chat';
}

function CopyMsgButton({ text, mine }: { text: string; mine: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      aria-label={copied ? 'Copied' : 'Copy message'}
      title={copied ? 'Copied' : 'Copy'}
      className={`mt-1 inline-flex h-6 w-6 items-center justify-center rounded-full opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer ${
        mine ? 'self-end' : 'self-start'
      }`}
      style={{ color: 'var(--color-muted)' }}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export default function AiGuardPage() {
  const { address, network, balances } = useStellarWallet();

  // Threads & active conversation
  const [threads, setThreads] = useState<StoredThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);

  // Composer & attachment state
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const attachmentRunRef = useRef(0);
  const filePickerRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const messagesContentRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const historyMenuRef = useRef<HTMLDivElement>(null);

  // Soroban SpendPolicyVault state
  const [maxPerTx, setMaxPerTx] = useState(25);
  const [dailyCap, setDailyCap] = useState(50);
  const [spentToday, setSpentToday] = useState(INITIAL_SPENT_TODAY);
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

  useEffect(() => {
    setThreads(loadThreads());
  }, []);

  // Auto-grow composer textarea up to ~6 lines (10kobo pattern)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const hasMessages = messages.length > 0;

  // Always keep the latest reply & inline action card fully in view above the composer
  useEffect(() => {
    if (!hasMessages) return;
    stickToBottomRef.current = true;
    const scrollToBottom = (behavior: ScrollBehavior) => {
      const container = scrollContainerRef.current;
      if (!container) return;
      container.scrollTo({ top: container.scrollHeight, behavior });
    };
    const raf = requestAnimationFrame(() => scrollToBottom('smooth'));
    const settleTimer = setTimeout(() => {
      if (stickToBottomRef.current) scrollToBottom('smooth');
    }, 140);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settleTimer);
    };
  }, [hasMessages, messages.length, busy]);

  // Follow dynamic height changes when inline cards finish loading (NUBAN lookup, live quotes, deposit instructions)
  useEffect(() => {
    if (!hasMessages) return;
    const contentEl = messagesContentRef.current;
    const containerEl = scrollContainerRef.current;
    if (!contentEl || !containerEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!stickToBottomRef.current) return;
      containerEl.scrollTo({ top: containerEl.scrollHeight, behavior: 'auto' });
    });
    observer.observe(contentEl);
    return () => observer.disconnect();
  }, [hasMessages]);

  useEffect(() => {
    if (!limitsModalOpen && !x402Open && !historyMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLimitsModalOpen(false);
        setX402Open(false);
        setHistoryMenuOpen(false);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (historyMenuOpen && historyMenuRef.current && !historyMenuRef.current.contains(e.target as Node)) {
        setHistoryMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [limitsModalOpen, x402Open, historyMenuOpen]);

  function persistThread(threadId: string, nextMessages: ChatMessage[]) {
    setThreads((prev) => {
      const existing = prev.find((t) => t.id === threadId);
      const firstUser = nextMessages.find((m) => m.role === 'user');
      const title = existing?.title || makeThreadTitle(firstUser?.text || 'Chat');
      const updated: StoredThread = {
        id: threadId,
        title,
        updatedAt: Date.now(),
        messages: nextMessages.slice(-40),
      };
      const merged = [updated, ...prev.filter((t) => t.id !== threadId)].slice(0, 12);
      saveThreads(merged);
      return merged;
    });
  }

  function startNewChat() {
    setActiveThreadId(null);
    setMessages([]);
    setInput('');
    setAttachment(null);
    setHistoryMenuOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 40);
  }

  function openSavedThread(thread: StoredThread) {
    setActiveThreadId(thread.id);
    setMessages(thread.messages);
    setHistoryMenuOpen(false);
  }

  function deleteSavedThread(id: string) {
    setThreads((prev) => {
      const next = prev.filter((t) => t.id !== id);
      saveThreads(next);
      return next;
    });
    if (activeThreadId === id) {
      startNewChat();
    }
  }

  async function handleAttachFile(file: File | undefined) {
    if (!file) return;
    const run = ++attachmentRunRef.current;
    setAttachment({ name: file.name, reading: null, error: null });
    try {
      const prepared = await prepareAttachmentFile(file);
      if (attachmentRunRef.current === run) {
        setAttachment({
          name: prepared.name,
          reading: null,
          error: null,
          preview: prepared.preview,
        });
      }
      const res = await fetch('/api/ai/read-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: prepared.name,
          mimeType: prepared.mimeType,
          base64: prepared.base64,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.reading) {
        throw new Error(data.error || 'Could not read that file right now.');
      }
      const reading = data.reading as FileReadingResult;
      if (prepared.preview) {
        rememberAttachmentPreview(reading.fileName, prepared.preview);
      }
      if (attachmentRunRef.current === run) {
        setAttachment({
          name: reading.fileName,
          reading,
          error: null,
          preview: prepared.preview,
        });
      }
    } catch (err) {
      if (attachmentRunRef.current === run) {
        setAttachment({
          name: file.name,
          reading: null,
          error: err instanceof Error ? err.message : 'File reading failed.',
        });
      }
    }
  }

  async function handleSend(overridePrompt?: string) {
    const typed = (overridePrompt ?? input).trim();
    const attachBlock = overridePrompt ? undefined : attachment?.reading?.messageBlock;
    if (!overridePrompt && attachment && !attachBlock) return;
    const combinedText = attachBlock
      ? `${typed || 'Please check and pay this invoice.'}\n\n${attachBlock}`
      : typed;
    if (!combinedText || busy) return;

    const threadId = activeThreadId || `t_${Date.now().toString(36)}`;
    if (!activeThreadId) setActiveThreadId(threadId);

    const userMsg: ChatMessage = {
      id: `u_${Date.now().toString(36)}`,
      role: 'user',
      text: combinedText,
    };

    const nextWithUser = [...messages, userMsg];
    setMessages(nextWithUser);
    persistThread(threadId, nextWithUser);
    if (!overridePrompt) {
      setInput('');
      setAttachment(null);
    }
    setBusy(true);

    try {
      const historyPayload = messages.slice(-12).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: combinedText,
          history: historyPayload,
          walletAddress: address,
          network,
          balances,
          policy: { maxPerTx, dailyCap, spentToday, requireVerified },
        }),
      });
      const data = await res.json();

      if (data.openX402) {
        setX402Open(true);
      }

      const assistantMsg: ChatMessage = data.ok
        ? {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text: data.reply || 'Done — check the details below.',
            card: (data.card as NogahChatCard | null) || null,
            engine: data.engine,
            model: data.model,
            latencySeconds:
              typeof data.latencySeconds === 'number' ? data.latencySeconds : undefined,
          }
        : {
            id: `a_${Date.now().toString(36)}`,
            role: 'assistant',
            text:
              data.error ||
              'Sorry, I could not process that just now. Nothing has been sent. Please try again.',
          };

      const finalMsgs = [...nextWithUser, assistantMsg];
      setMessages(finalMsgs);
      persistThread(threadId, finalMsgs);
    } catch {
      const errMsg: ChatMessage = {
        id: `a_${Date.now().toString(36)}`,
        role: 'assistant',
        text: 'Connection issue while reaching OpenServ Reasoning. Nothing left your wallet — please try again.',
      };
      const finalMsgs = [...nextWithUser, errMsg];
      setMessages(finalMsgs);
      persistThread(threadId, finalMsgs);
    } finally {
      setBusy(false);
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
          error:
            data.message ||
            data.error ||
            data.errorReason ||
            'Failed to mint live deposit quote.',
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
  const canSubmit = !busy && (attachment ? Boolean(attachment.reading) : Boolean(input.trim()));

  const composerElement = (
    <div className="w-full">
      {attachment ? (
        <PendingAttachmentBar
          state={attachment}
          onRemove={() => {
            attachmentRunRef.current += 1;
            setAttachment(null);
          }}
        />
      ) : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        autoComplete="off"
      >
        <input
          ref={filePickerRef}
          type="file"
          accept={ATTACHMENT_ACCEPT}
          hidden
          onChange={(e) => {
            void handleAttachFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <div
          className="flex items-end gap-1.5 rounded-[28px] border bg-white pl-2.5 pr-2 py-2 transition-[border-color,box-shadow] duration-150 focus-within:ring-[4px] focus-within:ring-[#242b38]/[0.06]"
          style={{
            borderColor: 'var(--color-rule-2)',
            boxShadow: '0 8px 30px rgba(15, 23, 42, 0.05)',
          }}
        >
          <button
            type="button"
            onClick={() => filePickerRef.current?.click()}
            disabled={busy}
            title="Attach an invoice photo or PDF — OpenServ Reasoning reads it and checks for hidden scam text"
            aria-label="Attach an invoice photo or PDF"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[#f2f4f7] cursor-pointer disabled:opacity-40"
            style={{ color: 'var(--color-muted)' }}
          >
            <Paperclip className="h-4 w-4" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (canSubmit) void handleSend();
            }}
            placeholder="Tell me what to pay, deposit, or attach an invoice…"
            aria-label="Ask Nogah what to pay"
            maxLength={2500}
            className="min-w-0 flex-1 resize-none border-0 bg-transparent py-1.5 text-[14.5px] leading-6 outline-none focus:outline-none focus-visible:outline-none"
            style={{ color: 'var(--color-ink)' }}
          />

          <button
            type="button"
            onClick={() => setLimitsModalOpen(true)}
            title="On-chain Soroban spend limits"
            aria-label="Open on-chain spend limits"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[#f2f4f7] cursor-pointer"
            style={{ color: 'var(--color-muted)' }}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>

          <button
            type="submit"
            disabled={!canSubmit}
            aria-label="Send message"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer disabled:opacity-40"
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
  );

  const historyDropdown = threads.length > 0 ? (
    <div ref={historyMenuRef} className="relative">
      <button
        type="button"
        onClick={() => setHistoryMenuOpen((o) => !o)}
        className="coral-btn-card"
        style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
      >
        <History className="h-3.5 w-3.5" />
        <span>Chats ({threads.length})</span>
        <ChevronDown className="h-3 w-3 opacity-70" />
      </button>
      {historyMenuOpen ? (
        <div
          className="absolute left-0 top-full z-50 mt-1.5 w-72 overflow-hidden rounded-2xl border bg-white p-1.5"
          style={{
            borderColor: 'var(--color-rule-2)',
            boxShadow: '0 14px 36px rgba(15, 23, 42, 0.12)',
          }}
        >
          <p className="px-2.5 py-1.5 text-[11px] font-semibold" style={{ color: 'var(--color-muted)' }}>
            Recent chats
          </p>
          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {threads.map((t) => (
              <div
                key={t.id}
                className="group flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 transition-colors hover:bg-[#f2f4f7]"
                style={t.id === activeThreadId ? { background: '#f2f4f7' } : undefined}
              >
                <button
                  type="button"
                  onClick={() => openSavedThread(t)}
                  className="min-w-0 flex-1 truncate text-left text-xs font-medium cursor-pointer"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {t.title}
                </button>
                <button
                  type="button"
                  onClick={() => deleteSavedThread(t.id)}
                  aria-label="Delete chat"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full opacity-0 transition-opacity hover:bg-white group-hover:opacity-100 cursor-pointer"
                  style={{ color: 'var(--color-muted)' }}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  ) : null;

  return (
    <div
      className={
        hasMessages
          ? 'flex h-[calc(100dvh-3.75rem)] flex-col overflow-hidden lg:h-dvh'
          : 'flex min-h-[calc(100dvh-3.75rem)] flex-col lg:min-h-dvh'
      }
    >
      {!hasMessages ? (
        /* EMPTY STATE — Serene Centered 10kobo + Ask Nogah Conversational Composer */
        <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col items-center justify-center px-5 py-8 text-center">
          <h1
            className="font-display text-[28px] sm:text-[32px] font-semibold tracking-[-0.025em]"
            style={{ color: 'var(--color-ink)' }}
          >
            What would you like to do?
          </h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--color-muted)' }}>
            Type it the way you would say it — or attach an invoice photo or PDF.
          </p>

          {/* Floating Pill Composer */}
          <div className="mt-7 w-full max-w-[580px]">{composerElement}</div>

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

          {/* Subtle On-Chain Limits + Recent Chats + x402 Footer Caption */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs">
            <button
              type="button"
              onClick={() => setLimitsModalOpen(true)}
              className="inline-flex items-center gap-1.5 transition-colors hover:underline cursor-pointer"
              style={{ color: 'var(--color-muted)' }}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>
                On-chain limits: {maxPerTx}/tx · {dailyCap}/day
              </span>
            </button>
            {threads.length > 0 ? historyDropdown : null}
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
        /* ACTIVE CONVERSATION THREAD — Viewport-locked scroll pane so composer never overlaps cards */
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Minimal Thread Header (fixed top row) */}
          <div className="shrink-0 px-5 pt-4 pb-2">
            <div className="mx-auto flex w-full max-w-[700px] flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={startNewChat}
                  className="coral-btn-card"
                  style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
                >
                  <SquarePen className="h-3.5 w-3.5" />
                  <span>New chat</span>
                </button>
                {historyDropdown}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLimitsModalOpen(true)}
                  className="coral-btn-card"
                  style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>
                    {maxPerTx} / {dailyCap}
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
          </div>

          {/* Dedicated Scrollable Messages Viewport */}
          <div
            ref={scrollContainerRef}
            onScroll={() => {
              const el = scrollContainerRef.current;
              if (!el) return;
              const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
              stickToBottomRef.current = distanceFromBottom < 110;
            }}
            className="min-h-0 flex-1 overflow-y-auto px-5"
          >
            <div ref={messagesContentRef} className="mx-auto w-full max-w-[700px] space-y-4 pt-2 pb-6">
            {messages.map((msg) => {
              const userSplit =
                msg.role === 'user' ? splitAttachmentBlock(msg.text) : null;
              return (
                <div
                  key={msg.id}
                  className={`group flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'rounded-br-sm'
                        : 'rounded-bl-sm border'
                    }`}
                    style={
                      msg.role === 'user'
                        ? {
                            background: 'var(--color-cta)',
                            color: 'var(--color-cta-ink)',
                          }
                        : {
                            background: 'var(--color-cotton)',
                            borderColor: 'var(--color-rule)',
                            color: 'var(--color-ink)',
                          }
                    }
                  >
                    {msg.role === 'user' && userSplit?.file ? (
                      <>
                        {userSplit.text ? (
                          <FormattedChatText text={userSplit.text} inverse />
                        ) : null}
                        <SentAttachmentView file={userSplit.file} />
                      </>
                    ) : (
                      <FormattedChatText
                        text={msg.text}
                        inverse={msg.role === 'user'}
                      />
                    )}
                  </div>

                  {/* Inline Generative UI Cards */}
                  {msg.card?.type === 'capabilities' ? (
                    <CapabilitiesCard
                      ngnPerUsd={msg.card.ngnPerUsd}
                      onTriggerPrompt={(p) => void handleSend(p)}
                    />
                  ) : null}

                  {msg.card?.type === 'live_rate' ? (
                    <LiveRateCard
                      depositRate={msg.card.depositRate}
                      withdrawRate={msg.card.withdrawRate}
                      xlmUsdPrice={msg.card.xlmUsdPrice}
                      onTriggerPrompt={(p) => void handleSend(p)}
                    />
                  ) : null}

                  {msg.card?.type === 'balance' ? (
                    <BalanceCard
                      card={msg.card}
                      onTriggerPrompt={(p) => void handleSend(p)}
                    />
                  ) : null}

                  {msg.card?.type === 'deposit_ui' ? (
                    <InlineDepositCard card={msg.card} />
                  ) : null}

                  {msg.card?.type === 'withdraw_ui' ? (
                    <InlineWithdrawCard card={msg.card} />
                  ) : null}

                  {msg.card?.type === 'quick_send' ? (
                    <InlineQuickSendCard
                      card={msg.card}
                      onTriggerPrompt={(p) => void handleSend(p)}
                    />
                  ) : null}

                  {msg.card?.type === 'payment_proposal' ? (
                    <PaymentProposalCard
                      card={msg.card}
                      onExecuted={(amt) =>
                        setSpentToday((prev) => Number((prev + amt).toFixed(2)))
                      }
                    />
                  ) : null}

                  {msg.card?.type === 'policy' ? (
                    <InlinePolicyCard
                      card={msg.card}
                      onSave={(next) => {
                        setMaxPerTx(next.maxPerTx);
                        setDailyCap(next.dailyCap);
                        setRequireVerified(next.requireVerified);
                      }}
                    />
                  ) : null}

                  {msg.card?.type === 'shop_shortcut' ? (
                    <InlineShopCard shops={msg.card.shops} />
                  ) : null}

                  {/* Subtle metadata & copy button cleanly below the full turn */}
                  <div className="mt-1 flex items-center gap-1.5 pl-1">
                    {msg.role === 'assistant' && msg.engine === 'openserv' ? (
                      <span
                        className="text-[11px] tabular-nums"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        OpenServ{typeof msg.latencySeconds === 'number' ? ` · ${msg.latencySeconds}s` : ''}
                      </span>
                    ) : null}
                    <CopyMsgButton
                      text={userSplit?.text || msg.text}
                      mine={msg.role === 'user'}
                    />
                  </div>
                </div>
              );
            })}

            {busy ? (
              <div className="flex items-center">
                <div
                  className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border bg-white px-3.5 py-2 text-xs font-medium"
                  style={{
                    borderColor: 'var(--color-rule)',
                    color: 'var(--color-muted)',
                  }}
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Thinking…</span>
                </div>
              </div>
            ) : null}
            </div>
          </div>

          {/* Docked Bottom Pill Composer (separate flex row — never overlaps cards) */}
          <div className="shrink-0 px-5 pt-2 pb-4" style={{ background: 'var(--color-paper)' }}>
            <div className="mx-auto w-full max-w-[700px]">{composerElement}</div>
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
                <h2
                  className="font-display text-base font-semibold"
                  style={{ color: 'var(--color-ink)' }}
                >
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
                  <span style={{ color: 'var(--color-muted)' }}>
                    24-hour spending budget
                  </span>
                  <span className="fig" style={{ color: 'var(--color-ink)' }}>
                    {spentToday.toFixed(2)} / {safeDailyCap.toFixed(2)}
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
                      background:
                        usedPct >= 90 ? 'var(--color-paid)' : 'var(--color-cta)',
                    }}
                  />
                </div>
                <p
                  className="fig mt-1 text-[11px]"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {remainingToday.toFixed(2)} remaining today
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="lim-tx"
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    Max per payment
                  </label>
                  <input
                    id="lim-tx"
                    type="number"
                    min={1}
                    value={maxPerTx}
                    onChange={(e) =>
                      setMaxPerTx(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="coral-input fig mt-1.5 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="lim-24h"
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    24h daily cap
                  </label>
                  <input
                    id="lim-24h"
                    type="number"
                    min={1}
                    value={dailyCap}
                    onChange={(e) =>
                      setDailyCap(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="coral-input fig mt-1.5 text-sm"
                  />
                </div>
              </div>

              <label
                className="flex cursor-pointer items-center gap-2.5 text-xs font-medium"
                style={{ color: 'var(--color-ink)' }}
              >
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
              style={{
                background: 'var(--color-paper)',
                borderColor: 'var(--color-rule)',
              }}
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
                <h2
                  className="font-display text-base font-semibold"
                  style={{ color: 'var(--color-ink)' }}
                >
                  Cross-chain x402 v2 payouts
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                  Pay any verified Nigerian bank from Stellar, Arbitrum, Base,
                  Solana, or NEAR via HTTP 402.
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

            <form
              onSubmit={(e) => void handleX402Challenge(e)}
              className="p-5 space-y-3.5"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    Origin chain
                  </label>
                  <div className="mt-1">
                    <CustomSelect
                      ariaLabel="Origin chain"
                      value={x402Origin}
                      onChange={(val) => {
                        const nextId =
                          val as (typeof X402_ORIGIN_OPTIONS)[number]['id'];
                        setX402Origin(nextId);
                        const found = X402_ORIGIN_OPTIONS.find(
                          (o) => o.id === nextId
                        );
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
                  <label
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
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
                  <label
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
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
                  <label
                    className="block text-xs font-medium"
                    style={{ color: 'var(--color-ink-2)' }}
                  >
                    10-digit NUBAN
                  </label>
                  <input
                    value={x402AccountNumber}
                    onChange={(e) =>
                      setX402AccountNumber(
                        e.target.value.replace(/\D/g, '').slice(0, 10)
                      )
                    }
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
                  style={{
                    background: 'var(--color-paper)',
                    borderColor: 'var(--color-rule)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="font-semibold"
                      style={{ color: 'var(--color-ink)' }}
                    >
                      HTTP 402 · ₦{x402State.payment.amountNgn.toLocaleString()} →{' '}
                      {x402State.payment.bankName}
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
                      {x402State.busy
                        ? 'Minting live deposit quote…'
                        : 'Mint live 1Click deposit address'}
                    </button>
                  ) : null}
                  {x402State.step === 'quoted' && x402State.quotedHint ? (
                    <div
                      className="fig space-y-1 pt-1 border-t"
                      style={{ borderColor: 'var(--color-rule)' }}
                    >
                      <div>
                        Send:{' '}
                        <strong>
                          {x402State.quotedHint.amountInFormatted}{' '}
                          {x402State.quotedHint.symbol}
                        </strong>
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
                    const origin =
                      typeof window !== 'undefined'
                        ? window.location.origin
                        : 'https://nogah.xyz';
                    const cmd = `curl -sS -X POST ${origin}/api/x402/pay -H "Content-Type: application/json" -d '{"amountNgn":${Number(x402AmountNgn) || 3500},"bankCode":"${x402BankCode}","accountNumber":"${x402AccountNumber}","origin":"${x402Origin}"}'`;
                    navigator.clipboard.writeText(cmd).catch(() => {});
                    setCopiedCurl(true);
                    setTimeout(() => setCopiedCurl(false), 1600);
                  }}
                  className="coral-btn-card"
                  style={{ minHeight: 34, padding: '0 12px', fontSize: '0.75rem' }}
                >
                  {copiedCurl ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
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
