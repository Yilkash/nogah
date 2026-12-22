import { NextRequest, NextResponse } from 'next/server';
import { mutateDb, readDb, type StoredX402Payment } from '@/lib/store';
import {
  getOneClickStatus,
  ONECLICK_ASSETS,
  quoteCrossChainToBaseUsdc,
  submitOneClickDeposit,
} from '@/lib/oneclick-stellar';
import {
  getLiveXlmUsdPrice,
  getSwitchConfig,
  getSwitchPaymentStatus,
  initiateExactBaseUsdcOfframp,
} from '@/lib/switch-rails';
import {
  buildDestination,
  buildFailedReceipt,
  buildFirstChallenge,
  buildPendingReceipt,
  buildQuotedChallenge,
  buildSuccessReceipt,
  checkQuoteRateLimit,
  clampSlippageBps,
  consumptionKey,
  decodePaymentSignature,
  encodeX402Header,
  findOriginSpec,
  getX402TokenSecret,
  isValidAddressForNetwork,
  verifyOperationToken,
  X402_MAX_TIMEOUT_SECONDS,
} from '@/lib/x402-near-intents';

function resolveResourceUrl(req: NextRequest, id: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    const host = req.headers.get('host') || '';
    if (!/localhost|127\.0\.0\.1/i.test(host)) {
      return `${configured.replace(/\/+$/, '')}/api/x402/pay/${id}`;
    }
  }
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'http';
  const host = req.headers.get('host') || '127.0.0.1:3001';
  return `${proto}://${host}/api/x402/pay/${id}`;
}

function sameResourcePath(a: string, b: string): boolean {
  try {
    return new URL(a).pathname === new URL(b).pathname;
  } catch {
    return a === b;
  }
}

function clientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'local'
  );
}

