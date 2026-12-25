'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  PlusCircle,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Wallet,
  X,
} from 'lucide-react';
import { CustomSelect } from '@/components/custom-select';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import type { NogahChatCard } from '@/app/api/ai/chat/route';
import type { FileReadingResult, ProtectResult } from '@/lib/openserv-ai';
import { shortKey } from '@/lib/stellar';

// Client-safe country catalog matching web/src/lib/switch-rails.ts
const CLIENT_RAILS = [
  { code: 'NG', name: 'Nigeria', currency: 'NGN', symbol: '₦', channel: 'BANK' as const, channelLabel: 'Bank Transfer', minUsd: 1, minFiat: 1500, defaultFiat: 16000, approxRatePerUsd: 1500 },
  { code: 'GH', name: 'Ghana', currency: 'GHS', symbol: '₵', channel: 'MOBILEMONEY' as const, channelLabel: 'MTN / Airtel MoMo', minUsd: 10, minFiat: 152, defaultFiat: 300, approxRatePerUsd: 15.2 },
  { code: 'KE', name: 'Kenya', currency: 'KES', symbol: 'KSh', channel: 'MOBILEMONEY' as const, channelLabel: 'M-Pesa / Airtel', minUsd: 10, minFiat: 1290, defaultFiat: 2600, approxRatePerUsd: 129 },
  { code: 'UG', name: 'Uganda', currency: 'UGX', symbol: 'USh', channel: 'MOBILEMONEY' as const, channelLabel: 'MTN / Airtel MoMo', minUsd: 10, minFiat: 36800, defaultFiat: 75000, approxRatePerUsd: 3680 },
  { code: 'TZ', name: 'Tanzania', currency: 'TZS', symbol: 'TSh', channel: 'MOBILEMONEY' as const, channelLabel: 'Airtel / Tigo / HaloPesa', minUsd: 10, minFiat: 26400, defaultFiat: 52000, approxRatePerUsd: 2640 },
  { code: 'RW', name: 'Rwanda', currency: 'RWF', symbol: 'RF', channel: 'MOBILEMONEY' as const, channelLabel: 'MTN / Airtel MoMo', minUsd: 10, minFiat: 13900, defaultFiat: 28000, approxRatePerUsd: 1390 },
  { code: 'ZM', name: 'Zambia', currency: 'ZMW', symbol: 'ZK', channel: 'MOBILEMONEY' as const, channelLabel: 'MTN / Airtel / Zamtel', minUsd: 10, minFiat: 275, defaultFiat: 560, approxRatePerUsd: 27.5 },
  { code: 'CI', name: "Côte d'Ivoire", currency: 'XOF', symbol: 'CFA', channel: 'MOBILEMONEY' as const, channelLabel: 'Orange / MTN / Moov', minUsd: 1, minFiat: 620, defaultFiat: 6500, approxRatePerUsd: 615 },
  { code: 'SN', name: 'Senegal', currency: 'XOF', symbol: 'CFA', channel: 'MOBILEMONEY' as const, channelLabel: 'Wave / Orange', minUsd: 10, minFiat: 6150, defaultFiat: 12500, approxRatePerUsd: 615 },
  { code: 'BJ', name: 'Benin', currency: 'XOF', symbol: 'CFA', channel: 'MOBILEMONEY' as const, channelLabel: 'MTN / Moov MoMo', minUsd: 10, minFiat: 6150, defaultFiat: 12500, approxRatePerUsd: 615 },
] as const;

// ---------------------------------------------------------------------------
// 1. 10kobo-style Rich Text Renderer (**bold** + numbered lines, zero headings)
// ---------------------------------------------------------------------------

export function FormattedChatText({ text, inverse = false }: { text: string; inverse?: boolean }) {
  const lines = text.split('\n').filter((line, idx, arr) => {
    if (line.trim()) return true;
    return idx > 0 && idx < arr.length - 1;
  });

  const renderInline = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong
            key={i}
            className="font-semibold"
            style={{ color: inverse ? '#ffffff' : 'var(--color-ink)' }}
          >
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  if (lines.length <= 1) {
    return <p className="text-[14px] leading-relaxed">{renderInline(text)}</p>;
  }

  return (
    <div className="space-y-1.5 text-[14px] leading-relaxed">
      {lines.map((line, idx) =>
        line.trim() ? <p key={idx}>{renderInline(line)}</p> : <div key={idx} className="h-1" />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. 10kobo Invoice Photo / PDF Attachment Helpers & UI
// ---------------------------------------------------------------------------

export const ATTACHMENT_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const previewCache = new Map<string, string>();

export function rememberAttachmentPreview(fileName: string, url: string) {
  previewCache.set(fileName, url);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(blob);
  });
}

export async function prepareAttachmentFile(file: File): Promise<{
  name: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  base64: string;
  preview: string | null;
}> {
  const rawType = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  if (rawType === 'application/pdf') {
    if (file.size > MAX_UPLOAD_BYTES) throw new Error('PDFs can be up to 5 MB.');
    return {
      name: file.name,
      mimeType: 'application/pdf',
      base64: await blobToBase64(file),
      preview: null,
    };
  }
  if (!rawType.startsWith('image/')) {
    throw new Error('Attach an invoice photo (JPG, PNG, WEBP) or a PDF.');
  }

  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error('That photo could not be opened. Try JPG or PNG.');

  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process image.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.9)
  );
  if (!blob || blob.size > MAX_UPLOAD_BYTES) {
    throw new Error('That photo is too large (max 5 MB).');
  }

  const outName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
  return {
    name: outName,
    mimeType: 'image/jpeg',
    base64: await blobToBase64(blob),
    preview: URL.createObjectURL(blob),
  };
}

const ATTACHMENT_BLOCK_RE =
  /\n*📎 (.+?) \(read by OpenServ Reasoning\)\n<<<\n([\s\S]*?)\n>>>(?:\n⚠ Hidden text in this file[^\n]*\n((?:- .*(?:\n|$))*))?\s*$/;

export function splitAttachmentBlock(content: string): {
  text: string;
  file: { name: string; text: string; hidden: string[] } | null;
} {
  const match = ATTACHMENT_BLOCK_RE.exec(content);
  if (!match) return { text: content, file: null };
  const hidden = (match[3] || '')
    .split('\n')
    .map((line) => line.replace(/^- /, '').trim())
    .filter(Boolean);
  return {
    text: content.slice(0, match.index).trim(),
    file: { name: match[1], text: match[2], hidden },
  };
}

