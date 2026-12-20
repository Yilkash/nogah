import { createHmac, timingSafeEqual } from 'node:crypto';
import { isStellarPublicKey } from './stellar';

export interface AfricanCountryRail {
  code: string;
  name: string;
  currency: string;
  symbol: string;
  channel: 'BANK' | 'MOBILE_MONEY';
  channelLabel: string;
  minFiat: number;
  defaultFiat: number;
  approxRatePerUsd: number;
}

export const AFRICAN_RAILS: AfricanCountryRail[] = [
  { code: 'NG', name: 'Nigeria', currency: 'NGN', symbol: '₦', channel: 'BANK', channelLabel: 'Bank Transfer', minFiat: 1600, defaultFiat: 16000, approxRatePerUsd: 1540 },
  { code: 'KE', name: 'Kenya', currency: 'KES', symbol: 'KSh', channel: 'MOBILE_MONEY', channelLabel: 'M-Pesa', minFiat: 1300, defaultFiat: 2600, approxRatePerUsd: 129 },
  { code: 'GH', name: 'Ghana', currency: 'GHS', symbol: '₵', channel: 'MOBILE_MONEY', channelLabel: 'MTN MoMo', minFiat: 150, defaultFiat: 300, approxRatePerUsd: 15.2 },
  { code: 'UG', name: 'Uganda', currency: 'UGX', symbol: 'USh', channel: 'MOBILE_MONEY', channelLabel: 'Mobile Money', minFiat: 37000, defaultFiat: 75000, approxRatePerUsd: 3680 },
  { code: 'TZ', name: 'Tanzania', currency: 'TZS', symbol: 'TSh', channel: 'MOBILE_MONEY', channelLabel: 'Mobile Money', minFiat: 26000, defaultFiat: 52000, approxRatePerUsd: 2640 },
  { code: 'RW', name: 'Rwanda', currency: 'RWF', symbol: 'RF', channel: 'MOBILE_MONEY', channelLabel: 'MoMo Pay', minFiat: 14000, defaultFiat: 28000, approxRatePerUsd: 1390 },
  { code: 'ZM', name: 'Zambia', currency: 'ZMW', symbol: 'ZK', channel: 'MOBILE_MONEY', channelLabel: 'Mobile Money', minFiat: 280, defaultFiat: 560, approxRatePerUsd: 27.5 },
  { code: 'CI', name: "Côte d'Ivoire", currency: 'XOF', symbol: 'CFA', channel: 'MOBILE_MONEY', channelLabel: 'Wave / Orange', minFiat: 1000, defaultFiat: 6500, approxRatePerUsd: 615 },
  { code: 'SN', name: 'Senegal', currency: 'XOF', symbol: 'CFA', channel: 'MOBILE_MONEY', channelLabel: 'Wave / Orange', minFiat: 6200, defaultFiat: 12500, approxRatePerUsd: 615 },
  { code: 'BJ', name: 'Benin', currency: 'XOF', symbol: 'CFA', channel: 'MOBILE_MONEY', channelLabel: 'MoMo', minFiat: 6200, defaultFiat: 12500, approxRatePerUsd: 615 },
];

export const NIGERIAN_BANKS_FALLBACK = [
  { code: '058', name: 'Guaranty Trust Bank (GTBank)' },
  { code: '044', name: 'Access Bank' },
  { code: '057', name: 'Zenith Bank' },
  { code: '033', name: 'United Bank for Africa (UBA)' },
  { code: '011', name: 'First Bank of Nigeria' },
  { code: '999992', name: 'OPay Digital Services' },
  { code: '999991', name: 'PalmPay' },
  { code: '50515', name: 'Moniepoint MFB' },
  { code: '50211', name: 'Kuda Bank' },
  { code: '035', name: 'Wema Bank' },
  { code: '232', name: 'Sterling Bank' },
  { code: '070', name: 'Fidelity Bank' },
  { code: '214', name: 'First City Monument Bank (FCMB)' },
  { code: '032', name: 'Union Bank of Nigeria' },
  { code: '221', name: 'Stanbic IBTC Bank' },
];

