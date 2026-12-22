import { NextRequest, NextResponse } from 'next/server';
import { getMobileMoneyProviders } from '@/lib/switch-rails';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const country = (searchParams.get('country') || 'GH').toUpperCase();
  const result = await getMobileMoneyProviders(country);
  return NextResponse.json({ ok: true, country, ...result });
}
