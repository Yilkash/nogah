import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Exposes non-secret public client configuration at runtime so hosts like Railway
 * can supply NEXT_PUBLIC_PRIVY_APP_ID as a runtime env var even if not passed at Docker build time.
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
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