export function getCountryRail(code?: string): AfricanCountryRail {
  const upper = (code || 'NG').trim().toUpperCase();
  return AFRICAN_RAILS.find((c) => c.code === upper) || AFRICAN_RAILS[0];
}

function getSwitchConfig() {
  const apiKey = process.env.SWITCH_API_KEY?.trim() || '';
  const baseUrl = (process.env.SWITCH_BASE_URL || 'https://api.onswitch.xyz')
    .trim()
    .replace(/\/+$/, '');
  const asset = (process.env.SWITCH_ASSET || 'stellar:usdc').trim();
  return { apiKey, baseUrl, asset, live: Boolean(apiKey) };
}

export function isSwitchConfigured(): boolean {
  return getSwitchConfig().live;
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
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    data?: T;
  };
  if (!res.ok || json.success === false) {
    throw new Error(json.message || `Switch API error (${res.status})`);
  }
  return (json.data ?? (json as unknown as T));
}

export async function getStellarFiatQuote(params: {
  direction: 'onramp' | 'offramp';
  amount: number;
  country?: string;
}) {
  const rail = getCountryRail(params.country);
  const { live, asset } = getSwitchConfig();

  if (live) {
    try {
      const endpoint = params.direction === 'onramp' ? '/onramp/quote' : '/offramp/quote';
      const raw = await callSwitch<Record<string, unknown>>('POST', endpoint, {
        amount: params.amount,
        country: rail.code,
        currency: rail.currency,
        asset,
        channel: rail.channel,
        exact_output: false,
      });
      const source = (raw.source as { amount?: number; currency?: string } | undefined) || {};
      const dest = (raw.destination as { amount?: number; currency?: string } | undefined) || {};
      return {
        live: true,
        asset,
        country: rail.code,
        currency: rail.currency,
        channel: rail.channelLabel,
        rate: Number(raw.rate || rail.approxRatePerUsd),
        sourceAmount: Number(source.amount || params.amount),
        sourceCurrency: source.currency || (params.direction === 'onramp' ? rail.currency : 'USDC'),
        destinationAmount: Number(dest.amount || 0),
        destinationCurrency: dest.currency || (params.direction === 'onramp' ? 'USDC' : rail.currency),
        settlement: String(raw.settlement || '15–60 seconds (native Stellar USDC)'),
      };
    } catch {
      // Fall back cleanly to reference market quote if Switch partner endpoint is momentarily unreachable
    }
  }

  const rate = rail.approxRatePerUsd;
  if (params.direction === 'onramp') {
    const usdc = Number(((params.amount / rate) * 0.992).toFixed(2));
    return {
      live: false,
      asset,
      country: rail.code,
      currency: rail.currency,
      channel: rail.channelLabel,
      rate,
      sourceAmount: params.amount,
      sourceCurrency: rail.currency,
      destinationAmount: usdc,
      destinationCurrency: 'USDC',
      settlement: 'Native Stellar USDC (~5 sec finality once Switch key is active)',
    };
  }

  const ngn = Math.round(params.amount * rate * 0.99);
  return {
    live: false,
    asset,
    country: rail.code,
    currency: rail.currency,
    channel: rail.channelLabel,
    rate,
    sourceAmount: params.amount,
    sourceCurrency: 'USDC',
    destinationAmount: ngn,
    destinationCurrency: rail.currency,
    settlement: 'Direct Nigerian bank payout (~1–2 min once Switch key is active)',
  };
}

