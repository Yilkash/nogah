import { NextResponse } from 'next/server';
import { STELLAR_NETWORKS, explorerContractUrl } from '@/lib/stellar';
import {
  TESTNET_CONTRACTS_SUMMARY,
  VERIFIED_MAINNET_PROOFS,
  VERIFIED_TESTNET_PROOFS,
} from '@/lib/testnet-proofs';
import { isSwitchConfigured } from '@/lib/switch-rails';

async function fetchRpcLedger(
  rpcUrl: string,
  horizonUrl: string
): Promise<{
  reachable: boolean;
  latestLedger: number | null;
  protocolVersion: number | null;
}> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getLatestLedger' }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        result?: { sequence?: number; protocolVersion?: number };
      };
      if (json.result?.sequence) {
        return {
          reachable: true,
          latestLedger: json.result.sequence,
          protocolVersion: json.result.protocolVersion ?? null,
        };
      }
    }
  } catch {
    // Fall back to Horizon latest ledger read
  }

  try {
    const hRes = await fetch(`${horizonUrl}/ledgers?order=desc&limit=1`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    if (hRes.ok) {
      const hJson = (await hRes.json()) as {
        _embedded?: { records?: Array<{ sequence?: number; protocol_version?: number }> };
      };
      const latest = hJson._embedded?.records?.[0];
      if (latest?.sequence) {
        return {
          reachable: true,
          latestLedger: latest.sequence,
          protocolVersion: latest.protocol_version ?? null,
        };
      }
    }
  } catch {
    // Both endpoints unreachable
  }

  return { reachable: false, latestLedger: null, protocolVersion: null };
}

export async function GET() {
  const [mainnetRpc, testnetRpc] = await Promise.all([
    fetchRpcLedger(STELLAR_NETWORKS.mainnet.sorobanRpcUrl, STELLAR_NETWORKS.mainnet.horizonUrl),
    fetchRpcLedger(STELLAR_NETWORKS.testnet.sorobanRpcUrl, STELLAR_NETWORKS.testnet.horizonUrl),
  ]);

  const mainnetRegistry = STELLAR_NETWORKS.mainnet.registryContractId;
  const mainnetVault = STELLAR_NETWORKS.mainnet.vaultContractId;

  return NextResponse.json({
    ok: true,
    checkedAt: new Date().toISOString(),
    mainnet: {
      networkPassphrase: STELLAR_NETWORKS.mainnet.networkPassphrase,
      horizonUrl: STELLAR_NETWORKS.mainnet.horizonUrl,
      sorobanRpcUrl: STELLAR_NETWORKS.mainnet.sorobanRpcUrl,
      rpc: mainnetRpc,
      usdcIssuer: STELLAR_NETWORKS.mainnet.usdcIssuer,
      usdcSacId: STELLAR_NETWORKS.mainnet.usdcSacId,
      switchFiatRailsLive: isSwitchConfigured(),
      feeBumpSponsorLive: Boolean(process.env.STELLAR_SPONSOR_SECRET?.trim()),
      contractsDeployed: Boolean(mainnetRegistry),
      contracts: {
        payeeRegistry: mainnetRegistry
          ? { id: mainnetRegistry, explorerUrl: explorerContractUrl(mainnetRegistry, 'mainnet') }
          : null,
        spendPolicyVault: mainnetVault
          ? { id: mainnetVault, explorerUrl: explorerContractUrl(mainnetVault, 'mainnet') }
          : null,
      },
      proofTransactions: VERIFIED_MAINNET_PROOFS,
    },
    testnet: {
      networkPassphrase: STELLAR_NETWORKS.testnet.networkPassphrase,
      horizonUrl: STELLAR_NETWORKS.testnet.horizonUrl,
      sorobanRpcUrl: STELLAR_NETWORKS.testnet.sorobanRpcUrl,
      rpc: testnetRpc,
      contractsDeployed: true,
      contracts: TESTNET_CONTRACTS_SUMMARY,
      proofTransactions: VERIFIED_TESTNET_PROOFS,
    },
  });
}
