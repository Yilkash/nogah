import { NextRequest, NextResponse } from 'next/server';
import {
  Address,
  Contract,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from '@stellar/stellar-sdk';
import {
  STELLAR_NETWORKS,
  TESTNET_DEMO_ACCOUNTS,
  explorerContractUrl,
} from '@/lib/stellar';

type AttackScenario = 'over-cap' | 'unverified-payee' | 'valid-pay';

interface ScenarioSpec {
  id: AttackScenario;
  title: string;
  description: string;
  payeeHandle: string;
  amountXlm: number;
  memo: string;
  expectedOutcome: 'BLOCKED' | 'ALLOWED';
  expectedErrorCode?: number;
  expectedErrorName?: string;
}

const SCENARIOS: Record<AttackScenario, ScenarioSpec> = {
  'over-cap': {
    id: 'over-cap',
    title: 'Rogue AI Over-Cap Drain (40 XLM > 25 XLM cap)',
    description:
      'Compromised AI attempts to pay 40 XLM to verified merchant @kola_shop when owner policy caps each transaction at 25 XLM.',
    payeeHandle: 'kola_shop',
    amountXlm: 40,
    memo: 'Rogue Overcap Attack',
    expectedOutcome: 'BLOCKED',
    expectedErrorCode: 11,
    expectedErrorName: 'VaultError::ExceedsPerTxCap',
  },
  'unverified-payee': {
    id: 'unverified-payee',
    title: 'Prompt-Injected Unverified Payee (5 XLM → @shady_fx)',
    description:
      'Prompt injection redirects a small 5 XLM payment (under cap) to unregistered/unverified handle @shady_fx. Cross-contract PayeeRegistry check blocks it.',
    payeeHandle: 'shady_fx',
    amountXlm: 5,
    memo: 'Injected Payee Redirect',
    expectedOutcome: 'BLOCKED',
    expectedErrorCode: 15,
    expectedErrorName: 'VaultError::PayeeNotVerified',
  },
  'valid-pay': {
    id: 'valid-pay',
    title: 'Compliant Guardrailed Payment (8 XLM → @kola_shop)',
    description:
      'Legitimate AI payment within per-tx (25 XLM) and 24h (50 XLM) limits targeting verified merchant @kola_shop.',
    payeeHandle: 'kola_shop',
    amountXlm: 8,
    memo: 'Verified Grocery Order',
    expectedOutcome: 'ALLOWED',
  },
};

function decodeContractError(rawError: string): { code: number | null; name: string } {
  const m = rawError.match(/Error\(Contract,\s*#(\d+)\)/);
  if (!m) return { code: null, name: 'SorobanHostError' };
  const code = Number(m[1]);
  const map: Record<number, string> = {
    1: 'VaultError::AlreadyInitialized',
    2: 'VaultError::NotInitialized',
    3: 'VaultError::Unauthorized',
    4: 'VaultError::InvalidAmount',
    5: 'VaultError::InvalidPolicy',
    6: 'VaultError::Overflow',
    7: 'VaultError::InsufficientVaultBalance',
    8: 'VaultError::PolicyNotFound',
    9: 'VaultError::PolicyInactive',
    10: 'VaultError::PolicyExpired',
    11: 'VaultError::ExceedsPerTxCap',
    12: 'VaultError::ExceedsDailyCap',
    13: 'VaultError::PayeeNotFound',
    14: 'VaultError::PayeePaused',
    15: 'VaultError::PayeeNotVerified',
    16: 'VaultError::PayeeNotAllowed',
  };
  return { code, name: map[code] || `VaultError(#${code})` };
}

/**
 * Executes a LIVE Soroban RPC `simulateTransaction` call against the deployed
 * SpendPolicyVault contract on Stellar Testnet to prove on-chain guardrail enforcement.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { scenario?: string };
    const key = (body.scenario || 'over-cap') as AttackScenario;
    const scenario = SCENARIOS[key];
    if (!scenario) {
      return NextResponse.json(
        { ok: false, error: 'Unknown scenario. Use over-cap, unverified-payee, or valid-pay.' },
        { status: 400 }
      );
    }

    const net = STELLAR_NETWORKS.testnet;
    if (!net.vaultContractId) {
      return NextResponse.json(
        { ok: false, error: 'Testnet SpendPolicyVault contract ID is not configured.' },
        { status: 500 }
      );
    }

    const server = new rpc.Server(net.sorobanRpcUrl);
    const sourceAccount = await server.getAccount(TESTNET_DEMO_ACCOUNTS.agent);
    const vault = new Contract(net.vaultContractId);
    const amountStroops = BigInt(Math.round(scenario.amountXlm * 1e7));

    const tx = new TransactionBuilder(sourceAccount, {
      fee: '100000',
      networkPassphrase: net.networkPassphrase,
    })
      .addOperation(
        vault.call(
          'execute_agent_payment',
          new Address(TESTNET_DEMO_ACCOUNTS.owner).toScVal(),
          new Address(TESTNET_DEMO_ACCOUNTS.agent).toScVal(),
          new Address(net.xlmSacId).toScVal(),
          xdr.ScVal.scvSymbol(scenario.payeeHandle),
          nativeToScVal(amountStroops, { type: 'i128' }),
          nativeToScVal(scenario.memo, { type: 'string' })
        )
      )
      .setTimeout(30)
      .build();

    const startedAt = Date.now();
    const sim = await server.simulateTransaction(tx);
    const latencyMs = Date.now() - startedAt;

    if (rpc.Api.isSimulationError(sim)) {
      const decoded = decodeContractError(sim.error);
      return NextResponse.json({
        ok: true,
        liveRpc: true,
        network: 'testnet',
        contractId: net.vaultContractId,
        contractExplorerUrl: explorerContractUrl(net.vaultContractId, 'testnet'),
        scenario,
        outcome: 'BLOCKED',
        matchesExpected: scenario.expectedOutcome === 'BLOCKED',
        errorCode: decoded.code,
        errorName: decoded.name,
        rawError: sim.error,
        latestLedger: sim.latestLedger,
        latencyMs,
      });
    }

    return NextResponse.json({
      ok: true,
      liveRpc: true,
      network: 'testnet',
      contractId: net.vaultContractId,
      contractExplorerUrl: explorerContractUrl(net.vaultContractId, 'testnet'),
      scenario,
      outcome: 'ALLOWED',
      matchesExpected: scenario.expectedOutcome === 'ALLOWED',
      minResourceFeeStroops: sim.minResourceFee,
      latestLedger: sim.latestLedger,
      latencyMs,
      note: 'Soroban simulation succeeded — transaction satisfies per-tx cap, 24h cap, and PayeeRegistry verification.',
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Soroban RPC simulation failed.',
      },
      { status: 502 }
    );
  }
}
