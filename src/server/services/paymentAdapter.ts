import crypto from 'node:crypto';
import type { BookingFinancialSummary, BookingRecord, CommissionRecord, FinancialLedgerRecord, PaymentRecord, RefundRecord } from '../../domain/entities.ts';

export interface SandboxCheckoutIntentInput {
  paymentId: string;
  bookingId: string;
  customerId: string;
  businessId: string;
  amountEgp: number;
  method: PaymentRecord['method'];
  mode: 'SANDBOX' | 'LIVE';
  idempotencyKey: string;
  notesAr?: string;
  nowIso: string;
}

export interface SandboxCheckoutIntentOutput {
  payment: PaymentRecord;
  checkoutUrl: string;
  sandboxInstructionsAr: string;
}

export interface IPaymentGatewayAdapter {
  readonly mode: 'SANDBOX';
  createSandboxIntent(input: SandboxCheckoutIntentInput): SandboxCheckoutIntentOutput;
  estimateGatewayFeeEgp(amountEgp: number, method: PaymentRecord['method']): number;
}

/**
 * Sandbox-only Egyptian Wedding Marketplace Payment Adapter.
 * Never collects or stores card numbers, CVV, or expiry dates.
 */
export class SandboxPaymentAdapter implements IPaymentGatewayAdapter {
  readonly mode = 'SANDBOX' as const;

  estimateGatewayFeeEgp(amountEgp: number, method: PaymentRecord['method']): number {
    if (method === 'CASH_BRANCH') return 0;
    // Sandbox fee simulation: ~1.5% rounded to nearest EGP, min 5 EGP
    return Math.max(5, Math.round(amountEgp * 0.015));
  }

  createSandboxIntent(input: SandboxCheckoutIntentInput): SandboxCheckoutIntentOutput {
    const providerRef = `sbx_ref_${crypto.randomUUID().slice(0, 12)}`;
    const gatewayFeeEgp = this.estimateGatewayFeeEgp(input.amountEgp, input.method);

    const payment: PaymentRecord = {
      id: input.paymentId,
      bookingId: input.bookingId,
      customerId: input.customerId,
      businessId: input.businessId,
      amountEgp: input.amountEgp,
      gatewayFeeEgp,
      currency: 'EGP',
      method: input.method,
      mode: 'SANDBOX',
      settlementChannel: 'PLATFORM_ELECTRONIC',
      providerRef,
      idempotencyKey: input.idempotencyKey,
      notesAr: input.notesAr,
      status: 'PENDING',
      createdAt: input.nowIso,
      updatedAt: input.nowIso,
    };

    return {
      payment,
      checkoutUrl: `/sandbox-checkout/return?paymentId=${encodeURIComponent(input.paymentId)}&ref=${encodeURIComponent(providerRef)}`,
      sandboxInstructionsAr:
        'جلسة دفع تجريبية (Sandbox). عودة العميل من صفحة الدفع لا تؤكد السداد؛ يتم التأكيد حصراً عبر Webhook موقع ومفحوص التطابق.',
    };
  }
}

const EPHEMERAL_FALLBACK_WEBHOOK_SECRET = crypto.randomBytes(32).toString('hex');

export function resolveWebhookSecret(configuredSecret?: string): string {
  if (configuredSecret && configuredSecret.trim().length >= 8) {
    return configuredSecret.trim();
  }
  const envSecret = process.env.SANDBOX_WEBHOOK_SECRET;
  if (envSecret && envSecret.trim().length >= 8 && envSecret !== 'MY_SANDBOX_WEBHOOK_SECRET') {
    return envSecret.trim();
  }
  return EPHEMERAL_FALLBACK_WEBHOOK_SECRET;
}

export function buildCanonicalWebhookSigningPayload(payload: {
  webhookEventId: string;
  paymentId: string;
  providerRef: string;
  eventStatus: string;
  amountEgp: number;
  currency: string;
  gatewayFeeEgp: number;
  timestamp: string;
}): string {
  return [
    payload.webhookEventId,
    payload.paymentId,
    payload.providerRef,
    payload.eventStatus,
    String(payload.amountEgp),
    payload.currency,
    String(payload.gatewayFeeEgp),
    payload.timestamp,
  ].join('|');
}

