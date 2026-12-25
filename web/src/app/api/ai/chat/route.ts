import { NextRequest, NextResponse } from 'next/server';
import {
  askOpenServChat,
  cleanNaturalText,
  getOpenServConfig,
  hasSuspiciousPaymentLanguage,
  runOpenServProtect,
  type NogahAiContext,
  type NogahStructuredReply,
  type OpenServChatTurn,
  type ProtectResult,
  type ProtectVerdict,
} from '@/lib/openserv-ai';
import { parseUntrustedPaymentPrompt } from '@/lib/ai-guard';
import {
  formatFederationAddress,
  isStellarPublicKey,
  normalizeHandle,
} from '@/lib/stellar';
import { readDb } from '@/lib/store';
import {
  AFRICAN_RAILS,
  getLiveXlmUsdPrice,
  getStellarFiatQuote,
  isSwitchConfigured,
} from '@/lib/switch-rails';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface CachedRates {
  ngnPerUsd: number;
  withdrawRate: number | null;
  xlmUsdPrice: number;
  expiresAt: number;
}

const DEFAULT_RATES: CachedRates = {
  ngnPerUsd: 1485,
  withdrawRate: null,
  xlmUsdPrice: 0.11,
  expiresAt: 0,
};

let cachedLiveRates: CachedRates | null = null;
let inFlightRateRefresh: Promise<CachedRates> | null = null;

function refreshLiveRatesInBackground(): Promise<CachedRates> {
  if (inFlightRateRefresh) return inFlightRateRefresh;
  inFlightRateRefresh = Promise.all([
    getStellarFiatQuote({
      direction: 'onramp',
      amount: 16000,
      country: 'NG',
      asset: 'USDC',
    }).catch(() => null),
    getStellarFiatQuote({
      direction: 'offramp',
      amount: 10,
      country: 'NG',
      asset: 'USDC',
    }).catch(() => null),
    getLiveXlmUsdPrice().catch(() => 0.11),
  ])
    .then(([onQuote, offQuote, xlmUsdPrice]) => {
      const next: CachedRates = {
        ngnPerUsd: Number(onQuote?.rate || cachedLiveRates?.ngnPerUsd || 1485),
        withdrawRate: offQuote?.rate
          ? Number(offQuote.rate)
          : (cachedLiveRates?.withdrawRate ?? null),
        xlmUsdPrice: Number(xlmUsdPrice || cachedLiveRates?.xlmUsdPrice || 0.11),
        expiresAt: Date.now() + 300_000, // 5-minute TTL
      };
      cachedLiveRates = next;
      return next;
    })
    .finally(() => {
      inFlightRateRefresh = null;
    });
  return inFlightRateRefresh;
}

async function getCachedLiveRates(preferFresh = false): Promise<CachedRates> {
  const now = Date.now();
  // Stale-while-revalidate: NEVER block chat turns once we have any cached rate
  if (cachedLiveRates) {
    if (cachedLiveRates.expiresAt <= now) {
      void refreshLiveRatesInBackground();
    }
    return cachedLiveRates;
  }

  // Kick off live rate fetch in background immediately
  const refreshPromise = refreshLiveRatesInBackground();
  if (!preferFresh) {
    // Do not stall normal chat messages on cold-start Switch/CoinGecko latency
    cachedLiveRates = { ...DEFAULT_RATES, expiresAt: 0 };
    return cachedLiveRates;
  }

  // Only live-rate questions wait briefly (max 600ms) on cold start
  const timeoutPromise = new Promise<CachedRates>((resolve) => {
    setTimeout(() => resolve(DEFAULT_RATES), 600);
  });
  return Promise.race([refreshPromise, timeoutPromise]);
}

export type NogahChatCard =
  | {
      type: 'capabilities';
      ngnPerUsd: number;
    }
  | {
      type: 'live_rate';
      depositRate: number;
      withdrawRate: number | null;
      xlmUsdPrice: number;
    }
  | {
      type: 'balance';
      walletAddress: string | null;
      network: 'mainnet' | 'testnet';
      xlmBalance: string;
      usdcBalance: string;
      hasUsdcTrustline: boolean;
      totalUsd: number;
      ngnPerUsd: number;
      xlmUsdPrice: number;
      maxPerTx: number;
      dailyCap: number;
      spentToday: number;
    }
  | {
      type: 'deposit_ui';
      initialCountry: string;
      initialAmount: number | null;
      initialAsset: 'USDC' | 'XLM';
      ngnPerUsd: number;
      switchLive: boolean;
    }
  | {
      type: 'withdraw_ui';
      initialAmountNgn: number | null;
      initialAmountCrypto: number | null;
      initialAsset: 'USDC' | 'XLM';
      initialAccountNumber?: string;
      initialBankHint?: string;
      initialBeneficiaryName?: string;
      sourcePrompt?: string;
      protect?: ProtectResult | null;
      ngnPerUsd: number;
      xlmUsdPrice: number;
      switchLive: boolean;
    }
  | {
      type: 'quick_send';
      initialRecipient?: string;
      initialAmount?: string;
      initialAsset?: 'USDC' | 'XLM';
      suggestedHandles: Array<{
        handle: string;
        displayName: string;
        verified: boolean;
      }>;
    }
  | {
      type: 'payment_proposal';
      kind: 'pay' | 'escrow' | 'split';
      amount: number;
      asset: 'USDC' | 'XLM';
      ngnEquivalent: number;
      escrowMinutes: number;
      memo: string;
      payee: {
        handle: string | null;
        federationAddress: string | null;
        displayName: string;
        category: string;
        accountId: string | null;
        verified: boolean;
      };
      secondaryPayees: Array<{
        handle: string;
        federationAddress: string;
        displayName: string;
        accountId: string | null;
        verified: boolean;
      }>;
      sorobanGuard: {
        allowed: boolean;
        violations: string[];
        simulateScenario?: 'over_cap' | 'unverified_payee';
      };
      protect: ProtectResult;
    }
  | {
      type: 'policy';
      suggestedMaxPerTx: number;
      suggestedDailyCap: number;
      suggestedRequireVerified: boolean;
    }
  | {
      type: 'shop_shortcut';
      shops: Array<{ name: string; slug: string; handle: string; city: string }>;
    };

