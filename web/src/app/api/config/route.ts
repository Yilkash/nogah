import { NextResponse } from 'next/server';
import { isSponsorConfigured } from '@/lib/stellar-sponsor';

export const dynamic = 'force-dynamic';

/**
 * Exposes non-secret public client configuration at runtime so hosts like Railway
 * can supply NEXT_PUBLIC_PRIVY_APP_ID and STELLAR_SPONSOR_SECRET as runtime env vars.
 */
export async function GET() {
  const privyAppId = (
    process.env.NEXT_PUBLIC_PRIVY_APP_ID ||
    process.env.PRIVY_APP_ID ||
    ''
  ).trim();

  return NextResponse.json(
    {
      privyAppId: privyAppId || null,
      defaultNetwork:
        process.env.NEXT_PUBLIC_STELLAR_DEFAULT_NETWORK === 'testnet'
          ? 'testnet'
          : 'mainnet',
      sponsorEnabled: {
        mainnet: isSponsorConfigured('mainnet'),
        testnet: isSponsorConfigured('testnet'),
      },
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