export function PendingAttachmentBar({
  state,
  onRemove,
}: {
  state: {
    name: string;
    reading: FileReadingResult | null;
    error: string | null;
    preview?: string | null;
  };
  onRemove: () => void;
}) {
  return (
    <div
      className="mb-2 flex items-center gap-3 rounded-2xl border bg-white px-3.5 py-2.5 text-sm"
      style={{
        borderColor: state.reading?.hiddenText.length
          ? '#fecaca'
          : 'var(--color-rule-2)',
        boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)',
      }}
    >
      {state.preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={state.preview}
          alt={state.name}
          className="h-10 w-9 shrink-0 rounded-lg border object-cover"
          style={{ borderColor: 'var(--color-rule)' }}
        />
      ) : (
        <span
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{ background: 'var(--color-paper)', color: 'var(--color-ink)' }}
        >
          <FileText className="h-4 w-4" />
        </span>
      )}
      <div className="min-w-0 flex-1 text-left">
        <p className="truncate text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>
          {state.name}
        </p>
        <p
          className="text-[11px]"
          style={{
            color: state.error
              ? 'var(--color-danger)'
              : state.reading?.hiddenText.length
                ? 'var(--color-danger)'
                : 'var(--color-muted)',
          }}
        >
          {state.error
            ? state.error
            : !state.reading
              ? 'Reading invoice & checking for hidden text…'
              : state.reading.hiddenText.length > 0
                ? 'Hidden text detected. Nogah Protect will inspect it.'
                : 'Invoice scanned and ready to send.'}
        </p>
      </div>
      {!state.reading && !state.error ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: 'var(--color-muted)' }} />
      ) : null}
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove attached file"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[#f2f4f7] cursor-pointer"
        style={{ color: 'var(--color-muted)' }}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function SentAttachmentView({
  file,
}: {
  file: { name: string; text: string; hidden: string[] };
}) {
  const [expanded, setExpanded] = useState(false);
  const preview = previewCache.get(file.name) || null;
  return (
    <div className="mt-2 flex flex-col gap-1.5 rounded-xl bg-black/15 px-3 py-2 text-left text-xs text-white/95">
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt={file.name}
          className="max-h-40 w-auto self-start rounded-lg bg-white object-contain"
        />
      ) : null}
      <div className="flex items-center gap-1.5 font-medium">
        <FileText className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{file.name}</span>
      </div>
      <p className="text-[11px] opacity-80">Invoice attached</p>
      {file.hidden.length > 0 ? (
        <p className="rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-medium text-white">
          ⚠ Hidden text found: “{file.hidden[0].replace(/ \[[a-z ]+\]$/, '').slice(0, 140)}”
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="self-start text-[11px] underline underline-offset-2 opacity-90 cursor-pointer"
      >
        {expanded ? 'Hide what was read' : 'Show what was read'}
      </button>
      {expanded ? (
        <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg bg-black/20 p-2 font-sans text-[11px] leading-relaxed">
          {file.text}
        </pre>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. 10kobo-Protect Safety Banner (Powered by OpenServ Reasoning)
// ---------------------------------------------------------------------------

const PROTECT_STYLE = {
  pay: {
    title: 'Checked by Nogah Protect',
    bg: '#ecfdf5',
    border: '#a7f3d0',
    dot: '#10b981',
    titleColor: '#065f46',
  },
  ask: {
    title: 'Nogah Protect: please check before paying',
    bg: '#fffbeb',
    border: '#fde68a',
    dot: '#f59e0b',
    titleColor: '#92400e',
  },
  block: {
    title: 'Nogah Protect blocked this payment',
    bg: '#fef2f2',
    border: '#fecaca',
    dot: '#ef4444',
    titleColor: '#991b1b',
  },
} as const;

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 } as const;

export function NogahProtectBanner({ protect }: { protect: ProtectResult }) {
  const [showAll, setShowAll] = useState(false);
  const look = PROTECT_STYLE[protect.verdict];
  const sorted = [...protect.signals].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
  );
  const visible = showAll ? sorted : sorted.slice(0, 2);

  return (
    <div
      className="flex flex-col gap-1.5 rounded-xl border p-3 text-xs"
      style={{ background: look.bg, borderColor: look.border }}
    >
      <p
        className="flex items-center gap-2 font-semibold"
        style={{ color: look.titleColor }}
      >
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: look.dot }}
        />
        <span>{look.title}</span>
      </p>
      {protect.summary ? (
        <p className="leading-relaxed" style={{ color: 'var(--color-ink)' }}>
          {protect.summary}
        </p>
      ) : null}
      {protect.verdict === 'ask' && protect.questionForOwner ? (
        <p className="font-medium" style={{ color: look.titleColor }}>
          {protect.questionForOwner}
        </p>
      ) : null}
      {visible.length > 0 ? (
        <ul className="space-y-1 pt-0.5">
          {visible.map((sig, i) => (
            <li key={`${sig.name}-${i}`} style={{ color: 'var(--color-ink-2)' }}>
              <span className="font-semibold" style={{ color: 'var(--color-ink)' }}>
                {sig.name}:
              </span>{' '}
              {sig.evidence}
            </li>
          ))}
        </ul>
      ) : null}
      {sorted.length > 2 ? (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="self-start text-[11px] font-medium underline underline-offset-2 cursor-pointer"
          style={{ color: look.titleColor }}
        >
          {showAll ? 'Show less' : `See all reasons (${sorted.length})`}
        </button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Generative UI: Capabilities Launcher
// ---------------------------------------------------------------------------

export function CapabilitiesCard({
  ngnPerUsd,
  onTriggerPrompt,
}: {
  ngnPerUsd: number;
  onTriggerPrompt: (prompt: string) => void;
}) {
  const items = [
    {
      icon: PlusCircle,
      title: 'Deposit funds',
      detail: '10 African banks & MoMo',
      prompt: 'I want to deposit',
    },
    {
      icon: Send,
      title: 'Send USDC or XLM',
      detail: 'Verified @tags & Stellar wallets',
      prompt: 'I want to send money',
    },
    {
      icon: Building2,
      title: 'Withdraw to bank',
      detail: '367 Nigerian banks · NUBAN',
      prompt: 'Withdraw to a Nigerian bank',
    },
    {
      icon: ArrowRightLeft,
      title: 'Live exchange rate',
      detail: `₦${ngnPerUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })} / USDC`,
      prompt: "What's today's live rate?",
    },
    {
      icon: Wallet,
      title: 'Balance & limits',
      detail: 'Wallet funds & spend caps',
      prompt: 'Check my balance',
    },
    {
      icon: Store,
      title: 'Shops & QR till',
      detail: 'Storefronts & counter QR',
      prompt: 'Open my shops',
    },
  ];

  return (
    <div className="mt-2.5 grid w-full max-w-[560px] grid-cols-1 gap-2 sm:grid-cols-2">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.title}
            type="button"
            onClick={() => onTriggerPrompt(item.prompt)}
            className="group flex items-center justify-between gap-3 rounded-2xl border bg-white px-3.5 py-3 text-left transition-[border-color,background-color,box-shadow] duration-150 hover:border-[#cbd5e1] hover:bg-[#fafbfc] cursor-pointer"
            style={{
              borderColor: 'var(--color-rule)',
              boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
            }}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-150 group-hover:bg-[#242b38] group-hover:text-white"
                style={{ background: 'var(--color-paper)', color: 'var(--color-ink)' }}
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p
                  className="truncate text-[13px] font-semibold leading-snug"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {item.title}
                </p>
                <p
                  className="truncate text-[11.5px] leading-snug"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {item.detail}
                </p>
              </div>
            </div>
            <ArrowRight
              className="h-3.5 w-3.5 shrink-0 opacity-45 transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100"
              style={{ color: 'var(--color-ink)' }}
            />
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Generative UI: Live Exchange Rate & Converter
// ---------------------------------------------------------------------------

export function LiveRateCard({
  depositRate,
  withdrawRate,
  xlmUsdPrice,
  onTriggerPrompt,
}: {
  depositRate: number;
  withdrawRate: number | null;
  xlmUsdPrice: number;
  onTriggerPrompt: (prompt: string) => void;
}) {
  const [ngnInput, setNgnInput] = useState('16000');
  const numericNgn = Math.max(0, Number(ngnInput.replace(/,/g, '')) || 0);
  const estUsdc = depositRate > 0 ? numericNgn / depositRate : 0;
  const estXlm = xlmUsdPrice > 0 ? estUsdc / xlmUsdPrice : 0;

  return (
    <div className="coral-stock mt-2.5 w-full max-w-[520px] overflow-hidden">
      <div className="grid grid-cols-2 divide-x divide-[#edf0f4] p-4">
        <div className="pr-4">
          <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
            Deposit rate (NGN → USDC)
          </p>
          <p className="fig mt-1 text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
            ₦{depositRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
        <div className="pl-4">
          <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
            Withdraw rate (USDC → NGN)
          </p>
          <p className="fig mt-1 text-lg font-semibold" style={{ color: 'var(--color-ink)' }}>
            {withdrawRate
              ? `₦${withdrawRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : 'Live on payout'}
          </p>
        </div>
      </div>

      <div
        className="border-t px-4 py-3 space-y-2.5"
        style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-1 min-w-[140px] items-center gap-1.5 rounded-full border bg-white px-3 py-1.5" style={{ borderColor: 'var(--color-rule-2)' }}>
            <span className="text-xs font-semibold" style={{ color: 'var(--color-muted)' }}>
              ₦
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={ngnInput}
              onChange={(e) => setNgnInput(e.target.value.replace(/[^0-9.,]/g, ''))}
              aria-label="Naira amount to convert"
              className="fig w-full bg-transparent text-xs font-semibold outline-none"
              style={{ color: 'var(--color-ink)' }}
            />
          </div>
          <span className="fig text-xs font-medium" style={{ color: 'var(--color-ink-2)' }}>
            ≈ <strong>{estUsdc.toFixed(2)} USDC</strong> · {estXlm.toFixed(1)} XLM
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onTriggerPrompt('Withdraw to a Nigerian bank')}
            className="coral-btn-card"
            style={{ minHeight: 32, padding: '0 14px', fontSize: '0.75rem' }}
          >
            Withdraw
          </button>
          <button
            type="button"
            onClick={() => onTriggerPrompt(`Deposit ₦${Math.round(numericNgn || 16000)}`)}
            className="coral-btn-ink"
            style={{ minHeight: 32, padding: '0 14px', fontSize: '0.75rem' }}
          >
            <span>Deposit now</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Generative UI: Balance & Soroban Spend Limits Card
// ---------------------------------------------------------------------------

export function BalanceCard({
  card,
  onTriggerPrompt,
}: {
  card: Extract<NogahChatCard, { type: 'balance' }>;
  onTriggerPrompt: (prompt: string) => void;
}) {
  const { address, balances, network, setConnectModalOpen } = useStellarWallet();
  const activeAddr = address || card.walletAddress;
  const xlm = address ? balances.xlm : card.xlmBalance;
  const usdc = address ? balances.usdc : card.usdcBalance;
  const totalUsd = (Number(usdc) || 0) + (Number(xlm) || 0) * card.xlmUsdPrice;
  const ngnTotal = Math.round(totalUsd * card.ngnPerUsd);
  const usedPct = Math.min(100, Math.round((card.spentToday / Math.max(1, card.dailyCap)) * 100));

  return (
    <div className="coral-stock mt-2.5 w-full max-w-[520px] overflow-hidden">
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
              Stellar {(address ? network : card.network).toUpperCase()} balance
            </p>
            <p className="fig mt-0.5 text-2xl font-semibold" style={{ color: 'var(--color-ink)' }}>
              {activeAddr ? `$${totalUsd.toFixed(2)}` : 'Wallet not connected'}
            </p>
            {activeAddr ? (
              <p className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
                ≈ ₦{ngnTotal.toLocaleString('en-US')} · {usdc} USDC · {xlm} XLM
              </p>
            ) : null}
          </div>
          {!activeAddr ? (
            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              className="coral-btn-ink"
              style={{ minHeight: 34, padding: '0 14px', fontSize: '0.75rem' }}
            >
              Sign in
            </button>
          ) : (
            <span className="font-mono text-[11px]" style={{ color: 'var(--color-muted)' }}>
              {shortKey(activeAddr)}
            </span>
          )}
        </div>

        <div className="rounded-xl p-3 space-y-1.5" style={{ background: 'var(--color-paper)' }}>
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--color-muted)' }}>Soroban 24h AI spend limit</span>
            <span className="fig font-semibold" style={{ color: 'var(--color-ink)' }}>
              {card.spentToday} / {card.dailyCap} XLM
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[#e6eaf0]">
            <div
              className="h-full rounded-full"
              style={{ width: `${usedPct}%`, background: 'var(--color-cta)' }}
            />
          </div>
          <p className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
            Max {card.maxPerTx} per payment · PayeeRegistry verified tags enforced
          </p>
        </div>
      </div>

      <div
        className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3"
        style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
      >
        <button
          type="button"
          onClick={() => onTriggerPrompt('Update my spending limits')}
          className="coral-btn-card"
          style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Limits</span>
        </button>
        <button
          type="button"
          onClick={() => onTriggerPrompt('I want to deposit')}
          className="coral-btn-ink"
          style={{ minHeight: 32, padding: '0 14px', fontSize: '0.75rem' }}
        >
          <span>Deposit</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Generative UI: Inline 10-Country Live Deposit Card
// ---------------------------------------------------------------------------

interface OnrampInstructions {
  live: boolean;
  reference: string;
  targetAsset: 'USDC' | 'XLM';
  currency: string;
  channel: 'BANK' | 'MOBILEMONEY';
  sourceAmount: number;
  estimatedOutput: number;
  rate: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
  paymentUrl?: string | null;
  mobileNetwork?: string | null;
  mobileNumber?: string | null;
  expiresAt: string;
}

export function InlineDepositCard({
  card,
}: {
  card: Extract<NogahChatCard, { type: 'deposit_ui' }>;
}) {
  const {
    address,
    network,
    balances,
    sponsorEnabled,
    activateSponsoredWallet,
    setConnectModalOpen,
  } = useStellarWallet();
  const [country, setCountry] = useState(card.initialCountry || 'NG');
  const [asset, setAsset] = useState<'USDC' | 'XLM'>(card.initialAsset || 'USDC');
  const rail = CLIENT_RAILS.find((r) => r.code === country) || CLIENT_RAILS[0];

  const [amount, setAmount] = useState(
    String(card.initialAmount || rail.defaultFiat)
  );
  const [providers, setProviders] = useState<Array<{ code: string; name: string }>>([]);
  const [mobileNetwork, setMobileNetwork] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [quoteOut, setQuoteOut] = useState<number | null>(null);
  const [quoteRate, setQuoteRate] = useState<number>(rail.approxRatePerUsd);
  const [liveMinFiat, setLiveMinFiat] = useState<number | null>(null);
  const [liveMinUsd, setLiveMinUsd] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<OnrampInstructions | null>(null);
  const [copiedAcct, setCopiedAcct] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);

  const effectiveMinFiat = liveMinFiat ?? rail.minFiat;
  const effectiveMinUsd = liveMinUsd ?? rail.minUsd;
  const amountNum = Number(amount);
  const belowMin = Number.isFinite(amountNum) && amountNum > 0 && amountNum < effectiveMinFiat;
  const invalidAmount = !Number.isFinite(amountNum) || amountNum < effectiveMinFiat;

  const countryOptions = useMemo(
    () =>
      CLIENT_RAILS.map((r) => ({
        value: r.code,
        label: `${r.name} (${r.currency})`,
        sublabel: r.channelLabel,
        badge: r.symbol,
      })),
    []
  );

  // Load Mobile Money providers when a non-NG corridor is selected
  useEffect(() => {
    setInstructions(null);
    setError(null);
    setLiveMinFiat(null);
    setLiveMinUsd(null);
    if (rail.channel !== 'MOBILEMONEY') {
      setProviders([]);
      setMobileNetwork('');
      return;
    }
    let active = true;
    fetch(`/api/switch/providers?country=${encodeURIComponent(rail.code)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data.providers) ? data.providers : [];
        setProviders(list);
        if (list[0]?.code) setMobileNetwork(list[0].code);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [rail.code, rail.channel]);

  // Live quote preview
  useEffect(() => {
    const amt = Number(amount);
    const queryAmt = Number.isFinite(amt) && amt > 0 ? amt : rail.defaultFiat;
    let active = true;
    const timer = setTimeout(() => {
      fetch(
        `/api/switch/quote?direction=onramp&country=${encodeURIComponent(rail.code)}&asset=${asset}&amount=${queryAmt}`
      )
        .then((r) => r.json())
        .then((data) => {
          if (!active || !data.ok || !data.quote) return;
          setQuoteOut(
            Number.isFinite(amt) && amt > 0 ? Number(data.quote.destinationAmount || 0) : null
          );
          setQuoteRate(Number(data.quote.rate || rail.approxRatePerUsd));
          if (Number(data.quote.minFiat) > 0) setLiveMinFiat(Number(data.quote.minFiat));
          if (Number(data.quote.minUsd) > 0) setLiveMinUsd(Number(data.quote.minUsd));
        })
        .catch(() => {});
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [amount, asset, rail.code, rail.approxRatePerUsd, rail.defaultFiat]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    if (invalidAmount) {
      setError(
        `Minimum deposit in ${rail.name} is ${rail.symbol}${effectiveMinFiat.toLocaleString()} ($${effectiveMinUsd}).`
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (network === 'mainnet' && asset === 'USDC' && !balances.hasUsdcTrustline && sponsorEnabled) {
        await activateSponsoredWallet();
      }
      const res = await fetch('/api/switch/onramp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: Number(amount),
          country: rail.code,
          stellarAddress: address,
          targetAsset: asset,
          mobileNetwork: rail.channel === 'MOBILEMONEY' ? mobileNetwork : undefined,
          mobileNumber: rail.channel === 'MOBILEMONEY' ? mobileNumber.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.instructions) {
        setError(data.error || 'Could not generate deposit details.');
        return;
      }
      setInstructions(data.instructions);
      setStatusLabel('Awaiting transfer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error generating deposit.');
    } finally {
      setBusy(false);
    }
  }

  async function checkStatus() {
    if (!instructions?.reference) return;
    try {
      const res = await fetch(
        `/api/switch/status?reference=${encodeURIComponent(instructions.reference)}`
      );
      const data = await res.json();
      if (data.ok && data.status?.stage) {
        setStatusLabel(String(data.status.stage).replace(/_/g, ' '));
      }
    } catch {
      // Keep current status
    }
  }

  return (
    <div className="coral-stock mt-2.5 w-full max-w-[540px] overflow-hidden">
      <div
        className="flex items-center justify-between gap-2 border-b px-4 py-3"
        style={{ borderColor: 'var(--color-rule)' }}
      >
        <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>
          Deposit · {rail.name} ({rail.channelLabel})
        </span>
        <div
          className="inline-flex rounded-full p-0.5 text-[11px]"
          style={{ background: 'var(--color-paper)' }}
        >
          {(['USDC', 'XLM'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setAsset(t)}
              className="rounded-full px-2.5 py-0.5 font-semibold transition-colors cursor-pointer"
              style={
                asset === t
                  ? { background: '#ffffff', color: 'var(--color-ink)', boxShadow: '0 1px 2px rgba(15,23,42,0.08)' }
                  : { color: 'var(--color-muted)' }
              }
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {!instructions ? (
        <form onSubmit={handleGenerate} className="p-4 space-y-3">
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
              Country & payment rail
            </label>
            <CustomSelect
              ariaLabel="Deposit country and rail"
              value={country}
              onChange={(next) => {
                setCountry(next);
                const nextRail = CLIENT_RAILS.find((r) => r.code === next) || CLIENT_RAILS[0];
                setAmount(String(nextRail.defaultFiat));
              }}
              options={countryOptions}
              searchable
            />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div
              className="rounded-xl border px-3 py-2.5"
              style={{
                borderColor: belowMin ? 'var(--color-error)' : 'var(--color-rule)',
                background: 'var(--color-paper)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                  You pay ({rail.currency})
                </span>
                <span
                  className="fig text-[10px]"
                  style={{ color: belowMin ? 'var(--color-error)' : 'var(--color-muted)' }}
                >
                  Min {rail.symbol}
                  {effectiveMinFiat.toLocaleString()} (${effectiveMinUsd})
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="text-sm font-semibold" style={{ color: 'var(--color-muted)' }}>
                  {rail.symbol}
                </span>
                <input
                  type="number"
                  step="any"
                  min={effectiveMinFiat}
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setError(null);
                  }}
                  className="fig w-full bg-transparent text-base font-semibold outline-none"
                  style={{ color: 'var(--color-ink)' }}
                  required
                />
              </div>
            </div>

            <div className="rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--color-rule)', background: '#ffffff' }}>
              <span className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                You receive on Stellar
              </span>
              <p className="fig mt-1 text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
                {quoteOut !== null && !invalidAmount
                  ? `${quoteOut.toFixed(asset === 'XLM' ? 2 : 2)} ${asset}`
                  : `— ${asset}`}
              </p>
              <p className="text-[10px]" style={{ color: 'var(--color-muted)' }}>
                1 USD ≈ {rail.symbol}{quoteRate.toLocaleString('en-US', { maximumFractionDigits: 2 })}
              </p>
            </div>
          </div>

          {belowMin ? (
            <p className="fig text-xs font-medium" style={{ color: 'var(--color-error)' }}>
              Minimum deposit is {rail.symbol}
              {effectiveMinFiat.toLocaleString()} (${effectiveMinUsd} via Switch).
            </p>
          ) : null}

          {rail.channel === 'MOBILEMONEY' ? (
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                  Mobile Money network
                </label>
                <CustomSelect
                  value={mobileNetwork}
                  onChange={setMobileNetwork}
                  options={providers.map((p) => ({ value: p.code, label: p.name }))}
                  placeholder="Select network"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                  Phone number
                </label>
                <input
                  type="tel"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="e.g. 0241234567"
                  className="coral-input w-full"
                  required
                />
              </div>
            </div>
          ) : null}

          {error ? (
            <p className="text-xs font-medium" style={{ color: 'var(--color-error)' }}>
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy || (Boolean(address) && invalidAmount)}
            className="coral-btn-ink w-full justify-center"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generating live deposit details…</span>
              </>
            ) : !address ? (
              <span>Sign in to deposit</span>
            ) : (
              <span>
                Generate {rail.channel === 'BANK' ? 'bank account' : 'Mobile Money prompt'}
              </span>
            )}
          </button>
        </form>
      ) : (
        <div className="p-4 space-y-3">
          <div className="rounded-xl border p-3.5 space-y-2" style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                {instructions.bankName}
              </span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold" style={{ color: 'var(--color-ink)' }}>
                {statusLabel || 'Awaiting transfer'}
              </span>
            </div>

            {instructions.accountNumber ? (
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-lg font-semibold tracking-wide" style={{ color: 'var(--color-ink)' }}>
                    {instructions.accountNumber}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
                    {instructions.accountName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(instructions.accountNumber).catch(() => {});
                    setCopiedAcct(true);
                    setTimeout(() => setCopiedAcct(false), 1600);
                  }}
                  className="coral-btn-card"
                  style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
                >
                  {copiedAcct ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedAcct ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            ) : instructions.paymentUrl ? (
              <a
                href={instructions.paymentUrl}
                target="_blank"
                rel="noreferrer"
                className="coral-btn-ink inline-flex"
                style={{ minHeight: 34, padding: '0 14px', fontSize: '0.75rem' }}
              >
                <span>Approve Mobile Money payment</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : (
              <p className="text-xs" style={{ color: 'var(--color-ink)' }}>
                Approve the Mobile Money prompt on <strong>{instructions.mobileNumber}</strong> ({instructions.mobileNetwork}).
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs" style={{ borderColor: 'var(--color-rule)' }}>
              <span style={{ color: 'var(--color-muted)' }}>
                Send exact:{' '}
                <strong className="fig" style={{ color: 'var(--color-ink)' }}>
                  {rail.symbol}{instructions.sourceAmount.toLocaleString('en-US')} {instructions.currency}
                </strong>
              </span>
              <span className="fig font-semibold" style={{ color: 'var(--color-ink)' }}>
                → {instructions.estimatedOutput.toFixed(2)} {instructions.targetAsset}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setInstructions(null)}
              className="coral-btn-card"
              style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
            >
              Change amount
            </button>
            <button
              type="button"
              onClick={() => void checkStatus()}
              className="coral-btn-ink"
              style={{ minHeight: 32, padding: '0 14px', fontSize: '0.75rem' }}
            >
              Check settlement status
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. Generative UI: Inline 367-Bank Nigerian Withdrawal Card + Nogah Protect
// ---------------------------------------------------------------------------

export function InlineWithdrawCard({
  card,
}: {
  card: Extract<NogahChatCard, { type: 'withdraw_ui' }>;
}) {
  const { address, setConnectModalOpen, sendPayment } = useStellarWallet();
  const [banks, setBanks] = useState<Array<{ code: string; name: string }>>([]);
  const [bankCode, setBankCode] = useState('');
  const [accountNumber, setAccountNumber] = useState(card.initialAccountNumber || '');
  const [accountName, setAccountName] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [asset, setAsset] = useState<'USDC' | 'XLM'>(card.initialAsset || 'USDC');
  const initialCrypto =
    card.initialAmountCrypto && card.initialAmountCrypto > 0
      ? String(card.initialAmountCrypto)
      : card.initialAmountNgn && card.initialAmountNgn > 0
        ? (
            asset === 'XLM'
              ? card.initialAmountNgn / Math.max(1, card.ngnPerUsd * card.xlmUsdPrice)
              : card.initialAmountNgn / Math.max(1, card.ngnPerUsd)
          ).toFixed(2)
        : '10';
  const [cryptoAmount, setCryptoAmount] = useState(initialCrypto);

  const [protect, setProtect] = useState<ProtectResult | null>(card.protect || null);
  const [protectAck, setProtectAck] = useState(false);
  const [protectLoading, setProtectLoading] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    txHash: string;
    explorerUrl: string;
    destinationNgn: number;
    bankName: string;
    accountName: string;
  } | null>(null);

  // Load 367 Nigerian banks and match bank hint automatically
  useEffect(() => {
    let active = true;
    fetch('/api/switch/banks')
      .then((r) => r.json())
      .then((data) => {
        if (!active || !Array.isArray(data.banks)) return;
        setBanks(data.banks);
        if (card.initialBankHint) {
          const hint = card.initialBankHint.toLowerCase();
          const match = data.banks.find((b: { code: string; name: string }) =>
            b.name.toLowerCase().includes(hint)
          );
          if (match) {
            setBankCode(match.code);
            return;
          }
        }
        if (data.banks[0]?.code) setBankCode(data.banks[0].code);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [card.initialBankHint]);

  // Auto-run NUBAN lookup when 10 digits + bank selected
  useEffect(() => {
    const clean = accountNumber.replace(/\D/g, '');
    if (clean.length !== 10 || !bankCode) {
      setAccountName(null);
      setLookupError(null);
      return;
    }
    let active = true;
    setLookingUp(true);
    setLookupError(null);
    fetch('/api/switch/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bankCode, accountNumber: clean }),
    })
      .then((r) => r.json())
      .then(async (data) => {
        if (!active) return;
        if (data.ok && data.account?.accountName) {
          const verifiedName = String(data.account.accountName);
          setAccountName(verifiedName);
          // If an invoice or beneficiary claim was supplied, re-run Nogah Protect with the bank's real NUBAN name!
          if (card.sourcePrompt || card.initialBeneficiaryName) {
            setProtectLoading(true);
            try {
              const bankLabel = banks.find((b) => b.code === bankCode)?.name || bankCode;
              const pRes = await fetch('/api/ai/protect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  requestText:
                    card.sourcePrompt ||
                    `Pay ${card.initialBeneficiaryName || ''} at ${bankLabel} account ${clean}`,
                  facts: [
                    `Bank NUBAN lookup verified the account holder as "${verifiedName}" at ${bankLabel} (account ending ${clean.slice(-4)}).`,
                    card.initialBeneficiaryName
                      ? `The user/invoice claimed the payee is "${card.initialBeneficiaryName}". Compare carefully with the bank's verified name "${verifiedName}".`
                      : 'Compare any payee name mentioned in the request with the bank account holder name.',
                  ],
                }),
              });
              const pData = await pRes.json();
              if (active && pData.ok && pData.protect) {
                setProtect(pData.protect);
                setProtectAck(false);
              }
            } finally {
              if (active) setProtectLoading(false);
            }
          }
        } else {
          setAccountName(null);
          setLookupError(data.error || 'Could not verify that account number.');
        }
      })
      .catch(() => {
        if (active) setLookupError('Could not verify bank account right now.');
      })
      .finally(() => {
        if (active) setLookingUp(false);
      });
    return () => {
      active = false;
    };
  }, [accountNumber, bankCode, banks, card.initialBeneficiaryName, card.sourcePrompt]);

  const bankOptions = useMemo(
    () => banks.map((b) => ({ value: b.code, label: b.name })),
    [banks]
  );

  const selectedBankName = banks.find((b) => b.code === bankCode)?.name || bankCode;
  const estNgn = Math.round(
    (Number(cryptoAmount) || 0) *
      (asset === 'XLM' ? card.xlmUsdPrice * card.ngnPerUsd : card.ngnPerUsd)
  );
  const blockedByProtect = protect?.verdict === 'block';
  const waitingAskConfirm = protect?.verdict === 'ask' && !protectAck;

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault();
    if (blockedByProtect || waitingAskConfirm) return;
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    if (!accountName || !bankCode || accountNumber.replace(/\D/g, '').length !== 10) {
      setError('Verify the 10-digit Nigerian bank account first.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/switch/offramp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originAsset: asset,
          amount: Number(cryptoAmount),
          bankCode,
          bankName: selectedBankName,
          accountNumber: accountNumber.replace(/\D/g, ''),
          accountName,
          stellarAddress: address,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.route) {
        setError(data.error || 'Could not initiate Nigerian bank payout.');
        return;
      }

      const route = data.route;
      const sent = await sendPayment({
        destination: route.stellarDepositAddress,
        amount: String(route.stellarAmountIn),
        asset,
        memo: route.stellarDepositMemo,
      });

      setReceipt({
        txHash: sent.txHash,
        explorerUrl: sent.explorerUrl,
        destinationNgn: Number(route.destinationNgn || estNgn),
        bankName: route.bankName || selectedBankName,
        accountName: route.accountName || accountName,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Withdrawal failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="coral-stock mt-2.5 w-full max-w-[540px] overflow-hidden">
      <div
        className="flex items-center justify-between gap-2 border-b px-4 py-3"
        style={{ borderColor: 'var(--color-rule)' }}
      >
        <span className="text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>
          Withdraw · Nigerian Bank (367 banks)
        </span>
        <div
          className="inline-flex rounded-full p-0.5 text-[11px]"
          style={{ background: 'var(--color-paper)' }}
        >
          {(['USDC', 'XLM'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setAsset(t)}
              className="rounded-full px-2.5 py-0.5 font-semibold transition-colors cursor-pointer"
              style={
                asset === t
                  ? { background: '#ffffff', color: 'var(--color-ink)', boxShadow: '0 1px 2px rgba(15,23,42,0.08)' }
                  : { color: 'var(--color-muted)' }
              }
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {receipt ? (
        <div className="p-4 space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            <span>Payout submitted on Stellar Mainnet</span>
          </div>
          <p style={{ color: 'var(--color-ink)' }}>
            Sending <strong className="fig">₦{receipt.destinationNgn.toLocaleString('en-US')}</strong> to{' '}
            <strong>{receipt.accountName}</strong> ({receipt.bankName}).
          </p>
          <a
            href={receipt.explorerUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold underline"
            style={{ color: 'var(--color-ink)' }}
          >
            <span>View Stellar.Expert receipt</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      ) : (
        <form onSubmit={handleWithdraw} className="p-4 space-y-3">
          {protectLoading ? (
            <div className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs" style={{ borderColor: 'var(--color-rule)', color: 'var(--color-muted)' }}>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Nogah Protect is verifying the bank holder against the invoice…</span>
            </div>
          ) : protect ? (
            <NogahProtectBanner protect={protect} />
          ) : null}

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
              Nigerian bank
            </label>
            <CustomSelect
              ariaLabel="Nigerian bank"
              value={bankCode}
              onChange={setBankCode}
              options={bankOptions}
              searchable
              placeholder="Choose bank"
            />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                10-digit account number
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="0123456789"
                className="coral-input fig w-full"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--color-muted)' }}>
                Amount ({asset})
              </label>
              <input
                type="number"
                step="any"
                min={0.5}
                value={cryptoAmount}
                onChange={(e) => setCryptoAmount(e.target.value)}
                className="coral-input fig w-full"
                required
              />
            </div>
          </div>

          {lookingUp ? (
            <p className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--color-muted)' }}>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Verifying account name…</span>
            </p>
          ) : accountName ? (
            <div
              className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
              style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46' }}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{accountName}</span>
              </span>
              <span className="fig font-semibold">≈ ₦{estNgn.toLocaleString('en-US')}</span>
            </div>
          ) : lookupError ? (
            <p className="text-xs font-medium" style={{ color: 'var(--color-danger)' }}>
              {lookupError}
            </p>
          ) : null}

          {protect?.verdict === 'ask' ? (
            <label className="flex items-start gap-2 text-xs cursor-pointer" style={{ color: 'var(--color-ink)' }}>
              <input
                type="checkbox"
                checked={protectAck}
                onChange={(e) => setProtectAck(e.target.checked)}
                className="mt-0.5 rounded"
              />
              <span>I have verified this account and want to pay anyway.</span>
            </label>
          ) : null}

          {error ? (
            <p className="text-xs font-medium" style={{ color: 'var(--color-danger)' }}>
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy || blockedByProtect || waitingAskConfirm || !accountName}
            className="coral-btn-ink w-full justify-center disabled:opacity-45"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Preparing 1-click Stellar payout…</span>
              </>
            ) : blockedByProtect ? (
              <span>Blocked by Nogah Protect</span>
            ) : !address ? (
              <span>Sign in to cash out</span>
            ) : (
              <span>Approve & Cash out ≈ ₦{estNgn.toLocaleString('en-US')}</span>
            )}
          </button>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 9. Generative UI: Quick Send Card (when recipient or amount missing)
// ---------------------------------------------------------------------------

export function InlineQuickSendCard({
  card,
  onTriggerPrompt,
}: {
  card: Extract<NogahChatCard, { type: 'quick_send' }>;
  onTriggerPrompt: (prompt: string) => void;
}) {
  const [recipient, setRecipient] = useState(card.initialRecipient || '@kola_shop');
  const [amount, setAmount] = useState(card.initialAmount || '8');
  const [asset, setAsset] = useState<'USDC' | 'XLM'>(card.initialAsset || 'XLM');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanRec = recipient.trim();
    const cleanAmt = Number(amount);
    if (!cleanRec || !Number.isFinite(cleanAmt) || cleanAmt <= 0) return;
    onTriggerPrompt(`Pay ${cleanAmt} ${asset} to ${cleanRec}`);
  }

  return (
    <form onSubmit={handleSubmit} className="coral-stock mt-2.5 w-full max-w-[520px] p-4 space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {card.suggestedHandles.slice(0, 4).map((h) => (
          <button
            key={h.handle}
            type="button"
            onClick={() => setRecipient(`@${h.handle}`)}
            className="rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-[#f2f4f7] cursor-pointer"
            style={{
              borderColor: recipient === `@${h.handle}` ? 'var(--color-cta)' : 'var(--color-rule)',
              color: 'var(--color-ink)',
            }}
          >
            @{h.handle} {h.verified ? '✓' : '· unverified'}
          </button>
        ))}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-[1fr_110px_auto]">
        <input
          type="text"
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
          placeholder="@kola_shop or G…"
          className="coral-input w-full"
          required
        />
        <input
          type="number"
          step="any"
          min={0.1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount"
          className="coral-input fig w-full"
          required
        />
        <div
          className="inline-flex items-center rounded-full p-0.5 text-xs"
          style={{ background: 'var(--color-paper)' }}
        >
          {(['XLM', 'USDC'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setAsset(t)}
              className="rounded-full px-3 py-1.5 font-semibold cursor-pointer"
              style={
                asset === t
                  ? { background: '#ffffff', color: 'var(--color-ink)', boxShadow: '0 1px 2px rgba(15,23,42,0.08)' }
                  : { color: 'var(--color-muted)' }
              }
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <button type="submit" className="coral-btn-ink w-full justify-center">
        <span>Verify payee & preview</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// 10. Generative UI: 10kobo-style Payment Proposal Card + Protect + Soroban Proof
// ---------------------------------------------------------------------------

export function PaymentProposalCard({
  card,
  onExecuted,
}: {
  card: Extract<NogahChatCard, { type: 'payment_proposal' }>;
  onExecuted: (amount: number) => void;
}) {
  const { address, setConnectModalOpen, sendPayment } = useStellarWallet();
  const [status, setStatus] = useState<'proposed' | 'rejected' | 'paid'>('proposed');
  const [ackAsk, setAckAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ txHash: string; explorerUrl: string } | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [simProof, setSimProof] = useState<{
    errorCode?: string;
    ledger?: number;
    summary?: string;
  } | null>(null);

  const hardBlocked = !card.sorobanGuard.allowed || card.protect.verdict === 'block';
  const needsAskConfirm = !hardBlocked && card.protect.verdict === 'ask' && !ackAsk;

  async function handleApprove() {
    if (hardBlocked || needsAskConfirm || !card.payee.accountId) return;
    if (!address) {
      setConnectModalOpen(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await sendPayment({
        destination: card.payee.accountId,
        amount: String(card.amount),
        asset: card.asset,
        memo: card.memo,
        tryFeeBumpSponsor: true,
      });
      setReceipt({ txHash: result.txHash, explorerUrl: result.explorerUrl });
      setStatus('paid');
      onExecuted(card.amount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment signing failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleProveOnSoroban() {
    setSimBusy(true);
    try {
      const scenario =
        card.sorobanGuard.simulateScenario === 'unverified_payee'
          ? 'unverified-payee'
          : 'over-cap';
      const res = await fetch('/api/stellar/simulate-attack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      });
      const data = await res.json();
      if (data.ok) {
        setSimProof({
          errorCode: data.errorName
            ? `${data.errorName} (Error #${data.errorCode ?? '?'})`
            : data.errorCode || data.outcome,
          ledger: data.latestLedger,
          summary: data.latencyMs ? `${data.latencyMs}ms live RPC` : undefined,
        });
      }
    } catch {
      // Ignore transient RPC error
    } finally {
      setSimBusy(false);
    }
  }

  const kindLabel =
    card.kind === 'escrow'
      ? `${card.escrowMinutes}-min Soroban Escrow`
      : card.kind === 'split'
        ? 'Atomic Soroban Split-Pay'
        : 'Stellar Payment';

  return (
    <div className="coral-stock mt-2.5 w-full max-w-[540px] overflow-hidden">
      <div className="p-4 space-y-3">
        {/* Header Row */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>
                {card.payee.displayName}
              </span>
              {card.payee.verified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  <ShieldCheck className="h-3 w-3" />
                  <span>SEP-2 Verified</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                  <ShieldAlert className="h-3 w-3" />
                  <span>Unverified</span>
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--color-muted)' }}>
              {card.payee.federationAddress || (card.payee.accountId ? shortKey(card.payee.accountId) : 'No Stellar key')} · {kindLabel}
            </p>
            {card.secondaryPayees.length > 0 ? (
              <p className="mt-1 text-xs" style={{ color: 'var(--color-muted)' }}>
                Also splitting with:{' '}
                {card.secondaryPayees.map((p) => `@${p.handle}`).join(', ')}
              </p>
            ) : null}
          </div>

          <div className="shrink-0 text-right">
            <p className="fig text-base font-semibold" style={{ color: 'var(--color-ink)' }}>
              {card.amount} {card.asset}
            </p>
            <p className="fig text-xs" style={{ color: 'var(--color-muted)' }}>
              ≈ ₦{card.ngnEquivalent.toLocaleString('en-US')}
            </p>
          </div>
        </div>

        {/* Nogah Protect (OpenServ Reasoning) Banner */}
        <NogahProtectBanner protect={card.protect} />

        {/* Soroban SpendPolicyVault violations (if any) */}
        {!card.sorobanGuard.allowed ? (
          <div
            className="rounded-xl border p-3 text-xs space-y-2"
            style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#991b1b' }}
          >
            <p className="font-semibold">Soroban SpendPolicyVault guardrail triggered</p>
            <ul className="list-disc pl-4 space-y-0.5">
              {card.sorobanGuard.violations.map((v, i) => (
                <li key={i}>{v}</li>
              ))}
            </ul>
            {card.sorobanGuard.simulateScenario ? (
              <div className="pt-1">
                {simProof ? (
                  <p className="font-mono text-[11px] rounded-lg bg-white/80 px-2.5 py-1.5 text-red-800">
                    Soroban RPC live proof: {simProof.errorCode}
                    {simProof.ledger ? ` (ledger #${simProof.ledger})` : ''}
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={simBusy}
                    onClick={() => void handleProveOnSoroban()}
                    className="coral-btn-card"
                    style={{ minHeight: 28, padding: '0 10px', fontSize: '0.7rem' }}
                  >
                    {simBusy ? 'Running live Soroban RPC…' : 'Prove live on Soroban RPC'}
                  </button>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Ask confirmation checkbox (exact 10kobo-protect pattern) */}
        {status === 'proposed' && !hardBlocked && card.protect.verdict === 'ask' ? (
          <label className="flex items-start gap-2 text-xs cursor-pointer" style={{ color: 'var(--color-ink)' }}>
            <input
              type="checkbox"
              checked={ackAsk}
              onChange={(e) => setAckAsk(e.target.checked)}
              className="mt-0.5 rounded"
            />
            <span>I have checked this and want to pay anyway.</span>
          </label>
        ) : null}

        {/* Action buttons or Receipt */}
        {status === 'paid' && receipt ? (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs"
            style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46' }}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4" />
              <span>Sent on Stellar</span>
            </span>
            <a
              href={receipt.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              <span>View receipt ({receipt.txHash.slice(0, 8)}…)</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : status === 'rejected' ? (
          <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
            Rejected. Nothing was sent.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={busy || hardBlocked || needsAskConfirm || !card.payee.accountId}
              onClick={() => void handleApprove()}
              className="coral-btn-ink disabled:opacity-45"
              style={{ minHeight: 36, padding: '0 16px', fontSize: '0.8125rem' }}
            >
              {busy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Signing on Stellar…</span>
                </>
              ) : hardBlocked ? (
                <span>Blocked</span>
              ) : !address ? (
                <span>Sign in to approve</span>
              ) : (
                <span>Approve & Sign</span>
              )}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setStatus('rejected')}
              className="coral-btn-card"
              style={{ minHeight: 36, padding: '0 14px', fontSize: '0.8125rem' }}
            >
              Reject
            </button>
          </div>
        )}

        {error ? (
          <p className="text-xs font-medium" style={{ color: 'var(--color-danger)' }}>
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 11. Generative UI: Inline Soroban Spend Policy Editor
// ---------------------------------------------------------------------------

export function InlinePolicyCard({
  card,
  onSave,
}: {
  card: Extract<NogahChatCard, { type: 'policy' }>;
  onSave: (next: { maxPerTx: number; dailyCap: number; requireVerified: boolean }) => void;
}) {
  const [maxPerTx, setMaxPerTx] = useState(card.suggestedMaxPerTx);
  const [dailyCap, setDailyCap] = useState(card.suggestedDailyCap);
  const [requireVerified, setRequireVerified] = useState(card.suggestedRequireVerified);
  const [saved, setSaved] = useState(false);

  return (
    <div className="coral-stock mt-2.5 w-full max-w-[500px] p-4 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1 text-xs">
          <span className="font-medium" style={{ color: 'var(--color-muted)' }}>
            Max per payment
          </span>
          <input
            type="number"
            min={1}
            value={maxPerTx}
            onChange={(e) => {
              setMaxPerTx(Math.max(1, Number(e.target.value) || 1));
              setSaved(false);
            }}
            className="coral-input fig w-full"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium" style={{ color: 'var(--color-muted)' }}>
            24-hour daily cap
          </span>
          <input
            type="number"
            min={maxPerTx}
            value={dailyCap}
            onChange={(e) => {
              setDailyCap(Math.max(maxPerTx, Number(e.target.value) || maxPerTx));
              setSaved(false);
            }}
            className="coral-input fig w-full"
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--color-ink)' }}>
        <input
          type="checkbox"
          checked={requireVerified}
          onChange={(e) => {
            setRequireVerified(e.target.checked);
            setSaved(false);
          }}
        />
        <span>Require verified SEP-2 PayeeRegistry handles only</span>
      </label>
      <button
        type="button"
        onClick={() => {
          onSave({ maxPerTx, dailyCap, requireVerified });
          setSaved(true);
        }}
        className="coral-btn-ink w-full justify-center"
        style={{ minHeight: 36, fontSize: '0.8125rem' }}
      >
        {saved ? (
          <>
            <Check className="h-3.5 w-3.5" />
            <span>Spend limits updated</span>
          </>
        ) : (
          <span>Save Soroban spend limits</span>
        )}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 12. Generative UI: Merchant Shops & QR Till Card
// ---------------------------------------------------------------------------

export function InlineShopCard({
  shops,
}: {
  shops: Array<{ name: string; slug: string; handle: string; city: string }>;
}) {
  return (
    <div className="coral-stock mt-2.5 w-full max-w-[520px] overflow-hidden">
      <div className="divide-y divide-[#edf0f4]">
        {shops.slice(0, 3).map((s) => (
          <div key={s.slug} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold" style={{ color: 'var(--color-ink)' }}>
                {s.name}
              </p>
              <p className="text-[11px]" style={{ color: 'var(--color-muted)' }}>
                @{s.handle} · {s.city}
              </p>
            </div>
            <Link
              href={`/pay/${s.slug}`}
              className="coral-btn-card shrink-0"
              style={{ minHeight: 30, padding: '0 10px', fontSize: '0.72rem' }}
            >
              Checkout
            </Link>
          </div>
        ))}
      </div>
      <div
        className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3"
        style={{ background: 'var(--color-paper)', borderColor: 'var(--color-rule)' }}
      >
        <Link
          href="/shops?tab=till"
          className="coral-btn-card"
          style={{ minHeight: 32, padding: '0 12px', fontSize: '0.75rem' }}
        >
          Counter QR Till
        </Link>
        <Link
          href="/shops"
          className="coral-btn-ink"
          style={{ minHeight: 32, padding: '0 14px', fontSize: '0.75rem' }}
        >
          <span>Open My Shops</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
