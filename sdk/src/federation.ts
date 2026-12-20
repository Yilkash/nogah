export const DEFAULT_FEDERATION_DOMAIN = 'stelpay.xyz';

const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]$|^[a-z0-9]{2}$/;

/**
 * Normalizes a human handle ("@Mama_Put", "mama_put*stelpay.xyz", or "mama_put")
 * into its canonical lowercase Soroban symbol handle ("mama_put").
 */
export function normalizeHandle(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase().replace(/^@/, '');
  const base = trimmed.includes('*') ? trimmed.split('*')[0] : trimmed;
  if (!HANDLE_RE.test(base)) return null;
  return base;
}

/**
 * Formats a handle as a native SEP-2 Stellar Federation address ("mama_put*stelpay.xyz").
 */
export function formatFederationAddress(
  handle: string,
  domain: string = DEFAULT_FEDERATION_DOMAIN
): string {
  const norm = normalizeHandle(handle);
  if (!norm) {
    throw new Error(`Invalid StelPay handle: ${handle}`);
  }
  return `${norm}*${domain.toLowerCase()}`;
}

export interface FederationResolution {
  stellar_address: string;
  account_id: string;
  memo_type?: 'text' | 'id' | 'hash';
  memo?: string;
}

/**
 * Queries a SEP-2 Federation endpoint to resolve "name*domain" to a Stellar G... account.
 */
export async function resolveFederationHandle(
  federationAddress: string,
  endpointUrl: string = 'https://stelpay.xyz/api/federation'
): Promise<FederationResolution> {
  const q = federationAddress.includes('*')
    ? federationAddress.trim().toLowerCase()
    : formatFederationAddress(federationAddress);
  const url = `${endpointUrl.replace(/\/+$/, '')}?q=${encodeURIComponent(q)}&type=name`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`Federation lookup failed (${res.status}) for ${q}`);
  }
  return (await res.json()) as FederationResolution;
}
