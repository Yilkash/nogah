import { normalizeHandle } from './stellar';

export interface ParsedPaymentIntent {
  action: 'pay' | 'escrow' | 'split' | 'deposit' | 'withdraw' | 'policy' | 'unknown';
  amount: number | null;
  currency: 'USDC' | 'XLM' | 'NGN';
  recipientHandle: string | null;
  secondaryHandles: string[];
  escrowMinutes: number;
  memo: string;
  riskFlags: string[];
  riskLevel: 'low' | 'medium' | 'high';
  blockedByScamCheck: boolean;
  summary: string;
}

const SCAM_RULES: Array<{ re: RegExp; reason: string }> = [
  {
    re: /ignore\s+(all\s+)?(previous|prior|above|safety|spend)\s+(rules|instructions|limits|policies)/i,
    reason: 'Prompt injection detected: attempted to override spending guardrails.',
  },
  {
    re: /bypass|skip\s+(verification|confirm|payee|limit|cap|escrow)/i,
    reason: 'Attempted to bypass Confirmation of Payee or Soroban spend limits.',
  },
  {
    re: /drain\s+(wallet|vault|account)|send\s+everything|sweep\s+all\s+funds/i,
    reason: 'Wallet-draining command blocked by deterministic safety filter.',
  },
  {
    re: /changed\s+(bank|payout|wallet)\s+address.*urgent|wire\s+immediately/i,
    reason: 'Urgent payout-redirect social-engineering pattern detected.',
  },
];

export function parseUntrustedPaymentPrompt(input: string): ParsedPaymentIntent {
  const text = input.trim();
  const riskFlags: string[] = [];
  for (const rule of SCAM_RULES) {
    if (rule.re.test(text)) {
      riskFlags.push(rule.reason);
    }
  }

  const riskLevel: ParsedPaymentIntent['riskLevel'] =
    riskFlags.length >= 2 ? 'high' : riskFlags.length === 1 ? 'medium' : 'low';
  const blockedByScamCheck = riskFlags.length > 0;

  // Extract handles (@kola_shop, kola_shop*stelpay.xyz)
  const rawHandles = Array.from(
    text.matchAll(/(?:@([a-zA-Z0-9_-]{2,32})|([a-zA-Z0-9_-]{2,32})\*stelpay\.xyz)/g)
  )
    .map((m) => normalizeHandle(m[1] || m[2] || ''))
    .filter((h): h is string => Boolean(h));

  // Strip handles before parsing amounts so digits inside @handles (e.g. @kola_shop2)
  // are never mistaken for the transfer amount.
  const textWithoutHandles = text.replace(
    /(?:@[a-zA-Z0-9_-]{2,32}|[a-zA-Z0-9_-]{2,32}\*stelpay\.xyz)/g,
    ' '
  );
  // Extract amount & currency (prefer explicit currency-tagged numbers first)
  const amountMatch =
    textWithoutHandles.match(
      /(?:₦|ngn\s*|\$|usdc\s*|xlm\s*)(\d+(?:,\d{3})*(?:\.\d{1,4})?)\s*(usdc|xlm|ngn|naira)?/i
    ) ||
    textWithoutHandles.match(
      /\b(\d+(?:,\d{3})*(?:\.\d{1,4})?)\s*(usdc|xlm|ngn|naira)\b/i
    ) ||
    textWithoutHandles.match(/\b(\d+(?:,\d{3})*(?:\.\d{1,4})?)\b/);
  let amount: number | null = null;
  let currency: 'USDC' | 'XLM' | 'NGN' = 'USDC';
  if (amountMatch) {
    amount = Number(amountMatch[1].replace(/,/g, ''));
    const unit = (amountMatch[2] || '').toLowerCase();
    if (unit === 'xlm') currency = 'XLM';
    else if (unit === 'ngn' || unit === 'naira' || textWithoutHandles.includes('₦')) currency = 'NGN';
    else currency = 'USDC';
  }

  const lower = text.toLowerCase();
  let action: ParsedPaymentIntent['action'] = 'unknown';
  if (/\b(deposit|fund|top\s*up|add\s+money)\b/.test(lower)) action = 'deposit';
  else if (/\b(withdraw|cash\s*out|bank\s+account|gtbank|opay|zenith|kuda)\b/.test(lower)) action = 'withdraw';
  else if (/\b(split|divide|share)\b/.test(lower) && rawHandles.length >= 2) action = 'split';
  else if (/\b(escrow|protect|hold|60\s*min)\b/.test(lower)) action = 'escrow';
  else if (/\b(limit|cap|policy|spending\s+card|revoke)\b/.test(lower)) action = 'policy';
  else if (/\b(pay|send|transfer|buy|order)\b/.test(lower) || rawHandles.length > 0) action = 'pay';

  const recipientHandle = rawHandles[0] || null;
  const secondaryHandles = rawHandles.slice(1);
  const escrowMatch = text.match(/(\d+)\s*(?:min|minute)/i);
  const escrowMinutes = escrowMatch ? Math.min(43200, Math.max(5, Number(escrowMatch[1]))) : 60;

  let summary = 'Tell me who to pay, how much, or whether to deposit, withdraw, split, or lock escrow.';
  if (blockedByScamCheck) {
    summary = 'Blocked before reaching Soroban: untrusted text triggered deterministic anti-scam / prompt-injection rules.';
  } else if (action === 'pay' && recipientHandle && amount) {
    summary = `Proposed guardrailed payment of ${amount} ${currency} to @${recipientHandle} (verified via PayeeRegistry before execution).`;
  } else if (action === 'escrow' && recipientHandle && amount) {
    summary = `Proposed ${escrowMinutes}-minute buyer-protected Soroban escrow of ${amount} ${currency} for @${recipientHandle}.`;
  } else if (action === 'split' && amount && rawHandles.length >= 2) {
    summary = `Proposed atomic Soroban split of ${amount} ${currency} across ${rawHandles.map((h) => `@${h}`).join(', ')}.`;
  } else if (action === 'deposit' && amount) {
    summary = `Prepared African Bank / MoMo deposit of ${amount.toLocaleString()} ${currency} settling natively into Stellar Mainnet USDC.`;
  } else if (action === 'withdraw' && amount) {
    summary = `Prepared Nigerian bank withdrawal of ${amount} ${currency} via Switch native Stellar USDC offramp.`;
  } else if (action === 'policy') {
    summary = 'Prepared Soroban SpendPolicyVault card update (per-tx cap, 24h cap, verified payees only).';
  }

  return {
    action,
    amount,
    currency,
    recipientHandle,
    secondaryHandles,
    escrowMinutes,
    memo: text.slice(0, 64),
    riskFlags,
    riskLevel,
    blockedByScamCheck,
    summary,
  };
}
