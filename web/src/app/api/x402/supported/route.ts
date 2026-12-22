import { NextResponse } from 'next/server';
import { buildSupportedResponse } from '@/lib/x402-near-intents';

export async function GET() {
  return NextResponse.json(buildSupportedResponse(), {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
