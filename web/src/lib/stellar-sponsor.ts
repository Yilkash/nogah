import { Keypair } from '@stellar/stellar-sdk';
import type { StellarNetworkKey } from './stellar';

/**
 * Resolves the non-custodial Stellar sponsor keypair for CAP-33 sponsored reserves
 * and CAP-15 fee-bump gas sponsorship. Never exposes the secret key to clients.
 */
export function getSponsorKeypair(network: StellarNetworkKey): Keypair | null {
  const raw = (
    network === 'testnet'
      ? process.env.STELLAR_TESTNET_SPONSOR_SECRET || process.env.STELLAR_SPONSOR_SECRET
      : process.env.STELLAR_MAINNET_SPONSOR_SECRET || process.env.STELLAR_SPONSOR_SECRET
  )?.trim();
  if (!raw) return null;
  try {
    return Keypair.fromSecret(raw);
  } catch {
    return null;
  }
}

export function isSponsorConfigured(network: StellarNetworkKey): boolean {
  return getSponsorKeypair(network) !== null;
}
