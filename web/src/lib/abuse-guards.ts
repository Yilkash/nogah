/**
 * Shared abuse guards for Nogah authentication, sponsored Stellar wallet
 * activation, and multi-chain deposit refund validation.
 *
 * Blocks disposable temp-mail domains (plus any comma-separated domains in
 * `BLOCKED_EMAIL_DOMAINS` on the server) and burn/placeholder EVM addresses.
 */

export const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'fextemp.com',
  'smartnator.com',
  'mailinator.com',
  'guerrillamail.com',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamail.biz',
  'guerrillamail.de',
  'sharklasers.com',
  'grr.la',
  '10minutemail.com',
  '10minutemail.net',
  'tempmail.com',
  'temp-mail.org',
  'temp-mail.io',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'trashmail.com',
  'trashmail.me',
  'dispostable.com',
  'getnada.com',
  'nada.email',
  'maildrop.cc',
  'mohmal.com',
  'emailondeck.com',
  'throwawaymail.com',
  'mintemail.com',
  'fakeinbox.com',
  'mailnesia.com',
  'mailcatch.com',
  'tempr.email',
  'tempinbox.com',
  'burnermail.io',
  'mailtemp.net',
  'minutemail.com',
  'tempail.com',
  'tmpmail.org',
  'tmpmail.net',
  'moakt.com',
  'inboxbear.com',
  'dropmail.me',
]);

const BURN_EVM_ADDRESSES = new Set([
  '0x0000000000000000000000000000000000000000',
  '0x000000000000000000000000000000000000dead',
]);

function extraBlockedDomains(): string[] {
  if (typeof process === 'undefined') return [];
  const raw = process.env.BLOCKED_EMAIL_DOMAINS?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@+/, ''))
    .filter(Boolean);
}

export function isDisposableEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  const at = clean.lastIndexOf('@');
  if (at < 1) return false;
  const domain = clean.slice(at + 1);
  if (!domain) return false;

  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
  for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${blocked}`)) return true;
  }
  for (const extra of extraBlockedDomains()) {
    if (domain === extra || domain.endsWith(`.${extra}`)) return true;
  }
  return false;
}

/** Rejects zero/dead addresses and single-repeated-hex-digit placeholder EVM addresses (e.g. 0x1111...1111). */
export function isPlaceholderEvmAddress(address: string): boolean {
  const lower = address.trim().toLowerCase();
  if (BURN_EVM_ADDRESSES.has(lower)) return true;
  return /^0x([0-9a-f])\1{39}$/.test(lower);
}

export const DISPOSABLE_EMAIL_ERROR =
  'Temporary or disposable email addresses are not supported on Nogah. Please sign in with a permanent email or Google account.';
