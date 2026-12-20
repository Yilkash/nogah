import { NextRequest, NextResponse } from 'next/server';
import { resolveNigerianBankAccount } from '@/lib/switch-rails';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { accountNumber?: string; bankCode?: string };
    const result = await resolveNigerianBankAccount(
      body.accountNumber || '',
      body.bankCode || ''
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Account verification failed.' },
      { status: 400 }
    );
  }
}
