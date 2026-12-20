import { NextRequest, NextResponse } from 'next/server';
import {
  Keypair,
  Transaction,
  TransactionBuilder,
  Horizon,
} from '@stellar/stellar-sdk';
import { STELLAR_NETWORKS, type StellarNetworkKey, explorerTxUrl } from '@/lib/stellar';

const MAX_SPONSORED_FEE_STROOPS = 1_000_000; // 0.1 XLM safety cap per fee-bump

/**
 * Native Stellar Fee-Bump Gas Sponsorship endpoint.
 * Wraps a user's signed inner Transaction XDR with a FeeBumpTransaction paid by
 * STELLAR_SPONSOR_SECRET so everyday users transact with $0 XLM gas.
 */
export async function POST(req: NextRequest) {
  try {
    const sponsorSecret = process.env.STELLAR_SPONSOR_SECRET?.trim();
    if (!sponsorSecret) {
      return NextResponse.json(
        {
          ok: false,
          sponsored: false,
          error:
            'Fee-bump sponsorship is not enabled on this server yet (set STELLAR_SPONSOR_SECRET). Submitting with your own wallet fee (~0.00001 XLM) works directly.',
        },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      xdr?: string;
      network?: StellarNetworkKey;
    };
    const network: StellarNetworkKey = body.network === 'testnet' ? 'testnet' : 'mainnet';
    const xdr = (body.xdr || '').trim();
    if (!xdr) {
      return NextResponse.json({ ok: false, error: 'Missing signed inner transaction XDR.' }, { status: 400 });
    }

    const net = STELLAR_NETWORKS[network];
    const parsed = TransactionBuilder.fromXDR(xdr, net.networkPassphrase);
    if (!(parsed instanceof Transaction)) {
      return NextResponse.json(
        { ok: false, error: 'Only inner Stellar Transactions can be fee-bumped.' },
        { status: 400 }
      );
    }
    if (parsed.operations.length === 0 || parsed.operations.length > 5) {
      return NextResponse.json(
        { ok: false, error: 'Sponsored transactions must contain 1–5 operations.' },
        { status: 400 }
      );
    }

    const sponsorKeypair = Keypair.fromSecret(sponsorSecret);
    const feeBump = TransactionBuilder.buildFeeBumpTransaction(
      sponsorKeypair.publicKey(),
      String(MAX_SPONSORED_FEE_STROOPS),
      parsed,
      net.networkPassphrase
    );
    feeBump.sign(sponsorKeypair);

    const server = new Horizon.Server(net.horizonUrl);
    const submitted = await server.submitTransaction(feeBump);

    return NextResponse.json({
      ok: true,
      sponsored: true,
      network,
      sponsor: sponsorKeypair.publicKey(),
      txHash: submitted.hash,
      ledger: submitted.ledger,
      explorerUrl: explorerTxUrl(submitted.hash, network),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Fee-bump submission failed.',
      },
      { status: 400 }
    );
  }
}
