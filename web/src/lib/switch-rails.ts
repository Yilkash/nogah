import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { isStellarPublicKey } from './stellar';
import {
  ONECLICK_ASSETS,
  previewStellarInputToBaseUsdc,
  quoteBaseUsdcToStellar,
  quoteStellarToBaseUsdc,
  type StellarIntentAsset,
} from './oneclick-stellar';

export interface AfricanCountryRail {
  code: string;
  name: string;
  currency: string;
  symbol: string;
  dialCode: string;
  channel: 'BANK' | 'MOBILEMONEY';
  channelLabel: string;
  /** Switch per-corridor USD floor (verified live via GET /coverage?direction=ONRAMP). */
  minUsd: number;
  /** Reference fallback local-currency floor before live Switch rate loads. */
  minFiat: number;
  defaultFiat: number;
  approxRatePerUsd: number;
  /** Example local Mobile Money phone number for form placeholders & validation errors. */
  phonePlaceholder?: string;
}

/**
 * Live-verified Switch on-ramp corridors only.
 * Verified end-to-end against POST /onramp/initiate (2026-12-25):
 *   - NG (Bank Transfer): live verified ($1 min)
 *   - GH (MTN MoMo):      live verified ($10 min)
 *   - TZ (Airtel Money):  live verified ($10 min)
 *   - RW (MTN MoMo):      live verified ($10 min)
 */
export const AFRICAN_RAILS: AfricanCountryRail[] = [
  { code: 'NG', name: 'Nigeria', currency: 'NGN', symbol: '₦', dialCode: '+234', channel: 'BANK', channelLabel: 'Bank Transfer', minUsd: 1, minFiat: 1500, defaultFiat: 16000, approxRatePerUsd: 1500 },
  { code: 'GH', name: 'Ghana', currency: 'GHS', symbol: '₵', dialCode: '+233', channel: 'MOBILEMONEY', channelLabel: 'MTN MoMo', minUsd: 10, minFiat: 130, defaultFiat: 250, approxRatePerUsd: 12.8, phonePlaceholder: '0241234567' },
  { code: 'TZ', name: 'Tanzania', currency: 'TZS', symbol: 'TSh', dialCode: '+255', channel: 'MOBILEMONEY', channelLabel: 'Airtel Money', minUsd: 10, minFiat: 26400, defaultFiat: 35000, approxRatePerUsd: 2640, phonePlaceholder: '0781234567' },
  { code: 'RW', name: 'Rwanda', currency: 'RWF', symbol: 'RF', dialCode: '+250', channel: 'MOBILEMONEY', channelLabel: 'MTN MoMo', minUsd: 10, minFiat: 14500, defaultFiat: 20000, approxRatePerUsd: 1450, phonePlaceholder: '0781234567' },
];

export const MOMO_PROVIDERS_FALLBACK: Record<string, Array<{ code: string; name: string }>> = {
  GH: [{ code: 'MTN', name: 'MTN MoMo' }],
  TZ: [{ code: 'AIRTEL', name: 'Airtel Money' }],
  RW: [{ code: 'MTN', name: 'MTN MoMo' }],
};

const MOMO_PHONE_RULES: Record<
  string,
  { dialDigits: string; nationalRegex: RegExp; example: string }
> = {
  GH: { dialDigits: '233', nationalRegex: /^[25]\d{8}$/, example: '0241234567 or +233241234567' },
  TZ: { dialDigits: '255', nationalRegex: /^[67]\d{8}$/, example: '0781234567 or +255781234567' },
  RW: { dialDigits: '250', nationalRegex: /^7\d{8}$/, example: '0781234567 or +250781234567' },
};

export function normalizeMobileMoneyPhone(
  countryCode: string,
  rawInput: string
): { ok: true; e164: string } | { ok: false; error: string } {
  const rail = getCountryRail(countryCode);
  const rule = MOMO_PHONE_RULES[rail.code];
  const cleaned = (rawInput || '').replace(/[\s\-()]/g, '').trim();
  if (!cleaned) {
    return {
      ok: false,
      error: `Enter your ${rail.name} ${rail.channelLabel} number (e.g. ${rule?.example || `${rail.dialCode}…`}).`,
    };
  }
  if (!rule) {
    const digits = cleaned.replace(/[^\d+]/g, '');
    if (digits.replace(/\D/g, '').length < 8) {
      return { ok: false, error: `Enter a valid ${rail.name} Mobile Money phone number.` };
    }
    return {
      ok: true,
      e164: digits.startsWith('+') ? digits : `${rail.dialCode}${digits.replace(/^0+/, '')}`,
    };
  }

  let national = cleaned.replace(/^\+/, '');
  if (national.startsWith(rule.dialDigits)) {
    national = national.slice(rule.dialDigits.length);
  }
  national = national.replace(/^0+/, '');

  if (!rule.nationalRegex.test(national)) {
    return {
      ok: false,
      error: `Enter a valid ${rail.name} ${rail.channelLabel} number (e.g. ${rule.example}).`,
    };
  }
  return { ok: true, e164: `+${rule.dialDigits}${national}` };
}

