import { NextResponse } from 'next/server';
import { isSwitchConfigured, listNigerianBanks } from '@/lib/switch-rails';

export async function GET() {
  const banks = await listNigerianBanks();
  return NextResponse.json({
    ok: true,
    live: isSwitchConfigured(),
    count: banks.length,
    banks,
  });
}