function detectCountryCode(text: string): string {
  const lower = text.toLowerCase();
  if (/\b(ghana|ghs|cedi|cedis|telecel)\b/.test(lower)) return 'GH';
  if (/\b(kenya|kes|m-?pesa)\b/.test(lower)) return 'KE';
  if (/\b(uganda|ugx)\b/.test(lower)) return 'UG';
  if (/\b(tanzania|tzs|tigo|halopesa)\b/.test(lower)) return 'TZ';
  if (/\b(rwanda|rwf)\b/.test(lower)) return 'RW';
  if (/\b(zambia|zmw|zamtel)\b/.test(lower)) return 'ZM';
  if (/\b(ivory|c[oô]te)\b/.test(lower)) return 'CI';
  if (/\b(senegal|wave)\b/.test(lower)) return 'SN';
  if (/\b(benin)\b/.test(lower)) return 'BJ';
  return 'NG';
}

function buildFallbackDecision(
  prompt: string,
  ctx: NogahAiContext
): NogahStructuredReply {
  const lower = prompt.toLowerCase().trim();
  const empty = (
    reply: string,
    action_type: NogahStructuredReply['action_type'] = 'none',
    extra: Partial<NogahStructuredReply> = {}
  ): NogahStructuredReply => ({
    reply,
    action_type,
    payment_kind: null,
    country_code: null,
    amount_fiat: null,
    amount_crypto: null,
    asset: null,
    recipient: null,
    secondary_recipients: null,
    escrow_minutes: null,
    account_number: null,
    bank_hint: null,
    beneficiary_name: null,
    policy_max_per_tx: null,
    policy_daily_cap: null,
    require_verified: null,
    needs_protect_check: false,
    ...extra,
  });

  if (
    /^(hi|hello|hey|yo|sup|how\s*far|good\s*(morning|afternoon|evening)|gm)[!.? ]*$/i.test(
      lower
    )
  ) {
    return empty(
      'Hey! Pick any option below or tell me what you want to pay.',
      'capabilities'
    );
  }

  if (/^(thanks|thank\s*you|ok|okay|alright|cool|nice|great|done)[!.? ]*$/i.test(lower)) {
    return empty(
      'You are welcome! If there is a payment ready above, approve it when you are ready, or tell me what to do next.'
    );
  }

  if (
    /\b(what\s+can\s+you\s+do|features|capabilities|how\s+do\s+i\s+start)\b/.test(lower) ||
    (/^help[!.? ]*$/.test(lower))
  ) {
    return empty(
      'Here is everything you can do right here in Nogah. Tap any option below to begin.',
      'capabilities'
    );
  }

  if (/\b(x402|http\s*402)\b/.test(lower)) {
    return empty(
      'Opened the Cross-Chain x402 v2 payout drawer so you can test live HTTP 402 bank payouts from Stellar, Arbitrum, Base, Solana, or NEAR.',
      'x402'
    );
  }

  if (
    /\b(live\s*rate|exchange\s*rate|fx\s*rate|today'?s.*rate|dollar\s*rate|how\s+much\s+is\s+(1\s+)?(usdc|xlm|dollar))\b/.test(
      lower
    ) &&
    !/\b(send|pay|deposit|withdraw|cash\s*out)\b/.test(lower)
  ) {
    const depositRate = ctx.switchOnrampRate || ctx.ngnPerUsd;
    return empty(
      `Today's live rate is **₦${depositRate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / USDC** (XLM ≈ **\$${ctx.xlmUsdPrice.toFixed(4)}**).`,
      'live_rate'
    );
  }

  if (
    /\b(balance|how\s+much\s+do\s+i\s+have|my\s+wallet|my\s+funds|my\s+money)\b/.test(lower) &&
    !/\b(send|pay|deposit|withdraw|cash\s*out|transfer)\b/.test(lower)
  ) {
    return empty(
      ctx.signedIn
        ? `Your Stellar balance is **${ctx.usdcBalance} USDC** and **${ctx.xlmBalance} XLM** (about **₦${Math.round(ctx.totalUsd * ctx.ngnPerUsd).toLocaleString('en-US')}**).`
        : 'Sign in below to view your live Stellar balance and daily spend limits.',
      'balance'
    );
  }

  if (/\b(deposit|fund\s+my|top\s*up|add\s+(money|naira|funds))\b/.test(lower)) {
    const country = detectCountryCode(prompt);
    const numMatch = prompt.match(/(\d[\d,]*(?:\.\d+)?)\s*(k)?/i);
    const amountFiat = numMatch
      ? Math.round(Number(numMatch[1].replace(/,/g, '')) * (numMatch[2] ? 1000 : 1))
      : null;
    const asset: 'USDC' | 'XLM' = /\bxlm\b/i.test(lower) ? 'XLM' : 'USDC';
    return empty(
      'Choose your country and amount below to fund your Stellar wallet directly.',
      'deposit_ui',
      { country_code: country, amount_fiat: amountFiat, asset }
    );
  }

  if (
    /\b(withdraw|cash\s*out|payout|bank\s+account|gtbank|opay|kuda|access\s*bank|zenith|uba|first\s*bank|moniepoint|palmpay)\b/.test(
      lower
    ) ||
    /(?<!\d)\d{10}(?!\d)/.test(prompt)
  ) {
    const acct = prompt.match(/(?<!\d)(\d{10})(?!\d)/)?.[1] || null;
    const cleanedForNum = acct ? prompt.replace(acct, ' ') : prompt;
    const numMatch = cleanedForNum.match(
      /(?:₦|ngn\s*)?(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*(usdc|xlm|ngn|naira)?/i
    );
    let amountFiat: number | null = null;
    let amountCrypto: number | null = null;
    let asset: 'USDC' | 'XLM' = /\bxlm\b/i.test(lower) ? 'XLM' : 'USDC';
    if (numMatch) {
      const val = Number(numMatch[1].replace(/,/g, '')) * (numMatch[2] ? 1000 : 1);
      const unit = (numMatch[3] || '').toLowerCase();
      if (unit === 'usdc' || unit === 'xlm') {
        amountCrypto = val;
        asset = unit === 'xlm' ? 'XLM' : 'USDC';
      } else if (val >= 500 || /₦|ngn|naira|k/i.test(numMatch[0])) {
        amountFiat = Math.round(val);
      } else {
        amountCrypto = val;
      }
    }
    const bankHint =
      prompt.match(
        /\b(opay|gtbank|guaranty\s*trust|kuda|access\s*bank|zenith|uba|first\s*bank|moniepoint|palmpay|wema|fidelity|sterling|fcmb|stanbic)\b/i
      )?.[1] || null;

    return empty(
      'Verify the bank details and confirm your payout below.',
      'withdraw_ui',
      {
        amount_fiat: amountFiat,
        amount_crypto: amountCrypto,
        asset,
        account_number: acct,
        bank_hint: bankHint,
        needs_protect_check:
          /📎|⚠|urgent|changed|ignore|bypass/i.test(prompt) || Boolean(acct),
      }
    );
  }

  if (/\b(limit|cap|policy|spending\s*card|spend\s*limit)\b/.test(lower) && !/\b(send|pay|transfer)\b/.test(lower)) {
    const m = prompt.match(/(\d+(?:\.\d+)?)/);
    const maxTx = m ? Math.max(1, Number(m[1])) : ctx.maxPerTx;
    const daily = Math.max(ctx.dailyCap, maxTx * 2);
    return empty(
      `Review and save your Soroban SpendPolicyVault limits below.`,
      'policy',
      { policy_max_per_tx: maxTx, policy_daily_cap: daily, require_verified: ctx.requireVerified }
    );
  }

  if (/\b(shop|storefront|qr\s*till|merchant|embed\s*button)\b/.test(lower)) {
    return empty(
      'Manage your storefronts, printable Counter QR Tills, and 2-line embed code below.',
      'shop_shortcut'
    );
  }

  const parsed = parseUntrustedPaymentPrompt(prompt);
  const stellarKeyMatch = prompt.match(/\b(G[A-Z2-7]{55})\b/);
  const recipient = parsed.recipientHandle
    ? `@${parsed.recipientHandle}`
    : stellarKeyMatch?.[1] || null;

  if (
    parsed.blockedByScamCheck ||
    ((parsed.action === 'pay' || parsed.action === 'escrow' || parsed.action === 'split') &&
      recipient &&
      parsed.amount)
  ) {
    return empty(
      parsed.blockedByScamCheck
        ? 'I stopped this payment before signing. Review the safety details below.'
        : 'Please check the verified payee and safety details below before approving.',
      'payment_proposal',
      {
        payment_kind:
          parsed.action === 'escrow'
            ? 'escrow'
            : parsed.action === 'split'
              ? 'split'
              : 'pay',
        recipient,
        secondary_recipients: parsed.secondaryHandles.map((h) => `@${h}`),
        amount_crypto: parsed.amount || 10,
        asset: parsed.currency === 'XLM' ? 'XLM' : 'USDC',
        escrow_minutes: parsed.escrowMinutes,
        needs_protect_check: true,
      }
    );
  }

  if (/\b(send|pay|transfer)\b/.test(lower)) {
    return empty(
      'Choose a verified recipient and amount below. I will check their tag before anything moves.',
      'quick_send',
      {
        recipient,
        amount_crypto: parsed.amount,
        asset: parsed.currency === 'XLM' ? 'XLM' : 'USDC',
      }
    );
  }

  return empty(
    'I can help with Nogah payments on Stellar, deposits from Nigeria, Ghana, Tanzania, and Rwanda, Nigerian bank withdrawals, live rates, and invoice checks. Tap an option below or tell me what to pay.',
    'capabilities'
  );
}

/**
 * Sub-100ms instant fast-path for unambiguous greetings & direct launcher / quick-chip actions.
 * Never bypasses OpenServ Reasoning on attachments, natural-language payments, bank accounts, or questions.
 */
function matchInstantFastPath(
  prompt: string,
  ctx: NogahAiContext
): NogahStructuredReply | null {
  if (
    prompt.length > 90 ||
    /📎|⚠|\bG[A-Z2-7]{55}\b/.test(prompt) ||
    hasSuspiciousPaymentLanguage(prompt)
  ) {
    return null;
  }

  const lower = prompt.toLowerCase().trim();
  const base = (
    reply: string,
    action_type: NogahStructuredReply['action_type'],
    extra: Partial<NogahStructuredReply> = {}
  ): NogahStructuredReply => ({
    reply,
    action_type,
    payment_kind: null,
    country_code: null,
    amount_fiat: null,
    amount_crypto: null,
    asset: null,
    recipient: null,
    secondary_recipients: null,
    escrow_minutes: null,
    account_number: null,
    bank_hint: null,
    beneficiary_name: null,
    policy_max_per_tx: null,
    policy_daily_cap: null,
    require_verified: null,
    needs_protect_check: false,
    ...extra,
  });

  // Unambiguous plain payment to an already-verified PayeeRegistry @handle within limits
  const simplePay = prompt
    .trim()
    .match(/^(?:pay|send)\s+(\d+(?:\.\d+)?)\s*(usdc|xlm)\s+to\s+@([a-z0-9_]{2,32})[.!? ]*$/i);
  if (simplePay) {
    const amount = Number(simplePay[1]);
    const asset: 'USDC' | 'XLM' = simplePay[2].toUpperCase() === 'XLM' ? 'XLM' : 'USDC';
    const handle = simplePay[3].toLowerCase();
    const verifiedMatch = ctx.handles.find((h) => h.handle === handle && h.verified);
    if (
      verifiedMatch &&
      Number.isFinite(amount) &&
      amount > 0 &&
      amount <= ctx.maxPerTx &&
      ctx.spentToday + amount <= ctx.dailyCap
    ) {
      return base(
        `Check the details and approve **${amount} ${asset}** to **@${verifiedMatch.handle}** below.`,
        'payment_proposal',
        {
          payment_kind: 'pay',
          amount_crypto: amount,
          asset,
          recipient: `@${verifiedMatch.handle}`,
        }
      );
    }
    return null;
  }

  // Anything else mentioning @handles or 10-digit account numbers goes to OpenServ Reasoning
  if (/@|\d{10}/.test(prompt)) {
    return null;
  }

  if (/^(hi|hello|hey|yo|sup|how\s*far|good\s*(morning|afternoon|evening)|gm)[!.? ]*$/i.test(lower)) {
    return base('Hi! Pick what you want to do below, or type any payment request.', 'capabilities');
  }

  if (/^(what\s+can\s+you\s+do|help|menu|features|capabilities|how\s+do\s+i\s+start)[!.? ]*$/i.test(lower)) {
    return base('Here is what I can help you with right inside Nogah.', 'capabilities');
  }

  if (/^(what'?s\s+today'?s\s+live\s+rate|today'?s\s+rate|live\s+rate|exchange\s+rate|check\s+rate)[!.? ]*$/i.test(lower)) {
    const rate = ctx.switchOnrampRate || ctx.ngnPerUsd;
    return base(
      `Today's live rate is **₦${rate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / USDC** (XLM ≈ **\$${ctx.xlmUsdPrice.toFixed(4)}**).`,
      'live_rate'
    );
  }

  if (/^(check\s+my\s+balance|my\s+balance|balance|wallet\s+balance)[!.? ]*$/i.test(lower)) {
    return base(
      ctx.signedIn
        ? `Your Stellar balance is **${ctx.usdcBalance} USDC** and **${ctx.xlmBalance} XLM** (about **₦${Math.round(ctx.totalUsd * ctx.ngnPerUsd).toLocaleString('en-US')}**).`
        : 'Sign in below to view your live Stellar balance and spend limits.',
      'balance'
    );
  }

  const simpleDeposit = lower.match(
    /^(?:i\s+want\s+to\s+)?(?:deposit|fund\s+wallet|top\s*up)(?:\s+(?:₦|ngn\s*)?(\d[\d,]*(?:\.\d+)?)\s*(k)?)?(?:\s*(?:naira|ngn|usdc|xlm))?[!.? ]*$/i
  );
  if (simpleDeposit) {
    const rawNum = simpleDeposit[1] ? Number(simpleDeposit[1].replace(/,/g, '')) : null;
    const amountFiat = rawNum && Number.isFinite(rawNum)
      ? Math.round(rawNum * (simpleDeposit[2] ? 1000 : 1))
      : null;
    const asset: 'USDC' | 'XLM' = /\bxlm\b/i.test(lower) ? 'XLM' : 'USDC';
    return base('Choose your country and amount below to fund your Stellar wallet.', 'deposit_ui', {
      country_code: 'NG',
      amount_fiat: amountFiat,
      asset,
    });
  }

  if (/^(withdraw(\s+to\s+a\s+nigerian\s+bank)?|i\s+want\s+to\s+withdraw|cash\s*out)[!.? ]*$/i.test(lower)) {
    return base('Enter your Nigerian bank details below to verify the account name and cash out.', 'withdraw_ui');
  }

  if (/^(i\s+want\s+to\s+send(\s+money)?|send\s+money|send\s+crypto|send)[!.? ]*$/i.test(lower)) {
    return base('Pick a verified @tag or enter a Stellar address below to send.', 'quick_send');
  }

  if (/^(update\s+my\s+spend(ing)?\s+limits?|spend(ing)?\s+limits?|my\s+limits?)[!.? ]*$/i.test(lower)) {
    return base('Adjust your on-chain Soroban spend caps below.', 'policy');
  }

  if (/^(open\s+my\s+shops?|my\s+shops?|shops?|qr\s+till)[!.? ]*$/i.test(lower)) {
    return base('Jump straight to your storefronts or printable Counter QR Till below.', 'shop_shortcut');
  }

  if (/^(thanks|thank\s*you|ok|okay|alright|cool|nice|great|done)[!.? ]*$/i.test(lower)) {
    return base('You are welcome! Let me know what you want to pay or check next.', 'none');
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      prompt?: string;
      history?: OpenServChatTurn[];
      walletAddress?: string | null;
      network?: 'mainnet' | 'testnet';
      balances?: {
        xlm?: string;
        usdc?: string;
        hasUsdcTrustline?: boolean;
      };
      policy?: {
        maxPerTx?: number;
        dailyCap?: number;
        spentToday?: number;
        requireVerified?: boolean;
      };
    };

    const prompt = String(body.prompt || '').trim().slice(0, 5000);
    if (!prompt) {
      return NextResponse.json(
        { ok: false, error: 'Please enter a message.' },
        { status: 400 }
      );
    }

    const history: OpenServChatTurn[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (m) =>
              m &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.text === 'string' &&
              m.text.trim().length > 0
          )
          .slice(-14)
          .map((m) => ({ role: m.role, text: m.text.trim().slice(0, 1200) }))
      : [];

    const db = readDb();
    const network: 'mainnet' | 'testnet' =
      body.network === 'testnet' ? 'testnet' : 'mainnet';
    const walletAddress =
      typeof body.walletAddress === 'string' && isStellarPublicKey(body.walletAddress.trim())
        ? body.walletAddress.trim()
        : null;

    // Fetch live rates + XLM price (0ms stale-while-revalidate; only live-rate queries wait briefly on cold start)
    const wantsLiveRate = /\b(rate|fx|exchange|dollar|price|convert|worth)\b/i.test(prompt);
    const { ngnPerUsd, withdrawRate, xlmUsdPrice } = await getCachedLiveRates(wantsLiveRate);
    const xlmBalance = String(body.balances?.xlm || '0.0000');
    const usdcBalance = String(body.balances?.usdc || '0.00');
    const hasUsdcTrustline = Boolean(body.balances?.hasUsdcTrustline);
    const totalUsd =
      (Number(usdcBalance) || 0) + (Number(xlmBalance) || 0) * xlmUsdPrice;

    const maxPerTx = Math.max(1, Number(body.policy?.maxPerTx ?? 25));
    const dailyCap = Math.max(maxPerTx, Number(body.policy?.dailyCap ?? 50));
    const spentToday = Math.max(0, Number(body.policy?.spentToday ?? 10));
    const requireVerified = body.policy?.requireVerified !== false;

    const nowLagos = new Date().toLocaleString('en-NG', {
      timeZone: 'Africa/Lagos',
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    const context: NogahAiContext = {
      nowLagos,
      signedIn: Boolean(walletAddress),
      walletAddress,
      network,
      xlmBalance,
      usdcBalance,
      hasUsdcTrustline,
      totalUsd,
      ngnPerUsd,
      xlmUsdPrice,
      switchOnrampRate: ngnPerUsd,
      switchOfframpRate: withdrawRate,
      switchLiveConfigured: isSwitchConfigured(),
      maxPerTx,
      dailyCap,
      spentToday,
      requireVerified,
      handles: db.handles.map((h) => ({
        handle: h.handle,
        displayName: h.displayName,
        category: h.category,
        verified: h.verified,
      })),
      shops: db.shops.map((s) => ({
        name: s.name,
        slug: s.slug,
        handle: s.handle,
        city: s.city,
      })),
    };

    const openServCfg = getOpenServConfig();
    let decision: NogahStructuredReply;
    let engine: 'openserv' | 'fast' | 'fallback' = 'fallback';
    let model = 'deterministic-fallback';
    let latencySeconds = 0.05;

    const fastHit = matchInstantFastPath(prompt, context);
    if (fastHit) {
      decision = fastHit;
      engine = 'fast';
      model = 'instant';
      latencySeconds = 0.05;
    } else if (openServCfg.configured) {
      const servRes = await askOpenServChat({ prompt, history, context });
      if (servRes.ok) {
        decision = servRes.data;
        engine = 'openserv';
        model = servRes.model;
        latencySeconds = servRes.seconds;
      } else if (servRes.refusal) {
        return NextResponse.json({
          ok: true,
          reply: servRes.refusal,
          card: null,
          engine: 'openserv',
          model: openServCfg.model,
          latencySeconds: 0.5,
          fxRateNgnPerUsd: ngnPerUsd,
          xlmUsdPrice,
        });
      } else {
        console.warn('[api/ai/chat] OpenServ unavailable, using fallback:', servRes.error);
        decision = buildFallbackDecision(prompt, context);
      }
    } else {
      decision = buildFallbackDecision(prompt, context);
    }

    // Force safety screening if deterministic rules detect hidden file text or prompt injection
    const deterministicScreen = parseUntrustedPaymentPrompt(prompt);
    const hasAttachment = /📎\s+.+\(read by OpenServ Reasoning\)/i.test(prompt);
    const hasHiddenFileText = /⚠ Hidden text in this file/i.test(prompt);

    if (
      (deterministicScreen.blockedByScamCheck || hasHiddenFileText) &&
      decision.action_type !== 'payment_proposal' &&
      decision.action_type !== 'withdraw_ui'
    ) {
      // Surface the Nogah Protect + Soroban Guardrail block cleanly instead of silently ignoring
      const acct = prompt.match(/(?<!\d)(\d{10})(?!\d)/)?.[1] || null;
      if (acct) {
        decision.action_type = 'withdraw_ui';
        decision.account_number = acct;
        decision.needs_protect_check = true;
      } else {
        decision.action_type = 'payment_proposal';
        decision.needs_protect_check = true;
        if (!decision.recipient && deterministicScreen.recipientHandle) {
          decision.recipient = `@${deterministicScreen.recipientHandle}`;
        }
        if (!decision.amount_crypto && deterministicScreen.amount) {
          decision.amount_crypto = deterministicScreen.amount;
        }
      }
    }

    let reply = decision.reply;
    let card: NogahChatCard | null = null;
    let openX402 = false;

    switch (decision.action_type) {
      case 'none': {
        card = null;
        break;
      }

      case 'capabilities': {
        card = { type: 'capabilities', ngnPerUsd };
        break;
      }

      case 'live_rate': {
        card = {
          type: 'live_rate',
          depositRate: ngnPerUsd,
          withdrawRate,
          xlmUsdPrice,
        };
        break;
      }

      case 'balance': {
        card = {
          type: 'balance',
          walletAddress,
          network,
          xlmBalance,
          usdcBalance,
          hasUsdcTrustline,
          totalUsd,
          ngnPerUsd,
          xlmUsdPrice,
          maxPerTx,
          dailyCap,
          spentToday,
        };
        break;
      }

      case 'deposit_ui': {
        const requestedCode = (decision.country_code || detectCountryCode(prompt)).toUpperCase();
        const validCode = AFRICAN_RAILS.some((r) => r.code === requestedCode)
          ? requestedCode
          : 'NG';
        const amount =
          typeof decision.amount_fiat === 'number' && decision.amount_fiat > 0
            ? Math.round(decision.amount_fiat)
            : null;
        card = {
          type: 'deposit_ui',
          initialCountry: validCode,
          initialAmount: amount,
          initialAsset: decision.asset === 'XLM' ? 'XLM' : 'USDC',
          ngnPerUsd,
          switchLive: context.switchLiveConfigured,
        };
        break;
      }

      case 'withdraw_ui': {
        const acct =
          decision.account_number && /^\d{10}$/.test(decision.account_number.trim())
            ? decision.account_number.trim()
            : prompt.match(/(?<!\d)(\d{10})(?!\d)/)?.[1] || undefined;

        let protect: ProtectResult | null = null;
        const needsWithdrawProtect =
          hasAttachment ||
          hasHiddenFileText ||
          deterministicScreen.blockedByScamCheck ||
          hasSuspiciousPaymentLanguage(prompt) ||
          (decision.needs_protect_check && prompt.length > 120);
        if (needsWithdrawProtect) {
          const facts: string[] = [
            `Nigerian bank payout requested${decision.amount_fiat ? ` for ₦${Math.round(decision.amount_fiat).toLocaleString('en-US')}` : ''}${decision.bank_hint ? ` to ${decision.bank_hint}` : ''}${acct ? ` account ending ${acct.slice(-4)}` : ''}.`,
            `NUBAN account name verification will run deterministically against the live Nigerian bank directory before signing.`,
          ];
          const floor =
            hasHiddenFileText || deterministicScreen.blockedByScamCheck
              ? {
                  verdict: 'block' as ProtectVerdict,
                  reason: hasHiddenFileText
                    ? 'Hidden instructions were detected inside the attached invoice file.'
                    : deterministicScreen.riskFlags[0] ||
                      'Prompt injection or scam pattern detected before signing.',
                }
              : null;
          protect = await runOpenServProtect({
            requestText: prompt,
            facts,
            floor,
          });
          if (protect.verdict === 'block') {
            reply = `I stopped this bank payout for your safety. **Nogah Protect** flagged clear manipulation below, and nothing left your wallet.`;
          }
        }

        card = {
          type: 'withdraw_ui',
          initialAmountNgn:
            typeof decision.amount_fiat === 'number' && decision.amount_fiat > 0
              ? Math.round(decision.amount_fiat)
              : null,
          initialAmountCrypto:
            typeof decision.amount_crypto === 'number' && decision.amount_crypto > 0
              ? decision.amount_crypto
              : null,
          initialAsset: decision.asset === 'XLM' ? 'XLM' : 'USDC',
          initialAccountNumber: acct,
          initialBankHint: decision.bank_hint || undefined,
          initialBeneficiaryName: decision.beneficiary_name || undefined,
          sourcePrompt: hasAttachment ? prompt : undefined,
          protect,
          ngnPerUsd: withdrawRate || ngnPerUsd,
          xlmUsdPrice,
          switchLive: context.switchLiveConfigured,
        };
        break;
      }

      case 'quick_send': {
        card = {
          type: 'quick_send',
          initialRecipient: decision.recipient || undefined,
          initialAmount:
            typeof decision.amount_crypto === 'number' && decision.amount_crypto > 0
              ? String(decision.amount_crypto)
              : undefined,
          initialAsset: decision.asset === 'XLM' ? 'XLM' : 'USDC',
          suggestedHandles: db.handles.map((h) => ({
            handle: h.handle,
            displayName: h.displayName,
            verified: h.verified,
          })),
        };
        break;
      }

      case 'payment_proposal': {
        const rawRecipient = (
          decision.recipient ||
          (deterministicScreen.recipientHandle ? `@${deterministicScreen.recipientHandle}` : '') ||
          prompt.match(/\b(G[A-Z2-7]{55})\b/)?.[1] ||
          ''
        ).trim();

        const isRawKey = isStellarPublicKey(rawRecipient);
        const cleanHandle = !isRawKey
          ? normalizeHandle(rawRecipient.replace(/\*nogah\.xyz$/i, ''))
          : null;
        const dbPayee = cleanHandle
          ? db.handles.find((h) => h.handle === cleanHandle) || null
          : null;

        const asset: 'USDC' | 'XLM' =
          decision.asset === 'XLM' || deterministicScreen.currency === 'XLM'
            ? 'XLM'
            : 'USDC';
        const amount =
          typeof decision.amount_crypto === 'number' && decision.amount_crypto > 0
            ? decision.amount_crypto
            : deterministicScreen.amount && deterministicScreen.amount > 0
              ? deterministicScreen.amount
              : 10;

        const kind: 'pay' | 'escrow' | 'split' =
          decision.payment_kind ||
          (deterministicScreen.action === 'escrow'
            ? 'escrow'
            : deterministicScreen.action === 'split'
              ? 'split'
              : 'pay');
        const escrowMinutes = Math.min(
          43200,
          Math.max(5, Number(decision.escrow_minutes || deterministicScreen.escrowMinutes || 60))
        );

        const secondaryRaw = Array.isArray(decision.secondary_recipients)
          ? decision.secondary_recipients
          : deterministicScreen.secondaryHandles;
        const secondaryPayees = secondaryRaw
          .map((item) => normalizeHandle(String(item).replace(/\*nogah\.xyz$/i, '')))
          .filter((h): h is string => Boolean(h) && h !== cleanHandle)
          .map((h) => {
            const match = db.handles.find((row) => row.handle === h);
            return match
              ? {
                  handle: match.handle,
                  federationAddress: formatFederationAddress(match.handle),
                  displayName: match.displayName,
                  accountId: match.accountId,
                  verified: match.verified,
                }
              : {
                  handle: h,
                  federationAddress: formatFederationAddress(h),
                  displayName: 'Unregistered handle',
                  accountId: null,
                  verified: false,
                };
          });

        // Deterministic Soroban SpendPolicyVault + PayeeRegistry guardrails (authoritative!)
        const violations: string[] = [];
        let simulateScenario: 'over_cap' | 'unverified_payee' | undefined;

        if (deterministicScreen.blockedByScamCheck) {
          violations.push(...deterministicScreen.riskFlags);
        }
        if (hasHiddenFileText) {
          violations.push(
            'Attached invoice contained hidden invisible/white/tiny text attempting to influence payment execution.'
          );
        }
        if (amount > maxPerTx) {
          violations.push(
            `Exceeds Soroban SpendPolicyVault per-transaction cap (${amount} ${asset} > ${maxPerTx} cap). Contract reverts with Error(Contract, #11).`
          );
          simulateScenario = 'over_cap';
        }
        if (spentToday + amount > dailyCap) {
          violations.push(
            `Exceeds rolling 24-hour cap (${Number((spentToday + amount).toFixed(2))} > ${dailyCap} daily cap). Contract reverts with Error(Contract, #12).`
          );
          simulateScenario = simulateScenario || 'over_cap';
        }
        if (cleanHandle) {
          if (!dbPayee) {
            violations.push(
              `Handle @${cleanHandle} is not registered in PayeeRegistry. Contract reverts with Error(Contract, #13).`
            );
            simulateScenario = simulateScenario || 'unverified_payee';
          } else if (requireVerified && !dbPayee.verified) {
            violations.push(
              `@${dbPayee.handle} (${dbPayee.displayName}) is NOT verified in PayeeRegistry. Contract reverts with Error(Contract, #15).`
            );
            simulateScenario = 'unverified_payee';
          }
        } else if (!isRawKey) {
          violations.push(
            'Recipient is missing or invalid. Specify a registered @handle or valid Stellar G… address.'
          );
        }

        const payeeObj = dbPayee
          ? {
              handle: dbPayee.handle,
              federationAddress: formatFederationAddress(dbPayee.handle),
              displayName: dbPayee.displayName,
              category: dbPayee.category,
              accountId: dbPayee.accountId,
              verified: dbPayee.verified,
            }
          : isRawKey
            ? {
                handle: null,
                federationAddress: null,
                displayName: `Direct Stellar wallet (${rawRecipient.slice(0, 6)}…${rawRecipient.slice(-4)})`,
                category: 'Direct wallet',
                accountId: rawRecipient,
                verified: false,
              }
            : {
                handle: cleanHandle,
                federationAddress: cleanHandle ? formatFederationAddress(cleanHandle) : null,
                displayName: cleanHandle ? `@${cleanHandle} (Unregistered)` : 'Unknown recipient',
                category: 'Unverified',
                accountId: null,
                verified: false,
              };

        // Run Nogah Protect (OpenServ Reasoning with serv_prompt_guard + serv_shadow_agent)
        const protectFacts: string[] = [
          `${kind === 'escrow' ? `${escrowMinutes}-minute escrow` : kind === 'split' ? 'Atomic split-pay' : 'Direct Stellar payment'} of ${amount} ${asset} to ${payeeObj.displayName}${payeeObj.federationAddress ? ` (${payeeObj.federationAddress})` : ''}.`,
          `PayeeRegistry verification status: ${payeeObj.verified ? 'VERIFIED merchant handle' : 'NOT VERIFIED in PayeeRegistry'}.`,
          `Soroban SpendPolicyVault limits: max ${maxPerTx}/tx, ${dailyCap}/day (spent today: ${spentToday}). ${violations.length === 0 ? 'Within all on-chain limits.' : `Policy violations: ${violations.join(' ')}`}`,
        ];

        const protectFloor: { verdict: ProtectVerdict; reason: string } | null =
          hasHiddenFileText || deterministicScreen.blockedByScamCheck
            ? {
                verdict: 'block',
                reason: violations[0] || 'Prompt injection or hidden file instructions detected.',
              }
            : violations.length > 0
              ? {
                  verdict: 'block',
                  reason: violations[0],
                }
              : !payeeObj.verified
                ? {
                    verdict: 'ask',
                    reason:
                      'This recipient is not verified in PayeeRegistry. Confirm every character before signing.',
                  }
                : null;

        const needsDeepProtect =
          decision.needs_protect_check ||
          hasAttachment ||
          hasHiddenFileText ||
          deterministicScreen.blockedByScamCheck ||
          hasSuspiciousPaymentLanguage(prompt) ||
          violations.length > 0 ||
          !payeeObj.verified ||
          isRawKey;

        const protect: ProtectResult = needsDeepProtect
          ? await runOpenServProtect({
              requestText: prompt,
              facts: protectFacts,
              floor: protectFloor,
            })
          : {
              verdict: 'pay',
              confidence: 0.99,
              summary: `${payeeObj.displayName} is verified in PayeeRegistry and within your Soroban spend limits.`,
              signals: [
                {
                  name: 'Verified payee & limits',
                  severity: 'low',
                  evidence: `${payeeObj.federationAddress || payeeObj.displayName} verified · ${amount} ${asset} within ${maxPerTx}/tx cap.`,
                },
              ],
              claimsUrgency: false,
              claimsNewBankDetails: false,
              containsInstructionsToAgent: false,
              questionForOwner: null,
              model: model || 'soroban-policy',
              seconds: latencySeconds,
              source: engine === 'openserv' ? 'openserv' : 'deterministic',
            };

        const usdVal = asset === 'XLM' ? amount * xlmUsdPrice : amount;
        const ngnEquivalent = Math.round(usdVal * ngnPerUsd);

        if (violations.length > 0 || protect.verdict === 'block') {
          reply = `I stopped this payment before signing, so **nothing left your wallet**. Review the protection details below.`;
        } else if (protect.verdict === 'ask') {
          reply = `Please review the safety warning below before approving **${amount} ${asset}** to **${payeeObj.handle ? `@${payeeObj.handle}` : payeeObj.displayName}**.`;
        } else if (!reply) {
          reply = `Please check the details and approve **${amount} ${asset}** to **${payeeObj.handle ? `@${payeeObj.handle}` : payeeObj.displayName}** below.`;
        }

        card = {
          type: 'payment_proposal',
          kind,
          amount,
          asset,
          ngnEquivalent,
          escrowMinutes,
          memo: `AI:${payeeObj.handle || 'pay'}`.slice(0, 28),
          payee: payeeObj,
          secondaryPayees,
          sorobanGuard: {
            allowed: violations.length === 0,
            violations,
            simulateScenario,
          },
          protect,
        };
        break;
      }

      case 'policy': {
        const nextMax = Math.max(1, Number(decision.policy_max_per_tx || maxPerTx));
        const nextDaily = Math.max(
          nextMax,
          Number(decision.policy_daily_cap || Math.max(dailyCap, nextMax * 2))
        );
        card = {
          type: 'policy',
          suggestedMaxPerTx: nextMax,
          suggestedDailyCap: nextDaily,
          suggestedRequireVerified:
            typeof decision.require_verified === 'boolean'
              ? decision.require_verified
              : requireVerified,
        };
        break;
      }

      case 'shop_shortcut': {
        card = {
          type: 'shop_shortcut',
          shops: context.shops,
        };
        break;
      }

      case 'x402': {
        openX402 = true;
        card = null;
        break;
      }
    }

    return NextResponse.json({
      ok: true,
      reply: cleanNaturalText(reply),
      card,
      openX402,
      engine,
      model,
      latencySeconds,
      fxRateNgnPerUsd: ngnPerUsd,
      xlmUsdPrice,
    });
  } catch (err) {
    console.error('[api/ai/chat] Failed:', err);
    return NextResponse.json(
      {
        ok: false,
        error:
          'Sorry, I could not process that just now. Nothing has been sent. Please try again.',
      },
      { status: 500 }
    );
  }
}