export const NIGERIAN_BANKS_FALLBACK = [
  { code: '000013', name: 'Guaranty Trust Bank (GTBank)' },
  { code: '000014', name: 'Access Bank' },
  { code: '000015', name: 'Zenith Bank' },
  { code: '000004', name: 'United Bank for Africa (UBA)' },
  { code: '000016', name: 'First Bank of Nigeria' },
  { code: '100004', name: 'Opay' },
  { code: '100033', name: 'PalmPay' },
  { code: '090405', name: 'Moniepoint Microfinance Bank' },
  { code: '090267', name: 'Kuda Microfinance Bank' },
  { code: '000017', name: 'Wema Bank' },
  { code: '000001', name: 'Sterling Bank' },
  { code: '000007', name: 'Fidelity Bank' },
  { code: '000003', name: 'First City Monument Bank (FCMB)' },
  { code: '000018', name: 'Union Bank of Nigeria' },
  { code: '000012', name: 'Stanbic IBTC Bank' },
];

const BLOCKED_NAME_WORDS =
  /\b(test|testing|crypto|usdt|usdc|btc|bitcoin|eth|ethereum|bnb|binance|tron|trx|token|coin|wallet|exchange|defi|web3|blockchain)\b/gi;

let cachedBanks: { list: Array<{ code: string; name: string }>; expiresAt: number } | null = null;
let cachedXlmPrice: { usd: number; expiresAt: number } | null = null;
let cachedOnrampCoverage: {
  byCountryChannel: Map<string, number>;
  expiresAt: number;
} | null = null;