export async function initiateStellarOnramp(params: {
  amount: number;
  country?: string;
  stellarAddress: string;
  holderName?: string;
}) {
  if (!isStellarPublicKey(params.stellarAddress)) {
    throw new Error('A valid Stellar public key (G…) is required to settle USDC.');
  }
  const rail = getCountryRail(params.country);
  if (!Number.isFinite(params.amount) || params.amount < rail.minFiat) {
    throw new Error(`Minimum deposit in ${rail.name} is ${rail.symbol}${rail.minFiat.toLocaleString()}.`);
  }
  const maxLocal = rail.approxRatePerUsd * 25_000;
  if (params.amount > maxLocal) {
    throw new Error(
      `Maximum single deposit in ${rail.name} is ${rail.symbol}${Math.round(maxLocal).toLocaleString()}.`
    );
  }
  const reference = `STEL-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const { live, asset } = getSwitchConfig();

  if (live) {
    const data = await callSwitch<Record<string, unknown>>('POST', '/onramp/initiate', {
      reference,
      amount: params.amount,
      country: rail.code,
      currency: rail.currency,
      asset,
      channel: rail.channel,
      beneficiary: {
        address: params.stellarAddress,
        holder_name: params.holderName || 'StelPay User',
      },
    });
    const bank = (data.bank as Record<string, string> | undefined) || {};
    return {
      live: true,
      reference,
      asset,
      country: rail.code,
      currency: rail.currency,
      sourceAmount: params.amount,
      estimatedUsdc: Number((data.destination as { amount?: number } | undefined)?.amount || 0),
      bankName: bank.bank_name || String(data.bank_name || 'Switch Virtual Account'),
      accountNumber: bank.account_number || String(data.account_number || ''),
      accountName: bank.account_name || String(data.account_name || 'StelPay Settlement'),
      paymentUrl: String(data.payment_url || data.checkout_url || '') || null,
      destinationStellar: params.stellarAddress,
      expiresAt: String(data.expiry || new Date(Date.now() + 30 * 60_000).toISOString()),
    };
  }

  const quote = await getStellarFiatQuote({
    direction: 'onramp',
    amount: params.amount,
    country: rail.code,
  });
  return {
    live: false,
    reference,
    asset,
    country: rail.code,
    currency: rail.currency,
    sourceAmount: params.amount,
    estimatedUsdc: quote.destinationAmount,
    bankName: rail.channel === 'BANK' ? 'Sandbox Preview (Set SWITCH_API_KEY for live bank)' : `${rail.channelLabel} Sandbox Preview`,
    accountNumber: 'PREVIEW-DO-NOT-SEND',
    accountName: `StelPay Sandbox / ${params.holderName || 'Demo User'}`,
    paymentUrl: null,
    destinationStellar: params.stellarAddress,
    expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  };
}

export async function listNigerianBanks(): Promise<Array<{ code: string; name: string }>> {
  if (isSwitchConfigured()) {
    try {
      const data = await callSwitch<Array<{ code?: string; name?: string }>>(
        'GET',
        '/resources/banks?country=NG'
      );
      if (Array.isArray(data) && data.length > 0) {
        return data
          .filter((b) => b.code && b.name)
          .map((b) => ({ code: String(b.code), name: String(b.name) }));
      }
    } catch {
      // Fall back to curated Nigerian banks directory
    }
  }
  return NIGERIAN_BANKS_FALLBACK;
}

export async function resolveNigerianBankAccount(
  accountNumber: string,
  bankCode: string
): Promise<{ accountName: string; live: boolean }> {
  if (!/^\d{10}$/.test(accountNumber.trim())) {
    throw new Error('Enter a valid 10-digit Nigerian bank account number.');
  }
  if (isSwitchConfigured()) {
    const data = await callSwitch<{ account_name?: string }>('POST', '/resources/account-lookup', {
      country: 'NG',
      type: 'BANK',
      account: {
        account_number: accountNumber.trim(),
        bank_code: bankCode.trim(),
      },
    });
    if (!data?.account_name) {
      throw new Error('Could not verify that Nigerian bank account number.');
    }
    return { accountName: String(data.account_name).trim(), live: true };
  }
  const bank = NIGERIAN_BANKS_FALLBACK.find((b) => b.code === bankCode);
  return {
    accountName: `PREVIEW HOLDER (${bank?.name || 'NG Bank'} · ${accountNumber.slice(-4)})`,
    live: false,
  };
}

export function verifySwitchWebhookSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = process.env.SWITCH_WEBHOOK_SECRET?.trim();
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