function summarizePayment(p: StoredX402Payment) {
  return {
    id: p.id,
    status: p.status,
    amountNgn: p.amountNgn,
    bankCode: p.bankCode,
    bankName: p.bankName,
    accountNumber: `****${p.accountNumber.slice(-4)}`,
    accountName: p.accountName,
    rateNgnPerUsd: p.rateNgnPerUsd,
    destinationBaseUsdc: Number((Number(p.destinationBaseUsdcMinor) / 1_000_000).toFixed(2)),
    switchReference: p.switchReference ?? null,
    originNetwork: p.originNetwork ?? null,
    originTxHash: p.originTxHash ?? null,
    destinationTxHash: p.destinationTxHash ?? null,
    settledAt: p.settledAt ?? null,
  };
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = readDb();
    const existing = db.x402Payments.find((p) => p.id === id);
    if (!existing) {
      return NextResponse.json({ ok: false, error: 'x402 payment intent not found.' }, { status: 404 });
    }

    const resourceUrl = resolveResourceUrl(req, id);
    const sigHeader = req.headers.get('payment-signature')?.trim();

    // No PAYMENT-SIGNATURE header -> serve/re-serve unquoted 1st 402 challenge
    if (!sigHeader) {
      const xlmUsd = await getLiveXlmUsdPrice();
      const challenge = buildFirstChallenge(existing, resourceUrl, xlmUsd);
      return NextResponse.json(
        { ...challenge, payment: summarizePayment(existing) },
        {
          status: 402,
          headers: {
            'PAYMENT-REQUIRED': encodeX402Header(challenge),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    const decoded = decodePaymentSignature(sigHeader);
    if (!decoded) {
      return NextResponse.json(
        {
          success: false,
          errorReason: 'invalid_exact_near_intents_quote_request',
          message: 'PAYMENT-SIGNATURE is not a valid x402 v2 near-intents payload.',
        },
        { status: 400 }
      );
    }

    // PR #3370 Resource Server rule: reject payloads whose resource.url doesn't match this resource
    if (!sameResourcePath(decoded.data.resource.url, resourceUrl)) {
      return NextResponse.json(
        {
          success: false,
          errorReason: 'invalid_exact_near_intents_quote_request',
          message: 'Payload resource.url does not match this x402 payment resource.',
        },
        { status: 400 }
      );
    }

    const origin = findOriginSpec(decoded.data.accepted.network, decoded.data.accepted.asset);
    if (!origin) {
      return NextResponse.json(
        {
          success: false,
          errorReason: 'invalid_exact_near_intents_quote_request',
          message: `Unsupported origin network/asset (${decoded.data.accepted.network}).`,
        },
        { status: 400 }
      );
    }

    const tokenSecret = getX402TokenSecret();

    // =========================================================================
    // PHASE A: `type: "quote"` -> allocate live Switch + 1Click deposit address
    // =========================================================================
    if (decoded.kind === 'quote') {
      const { refundTo, slippageTolerance } = decoded.data.payload;
      if (!isValidAddressForNetwork(origin.network, refundTo)) {
        return NextResponse.json(
          {
            success: false,
            errorReason: 'invalid_exact_near_intents_quote_request',
            message: `refundTo is not a valid address on ${origin.network}.`,
          },
          { status: 400 }
        );
      }

      const rate = checkQuoteRateLimit(clientIp(req));
      if (!rate.allowed) {
        return NextResponse.json(
          {
            success: false,
            errorReason: 'invalid_exact_near_intents_quote_unavailable',
            message: `Quote rate limit reached. Retry in ${rate.retryAfterSeconds}s.`,
          },
          { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
        );
      }

      // Allocate Switch Base USDC off-ramp address once per payment intent (server-owned destination terms).
      // For the explicit `0000000000` Judge Sandbox Demo account, route real 1Click quotes to Nogah's
      // Base treasury address so international judges get real live 1Click depositAddress + depositMemo
      // without triggering an unintended bank payout.
      let paymentRecord = existing;
      if (!paymentRecord.switchDepositAddress || !paymentRecord.switchReference) {
        const targetBaseUsdc = Number(paymentRecord.destinationBaseUsdcMinor) / 1_000_000;
        const isDemoAccount = paymentRecord.accountNumber === '0000000000';
        const sw = isDemoAccount
          ? {
              switchReference: `sandbox-${id.slice(0, 8)}`,
              switchDepositAddress: getSwitchConfig().baseRefundAddress,
              requiredBaseUsdc: Math.max(1, Math.ceil(targetBaseUsdc * 100) / 100),
              requiredBaseUsdcMinor: String(
                Math.round(Math.max(1, Math.ceil(targetBaseUsdc * 100) / 100) * 1_000_000)
              ),
              destinationNgn: paymentRecord.amountNgn,
              rate: paymentRecord.rateNgnPerUsd,
            }
          : await initiateExactBaseUsdcOfframp({
              targetBaseUsdc,
              bankCode: paymentRecord.bankCode,
              accountNumber: paymentRecord.accountNumber,
              accountName: paymentRecord.accountName,
            });
        paymentRecord = await mutateDb((draft) => {
          const target = draft.x402Payments.find((p) => p.id === id);
          if (!target) throw new Error('Payment intent vanished.');
          target.switchReference = sw.switchReference;
          target.switchDepositAddress = sw.switchDepositAddress;
          target.destinationBaseUsdcMinor = sw.requiredBaseUsdcMinor;
          if (sw.destinationNgn > 0) target.amountNgn = Math.round(sw.destinationNgn);
          if (sw.rate > 0) target.rateNgnPerUsd = sw.rate;
          target.status = 'quoted';
          return { ...target };
        });
      }

      const clampedSlippage = clampSlippageBps(slippageTolerance, origin.defaultSlippageBps);

      // Mint a fresh single-use 1Click EXACT_OUTPUT quote into Switch's Base USDC deposit address
      let intent;
      try {
        intent = await quoteCrossChainToBaseUsdc({
          originAssetId: origin.oneClickAssetId,
          depositMode: origin.depositMode,
          destinationAmountMinor: paymentRecord.destinationBaseUsdcMinor,
          refundTo,
          recipientBaseAddress: paymentRecord.switchDepositAddress!,
          slippageToleranceBps: clampedSlippage,
          maxTimeoutSeconds: X402_MAX_TIMEOUT_SECONDS,
          dry: false,
        });
      } catch (err) {
        return NextResponse.json(
          {
            success: false,
            errorReason: 'invalid_exact_near_intents_quote_unavailable',
            network: origin.network,
            transaction: '',
            message: err instanceof Error ? err.message : '1Click returned no quote for this origin.',
          },
          { status: 402 }
        );
      }

      // PR #3370 Timing rule: refundDeadline MUST be the deadline sent in the quote request
      const refundDeadlineIso =
        intent.requestedDeadline || new Date(Date.now() + X402_MAX_TIMEOUT_SECONDS * 1000).toISOString();

      const { challenge } = buildQuotedChallenge({
        secret: tokenSecret,
        origin,
        payment: paymentRecord,
        resourceUrl,
        depositAddress: intent.depositAddress!,
        amountIn: intent.amountIn,
        refundDeadlineIso,
        depositMemo: intent.depositMemo,
      });

      // PR #3370 rule: A quote response is a 2nd 402 (NOT a receipt -> NO PAYMENT-RESPONSE header!)
      return NextResponse.json(
        {
          ...challenge,
          settlementHint: {
            errorReason: 'requirements_unresolved',
            depositAddress: intent.depositAddress,
            ...(intent.depositMemo ? { depositMemo: intent.depositMemo } : {}),
            amountInFormatted: intent.amountInFormatted,
            symbol: origin.symbol,
            timeEstimateSeconds: intent.timeEstimate,
            refundDeadline: refundDeadlineIso,
          },
          payment: summarizePayment(paymentRecord),
        },
        {
          status: 402,
          headers: {
            'PAYMENT-REQUIRED': encodeX402Header(challenge),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    // =========================================================================
    // PHASE B: Transfer payload (`{ transactionId }`) -> verify & settle
    // =========================================================================
    const { accepted } = decoded.data;
    const { transactionId } = decoded.data.payload;

    if (!existing.switchDepositAddress) {
      return NextResponse.json(
        {
          success: false,
          errorReason: 'invalid_exact_transaction_proof_credential',
          network: accepted.network,
          transaction: '',
        },
        { status: 402 }
      );
    }

    const token = accepted.extra.operationToken?.trim() || '';
    const serverDestination = buildDestination(existing);
    const tokenCheck = verifyOperationToken({
      secret: tokenSecret,
      token,
      accepted,
      resourceUrl,
      destination: serverDestination,
    });

    if (!tokenCheck.ok) {
      return NextResponse.json(
        {
          success: false,
          errorReason: tokenCheck.errorReason,
          network: accepted.network,
          transaction: '',
        },
        { status: 402 }
      );
    }

    // Best-effort accelerate 1Click detection via POST /v0/deposit/submit
    try {
      await submitOneClickDeposit({
        txHash: transactionId,
        depositAddress: accepted.payTo,
        memo: accepted.extra.depositMemo,
      });
    } catch {
      // Optional accelerator per PR #3370 step 10; proceed to live status check
    }

    const oneClick = await getOneClickStatus({
      depositAddress: accepted.payTo,
      depositMemo: accepted.extra.depositMemo,
    });

    // PR #3370 Delivery verification: confirm 1Click quoteRequest matches server destination terms
    if (oneClick.quoteRequest) {
      const qr = oneClick.quoteRequest;
      const recipientMismatch =
        qr.recipient &&
        qr.recipient.toLowerCase() !== serverDestination.recipient.toLowerCase();
      const assetMismatch =
        qr.destinationAsset && qr.destinationAsset !== ONECLICK_ASSETS.BASE_USDC;
      const amountMismatch = qr.amount && qr.amount !== serverDestination.amount;
      if (recipientMismatch || assetMismatch || amountMismatch) {
        return NextResponse.json(
          {
            success: false,
            errorReason: 'invalid_exact_near_intents_quote_mismatch',
            network: accepted.network,
            transaction: '',
          },
          { status: 402 }
        );
      }
    }

    const statusUpper = oneClick.status.toUpperCase();

    // Terminal failure states (PR #3370 line 374)
    if (statusUpper === 'REFUNDED' || statusUpper === 'FAILED' || statusUpper === 'KYT_BLOCKED') {
      const failedReceipt = buildFailedReceipt({
        network: accepted.network,
        status: statusUpper,
        refundTo: oneClick.quoteRequest?.refundTo,
      });
      await mutateDb((draft) => {
        const target = draft.x402Payments.find((p) => p.id === id);
        if (target) target.status = 'failed';
      });
      return NextResponse.json(
        { settlement: failedReceipt, payment: summarizePayment({ ...existing, status: 'failed' }) },
        {
          status: 402,
          headers: {
            'PAYMENT-RESPONSE': encodeX402Header(failedReceipt),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    // Not-yet-final states -> settlement_pending (leave no consumption state, allow retry!)
    if (statusUpper !== 'SUCCESS') {
      const pendingReceipt = buildPendingReceipt({
        network: accepted.network,
        transactionId,
        status: statusUpper,
      });
      return NextResponse.json(
        { settlement: pendingReceipt, payment: summarizePayment(existing) },
        {
          status: 402,
          headers: {
            'PAYMENT-RESPONSE': encodeX402Header(pendingReceipt),
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    // SUCCESS -> atomic claim on consumption key `<network>:<payTo>[:<depositMemo>]`
    const key = consumptionKey(accepted);
    const destinationTxHash = oneClick.destinationChainTxHashes[0];
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec > tokenCheck.expiryUnixSeconds) {
      return NextResponse.json(
        {
          success: false,
          errorReason: 'invalid_exact_transaction_proof_credential',
          network: accepted.network,
          transaction: '',
        },
        { status: 402 }
      );
    }

    const claim = await mutateDb((draft) => {
      if (draft.x402ConsumedKeys.includes(key)) {
        return { duplicate: true as const, payment: existing };
      }
      draft.x402ConsumedKeys.push(key);
      const target = draft.x402Payments.find((p) => p.id === id);
      if (target) {
        target.status = 'settled';
        target.originNetwork = accepted.network;
        target.originTxHash = transactionId;
        target.destinationTxHash = destinationTxHash;
        target.settledAt = new Date().toISOString();
        return { duplicate: false as const, payment: { ...target } };
      }
      return { duplicate: false as const, payment: existing };
    });

    if (claim.duplicate) {
      return NextResponse.json(
        {
          success: false,
          errorReason: 'duplicate_settlement',
          network: accepted.network,
          transaction: transactionId,
        },
        { status: 402 }
      );
    }

    let switchStatus: string | null = null;
    if (claim.payment.switchReference) {
      try {
        const sw = await getSwitchPaymentStatus(claim.payment.switchReference);
        switchStatus = sw.status ?? null;
      } catch {
        // Non-blocking status check
      }
    }

    const receipt = buildSuccessReceipt({
      accepted,
      transactionId,
      payer: oneClick.quoteRequest?.refundTo,
      destinationTxHash,
      destinationAmount: serverDestination.amount,
    });

    return NextResponse.json(
      {
        ok: true,
        settlement: receipt,
        bankPayout: {
          switchReference: claim.payment.switchReference,
          switchStatus: switchStatus ?? 'PROCESSING',
          amountNgn: claim.payment.amountNgn,
          bankName: claim.payment.bankName,
          accountName: claim.payment.accountName,
        },
        payment: summarizePayment(claim.payment),
      },
      {
        status: 200,
        headers: {
          'PAYMENT-RESPONSE': encodeX402Header(receipt),
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to process x402 payment.',
      },
      { status: 500 }
    );
  }
}