function parseUsdFloor(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Fetches live per-country on-ramp USD floors from Switch GET /coverage?direction=ONRAMP
 * (cached 1h; falls back gracefully to rail.minUsd if offline).
 */
async function getSwitchOnrampMinUsd(rail: AfricanCountryRail): Promise<number> {
  const key = `${rail.code}:${rail.channel}`;
  const now = Date.now();
  if (cachedOnrampCoverage && cachedOnrampCoverage.expiresAt > now) {
    return cachedOnrampCoverage.byCountryChannel.get(key) ?? rail.minUsd;
  }
  if (!isSwitchConfigured()) {
    return rail.minUsd;
  }
  try {
    const rows = await callSwitch<
      Array<{
        country?: string;
        payout_limit?: Record<string, { min?: unknown; max?: unknown } | string>;
      }>
    >('GET', '/coverage?direction=ONRAMP');
    if (Array.isArray(rows) && rows.length > 0) {
      const map = new Map<string, number>();
      for (const row of rows) {
        const country = (row.country || '').trim().toUpperCase();
        if (!country || !row.payout_limit || typeof row.payout_limit !== 'object') continue;
        for (const [channel, limits] of Object.entries(row.payout_limit)) {
          if (!limits || typeof limits !== 'object') continue;
          const usd = parseUsdFloor((limits as { min?: unknown }).min);
          if (usd !== null) {
            map.set(`${country}:${channel.toUpperCase()}`, usd);
          }
        }
      }
      if (map.size > 0) {
        cachedOnrampCoverage = { byCountryChannel: map, expiresAt: now + 60 * 60_000 };
        return map.get(key) ?? rail.minUsd;
      }
    }
  } catch {
    // Use cached or static corridor USD floor cleanly
  }
  return cachedOnrampCoverage?.byCountryChannel.get(key) ?? rail.minUsd;
}

export function computeMinFiat(minUsd: number, rate: number): number {
  const safeUsd = Number.isFinite(minUsd) && minUsd > 0 ? minUsd : 1;
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1500;
  return Math.max(1, Math.ceil(safeUsd * safeRate));
}

export function getCountryRail(code?: string): AfricanCountryRail {
  const upper = (code || 'NG').trim().toUpperCase();
  return AFRICAN_RAILS.find((c) => c.code === upper) || AFRICAN_RAILS[0];
}

/**
 * Switch live asset configuration.
 * Verified against https://api.onswitch.xyz/asset: Switch currently settles African bank/MoMo
 * corridors on `base:usdc` (onramp_supported: true, offramp_supported: true), while `stellar:usdc`
 * is listed with onramp/offramp=false. Nogah routes Switch `base:usdc` <-> Stellar Mainnet
 * Circle USDC / XLM automatically via NEAR Intents 1Click (one user action, zero manual bridging).
 */
export function getSwitchConfig() {
  const apiKey = process.env.SWITCH_API_KEY?.trim() || '';
  const baseUrl = (process.env.SWITCH_BASE_URL || 'https://api.onswitch.xyz')
    .trim()
    .replace(/\/+$/, '');
  const settlementAsset = (process.env.SWITCH_SETTLEMENT_ASSET || 'base:usdc').trim();
  const baseRefundRaw = (
    process.env.SWITCH_BASE_REFUND_ADDRESS?.trim() || '0xc2eC7f941DA344A70203Efd433185A92641E4C1d'
  ).trim();
  const baseRefundAddress = /^0x[a-fA-F0-9]{40}$/.test(baseRefundRaw)
    ? baseRefundRaw
    : '0xc2eC7f941DA344A70203Efd433185A92641E4C1d';
  return {
    apiKey,
    baseUrl,
    settlementAsset,
    baseRefundAddress,
    live: Boolean(apiKey),
  };
}

export function isSwitchConfigured(): boolean {
  return getSwitchConfig().live;
}

function sanitizeHolderName(raw?: string | null, fallback = 'Nogah Customer'): string {
  const cleaned = (raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s\-'&().,;]/g, ' ')
    .replace(BLOCKED_NAME_WORDS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return /[a-zA-Z]/.test(cleaned) && cleaned.length >= 2 ? cleaned : fallback;
}

async function callSwitch<T>(
  method: 'GET' | 'POST',
  endpoint: string,
  body?: Record<string, unknown>
): Promise<T> {
  const { apiKey, baseUrl } = getSwitchConfig();
  if (!apiKey) {
    throw new Error('SWITCH_API_KEY is not configured.');
  }
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: {
      'x-service-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    data?: T;
  };
  if (!res.ok || json.success === false) {
    throw new Error(json.message || `Switch API error (${res.status}) on ${endpoint}`);
  }
  return json.data ?? (json as unknown as T);
}

/** Fetches live XLM/USD reference price from 1Click token feed (cached 60s). */
export async function getLiveXlmUsdPrice(): Promise<number> {
  const now = Date.now();
  if (cachedXlmPrice && cachedXlmPrice.expiresAt > now) {
    return cachedXlmPrice.usd;
  }
  try {
    const res = await fetch('https://1click.chaindefuser.com/v0/tokens', {
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) {
      const tokens = (await res.json()) as Array<{ assetId?: string; price?: number }>;
      const xlm = tokens.find((t) => t.assetId === ONECLICK_ASSETS.STELLAR_XLM);
      if (xlm?.price && Number.isFinite(xlm.price) && xlm.price > 0) {
        cachedXlmPrice = { usd: Number(xlm.price), expiresAt: now + 60_000 };
        return cachedXlmPrice.usd;
      }
    }
  } catch {
    // Use cached or fallback price
  }
  return cachedXlmPrice?.usd ?? 0.11;
}

export async function getStellarFiatQuote(params: {
  direction: 'onramp' | 'offramp';
  amount: number;
  country?: string;
  asset?: StellarIntentAsset;
}) {
  const rail = getCountryRail(params.country);
  const targetAsset: StellarIntentAsset = params.asset === 'XLM' ? 'XLM' : 'USDC';
  const { live, settlementAsset } = getSwitchConfig();

  let rate = rail.approxRatePerUsd;
  let rateLive = false;

  const ratePromise = live
    ? callSwitch<{ rate?: number }>(
        'POST',
        params.direction === 'onramp' ? '/onramp/rate' : '/offramp/rate',
        {
          country: rail.code,
          currency: rail.currency,
          asset: settlementAsset,
          channel: rail.channel,
        }
      ).catch(() => null)
    : Promise.resolve(null);

  const minUsdPromise =
    params.direction === 'onramp' ? getSwitchOnrampMinUsd(rail) : Promise.resolve(1);
  const xlmUsdPromise = targetAsset === 'XLM' ? getLiveXlmUsdPrice() : Promise.resolve(1);

  const [rawRate, minUsd, xlmUsd] = await Promise.all([
    ratePromise,
    minUsdPromise,
    xlmUsdPromise,
  ]);

  if (rawRate?.rate && Number.isFinite(Number(rawRate.rate)) && Number(rawRate.rate) > 0) {
    rate = Number(rawRate.rate);
    rateLive = true;
  }

  const minFiat = computeMinFiat(minUsd, rate);

  if (params.direction === 'onramp') {
    // Switch delivers Base USDC at live rate; 1Click routes Base USDC -> Stellar USDC/XLM (~0.15%–0.7% spread)
    const usdcAfterSwitch = params.amount / rate;
    const netUsd = usdcAfterSwitch * (targetAsset === 'XLM' ? 0.992 : 0.998);
    const destAmount =
      targetAsset === 'XLM'
        ? Number((netUsd / xlmUsd).toFixed(4))
        : Number(netUsd.toFixed(2));
    return {
      live: rateLive,
      asset: `stellar:${targetAsset.toLowerCase()}`,
      settlementRail: `${settlementAsset} → 1Click → Stellar ${targetAsset}`,
      country: rail.code,
      currency: rail.currency,
      channel: rail.channelLabel,
      rate,
      minUsd,
      minFiat,
      xlmUsd,
      sourceAmount: params.amount,
      sourceCurrency: rail.currency,
      destinationAmount: destAmount,
      destinationCurrency: targetAsset,
      settlement: rateLive
        ? `~45–60s via Switch (${rail.channelLabel}) + 1Click Intent → Stellar Mainnet ${targetAsset}`
        : `Estimated reference rate (configure SWITCH_API_KEY for live bank deposits)`,
    };
  }

  // Off-ramp: Stellar Mainnet USDC or XLM -> 1Click -> Switch base:usdc -> Nigerian bank NGN
  const usdValueBeforeFee = targetAsset === 'XLM' ? params.amount * xlmUsd : params.amount;
  const netBaseUsdc = usdValueBeforeFee * (targetAsset === 'XLM' ? 0.986 : 0.988);
  const ngn = Math.max(0, Math.round(netBaseUsdc * rate));

  return {
    live: rateLive,
    asset: `stellar:${targetAsset.toLowerCase()}`,
    settlementRail: `Stellar ${targetAsset} → 1Click → ${settlementAsset} → ${rail.currency}`,
    country: rail.code,
    currency: rail.currency,
    channel: rail.channelLabel,
    rate,
    minUsd,
    minFiat,
    xlmUsd,
    sourceAmount: params.amount,
    sourceCurrency: targetAsset,
    estimatedBaseUsdc: Number(netBaseUsdc.toFixed(2)),
    destinationAmount: ngn,
    destinationCurrency: rail.currency,
    settlement: rateLive
      ? `1-click Stellar ${targetAsset} → Switch bank payout (~30–90s)`
      : `Estimated reference rate (configure SWITCH_API_KEY for live bank payouts)`,
  };
}

const cachedProviders = new Map<
  string,
  { list: Array<{ code: string; name: string }>; expiresAt: number }
>();

export async function getMobileMoneyProviders(
  countryCode: string
): Promise<{ live: boolean; providers: Array<{ code: string; name: string }> }> {
  const code = (countryCode || 'GH').trim().toUpperCase();
  const verified = MOMO_PROVIDERS_FALLBACK[code] || [];
  if (verified.length === 0) {
    return { live: false, providers: [] };
  }
  const allowedCodes = new Set(verified.map((p) => p.code.toUpperCase()));
  const friendlyNames = new Map(verified.map((p) => [p.code.toUpperCase(), p.name]));

  const now = Date.now();
  const cached = cachedProviders.get(code);
  if (cached && cached.expiresAt > now) {
    return { live: true, providers: cached.list };
  }
  if (!isSwitchConfigured()) {
    return { live: false, providers: verified };
  }
  try {
    const list = await callSwitch<Array<{ code?: string; name?: string }>>(
      'GET',
      `/institution?country=${encodeURIComponent(code)}&type=MOBILEMONEY`
    );
    if (Array.isArray(list) && list.length > 0) {
      const normalized = list
        .filter((i) => i.code && allowedCodes.has(String(i.code).trim().toUpperCase()))
        .map((i) => {
          const upper = String(i.code).trim().toUpperCase();
          return {
            code: upper,
            name: friendlyNames.get(upper) || String(i.name || upper).trim(),
          };
        });
      if (normalized.length > 0) {
        cachedProviders.set(code, { list: normalized, expiresAt: now + 10 * 60_000 });
        return { live: true, providers: normalized };
      }
    }
  } catch {
    // Use verified fallback cleanly
  }
  return { live: false, providers: verified };
}

export async function initiateStellarOnramp(params: {
  amount: number;
  country?: string;
  stellarAddress: string;
  targetAsset?: StellarIntentAsset;
  holderName?: string;
  mobileNetwork?: string;
  mobileNumber?: string;
}) {
  if (!isStellarPublicKey(params.stellarAddress)) {
    throw new Error('A valid Stellar Mainnet public key (G…) is required to settle funds.');
  }
  const requestedCode = (params.country || 'NG').trim().toUpperCase();
  const matchedRail = AFRICAN_RAILS.find((c) => c.code === requestedCode);
  if (!matchedRail) {
    throw new Error(
      `Deposits are currently live in Nigeria (NG), Ghana (GH), Tanzania (TZ), and Rwanda (RW).`
    );
  }
  const rail = matchedRail;
  const targetAsset: StellarIntentAsset = params.targetAsset === 'XLM' ? 'XLM' : 'USDC';

  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error('Enter a valid deposit amount greater than zero.');
  }

  let normalizedPhone = '';
  let normalizedNetwork = '';
  if (rail.channel === 'MOBILEMONEY') {
    const verifiedProviders = MOMO_PROVIDERS_FALLBACK[rail.code] || [];
    normalizedNetwork = (params.mobileNetwork || verifiedProviders[0]?.code || '').trim().toUpperCase();
    if (!verifiedProviders.some((p) => p.code === normalizedNetwork)) {
      throw new Error(
        `Select a supported Mobile Money network for ${rail.name} (${verifiedProviders.map((p) => p.name).join(', ')}).`
      );
    }
    const phoneCheck = normalizeMobileMoneyPhone(rail.code, params.mobileNumber || '');
    if (!phoneCheck.ok) {
      throw new Error(phoneCheck.error);
    }
    normalizedPhone = phoneCheck.e164;
  }

  const reference = randomUUID();
  const { live, settlementAsset, baseRefundAddress } = getSwitchConfig();
  const quote = await getStellarFiatQuote({
    direction: 'onramp',
    amount: params.amount,
    country: rail.code,
    asset: targetAsset,
  });

  if (params.amount < quote.minFiat) {
    throw new Error(
      `Minimum deposit in ${rail.name} is ${rail.symbol}${quote.minFiat.toLocaleString()} ($${quote.minUsd}).`
    );
  }
  const maxLocal = quote.rate * 25_000;
  if (params.amount > maxLocal) {
    throw new Error(
      `Maximum single deposit in ${rail.name} is ${rail.symbol}${Math.round(maxLocal).toLocaleString()}.`
    );
  }

  if (live) {
    const estBaseUsdc = Math.max(1, Number((params.amount / quote.rate).toFixed(6)));

    // Step 1: Create live 1Click FLEX_INPUT intent (Base USDC -> user's Stellar Mainnet wallet)
    const intent = await quoteBaseUsdcToStellar({
      destinationAsset: targetAsset,
      amountBaseUsdc: estBaseUsdc,
      recipientStellarAddress: params.stellarAddress.trim(),
      refundBaseAddress: baseRefundAddress,
      dry: false,
    });

    const intentDepositAddress = intent.depositAddress;
    if (!intentDepositAddress) {
      throw new Error('Could not create Stellar settlement address via 1Click.');
    }

    // Step 2: Initiate live Switch on-ramp settling Base USDC straight into 1Click's deposit address
    const switchPayload: Record<string, unknown> = {
      country: rail.code,
      currency: rail.currency,
      asset: settlementAsset,
      channel: rail.channel,
      amount: params.amount,
      reference,
      exact_output: false,
      beneficiary: {
        holder_type: 'INDIVIDUAL',
        holder_name: sanitizeHolderName(params.holderName, 'Nogah Customer'),
        wallet_address: intentDepositAddress,
      },
    };
    if (rail.channel === 'MOBILEMONEY') {
      switchPayload.payer = {
        mobile_network: normalizedNetwork,
        mobile_number: normalizedPhone,
      };
    }

    const data = await callSwitch<{
      reference?: string;
      rate?: number;
      payment_url?: string;
      checkout_url?: string;
      source?: { amount?: number };
      destination?: { amount?: number };
      deposit?: {
        bank_name?: string;
        account_number?: string;
        account_name?: string;
        payment_url?: string;
        checkout_url?: string;
        expires_at?: string;
        note?: string[];
      };
    }>('POST', '/onramp/initiate', switchPayload);

    const paymentUrl =
      data.deposit?.payment_url ||
      data.deposit?.checkout_url ||
      data.payment_url ||
      data.checkout_url ||
      null;
    const notes = Array.isArray(data.deposit?.note)
      ? data.deposit.note.map(String).filter(Boolean)
      : [];

    if (!data.deposit?.account_number && !paymentUrl && notes.length === 0) {
      throw new Error('Switch did not return bank or mobile money deposit instructions.');
    }

    return {
      live: true,
      reference: data.reference ?? reference,
      asset: `stellar:${targetAsset.toLowerCase()}`,
      targetAsset,
      country: rail.code,
      currency: rail.currency,
      channel: rail.channel,
      channelLabel: rail.channel === 'MOBILEMONEY' ? `${normalizedNetwork} Mobile Money` : rail.channelLabel,
      mobileNetwork: normalizedNetwork || null,
      mobileNumber: normalizedPhone || null,
      notes,
      sourceAmount: data.source?.amount ?? params.amount,
      estimatedOutput: Number(intent.amountOutFormatted || quote.destinationAmount),
      estimatedUsdc:
        targetAsset === 'USDC'
          ? Number(intent.amountOutFormatted || quote.destinationAmount)
          : Number(data.destination?.amount || estBaseUsdc),
      rate: data.rate ?? quote.rate,
      bankName: data.deposit?.bank_name || (rail.channel === 'MOBILEMONEY' ? `${normalizedNetwork} Mobile Money` : 'Switch Partner Bank'),
      accountNumber: data.deposit?.account_number || '',
      accountName: data.deposit?.account_name || 'Nogah Settlement',
      paymentUrl,
      destinationStellar: params.stellarAddress.trim(),
      intentDepositAddress,
      timeEstimateSeconds: intent.timeEstimate,
      expiresAt: data.deposit?.expires_at || new Date(Date.now() + 30 * 60_000).toISOString(),
    };
  }

  return {
    live: false,
    reference,
    asset: `stellar:${targetAsset.toLowerCase()}`,
    targetAsset,
    country: rail.code,
    currency: rail.currency,
    channel: rail.channel,
    channelLabel: rail.channelLabel,
    mobileNetwork: normalizedNetwork || null,
    mobileNumber: normalizedPhone || null,
    notes: [],
    sourceAmount: params.amount,
    estimatedOutput: quote.destinationAmount,
    estimatedUsdc: quote.destinationAmount,
    rate: quote.rate,
    bankName:
      rail.channel === 'BANK'
        ? 'Sandbox Preview (Set SWITCH_API_KEY for live bank)'
        : `${rail.channelLabel} Sandbox Preview`,
    accountNumber: rail.channel === 'BANK' ? 'PREVIEW-DO-NOT-SEND' : '',
    accountName: `Nogah Sandbox / ${sanitizeHolderName(params.holderName, 'Demo User')}`,
    paymentUrl: null,
    destinationStellar: params.stellarAddress.trim(),
    intentDepositAddress: null,
    timeEstimateSeconds: 50,
    expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  };
}

/**
 * Initiates a 1-click Stellar Mainnet (USDC or XLM) -> Nigerian Bank NGN withdrawal:
 *   1. Previews exact Base USDC output from the user's Stellar input via 1Click.
 *   2. Initiates live Switch `base:usdc` -> NGN bank off-ramp to lock Switch's Base deposit address.
 *   3. Creates a live 1Click `MEMO` EXACT_OUTPUT intent sending exact Base USDC to Switch's address.
 *   4. Returns the Stellar depositAddress + depositMemo + exact amountInFormatted so the user's
 *      Freighter wallet signs ONE single Stellar transaction and Naira lands straight in their bank.
 */
export async function initiateStellarOfframp(params: {
  originAsset: StellarIntentAsset;
  amount: number;
  bankCode: string;
  bankName?: string;
  accountNumber: string;
  accountName: string;
  stellarAddress: string;
}) {
  if (!isStellarPublicKey(params.stellarAddress)) {
    throw new Error('Connect a valid Stellar Mainnet wallet (G…) before withdrawing.');
  }
  if (!/^\d{10}$/.test(params.accountNumber.trim())) {
    throw new Error('Enter a valid 10-digit Nigerian bank account number.');
  }
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error('Enter a withdrawal amount greater than zero.');
  }
  const { live, settlementAsset, baseRefundAddress } = getSwitchConfig();
  if (!live) {
    throw new Error(
      'SWITCH_API_KEY is not configured on this server. Add SWITCH_API_KEY to enable live Nigerian bank payouts.'
    );
  }

  // Step 1: Preview how much Base USDC the user's Stellar USDC/XLM yields via 1Click
  const preview = await previewStellarInputToBaseUsdc({
    originAsset: params.originAsset,
    amountStellar: params.amount,
    refundStellarAddress: params.stellarAddress.trim(),
    recipientBaseAddress: baseRefundAddress,
  });

  const rawBaseUsdcOut = Number(preview.amountOutFormatted || 0);
  // Leave a 2% headroom margin so 1Click EXACT_OUTPUT (with 1% slippage) never exceeds the user's input even on Max
  const targetBaseUsdc = Math.floor(rawBaseUsdcOut * 0.98 * 100) / 100;
  if (!Number.isFinite(targetBaseUsdc) || targetBaseUsdc < 1) {
    throw new Error(
      `Withdrawal value ($${rawBaseUsdcOut.toFixed(2)}) is below the $1.00 minimum Nigerian bank payout after routing fees.`
    );
  }

  // Step 2: Lock live Switch off-ramp quote (Base USDC -> Nigerian Bank NGN)
  const switchRef = randomUUID();
  const swData = await callSwitch<{
    reference?: string;
    rate?: number;
    destination?: { amount?: number };
    deposit?: {
      address?: string;
      amount?: number;
      expires_at?: string;
    };
  }>('POST', '/offramp/initiate', {
    country: 'NG',
    currency: 'NGN',
    asset: settlementAsset,
    channel: 'BANK',
    amount: targetBaseUsdc,
    reference: switchRef,
    refund_address: baseRefundAddress,
    exact_output: false,
    beneficiary: {
      holder_type: 'INDIVIDUAL',
      holder_name: sanitizeHolderName(params.accountName, 'Nogah Beneficiary'),
      bank_code: params.bankCode.trim(),
      account_number: params.accountNumber.trim(),
    },
  });

  const switchDepositAddress = swData.deposit?.address?.trim();
  if (!switchDepositAddress || !/^0x[a-fA-F0-9]{40}$/.test(switchDepositAddress)) {
    throw new Error('Switch did not return a valid Base USDC deposit address.');
  }

  const requiredBaseUsdc = Number(swData.deposit?.amount ?? targetBaseUsdc);
  if (!Number.isFinite(requiredBaseUsdc) || requiredBaseUsdc <= 0) {
    throw new Error('Switch returned an invalid settlement amount.');
  }

  // Step 3: Create live 1Click MEMO EXACT_OUTPUT intent directly into Switch's Base deposit address
  const intent = await quoteStellarToBaseUsdc({
    originAsset: params.originAsset,
    targetBaseUsdc: requiredBaseUsdc,
    refundStellarAddress: params.stellarAddress.trim(),
    recipientBaseAddress: switchDepositAddress,
    dry: false,
  });

  if (!intent.depositAddress || !isStellarPublicKey(intent.depositAddress) || !intent.depositMemo) {
    throw new Error('1Click did not return a valid Stellar deposit address and memo.');
  }

  return {
    live: true,
    originAsset: params.originAsset,
    switchReference: swData.reference ?? switchRef,
    switchDepositAddress,
    switchBaseUsdcAmount: requiredBaseUsdc,
    destinationNgn: Number(swData.destination?.amount || 0),
    rate: Number(swData.rate || 0),
    stellarDepositAddress: intent.depositAddress,
    stellarDepositMemo: intent.depositMemo,
    stellarAmountIn: intent.amountInFormatted,
    timeEstimateSeconds: intent.timeEstimate,
    expiresAt: swData.deposit?.expires_at || intent.deadline || null,
    bankName: params.bankName || params.bankCode,
    accountNumber: params.accountNumber.trim(),
    accountName: params.accountName.trim(),
  };
}

/**
 * Locks a live Switch `base:usdc` -> Nigerian bank NGN off-ramp deposit address for a target USDC amount.
 * Reused by Nogah's merged x402 v2 (`exact` + `near-intents`) cross-chain agent payment rail.
 */
export async function initiateExactBaseUsdcOfframp(params: {
  targetBaseUsdc: number;
  bankCode: string;
  accountNumber: string;
  accountName: string;
}) {
  if (!/^\d{10}$/.test(params.accountNumber.trim())) {
    throw new Error('Enter a valid 10-digit Nigerian bank account number.');
  }
  const roundedUsdc = Math.ceil(params.targetBaseUsdc * 100) / 100;
  if (!Number.isFinite(roundedUsdc) || roundedUsdc < 1) {
    throw new Error('Minimum Nigerian bank payout is $1.00 USDC equivalent.');
  }
  const { live, settlementAsset, baseRefundAddress } = getSwitchConfig();
  if (!live) {
    throw new Error(
      'SWITCH_API_KEY is not configured on this server. Add SWITCH_API_KEY to allocate live Nigerian bank payout addresses.'
    );
  }
  const switchRef = randomUUID();
  const swData = await callSwitch<{
    reference?: string;
    rate?: number;
    destination?: { amount?: number };
    deposit?: {
      address?: string;
      amount?: number;
      expires_at?: string;
    };
  }>('POST', '/offramp/initiate', {
    country: 'NG',
    currency: 'NGN',
    asset: settlementAsset,
    channel: 'BANK',
    amount: roundedUsdc,
    reference: switchRef,
    refund_address: baseRefundAddress,
    exact_output: false,
    beneficiary: {
      holder_type: 'INDIVIDUAL',
      holder_name: sanitizeHolderName(params.accountName, 'Nogah Beneficiary'),
      bank_code: params.bankCode.trim(),
      account_number: params.accountNumber.trim(),
    },
  });

  const switchDepositAddress = swData.deposit?.address?.trim();
  if (!switchDepositAddress || !/^0x[a-fA-F0-9]{40}$/.test(switchDepositAddress)) {
    throw new Error('Switch did not return a valid Base USDC deposit address.');
  }
  const requiredBaseUsdc = Number(swData.deposit?.amount ?? roundedUsdc);
  if (!Number.isFinite(requiredBaseUsdc) || requiredBaseUsdc <= 0) {
    throw new Error('Switch returned an invalid settlement amount.');
  }
  return {
    switchReference: swData.reference ?? switchRef,
    switchDepositAddress,
    requiredBaseUsdc,
    requiredBaseUsdcMinor: String(Math.round(requiredBaseUsdc * 1_000_000)),
    destinationNgn: Number(swData.destination?.amount || 0),
    rate: Number(swData.rate || 0),
    expiresAt: swData.deposit?.expires_at || null,
  };
}

export async function getSwitchPaymentStatus(reference: string) {
  const qs = new URLSearchParams({ reference: reference.trim() });
  return callSwitch<{
    reference?: string;
    status?: string;
    type?: string;
    rate?: number;
    source?: { amount?: number; currency?: string };
    destination?: { amount?: number; currency?: string };
  }>('GET', `/payment/status?${qs.toString()}`);
}

export async function listNigerianBanks(): Promise<{
  banks: Array<{ code: string; name: string }>;
  live: boolean;
}> {
  const now = Date.now();
  if (cachedBanks && cachedBanks.expiresAt > now) {
    return { banks: cachedBanks.list, live: true };
  }
  if (isSwitchConfigured()) {
    try {
      const data = await callSwitch<Array<{ code?: string; name?: string }>>(
        'GET',
        '/institution?country=NG&channel=BANK'
      );
      if (Array.isArray(data) && data.length > 0) {
        const list = data
          .filter((b) => b.code && b.name)
          .map((b) => ({ code: String(b.code), name: String(b.name) }));
        cachedBanks = { list, expiresAt: now + 15 * 60_000 };
        return { banks: list, live: true };
      }
    } catch {
      // Fall back to curated Nigerian banks directory
    }
  }
  return { banks: NIGERIAN_BANKS_FALLBACK, live: false };
}

export async function resolveNigerianBankAccount(
  accountNumber: string,
  bankCode: string
): Promise<{ accountName: string; live: boolean }> {
  if (!/^\d{10}$/.test(accountNumber.trim())) {
    throw new Error('Enter a valid 10-digit Nigerian bank account number.');
  }
  if (isSwitchConfigured()) {
    const data = await callSwitch<{ account_name?: string; accountName?: string }>(
      'POST',
      '/institution/lookup',
      {
        country: 'NG',
        beneficiary: {
          bank_code: bankCode.trim(),
          account_number: accountNumber.trim(),
        },
      }
    );
    const name = data?.account_name || data?.accountName;
    if (!name) {
      throw new Error('Could not verify that Nigerian bank account number.');
    }
    return { accountName: String(name).trim(), live: true };
  }
  const bank = NIGERIAN_BANKS_FALLBACK.find((b) => b.code === bankCode);
  return {
    accountName: `SANDBOX PREVIEW (${bank?.name || 'NG Bank'} · ${accountNumber.slice(-4)})`,
    live: false,
  };
}

export function verifySwitchWebhookSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = process.env.SWITCH_WEBHOOK_SECRET?.trim() || process.env.SWITCH_API_KEY?.trim();
  if (!secret || !signatureHeader) return false;
  try {
    const providedHex = signatureHeader.replace(/^sha256=/i, '').trim();
    if (!/^[a-f0-9]{64}$/i.test(providedHex)) return false;
    const expectedBuf = createHmac('sha256', secret).update(rawBody).digest();
    const providedBuf = Buffer.from(providedHex, 'hex');
    if (expectedBuf.length !== providedBuf.length) return false;
    return timingSafeEqual(expectedBuf, providedBuf);
  } catch {
    return false;
  }
}
