'use client';

import { useState } from 'react';
import {
  Bot,
  Building2,
  Code2,
  Coins,
  Globe,
  Pause,
  Play,
  QrCode,
  ShieldCheck,
  Store,
  Zap,
} from 'lucide-react';

const ITEMS = [
  { icon: Globe, label: '4 live African markets · Bank & MoMo', tag: 'Live' },
  { icon: Building2, label: '367 Nigerian banks · Direct payouts', tag: 'Live' },
  { icon: Coins, label: 'Native Circle USDC on Stellar Mainnet' },
  { icon: Zap, label: '~5s Stellar ledger finality' },
  { icon: ShieldCheck, label: 'Soroban SpendPolicyVault', tag: 'On-chain' },
  { icon: ShieldCheck, label: 'SEP-2 Confirmation of Payee' },
  { icon: Bot, label: 'Ask Nogah · Plain-English payments' },
  { icon: Store, label: 'Merchant storefronts & Counter QR till' },
  { icon: Code2, label: 'One-tag embed checkout', tag: 'checkout.js' },
  { icon: QrCode, label: 'Cross-chain x402 v2 agent rails' },
];

export function CapabilityMarquee() {
  const [paused, setPaused] = useState(false);

  return (
    <div
      aria-label="Nogah capabilities"
      className="relative border-t bg-white py-3.5 overflow-hidden"
      style={{ borderColor: 'var(--color-rule)' }}
    >
      <div className="nogah-marquee">
        <div
          className={`nogah-marquee-track items-center pr-10 ${paused ? 'paused' : ''}`}
        >
          {[...ITEMS, ...ITEMS].map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={`${item.label}-${idx}`}
                aria-hidden={idx >= ITEMS.length}
                className="inline-flex items-center gap-2.5 text-[13px] font-medium shrink-0"
                style={{ color: 'var(--color-ink)' }}
              >
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-full border"
                  style={{
                    borderColor: 'var(--color-rule)',
                    background: 'var(--color-paper)',
                    color: 'var(--color-ink)',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span>{item.label}</span>
                {item.tag ? (
                  <span
                    className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      background: 'var(--color-paper-2)',
                      borderColor: 'var(--color-rule)',
                      color: 'var(--color-ink-2)',
                    }}
                  >
                    {item.tag}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right Edge Fade + Pause Toggle */}
      <div className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-white to-transparent" />
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-label={paused ? 'Resume marquee' : 'Pause marquee'}
        className="absolute right-4 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border bg-white transition-colors hover:bg-[#f8f9fb] cursor-pointer"
        style={{ borderColor: 'var(--color-rule-2)', color: 'var(--color-ink)' }}
      >
        {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
      </button>
    </div>
  );
}