export function signWebhookPayload(
  payload: Parameters<typeof buildCanonicalWebhookSigningPayload>[0],
  secret: string
): string {
  const canonical = buildCanonicalWebhookSigningPayload(payload);
  return crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

export function verifyWebhookSignature(
  payload: Parameters<typeof buildCanonicalWebhookSigningPayload>[0],
  providedSignatureHex: string | undefined,
  secret: string
): boolean {
  if (!providedSignatureHex || !/^[a-f0-9]{64}$/i.test(providedSignatureHex.trim())) {
    return false;
  }
  const expected = signWebhookPayload(payload, secret);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(providedSignatureHex.trim().toLowerCase(), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Recomputes accurate booking financial summary from immutable ledger & sub-entities
 * separating platform-electronic collections from off-platform direct vendor payments.
 */
export function computeBookingFinancialSummary(params: {
  booking: BookingRecord;
  payments: PaymentRecord[];
  refunds: RefundRecord[];
  commission: CommissionRecord | null;
  ledgerEntries: FinancialLedgerRecord[];
  nowIso: string;
}): BookingFinancialSummary {
  const { booking, payments, refunds, ledgerEntries, nowIso } = params;

  const capturedOnlinePayments = payments.filter(
    (p) =>
      p.status === 'CAPTURED' &&
      (p.settlementChannel ?? 'PLATFORM_ELECTRONIC') === 'PLATFORM_ELECTRONIC'
  );
  const offPlatformPayments = payments.filter(
    (p) => p.status === 'CAPTURED' && p.settlementChannel === 'DIRECT_OFF_PLATFORM'
  );

  const collectedOnlineEgp = capturedOnlinePayments.reduce((s, p) => s + p.amountEgp, 0);
  const paidDirectOffPlatformEgp = offPlatformPayments.reduce((s, p) => s + p.amountEgp, 0);
  const gatewayFeeEgp = capturedOnlinePayments.reduce((s, p) => s + (p.gatewayFeeEgp ?? 0), 0);

  const processedRefunds = refunds.filter((r) => r.status === 'PROCESSED');
  const refundedEgp = processedRefunds.reduce((s, r) => s + r.amountEgp, 0);

  // Compute net commission from append-only ledger (COMMISSION_FEE minus COMMISSION_REVERSAL / REVERSAL_ENTRY on commission)
  const commissionAccrued = ledgerEntries
    .filter((l) => l.entryType === 'COMMISSION_FEE')
    .reduce((s, l) => s + l.amountEgp, 0);
  const commissionReversed = ledgerEntries
    .filter((l) => l.entryType === 'COMMISSION_REVERSAL')
    .reduce((s, l) => s + l.amountEgp, 0);
  const commissionEgp = Math.max(0, commissionAccrued - commissionReversed);

  const settledToVendorEgp = ledgerEntries
    .filter((l) => l.entryType === 'SETTLEMENT_PAYOUT')
    .reduce((s, l) => s + l.amountEgp, 0);

  // Net receivable from platform to vendor = Online Collected - Refunded - Commission - Gateway Fee - Already Settled
  const vendorNetReceivableEgp = Math.max(
    0,
    collectedOnlineEgp - refundedEgp - commissionEgp - gatewayFeeEgp - settledToVendorEgp
  );

  const agreedTotalEgp = booking.totalEgp;
  const netCustomerPaidTowardAgreement =
    collectedOnlineEgp + paidDirectOffPlatformEgp - refundedEgp;
  const remainingCustomerBalanceEgp = Math.max(
    0,
    agreedTotalEgp - netCustomerPaidTowardAgreement
  );

  return {
    agreedTotalEgp,
    collectedOnlineEgp,
    paidDirectOffPlatformEgp,
    refundedEgp,
    commissionEgp,
    gatewayFeeEgp,
    vendorNetReceivableEgp,
    settledToVendorEgp,
    remainingCustomerBalanceEgp,
    lastReconciledAt: nowIso,
  };
}
