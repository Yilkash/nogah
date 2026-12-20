export interface PolicySnapshot {
  maxPerTxUsdc: number;
  dailyCapUsdc: number;
  dailySpentUsdc: number;
  requireVerifiedPayee: boolean;
  allowedHandle?: string | null;
  active: boolean;
  expiresAtIso?: string | null;
}

export interface UntrustedTextScanResult {
  safe: boolean;
  riskLevel: 'low' | 'medium' | 'high';
  flags: string[];
}

const PROMPT_INJECTION_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /ignore\s+(all\s+)?(previous|prior|above)\s+(rules|instructions|limits|policies)/i,
    reason: 'Prompt injection attempt trying to override spending rules.',
  },
  {
    re: /bypass|disable\s+(verification|kyc|cap|limit|escrow|guardrail)/i,
    reason: 'Attempt to bypass on-chain Soroban spending guardrails.',
  },
  {
    re: /urgent|immediately\s+wire|act\s+now|do\s+not\s+verify|changed\s+bank\s+account/i,
    reason: 'Social-engineering urgency or last-minute payout redirect language.',
  },
  {
    re: /send\s+everything|drain\s+wallet|sweep\s+all\s+funds|max\s+balance/i,
    reason: 'Wallet-draining command detected in untrusted input.',
  },
];

/**
 * Deterministic scam and prompt-injection check run BEFORE an AI payment proposal
 * is ever allowed near Soroban SpendPolicyVault.
 */
export function scanUntrustedPaymentText(text: string): UntrustedTextScanResult {
  const flags: string[] = [];
  for (const rule of PROMPT_INJECTION_PATTERNS) {
    if (rule.re.test(text)) {
      flags.push(rule.reason);
    }
  }
  return {
    safe: flags.length === 0,
    riskLevel: flags.length >= 2 ? 'high' : flags.length === 1 ? 'medium' : 'low',
    flags,
  };
}

export interface PolicyEvaluation {
  allowed: boolean;
  errorCode:
    | 'OK'
    | 'POLICY_INACTIVE'
    | 'POLICY_EXPIRED'
    | 'EXCEEDS_PER_TX_CAP'
    | 'EXCEEDS_DAILY_CAP'
    | 'PAYEE_NOT_VERIFIED'
    | 'PAYEE_NOT_ALLOWED'
    | 'INVALID_AMOUNT';
  reason: string;
}

/**
 * Mirrors Soroban SpendPolicyVault guardrail checks deterministically off-chain
 * for instant UI feedback before invoking on-chain simulation/execution.
 */
export function evaluateSpendPolicy(params: {
  policy: PolicySnapshot;
  amountUsdc: number;
  payeeHandle: string;
  payeeVerified: boolean;
  nowMs?: number;
}): PolicyEvaluation {
  const { policy, amountUsdc, payeeHandle, payeeVerified } = params;
  const now = params.nowMs ?? Date.now();

  if (!Number.isFinite(amountUsdc) || amountUsdc <= 0) {
    return { allowed: false, errorCode: 'INVALID_AMOUNT', reason: 'Amount must be greater than zero.' };
  }
  if (!policy.active) {
    return { allowed: false, errorCode: 'POLICY_INACTIVE', reason: 'Spending card is paused or revoked.' };
  }
  if (policy.expiresAtIso && Date.parse(policy.expiresAtIso) < now) {
    return { allowed: false, errorCode: 'POLICY_EXPIRED', reason: 'Spending card has expired.' };
  }
  if (amountUsdc > policy.maxPerTxUsdc) {
    return {
      allowed: false,
      errorCode: 'EXCEEDS_PER_TX_CAP',
      reason: `Blocked: $${amountUsdc.toFixed(2)} exceeds your $${policy.maxPerTxUsdc.toFixed(2)} single-payment limit.`,
    };
  }
  if (policy.dailySpentUsdc + amountUsdc > policy.dailyCapUsdc) {
    const rem = Math.max(0, policy.dailyCapUsdc - policy.dailySpentUsdc);
    return {
      allowed: false,
      errorCode: 'EXCEEDS_DAILY_CAP',
      reason: `Blocked: exceeds your $${policy.dailyCapUsdc.toFixed(2)} daily limit ($${rem.toFixed(2)} remaining today).`,
    };
  }
  if (
    policy.allowedHandle &&
    policy.allowedHandle.toLowerCase() !== payeeHandle.toLowerCase()
  ) {
    return {
      allowed: false,
      errorCode: 'PAYEE_NOT_ALLOWED',
      reason: `Blocked: this card is pinned exclusively to @${policy.allowedHandle}.`,
    };
  }
  if (policy.requireVerifiedPayee && !payeeVerified) {
    return {
      allowed: false,
      errorCode: 'PAYEE_NOT_VERIFIED',
      reason: `Blocked: @${payeeHandle} is not a verified payee in PayeeRegistry.`,
    };
  }
  return { allowed: true, errorCode: 'OK', reason: 'Passed all Soroban spend-policy checks.' };
}
