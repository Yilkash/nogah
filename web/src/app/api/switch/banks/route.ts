import { NextResponse } from 'next/server';
import { listNigerianBanks } from '@/lib/switch-rails';

export async function GET() {
  const { banks, live } = await listNigerianBanks();
  return NextResponse.json({
    ok: true,
    live,
    count: banks.length,
    banks,
  });
}
