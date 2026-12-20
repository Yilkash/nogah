import { NextRequest, NextResponse } from 'next/server';
import { parseUntrustedPaymentPrompt } from '@/lib/ai-guard';
import { readDb } from '@/lib/store';
import { formatFederationAddress } from '@/lib/stellar';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      prompt?: string;
      policy?: {
        maxPerTx?: number;
        dailyCap?: number;
        spentToday?: number;
        requireVerified?: boolean;
      };
    };

    const prompt = (body.prompt || '').trim();
    if (!prompt) {
      return NextResponse.json({ ok: false, error: 'Prompt is required.' }, { status: 400 });
    }
    if (prompt.length > 600) {
      return NextResponse.json(
        { ok: false, error: 'Prompt must be 600 characters or fewer.' },
        { status: 400 }
      );
    }

    const intent = parseUntrustedPaymentPrompt(prompt);
    const db = readDb();

    const payee = intent.recipientHandle
      ? db.handles.find((h) => h.handle === intent.recipientHandle) || null
      : null;

    const secondaryPayees = intent.secondaryHandles.map((handle) => {
      const match = db.handles.find((h) => h.handle === handle);
      return match
        ? {
            handle: match.handle,
            federationAddress: formatFederationAddress(match.handle),
            displayName: match.displayName,
            accountId: match.accountId,
            verified: match.verified,
          }
        : {
            handle,
            federationAddress: formatFederationAddress(handle),
            displayName: 'Unregistered handle',
            accountId: null,
            verified: false,
          };
    });

    // Deterministic pre-flight guardrail check mirroring SpendPolicyVault rules
    const maxPerTx = Number(body.policy?.maxPerTx ?? 25);
    const dailyCap = Number(body.policy?.dailyCap ?? 50);
    const spentToday = Number(body.policy?.spentToday ?? 10);
    const requireVerified = body.policy?.requireVerified ?? true;

    const policyViolations: string[] = [];
    if (intent.blockedByScamCheck) {
      policyViolations.push(...intent.riskFlags);
    }
    if (
      (intent.action === 'pay' || intent.action === 'escrow') &&
      intent.amount !== null &&
      intent.currency !== 'NGN'
    ) {
      if (intent.amount > maxPerTx) {
        policyViolations.push(
          `Exceeds Soroban SpendPolicyVault per-transaction cap (${intent.amount} ${intent.currency} > ${maxPerTx} cap). Contract reverts with Error(Contract, #11).`
        );
      }
      if (spentToday + intent.amount > dailyCap) {
        policyViolations.push(
          `Exceeds rolling 24-hour cap (${spentToday + intent.amount} > ${dailyCap} daily cap). Contract reverts with Error(Contract, #12).`
        );
      }
    }
    if ((intent.action === 'pay' || intent.action === 'escrow') && intent.recipientHandle) {
      if (!payee) {
        policyViolations.push(
          `Handle @${intent.recipientHandle} is not registered in PayeeRegistry. Contract reverts with Error(Contract, #13).`
        );
      } else if (requireVerified && !payee.verified) {
        policyViolations.push(
          `@${payee.handle} (${payee.displayName}) is NOT verified in PayeeRegistry. Contract reverts with Error(Contract, #15).`
        );
      }
    }

    return NextResponse.json({
      ok: true,
      intent,
      payee: payee
        ? {
            handle: payee.handle,
            federationAddress: formatFederationAddress(payee.handle),
            displayName: payee.displayName,
            category: payee.category,
            accountId: payee.accountId,
            verified: payee.verified,
          }
        : null,
      secondaryPayees,
      guardrailVerdict: {
        allowed: policyViolations.length === 0,
        violations: policyViolations,
        enforcementLayer: 'Soroban SpendPolicyVault + PayeeRegistry',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to parse intent.' },
      { status: 500 }
    );
  }
}
