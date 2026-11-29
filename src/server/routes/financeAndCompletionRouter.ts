import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { checkResourceAvailability } from '../../domain/availability.ts';
import {
  buildFrozenCancellationPolicy,
  diffDaysCairo,
  evaluateCancellationOutcome,
} from '../../domain/cancellationPolicy.ts';
import type {
  BookingRecord,
  FinancialLedgerRecord,
  PaymentRecord,
  RefundRecord,
  SettlementRecord,
} from '../../domain/entities.ts';
import { Permission, UserRole } from '../../domain/rbac.ts';
import { TERMINAL_BOOKING_STATUSES } from '../../domain/stateMachines.ts';
import {
  backupRestoreRequestSchema,
  cancelBookingWithPolicySchema,
  createRefundRequestSchema,
  createSandboxPaymentIntentSchema,
  createSettlementSchema,
  customerConfirmCompletionSchema,
  disburseSettlementSchema,
  openBookingDisputeSchema,
  paymentWebhookPayloadSchema,
  processRefundSchema,
  recordOffPlatformPaymentSchema,
  rescheduleBookingSchema,
  resolveDisputeSchema,
  reverseLedgerEntrySchema,
  simulateSandboxWebhookSchema,
  vendorSubmitCompletionSchema,
} from '../../domain/validation.ts';
import type { TokenVerifier } from '../firebaseAdmin.ts';
import { enforceFivePointRbac } from '../middleware/rbacFivePoint.ts';
import { sensitiveMutationRateLimiter } from '../middleware/rateLimit.ts';
import { validateBody, validateParamId } from '../middleware/validateInput.ts';
import { InMemoryDataRepository, type IDataRepository } from '../repositories/dataRepository.ts';
import {
  exportBackupSnapshot,
  restoreBackupSnapshot,
  verifyBackupSnapshotIntegrity,
  type BackupSnapshot,
} from '../services/backupRestore.ts';
import {
  buildCairoIsoRange,
  dispatchLifecycleNotification,
} from '../services/notificationAndGovernance.ts';
import {
  SandboxPaymentAdapter,
  computeBookingFinancialSummary,
  resolveWebhookSecret,
  signWebhookPayload,
  verifyWebhookSignature,
} from '../services/paymentAdapter.ts';

export interface FinanceAndCompletionRouterDeps {
  repo: IDataRepository;
  tokenVerifier: TokenVerifier;
  webhookSecret?: string;
}

export function createFinanceAndCompletionRouter({
  repo,
  tokenVerifier,
  webhookSecret,
}: FinanceAndCompletionRouterDeps): Router {
  const router = Router();
  const paymentAdapter = new SandboxPaymentAdapter();

  const resolveBookingScope = async (req: Request, r: IDataRepository) => {
    const b = await r.getBookingById(String(req.params.bookingId));
    if (!b) return { found: false, id: String(req.params.bookingId) };
    return {
      found: true,
      id: b.id,
      businessId: b.businessId,
      branchId: b.branchId,
      customerId: b.customerId,
    };
  };

  async function isLivePaymentsEnabled(): Promise<boolean> {
    const dec02 = await repo.getProductDecisionById('dec_02_direct_package_booking');
    if (!dec02 || (dec02.status ?? 'APPROVED') !== 'APPROVED') return false;
    return dec02.valueJson?.livePaymentsEnabled === true;
  }

  async function isRealCommissionsEnabled(): Promise<boolean> {
    const dec02 = await repo.getProductDecisionById('dec_02_direct_package_booking');
    if (!dec02 || (dec02.status ?? 'APPROVED') !== 'APPROVED') return false;
    return dec02.valueJson?.realCommissionsEnabled === true;
  }

  async function recomputeAndSaveBookingSummary(
    booking: BookingRecord,
    nowIso: string
  ): Promise<BookingRecord> {
    const [payments, refunds, commission, ledgerEntries] = await Promise.all([
      repo.listPaymentsByBooking(booking.id),
      repo.listRefundsByBooking(booking.id),
      repo.getCommissionByBookingId(booking.id),
      repo.listFinancialLedgerByBooking(booking.id),
    ]);
    const summary = computeBookingFinancialSummary({
      booking,
      payments,
      refunds,
      commission,
      ledgerEntries,
      nowIso,
    });
    const updated = await repo.updateBookingControlled(booking.id, {
      paidAmountEgp: summary.collectedOnlineEgp + summary.paidDirectOffPlatformEgp,
      financialSummary: summary,
      updatedAt: nowIso,
    });
    return updated ?? booking;
  }

  async function executeWebhookCaptureFlow(params: {
    webhookEventId: string;
    payment: PaymentRecord;
    eventStatus: 'CAPTURED' | 'FAILED';
    gatewayFeeEgp: number;
    nowIso: string;
  }) {
    const biz = await repo.getBusinessById(params.payment.businessId);
    const commissionRateBps = biz?.commissionRateBps ?? 1000;

    const txResult = await repo.processPaymentWebhookAtomic({
      webhookEventId: params.webhookEventId,
      paymentId: params.payment.id,
      eventStatus: params.eventStatus,
      gatewayFeeEgp: params.gatewayFeeEgp,
      commissionRateBps,
      nowIso: params.nowIso,
    });

    if (!txResult.ok) return txResult;

    let finalBooking = txResult.booking;
    if (
      !txResult.idempotentReplay &&
      params.eventStatus === 'CAPTURED' &&
      (finalBooking.status === 'AWAITING_DEPOSIT' || finalBooking.status === 'PENDING_VENDOR') &&
      finalBooking.paidAmountEgp >= finalBooking.depositRequiredEgp
    ) {
      const confirmed = await repo.updateBookingControlled(finalBooking.id, {
        status: 'CONFIRMED',
        updatedAt: params.nowIso,
      });
      if (confirmed) finalBooking = confirmed;
    }

    if (!txResult.idempotentReplay && params.eventStatus === 'CAPTURED') {
      await Promise.all([
        dispatchLifecycleNotification(repo, {
          recipientId: finalBooking.customerId,
          businessId: finalBooking.businessId,
          eventType: 'PAYMENT_CAPTURED',
          relatedEntityType: 'PAYMENT',
          relatedEntityId: txResult.payment.id,
          titleAr: 'تم تأكيد سداد الدفعة عبر بوابة الدفع',
          bodyAr: `تم تحصيل مبلغ ${txResult.payment.amountEgp} EGP بنجاح للحجز (#${finalBooking.id}).`,
        }),
        biz
          ? dispatchLifecycleNotification(repo, {
              recipientId: biz.ownerUserId,
              businessId: finalBooking.businessId,
              eventType: 'PAYMENT_CAPTURED',
              relatedEntityType: 'PAYMENT',
              relatedEntityId: txResult.payment.id,
              titleAr: 'دفعة إلكترونية جديدة محصّلة',
              bodyAr: `تم تأكيد تحصيل ${txResult.payment.amountEgp} EGP عبر المنصة للحجز (#${finalBooking.id}).`,
            })
          : Promise.resolve(),
      ]);
    }

    return { ...txResult, booking: finalBooking };
  }

  // =========================================================================
  // 1. SANDBOX PAYMENT ADAPTER, CLIENT RETURN, SIGNED WEBHOOK & DIRECT RECORD
  // =========================================================================

  router.post(
    '/bookings/:bookingId/payments/sandbox-intent',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_SANDBOX_PAYMENT_INTENT',
      targetCollection: 'payments',
      requiredPermission: Permission.BOOKING_READ_OWN,
      requireVerifiedEmail: true,
      resolveResourceScope: resolveBookingScope,
    }),
    validateBody(createSandboxPaymentIntentSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);

      if (req.body.mode === 'LIVE') {
        const liveAllowed = await isLivePaymentsEnabled();
        if (!liveAllowed) {
          await repo.appendAuditLog({
            id: `aud_${crypto.randomUUID()}`,
            actorUserId: ctx.user.id,
            actorPrimaryRole: ctx.user.primaryRole,
            action: 'CREATE_SANDBOX_PAYMENT_INTENT',
            targetCollection: 'payments',
            targetDocumentId: bookingId,
            outcome: 'DENIED_403',
            reason: 'LIVE_PAYMENTS_NOT_APPROVED',
            createdAt: new Date().toISOString(),
          });
          res.status(403).json({
            error: 'LIVE_PAYMENTS_NOT_APPROVED',
            decisionId: 'dec_02_direct_package_booking',
            messageAr:
              'ممنوع: المدفوعات الحقيقية (LIVE) غير مفعلة قبل اعتماد قرار الإنتاج؛ يعمل النظام حالياً في وضع Sandbox التجريبي فقط.',
          });
          return;
        }
      }

      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      if (TERMINAL_BOOKING_STATUSES.has(booking.status)) {
        res.status(409).json({
          error: 'INVALID_BOOKING_STATE_FOR_PAYMENT',
          messageAr: 'لا يمكن إنشاء نية دفع لحجز مكتمل أو ملغي.',
        });
        return;
      }

      const existingIdem = await repo.getPaymentByIdempotencyKey(req.body.idempotencyKey);
      if (existingIdem) {
        res.status(200).json({
          payment: existingIdem,
          checkoutUrl: `/sandbox-checkout/return?paymentId=${encodeURIComponent(existingIdem.id)}&ref=${encodeURIComponent(existingIdem.providerRef ?? '')}`,
          idempotentReplay: true,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const paymentId = `pay_${crypto.randomUUID().slice(0, 12)}`;
      const intent = paymentAdapter.createSandboxIntent({
        paymentId,
        bookingId: booking.id,
        customerId: booking.customerId,
        businessId: booking.businessId,
        amountEgp: req.body.amountEgp,
        method: req.body.method,
        mode: 'SANDBOX',
        idempotencyKey: req.body.idempotencyKey,
        notesAr: req.body.notesAr,
        nowIso,
      });

      await repo.createPayment(intent.payment);
      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: booking.businessId,
        action: 'CREATE_SANDBOX_PAYMENT_INTENT',
        targetCollection: 'payments',
        targetDocumentId: intent.payment.id,
        outcome: 'ALLOWED',
        newState: 'PENDING',
        createdAt: nowIso,
      });

      res.status(201).json({
        payment: intent.payment,
        checkoutUrl: intent.checkoutUrl,
        sandboxInstructionsAr: intent.sandboxInstructionsAr,
        idempotentReplay: false,
      });
    }
  );

  router.post(
    '/bookings/:bookingId/payments/direct-record',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'RECORD_OFF_PLATFORM_PAYMENT',
      targetCollection: 'payments',
      requiredPermission: Permission.BOOKING_MANAGE_BUSINESS,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) =>
        typeof req.headers['x-business-id'] === 'string'
          ? req.headers['x-business-id']
          : typeof req.query.businessId === 'string'
            ? req.query.businessId
            : undefined,
      resolveResourceScope: resolveBookingScope,
    }),
    validateBody(recordOffPlatformPaymentSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      if (booking.status === 'CANCELLED_CUSTOMER' || booking.status === 'CANCELLED_VENDOR') {
        res.status(409).json({
          error: 'BOOKING_CANCELLED',
          messageAr: 'لا يمكن توثيق سداد مباشر لحجز ملغي.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const paymentId = `pay_off_${crypto.randomUUID().slice(0, 10)}`;
      const payment: PaymentRecord = {
        id: paymentId,
        bookingId: booking.id,
        customerId: booking.customerId,
        businessId: booking.businessId,
        amountEgp: req.body.amountEgp,
        gatewayFeeEgp: 0,
        currency: 'EGP',
        method: req.body.method,
        mode: 'SANDBOX',
        settlementChannel: 'DIRECT_OFF_PLATFORM',
        idempotencyKey: req.body.idempotencyKey,
        capturedAt: nowIso,
        recordedByUserId: ctx.user.id,
        notesAr: req.body.notesAr,
        status: 'CAPTURED',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const ledgerEntry: FinancialLedgerRecord = {
        id: `led_off_${paymentId}`,
        businessId: booking.businessId,
        bookingId: booking.id,
        paymentId,
        settlementChannel: 'DIRECT_OFF_PLATFORM',
        entryType: 'OFF_PLATFORM_DIRECT_RECORD',
        direction: 'CREDIT',
        amountEgp: req.body.amountEgp,
        currency: 'EGP',
        mode: 'SANDBOX',
        idempotencyKey: `off_${req.body.idempotencyKey}`,
        reasonAr: `سداد مباشر للمورد خارج المنصة: ${req.body.notesAr}`,
        createdAt: nowIso,
      };

      const result = await repo.recordOffPlatformPaymentAtomic({
        payment,
        ledgerEntry,
        nowIso,
      });

      if (!result.idempotentReplay) {
        await repo.appendAuditLog({
          id: `aud_${crypto.randomUUID()}`,
          actorUserId: ctx.user.id,
          actorPrimaryRole: ctx.user.primaryRole,
          businessId: booking.businessId,
          action: 'RECORD_OFF_PLATFORM_PAYMENT',
          targetCollection: 'payments',
          targetDocumentId: result.payment.id,
          outcome: 'ALLOWED',
          newState: 'CAPTURED',
          createdAt: nowIso,
        });
      }

      res.status(result.idempotentReplay ? 200 : 201).json(result);
    }
  );

  router.get(
    '/bookings/:bookingId/payments',
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_BOOKING_PAYMENTS',
      targetCollection: 'payments',
      requiredPermission: Permission.BOOKING_READ_OWN,
      resolveResourceScope: resolveBookingScope,
    }),
    async (req: Request, res: Response) => {
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }
      const [payments, refunds, commission, ledgerEntries] = await Promise.all([
        repo.listPaymentsByBooking(bookingId),
        repo.listRefundsByBooking(bookingId),
        repo.getCommissionByBookingId(bookingId),
        repo.listFinancialLedgerByBooking(bookingId),
      ]);
      const summary = computeBookingFinancialSummary({
        booking,
        payments,
        refunds,
        commission,
        ledgerEntries,
        nowIso: new Date().toISOString(),
      });
      res.json({ bookingId, summary, payments, refunds, commission, ledgerEntries });
    }
  );

  router.get(
    '/bookings/:bookingId/finance-summary',
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'READ_BOOKING_FINANCE_SUMMARY',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_READ_OWN,
      resolveResourceScope: resolveBookingScope,
    }),
    async (req: Request, res: Response) => {
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }
      const [payments, refunds, commission, ledgerEntries] = await Promise.all([
        repo.listPaymentsByBooking(bookingId),
        repo.listRefundsByBooking(bookingId),
        repo.getCommissionByBookingId(bookingId),
        repo.listFinancialLedgerByBooking(bookingId),
      ]);
      const summary = computeBookingFinancialSummary({
        booking,
        payments,
        refunds,
        commission,
        ledgerEntries,
        nowIso: new Date().toISOString(),
      });
      res.json({ bookingId, bookingStatus: booking.status, summary, commission, payments, refunds, ledgerEntries });
    }
  );

  router.post(
    '/payments/:paymentId/client-return',
    sensitiveMutationRateLimiter,
    validateParamId('paymentId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'OBSERVE_PAYMENT_CLIENT_RETURN',
      targetCollection: 'payments',
      requiredPermission: Permission.BOOKING_READ_OWN,
      resolveResourceScope: async (req, r) => {
        const pay = await r.getPaymentById(String(req.params.paymentId));
        if (!pay) return { found: false, id: String(req.params.paymentId) };
        return {
          found: true,
          id: pay.id,
          businessId: pay.businessId,
          customerId: pay.customerId,
        };
      },
    }),
    async (req: Request, res: Response) => {
      const paymentId = String(req.params.paymentId);
      const nowIso = new Date().toISOString();
      // Client redirect return NEVER marks payment CAPTURED; only records return timestamp
      const updated = await repo.updatePayment(paymentId, {
        clientReturnObservedAt: nowIso,
        updatedAt: nowIso,
      });
      res.json({
        payment: updated,
        confirmed: false,
        messageAr:
          'تم تسجيل عودة العميل من صفحة الدفع للمتابعة فقط. لا يُعتبر السداد مؤكداً إلا بعد استلام Webhook موثق التوقيع.',
      });
    }
  );

  router.post(
    '/webhooks/payments/sandbox',
    sensitiveMutationRateLimiter,
    validateBody(paymentWebhookPayloadSchema),
    async (req: Request, res: Response) => {
      const secret = resolveWebhookSecret(webhookSecret);
      const providedSignature =
        typeof req.headers['x-webhook-signature'] === 'string'
          ? req.headers['x-webhook-signature']
          : undefined;

      const isValid = verifyWebhookSignature(req.body, providedSignature, secret);
      const nowIso = new Date().toISOString();

      if (!isValid) {
        await repo.appendAuditLog({
          id: `aud_${crypto.randomUUID()}`,
          actorUserId: 'webhook_gateway',
          actorPrimaryRole: UserRole.ADMIN,
          action: 'PAYMENT_WEBHOOK_VERIFICATION',
          targetCollection: 'payments',
          targetDocumentId: req.body.paymentId,
          outcome: 'DENIED_401',
          reason: 'INVALID_WEBHOOK_SIGNATURE',
          createdAt: nowIso,
        });
        res.status(401).json({
          error: 'INVALID_WEBHOOK_SIGNATURE',
          messageAr: 'رفض Webhook: التوقيع الرقمي (HMAC-SHA256) غير صالح أو مفقود.',
        });
        return;
      }

      const payment = await repo.getPaymentById(req.body.paymentId);
      if (!payment) {
        res.status(404).json({ error: 'PAYMENT_NOT_FOUND', messageAr: 'عملية الدفع غير موجودة.' });
        return;
      }

      if (
        payment.providerRef !== req.body.providerRef ||
        payment.amountEgp !== req.body.amountEgp ||
        payment.currency !== req.body.currency
      ) {
        res.status(409).json({
          error: 'WEBHOOK_PAYLOAD_MISMATCH',
          messageAr: 'بيانات Webhook لا تطابق مرجع وقيمة عملية الدفع المسجلة.',
        });
        return;
      }

      const result = await executeWebhookCaptureFlow({
        webhookEventId: req.body.webhookEventId,
        payment,
        eventStatus: req.body.eventStatus,
        gatewayFeeEgp: req.body.gatewayFeeEgp ?? payment.gatewayFeeEgp ?? 0,
        nowIso,
      });

      if (!result.ok) {
        res.status(409).json({ error: result.errorCode, messageAr: result.messageAr });
        return;
      }

      if (!result.idempotentReplay) {
        await repo.appendAuditLog({
          id: `aud_${crypto.randomUUID()}`,
          actorUserId: 'webhook_gateway',
          actorPrimaryRole: UserRole.ADMIN,
          businessId: payment.businessId,
          action: 'PAYMENT_WEBHOOK_PROCESSED',
          targetCollection: 'payments',
          targetDocumentId: payment.id,
          outcome: 'ALLOWED',
          newState: result.payment.status,
          metadata: {
            webhookEventId: req.body.webhookEventId,
            ledgerCount: result.ledgerEntries.length,
          },
          createdAt: nowIso,
        });
      }

      res.status(200).json(result);
    }
  );

  router.post(
    '/payments/:paymentId/sandbox-simulate-webhook',
    sensitiveMutationRateLimiter,
    validateParamId('paymentId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'SIMULATE_SANDBOX_WEBHOOK',
      targetCollection: 'payments',
      requiredPermission: Permission.BOOKING_READ_OWN,
      requireVerifiedEmail: true,
      resolveResourceScope: async (req, r) => {
        const pay = await r.getPaymentById(String(req.params.paymentId));
        if (!pay) return { found: false, id: String(req.params.paymentId) };
        return {
          found: true,
          id: pay.id,
          businessId: pay.businessId,
          customerId: pay.customerId,
        };
      },
    }),
    validateBody(simulateSandboxWebhookSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const payment = await repo.getPaymentById(String(req.params.paymentId));
      if (!payment) {
        res.status(404).json({ error: 'PAYMENT_NOT_FOUND', messageAr: 'عملية الدفع غير موجودة.' });
        return;
      }
      if (payment.mode === 'LIVE') {
        res.status(403).json({
          error: 'SANDBOX_SIMULATION_FORBIDDEN_IN_LIVE',
          messageAr: 'لا يمكن محاكاة Webhook في وضع الإنتاج الفعلي.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const gatewayFeeEgp = req.body.gatewayFeeEgp ?? payment.gatewayFeeEgp ?? 0;
      const secret = resolveWebhookSecret(webhookSecret);
      const signedDigest = signWebhookPayload(
        {
          webhookEventId: req.body.webhookEventId,
          paymentId: payment.id,
          providerRef: payment.providerRef ?? payment.id,
          eventStatus: req.body.eventStatus,
          amountEgp: payment.amountEgp,
          currency: payment.currency,
          gatewayFeeEgp,
          timestamp: nowIso,
        },
        secret
      );

      const result = await executeWebhookCaptureFlow({
        webhookEventId: req.body.webhookEventId,
        payment,
        eventStatus: req.body.eventStatus,
        gatewayFeeEgp,
        nowIso,
      });

      if (!result.ok) {
        res.status(409).json({ error: result.errorCode, messageAr: result.messageAr });
        return;
      }

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: payment.businessId,
        action: 'SIMULATE_SANDBOX_WEBHOOK',
        targetCollection: 'payments',
        targetDocumentId: payment.id,
        outcome: 'ALLOWED',
        newState: result.payment.status,
        metadata: {
          webhookEventId: req.body.webhookEventId,
          signaturePreview: `${signedDigest.slice(0, 12)}...`,
        },
        createdAt: nowIso,
      });

      res.json({ ...result, signatureVerifiedServerSide: true });
    }
  );

  // =========================================================================
  // 2. APPEND-ONLY FINANCIAL LEDGER & REVERSAL ENTRIES + IMMUTABILITY GUARDS
  // =========================================================================

  router.get(
    '/businesses/:businessId/finance/ledger',
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'READ_BUSINESS_FINANCIAL_LEDGER',
      targetCollection: 'financial_ledger',
      requiredPermission: Permission.FINANCE_READ_BUSINESS,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    async (req: Request, res: Response) => {
      const businessId = String(req.params.businessId);
      const [ledgerEntries, commissions, settlements, payments, refunds] = await Promise.all([
        repo.listFinancialLedgerByBusiness(businessId),
        repo.listCommissionsByBusiness(businessId),
        repo.listSettlementsByBusiness(businessId),
        repo.listPaymentsByBusiness(businessId),
        repo.listRefundsByBusiness(businessId),
      ]);
      res.json({ ledgerEntries, commissions, settlements, payments, refunds });
    }
  );

  router.post(
    '/businesses/:businessId/finance/ledger/reverse',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'REVERSE_FINANCIAL_LEDGER_ENTRY',
      targetCollection: 'financial_ledger',
      requiredPermission: Permission.FINANCE_APPROVE_SETTLEMENT,
      allowedPrimaryRoles: [UserRole.SUPER_ADMIN],
      requireVerifiedEmail: true,
    }),
    validateBody(reverseLedgerEntrySchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const original = await repo.getFinancialLedgerById(req.body.originalEntryId);
      if (!original || original.businessId !== businessId) {
        res.status(404).json({
          error: 'LEDGER_ENTRY_NOT_FOUND',
          messageAr: 'القيد المالي الأصلي غير موجود أو لا يتبع هذا النشاط التجاري.',
        });
        return;
      }

      const amountEgp = req.body.amountEgp ?? original.amountEgp;
      if (amountEgp > original.amountEgp) {
        res.status(400).json({
          error: 'REVERSAL_EXCEEDS_ORIGINAL',
          messageAr: 'مبلغ القيد العكسي لا يمكن أن يتجاوز مبلغ القيد الأصلي.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const reversalEntry: FinancialLedgerRecord = {
        id: `led_rev_${crypto.randomUUID().slice(0, 12)}`,
        businessId: original.businessId,
        bookingId: original.bookingId,
        paymentId: original.paymentId,
        refundId: original.refundId,
        commissionId: original.commissionId,
        settlementId: original.settlementId,
        settlementChannel: original.settlementChannel,
        entryType: 'REVERSAL_ENTRY',
        direction: original.direction === 'CREDIT' ? 'DEBIT' : 'CREDIT',
        amountEgp,
        currency: 'EGP',
        mode: original.mode ?? 'SANDBOX',
        idempotencyKey: req.body.idempotencyKey,
        reversesEntryId: original.id,
        reasonAr: req.body.reasonAr,
        createdAt: nowIso,
      };

      const appended = await repo.appendFinancialLedgerAtomic(reversalEntry);

      if (!appended.idempotentReplay && original.bookingId) {
        const booking = await repo.getBookingById(original.bookingId);
        if (booking) {
          await recomputeAndSaveBookingSummary(booking, nowIso);
        }
      }

      if (!appended.idempotentReplay) {
        await repo.appendAuditLog({
          id: `aud_${crypto.randomUUID()}`,
          actorUserId: ctx.user.id,
          actorPrimaryRole: ctx.user.primaryRole,
          businessId,
          action: 'REVERSE_FINANCIAL_LEDGER_ENTRY',
          targetCollection: 'financial_ledger',
          targetDocumentId: appended.entry.id,
          outcome: 'ALLOWED',
          reason: req.body.reasonAr,
          metadata: { reversesEntryId: original.id },
          createdAt: nowIso,
        });
      }

      res.status(appended.idempotentReplay ? 200 : 201).json(appended);
    }
  );

  router.patch(
    '/finance/ledger/:ledgerId',
    validateParamId('ledgerId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'ATTEMPT_UPDATE_IMMUTABLE_LEDGER',
      targetCollection: 'financial_ledger',
      requiredPermission: Permission.BOOKING_READ_OWN,
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const ledgerId = String(req.params.ledgerId);
      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        action: 'ATTEMPT_UPDATE_IMMUTABLE_LEDGER',
        targetCollection: 'financial_ledger',
        targetDocumentId: ledgerId,
        outcome: 'DENIED_403',
        reason: 'IMMUTABLE_FINANCIAL_LEDGER',
        createdAt: new Date().toISOString(),
      });
      res.status(403).json({
        error: 'IMMUTABLE_FINANCIAL_LEDGER',
        messageAr:
          'ممنوع: سجل FINANCIAL_LEDGER تاريخي غير قابل للتعديل المباشر (Append-only). يتم التصحيح عبر قيد عكسي فقط.',
      });
    }
  );

  router.delete(
    '/finance/ledger/:ledgerId',
    validateParamId('ledgerId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'ATTEMPT_DELETE_IMMUTABLE_LEDGER',
      targetCollection: 'financial_ledger',
      requiredPermission: Permission.BOOKING_READ_OWN,
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const ledgerId = String(req.params.ledgerId);
      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        action: 'ATTEMPT_DELETE_IMMUTABLE_LEDGER',
        targetCollection: 'financial_ledger',
        targetDocumentId: ledgerId,
        outcome: 'DENIED_403',
        reason: 'IMMUTABLE_FINANCIAL_LEDGER',
        createdAt: new Date().toISOString(),
      });
      res.status(403).json({
        error: 'IMMUTABLE_FINANCIAL_LEDGER',
        messageAr:
          'ممنوع: لا يمكن حذف أي قيد من الدفتر المالي المركزي (FINANCIAL_LEDGER) نهائياً.',
      });
    }
  );

  // =========================================================================
  // 3. CONFIGURABLE CANCELLATION POLICIES, RESCHEDULING & FULL/PARTIAL REFUNDS
  // =========================================================================

  router.post(
    '/bookings/:bookingId/cancel',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CANCEL_BOOKING_WITH_POLICY',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_READ_OWN,
      requireVerifiedEmail: true,
      resolveResourceScope: resolveBookingScope,
    }),
    validateBody(cancelBookingWithPolicySchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const policy =
        booking.agreementSnapshot?.cancellationPolicy ??
        buildFrozenCancellationPolicy(
          booking.agreementSnapshot?.listing.category ?? 'WEDDING_HALL',
          booking.createdAt
        );

      const initiatorRole: 'CUSTOMER' | 'VENDOR' | 'ADMIN' =
        ctx.user.id === booking.customerId && !ctx.businessMember
          ? 'CUSTOMER'
          : ctx.user.primaryRole === UserRole.ADMIN || ctx.user.primaryRole === UserRole.SUPER_ADMIN
            ? 'ADMIN'
            : 'VENDOR';

      const [payments, existingRefunds] = await Promise.all([
        repo.listPaymentsByBooking(bookingId),
        repo.listRefundsByBooking(bookingId),
      ]);

      const capturedOnlinePayments = payments.filter(
        (p) =>
          p.status === 'CAPTURED' &&
          (p.settlementChannel ?? 'PLATFORM_ELECTRONIC') === 'PLATFORM_ELECTRONIC'
      );
      const totalOnlineCaptured = capturedOnlinePayments.reduce((s, p) => s + p.amountEgp, 0);
      const totalAlreadyRefunded = existingRefunds
        .filter((r) => r.status === 'PROCESSED')
        .reduce((s, r) => s + r.amountEgp, 0);
      const refundableOnlineRemaining = Math.max(0, totalOnlineCaptured - totalAlreadyRefunded);

      const outcome = evaluateCancellationOutcome({
        policy,
        eventDateCairo: booking.eventDateCairo,
        nowIso,
        bookingStatus: booking.status,
        initiatorRole,
        reasonCategory: req.body.reasonCategory,
        capturedOnlineEgp: refundableOnlineRemaining,
      });

      if (!outcome.allowed) {
        res.status(409).json({
          error: outcome.errorCode ?? 'CANCELLATION_NOT_ALLOWED',
          messageAr: outcome.policyRuleAppliedAr,
        });
        return;
      }

      let remainingToRefund = outcome.calculatedRefundEgp;
      const createdRefunds: RefundRecord[] = [];
      for (const pay of capturedOnlinePayments) {
        if (remainingToRefund <= 0) break;
        const refundedForThisPay = existingRefunds
          .filter((r) => r.paymentId === pay.id && r.status === 'PROCESSED')
          .reduce((s, r) => s + r.amountEgp, 0);
        const availableForThisPay = Math.max(0, pay.amountEgp - refundedForThisPay);
        const refundChunk = Math.min(remainingToRefund, availableForThisPay);
        if (refundChunk <= 0) continue;

        const refundRes = await repo.processRefundAtomic({
          refundId: `ref_${crypto.randomUUID().slice(0, 12)}`,
          bookingId: booking.id,
          paymentId: pay.id,
          amountEgp: refundChunk,
          refundType: refundChunk >= pay.amountEgp ? 'FULL' : 'PARTIAL',
          initiatedBy: initiatorRole,
          approvedByUserId: ctx.user.id,
          reasonAr: `${outcome.policyRuleAppliedAr} - ${req.body.reasonAr}`,
          idempotencyKey: `can_${req.body.idempotencyKey}_${pay.id}`,
          nowIso,
        });
        if (refundRes.ok) {
          createdRefunds.push(refundRes.refund);
          remainingToRefund -= refundChunk;
        }
      }

      if (booking.holdId) {
        await repo.updateResourceHold(booking.holdId, { status: 'RELEASED', updatedAt: nowIso });
      }

      const cancelledMeta = {
        cancelledAt: nowIso,
        cancelledByUserId: ctx.user.id,
        cancelledByRole: initiatorRole,
        reasonCategory: req.body.reasonCategory,
        reasonAr: req.body.reasonAr,
        refundPercentApplied: outcome.refundPercent,
        refundAmountEgp: outcome.calculatedRefundEgp,
        policyRuleAppliedAr: outcome.policyRuleAppliedAr,
      };

      await repo.updateBookingControlled(booking.id, {
        status: outcome.targetBookingStatus,
        cancellationMeta: cancelledMeta,
        refundStatus: createdRefunds.length > 0 ? 'PROCESSED' : booking.refundStatus,
        updatedAt: nowIso,
      });

      const updatedBooking = await recomputeAndSaveBookingSummary(
        (await repo.getBookingById(booking.id))!,
        nowIso
      );

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: booking.businessId,
        action: 'CANCEL_BOOKING_WITH_POLICY',
        targetCollection: 'bookings',
        targetDocumentId: booking.id,
        outcome: 'ALLOWED',
        previousState: booking.status,
        newState: outcome.targetBookingStatus,
        reason: req.body.reasonAr,
        metadata: {
          refundPercent: outcome.refundPercent,
          refundAmountEgp: outcome.calculatedRefundEgp,
        },
        createdAt: nowIso,
      });

      res.json({
        booking: updatedBooking,
        cancellationEvaluation: outcome,
        refunds: createdRefunds,
      });
    }
  );

  router.post(
    '/bookings/:bookingId/reschedule',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'RESCHEDULE_BOOKING',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_READ_OWN,
      requireVerifiedEmail: true,
      resolveResourceScope: resolveBookingScope,
    }),
    validateBody(rescheduleBookingSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      if (TERMINAL_BOOKING_STATUSES.has(booking.status) || booking.status === 'DISPUTED') {
        res.status(409).json({
          error: 'INVALID_BOOKING_STATE',
          messageAr: 'لا يمكن إعادة جدولة حجز منتهٍ أو ملغي أو قيد النزاع.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const policy =
        booking.agreementSnapshot?.cancellationPolicy ??
        buildFrozenCancellationPolicy(
          booking.agreementSnapshot?.listing.category ?? 'WEDDING_HALL',
          booking.createdAt
        );

      if (!policy.allowReschedule) {
        res.status(409).json({
          error: 'RESCHEDULE_NOT_ALLOWED',
          messageAr: 'سياسة هذا الحجز لا تسمح بإعادة الجدولة.',
        });
        return;
      }

      const daysUntilCurrent = diffDaysCairo(booking.eventDateCairo, nowIso);
      if (daysUntilCurrent < policy.rescheduleMinDaysBefore) {
        res.status(409).json({
          error: 'RESCHEDULE_WINDOW_CLOSED',
          daysUntilEvent: daysUntilCurrent,
          requiredDaysBefore: policy.rescheduleMinDaysBefore,
          messageAr: `إعادة الجدولة تتطلب التقديم قبل الموعد بـ ${policy.rescheduleMinDaysBefore} يوماً على الأقل.`,
        });
        return;
      }

      let durationMinutes = booking.agreementSnapshot?.packageSnapshot?.durationMinutes ?? 240;
      if (booking.resourceId) {
        const resource = await repo.getResourceById(booking.resourceId);
        if (!resource) {
          res.status(404).json({ error: 'RESOURCE_NOT_FOUND', messageAr: 'المورد غير موجود.' });
          return;
        }
        durationMinutes = resource.bookingDurationMinutes;
        const [existingBookings, existingHolds] = await Promise.all([
          repo.listBookingsByResource(resource.id),
          repo.listResourceHoldsByResource(resource.id),
        ]);
        const check = checkResourceAvailability({
          resource,
          dateCairo: req.body.newDateCairo,
          startTimeCairo: req.body.newStartTimeCairo,
          endTimeCairo: req.body.newEndTimeCairo,
          guestCount: booking.guestCount,
          existingBookings,
          existingHolds,
          excludeBookingId: booking.id,
          excludeHoldId: booking.holdId,
          nowIso,
        });
        if (!check.available) {
          res.status(409).json({
            error: 'RESOURCE_CONFLICT',
            reasonCode: check.reasonCode,
            messageAr: check.reasonAr,
          });
          return;
        }
      }

      const newRange = buildCairoIsoRange(
        req.body.newDateCairo,
        req.body.newStartTimeCairo,
        req.body.newEndTimeCairo,
        durationMinutes
      );

      const updated = await repo.updateBookingControlled(booking.id, {
        eventDateCairo: newRange.eventDateCairo,
        startAtCairo: newRange.startAtCairo,
        endAtCairo: newRange.endAtCairo,
        rescheduleCount: (booking.rescheduleCount ?? 0) + 1,
        updatedAt: nowIso,
      });

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: booking.businessId,
        action: 'RESCHEDULE_BOOKING',
        targetCollection: 'bookings',
        targetDocumentId: booking.id,
        outcome: 'ALLOWED',
        previousState: booking.eventDateCairo,
        newState: newRange.eventDateCairo,
        reason: req.body.reasonAr,
        createdAt: nowIso,
      });

      res.json({ booking: updated });
    }
  );

  router.post(
    '/bookings/:bookingId/refunds',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_REFUND_REQUEST',
      targetCollection: 'refunds',
      requiredPermission: Permission.BOOKING_READ_OWN,
      requireVerifiedEmail: true,
      resolveResourceScope: resolveBookingScope,
    }),
    validateBody(createRefundRequestSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      const payment = await repo.getPaymentById(req.body.paymentId);
      if (!payment || payment.bookingId !== booking.id) {
        res.status(404).json({ error: 'PAYMENT_NOT_FOUND', messageAr: 'عملية الدفع غير موجودة.' });
        return;
      }
      if (payment.status !== 'CAPTURED' || payment.settlementChannel === 'DIRECT_OFF_PLATFORM') {
        res.status(409).json({
          error: 'PAYMENT_NOT_REFUNDABLE_ONLINE',
          messageAr: 'الاسترداد عبر المنصة متاح فقط للدفعات الإلكترونية المحصلة.',
        });
        return;
      }

      const existingRefunds = await repo.listRefundsByBooking(booking.id);
      const duplicate = existingRefunds.find((r) => r.idempotencyKey === req.body.idempotencyKey);
      if (duplicate) {
        res.status(200).json({ refund: duplicate, idempotentReplay: true });
        return;
      }

      const alreadyRefunded = existingRefunds
        .filter((r) => r.paymentId === payment.id && r.status === 'PROCESSED')
        .reduce((s, r) => s + r.amountEgp, 0);
      if (alreadyRefunded + req.body.amountEgp > payment.amountEgp) {
        res.status(409).json({
          error: 'REFUND_EXCEEDS_CAPTURED',
          messageAr: 'قيمة الاسترداد المطلوبة تتجاوز المبلغ المتاح من الدفعة المحصّلة.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const initiatedBy: 'CUSTOMER' | 'VENDOR' | 'ADMIN' =
        ctx.user.id === booking.customerId && !ctx.businessMember
          ? 'CUSTOMER'
          : ctx.user.primaryRole === UserRole.ADMIN || ctx.user.primaryRole === UserRole.SUPER_ADMIN
            ? 'ADMIN'
            : 'VENDOR';

      const refund: RefundRecord = {
        id: `ref_${crypto.randomUUID().slice(0, 12)}`,
        paymentId: payment.id,
        bookingId: booking.id,
        customerId: booking.customerId,
        businessId: booking.businessId,
        amountEgp: req.body.amountEgp,
        refundType: req.body.amountEgp >= payment.amountEgp - alreadyRefunded ? 'FULL' : 'PARTIAL',
        initiatedBy,
        reasonAr: req.body.reasonAr,
        idempotencyKey: req.body.idempotencyKey,
        status: 'REQUESTED',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await repo.createRefund(refund);
      await repo.updateBookingControlled(booking.id, {
        refundStatus: 'REQUESTED',
        updatedAt: nowIso,
      });

      res.status(201).json({ refund, idempotentReplay: false });
    }
  );

  router.post(
    '/refunds/:refundId/process',
    sensitiveMutationRateLimiter,
    validateParamId('refundId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'PROCESS_REFUND',
      targetCollection: 'refunds',
      requiredPermission: Permission.BOOKING_MANAGE_BUSINESS,
      requireVerifiedEmail: true,
      resolveResourceScope: async (req, r) => {
        const ref = await r.getRefundById(String(req.params.refundId));
        if (!ref) return { found: false, id: String(req.params.refundId) };
        return {
          found: true,
          id: ref.id,
          businessId: ref.businessId,
          customerId: ref.customerId,
        };
      },
    }),
    validateBody(processRefundSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const refundId = String(req.params.refundId);
      const refund = await repo.getRefundById(refundId);
      if (!refund) {
        res.status(404).json({ error: 'REFUND_NOT_FOUND', messageAr: 'طلب الاسترداد غير موجود.' });
        return;
      }
      if (refund.status === 'REJECTED') {
        res.status(409).json({
          error: 'REFUND_ALREADY_REJECTED',
          messageAr: 'طلب الاسترداد مرفوض مسبقاً.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      if (req.body.decision === 'REJECTED') {
        if (refund.status === 'PROCESSED') {
          res.status(409).json({
            error: 'REFUND_ALREADY_PROCESSED',
            messageAr: 'لا يمكن رفض استرداد تم تنفيذه وقيده بالدفتر المالي.',
          });
          return;
        }
        const rejected = await repo.updateRefund(refundId, {
          status: 'REJECTED',
          approvedByUserId: ctx.user.id,
          updatedAt: nowIso,
        });
        await repo.updateBookingControlled(refund.bookingId, {
          refundStatus: 'REJECTED',
          updatedAt: nowIso,
        });
        res.json({ refund: rejected, ledgerEntries: [] });
        return;
      }

      const txResult = await repo.processRefundAtomic({
        refundId: refund.id,
        bookingId: refund.bookingId,
        paymentId: refund.paymentId,
        amountEgp: refund.amountEgp,
        refundType: refund.refundType ?? 'PARTIAL',
        initiatedBy: refund.initiatedBy ?? 'ADMIN',
        approvedByUserId: ctx.user.id,
        reasonAr: req.body.reasonAr ?? refund.reasonAr,
        idempotencyKey: req.body.idempotencyKey,
        nowIso,
      });

      if (!txResult.ok) {
        res.status(409).json({ error: txResult.errorCode, messageAr: txResult.messageAr });
        return;
      }

      if (!txResult.idempotentReplay) {
        await repo.appendAuditLog({
          id: `aud_${crypto.randomUUID()}`,
          actorUserId: ctx.user.id,
          actorPrimaryRole: ctx.user.primaryRole,
          businessId: refund.businessId,
          action: 'PROCESS_REFUND',
          targetCollection: 'refunds',
          targetDocumentId: refund.id,
          outcome: 'ALLOWED',
          newState: 'PROCESSED',
          createdAt: nowIso,
        });
        await dispatchLifecycleNotification(repo, {
          recipientId: refund.customerId,
          businessId: refund.businessId,
          eventType: 'REFUND_PROCESSED',
          relatedEntityType: 'REFUND',
          relatedEntityId: refund.id,
          titleAr: 'تم تنفيذ الاسترداد المالي',
          bodyAr: `تم معالجة استرداد مبلغ ${refund.amountEgp} EGP للحجز (#${refund.bookingId}).`,
        });
      }

      res.json(txResult);
    }
  );

  // =========================================================================
  // 4. COMPLETION_CONFIRMATION_WINDOW, DISPUTES, SWEEP & SEPARATE SETTLEMENTS
  // =========================================================================

  router.post(
    '/bookings/:bookingId/completion/vendor-submit',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'SUBMIT_COMPLETION_PROOF',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_MANAGE_BUSINESS,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) =>
        typeof req.headers['x-business-id'] === 'string'
          ? req.headers['x-business-id']
          : typeof req.query.businessId === 'string'
            ? req.query.businessId
            : undefined,
      resolveResourceScope: resolveBookingScope,
    }),
    validateBody(vendorSubmitCompletionSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      if (booking.status !== 'CONFIRMED' && booking.status !== 'IN_PROGRESS') {
        res.status(409).json({
          error: 'INVALID_BOOKING_STATE_FOR_COMPLETION',
          currentStatus: booking.status,
          messageAr: 'إثبات إتمام الخدمة متاح فقط للحجوزات المؤكدة أو قيد التنفيذ.',
        });
        return;
      }

      const dec09 = await repo.getProductDecisionById('dec_09_review_after_completion_only');
      const configuredWindowHours = Number(
        dec09?.valueJson?.completionConfirmationWindowHours ?? 48
      );
      const windowHours = req.body.windowHoursOverride ?? configuredWindowHours;

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const windowClosesAt = new Date(nowMs + windowHours * 3_600_000).toISOString();

      const updated = await repo.updateBookingControlled(booking.id, {
        status: 'IN_PROGRESS',
        completionProof: {
          status: 'PENDING_CUSTOMER_CONFIRMATION',
          windowHours,
          vendorSubmittedAt: nowIso,
          vendorSubmittedByUserId: ctx.user.id,
          proofNotesAr: req.body.proofNotesAr,
          windowOpensAt: nowIso,
          windowClosesAt,
        },
        updatedAt: nowIso,
      });

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: booking.businessId,
        action: 'SUBMIT_COMPLETION_PROOF',
        targetCollection: 'bookings',
        targetDocumentId: booking.id,
        outcome: 'ALLOWED',
        previousState: booking.status,
        newState: 'IN_PROGRESS',
        metadata: { windowHours, windowClosesAt },
        createdAt: nowIso,
      });

      await dispatchLifecycleNotification(repo, {
        recipientId: booking.customerId,
        businessId: booking.businessId,
        eventType: 'COMPLETION_CONFIRMATION_WINDOW_OPENED',
        relatedEntityType: 'BOOKING',
        relatedEntityId: booking.id,
        titleAr: 'تم تسليم إثبات إتمام الخدمة — بانتظار تأكيدك',
        bodyAr: `أرسل المورد إثبات إتمام الخدمة للحجز (#${booking.id}). نافذة التأكيد أو فتح شكوى مفتوحة لمدة ${windowHours} ساعة.`,
      });

      res.json({ booking: updated });
    }
  );

  router.post(
    '/bookings/:bookingId/completion/customer-confirm',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CUSTOMER_CONFIRM_COMPLETION',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_READ_OWN,
      requireVerifiedEmail: true,
      resolveResourceScope: resolveBookingScope,
    }),
    validateBody(customerConfirmCompletionSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      if (booking.customerId !== ctx.user.id) {
        res.status(403).json({
          error: 'FORBIDDEN_COMPLETION_CONFIRMATION',
          messageAr: 'فقط العميل صاحب الحجز يمكنه تأكيد إتمام الخدمة.',
        });
        return;
      }

      if (
        booking.status === 'DISPUTED' ||
        booking.disputeStatus === 'OPEN' ||
        booking.disputeStatus === 'UNDER_INVESTIGATION'
      ) {
        res.status(409).json({
          error: 'DISPUTE_BLOCKS_COMPLETION',
          messageAr: 'لا يمكن إتمام الحجز لوجود نزاع مفتوح؛ يجب الفصل الإداري أولاً.',
        });
        return;
      }

      if (booking.completionProof?.status !== 'PENDING_CUSTOMER_CONFIRMATION') {
        res.status(409).json({
          error: 'COMPLETION_PROOF_NOT_PENDING',
          messageAr: 'لم يتم تقديم إثبات إتمام الخدمة بعد أو تم إغلاق النافذة مسبقاً.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const updated = await repo.updateBookingControlled(booking.id, {
        status: 'COMPLETED',
        completionProof: {
          ...booking.completionProof,
          status: 'CONFIRMED_BY_CUSTOMER',
          customerConfirmedAt: nowIso,
          customerConfirmedByUserId: ctx.user.id,
        },
        updatedAt: nowIso,
      });

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: booking.businessId,
        action: 'CUSTOMER_CONFIRM_COMPLETION',
        targetCollection: 'bookings',
        targetDocumentId: booking.id,
        outcome: 'ALLOWED',
        previousState: booking.status,
        newState: 'COMPLETED',
        reason: req.body.notesAr,
        createdAt: nowIso,
      });

      res.json({ booking: updated });
    }
  );

  router.post(
    '/bookings/:bookingId/disputes',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'OPEN_BOOKING_DISPUTE',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_READ_OWN,
      requireVerifiedEmail: true,
      resolveResourceScope: resolveBookingScope,
    }),
    validateBody(openBookingDisputeSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      if (TERMINAL_BOOKING_STATUSES.has(booking.status)) {
        res.status(409).json({
          error: 'TERMINAL_BOOKING_STATE',
          messageAr: 'لا يمكن فتح نزاع على حجز في حالة نهائية.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const nextProof = booking.completionProof
        ? {
            ...booking.completionProof,
            status: 'DISPUTED_HOLD' as const,
            disputeOpenedAt: nowIso,
            disputeReasonAr: req.body.reasonAr,
          }
        : undefined;

      const updated = await repo.updateBookingControlled(booking.id, {
        status: 'DISPUTED',
        disputeStatus: 'OPEN',
        completionProof: nextProof,
        updatedAt: nowIso,
      });

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: booking.businessId,
        action: 'OPEN_BOOKING_DISPUTE',
        targetCollection: 'bookings',
        targetDocumentId: booking.id,
        outcome: 'ALLOWED',
        previousState: booking.status,
        newState: 'DISPUTED',
        reason: req.body.reasonAr,
        createdAt: nowIso,
      });

      res.status(201).json({ booking: updated });
    }
  );

  router.post(
    '/admin/disputes/:bookingId/resolve',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'RESOLVE_BOOKING_DISPUTE',
      targetCollection: 'bookings',
      requiredPermission: Permission.ADMIN_MODERATE,
      allowedPrimaryRoles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
      requireVerifiedEmail: true,
    }),
    validateBody(resolveDisputeSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const nextStatus =
        req.body.resolution === 'RESOLVED_VENDOR' && booking.completionProof
          ? 'IN_PROGRESS'
          : 'CONFIRMED';

      const nextProof = booking.completionProof
        ? {
            ...booking.completionProof,
            status:
              req.body.resolution === 'RESOLVED_VENDOR'
                ? ('PENDING_CUSTOMER_CONFIRMATION' as const)
                : ('NOT_SUBMITTED' as const),
          }
        : undefined;

      const updated = await repo.updateBookingControlled(booking.id, {
        status: nextStatus,
        disputeStatus: req.body.resolution,
        completionProof: nextProof,
        updatedAt: nowIso,
      });

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: booking.businessId,
        action: 'RESOLVE_BOOKING_DISPUTE',
        targetCollection: 'bookings',
        targetDocumentId: booking.id,
        outcome: 'ALLOWED',
        previousState: booking.disputeStatus ?? 'OPEN',
        newState: req.body.resolution,
        reason: req.body.notesAr,
        createdAt: nowIso,
      });

      res.json({ booking: updated });
    }
  );

  router.post(
    '/admin/bookings/sweep-completion-window',
    sensitiveMutationRateLimiter,
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'SWEEP_COMPLETION_WINDOWS',
      targetCollection: 'bookings',
      requiredPermission: Permission.ADMIN_MODERATE,
      allowedPrimaryRoles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
      requireVerifiedEmail: true,
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      const pendingBookings = await repo.listPendingCompletionBookings();
      const autoCompletedBookings: BookingRecord[] = [];
      const blockedByDisputeIds: string[] = [];

      for (const b of pendingBookings) {
        // STRICT SAFETY: An open dispute or DISPUTED status ALWAYS blocks auto-completion!
        if (
          b.status === 'DISPUTED' ||
          b.disputeStatus === 'OPEN' ||
          b.disputeStatus === 'UNDER_INVESTIGATION' ||
          b.completionProof?.status === 'DISPUTED_HOLD'
        ) {
          blockedByDisputeIds.push(b.id);
          continue;
        }

        const closesAt = b.completionProof?.windowClosesAt;
        if (closesAt && new Date(closesAt).getTime() <= nowMs) {
          const completed = await repo.updateBookingControlled(b.id, {
            status: 'COMPLETED',
            completionProof: {
              ...b.completionProof!,
              status: 'AUTO_COMPLETED',
              autoCompletedAt: nowIso,
            },
            updatedAt: nowIso,
          });
          if (completed) {
            autoCompletedBookings.push(completed);
          }
        }
      }

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        action: 'SWEEP_COMPLETION_WINDOWS',
        targetCollection: 'bookings',
        targetDocumentId: 'completion_sweep',
        outcome: 'ALLOWED',
        metadata: {
          autoCompletedCount: autoCompletedBookings.length,
          blockedByDisputeIds,
        },
        createdAt: nowIso,
      });

      res.json({
        autoCompletedCount: autoCompletedBookings.length,
        autoCompletedBookings,
        blockedByDisputeIds,
      });
    }
  );

  // =========================================================================
  // 5. SETTLEMENT BATCHES (SEPARATED FROM COMPLETION + GATED ON DECISION)
  // =========================================================================

  router.get(
    '/businesses/:businessId/settlements',
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_BUSINESS_SETTLEMENTS',
      targetCollection: 'settlements',
      requiredPermission: Permission.FINANCE_READ_BUSINESS,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    async (req: Request, res: Response) => {
      const settlements = await repo.listSettlementsByBusiness(String(req.params.businessId));
      res.json({ settlements });
    }
  );

  router.post(
    '/admin/settlements',
    sensitiveMutationRateLimiter,
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_SETTLEMENT_BATCH',
      targetCollection: 'settlements',
      requiredPermission: Permission.FINANCE_APPROVE_SETTLEMENT,
      allowedPrimaryRoles: [UserRole.SUPER_ADMIN],
      requireVerifiedEmail: true,
    }),
    validateBody(createSettlementSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = req.body.businessId;
      const existingSettlements = await repo.listSettlementsByBusiness(businessId);
      const duplicate = existingSettlements.find(
        (s) => s.idempotencyKey === req.body.idempotencyKey
      );
      if (duplicate) {
        res.status(200).json({ settlement: duplicate, idempotentReplay: true });
        return;
      }

      const [commissions, bookings] = await Promise.all([
        repo.listCommissionsByBusiness(businessId),
        repo.listBookingsByBusiness(businessId),
      ]);

      const completedBookingMap = new Map(
        bookings
          .filter(
            (b) =>
              b.status === 'COMPLETED' &&
              b.disputeStatus !== 'OPEN' &&
              b.disputeStatus !== 'UNDER_INVESTIGATION'
          )
          .map((b) => [b.id, b])
      );

      const eligibleComms = commissions.filter(
        (c) => c.status === 'ACCRUED' && completedBookingMap.has(c.bookingId)
      );

      if (eligibleComms.length === 0) {
        res.status(409).json({
          error: 'NO_ELIGIBLE_COMPLETED_BOOKINGS_FOR_SETTLEMENT',
          messageAr:
            'لا توجد حجوزات مكتملة غير متنازع عليها ولديها مستحقات قابلة للتسوية لهذا النشاط.',
        });
        return;
      }

      let totalNetEgp = 0;
      const eligibleBookingIds: string[] = [];
      for (const c of eligibleComms) {
        const booking = completedBookingMap.get(c.bookingId)!;
        const summary =
          booking.financialSummary ??
          computeBookingFinancialSummary({
            booking,
            payments: await repo.listPaymentsByBooking(booking.id),
            refunds: await repo.listRefundsByBooking(booking.id),
            commission: c,
            ledgerEntries: await repo.listFinancialLedgerByBooking(booking.id),
            nowIso: new Date().toISOString(),
          });
        if (summary.vendorNetReceivableEgp > 0) {
          totalNetEgp += summary.vendorNetReceivableEgp;
          eligibleBookingIds.push(booking.id);
        }
      }

      if (totalNetEgp <= 0) {
        res.status(409).json({
          error: 'ZERO_NET_RECEIVABLE',
          messageAr: 'صافي المستحقات القابلة للصرف يساوي صفر بعد خصم الاستردادات والرسوم.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const settlement: SettlementRecord = {
        id: `stl_${crypto.randomUUID().slice(0, 12)}`,
        businessId,
        periodStartCairo: req.body.periodStartCairo,
        periodEndCairo: req.body.periodEndCairo,
        totalNetEgp,
        currency: 'EGP',
        mode: 'SANDBOX',
        commissionIds: eligibleComms.map((c) => c.id),
        bookingIds: eligibleBookingIds,
        idempotencyKey: req.body.idempotencyKey,
        approvedByAdminId: ctx.user.id,
        notesAr: req.body.notesAr,
        status: 'APPROVED',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await repo.createSettlement(settlement);
      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId,
        action: 'CREATE_SETTLEMENT_BATCH',
        targetCollection: 'settlements',
        targetDocumentId: settlement.id,
        outcome: 'ALLOWED',
        newState: 'APPROVED',
        createdAt: nowIso,
      });

      res.status(201).json({ settlement, idempotentReplay: false });
    }
  );

  router.post(
    '/admin/settlements/:settlementId/disburse',
    sensitiveMutationRateLimiter,
    validateParamId('settlementId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'DISBURSE_SETTLEMENT',
      targetCollection: 'settlements',
      requiredPermission: Permission.FINANCE_APPROVE_SETTLEMENT,
      allowedPrimaryRoles: [UserRole.SUPER_ADMIN],
      requireVerifiedEmail: true,
    }),
    validateBody(disburseSettlementSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const settlementId = String(req.params.settlementId);

      if (req.body.mode === 'LIVE') {
        const realAllowed = await isRealCommissionsEnabled();
        if (!realAllowed) {
          res.status(403).json({
            error: 'REAL_COMMISSIONS_AND_PAYOUTS_NOT_APPROVED',
            decisionId: 'dec_02_direct_package_booking',
            messageAr:
              'ممنوع: صرف التسويات الحقيقية (LIVE) غير مفعل قبل اعتماد قرار التشغيل الفعلي؛ الصرف متاح في وضع Sandbox فقط.',
          });
          return;
        }
      }

      const settlement = await repo.getSettlementById(settlementId);
      if (!settlement) {
        res.status(404).json({ error: 'SETTLEMENT_NOT_FOUND', messageAr: 'دفعة التسوية غير موجودة.' });
        return;
      }

      if (settlement.status === 'DISBURSED') {
        res.status(200).json({ settlement, idempotentReplay: true });
        return;
      }

      const nowIso = new Date().toISOString();
      const disbursed = await repo.updateSettlement(settlement.id, {
        status: 'DISBURSED',
        disbursedAt: nowIso,
        approvedByAdminId: ctx.user.id,
        notesAr: req.body.notesAr ?? settlement.notesAr,
        updatedAt: nowIso,
      });

      const bookingIds = settlement.bookingIds ?? [];
      const commissions = await repo.listCommissionsByBusiness(settlement.businessId);
      const ledgerEntries: FinancialLedgerRecord[] = [];

      for (const bId of bookingIds) {
        const booking = await repo.getBookingById(bId);
        if (!booking) continue;
        const comm = commissions.find((c) => c.bookingId === bId);
        const summary =
          booking.financialSummary ??
          computeBookingFinancialSummary({
            booking,
            payments: await repo.listPaymentsByBooking(bId),
            refunds: await repo.listRefundsByBooking(bId),
            commission: comm ?? null,
            ledgerEntries: await repo.listFinancialLedgerByBooking(bId),
            nowIso,
          });
        const payoutAmount = summary.vendorNetReceivableEgp;
        if (payoutAmount > 0) {
          const appended = await repo.appendFinancialLedgerAtomic({
            id: `led_stl_${settlement.id}_${bId}`,
            businessId: settlement.businessId,
            bookingId: bId,
            commissionId: comm?.id,
            settlementId: settlement.id,
            settlementChannel: 'PLATFORM_ELECTRONIC',
            entryType: 'SETTLEMENT_PAYOUT',
            direction: 'DEBIT',
            amountEgp: payoutAmount,
            currency: 'EGP',
            mode: 'SANDBOX',
            idempotencyKey: `stl_${req.body.idempotencyKey}_${bId}`,
            reasonAr: `صرف تسوية مستحقات المورد عن الحجز (${bId}) ضمن الدفعة ${settlement.id}`,
            createdAt: nowIso,
          });
          ledgerEntries.push(appended.entry);
        }
        if (comm) {
          await repo.upsertCommission({
            ...comm,
            settlementId: settlement.id,
            status: 'SETTLED',
            updatedAt: nowIso,
          });
        }
        await repo.updateBookingControlled(bId, {
          settlementStatus: 'DISBURSED',
          updatedAt: nowIso,
        });
        await recomputeAndSaveBookingSummary((await repo.getBookingById(bId))!, nowIso);
      }

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: settlement.businessId,
        action: 'DISBURSE_SETTLEMENT',
        targetCollection: 'settlements',
        targetDocumentId: settlement.id,
        outcome: 'ALLOWED',
        previousState: settlement.status,
        newState: 'DISBURSED',
        createdAt: nowIso,
      });

      res.json({ settlement: disbursed, ledgerEntries, idempotentReplay: false });
    }
  );

  router.get(
    '/admin/backup/export',
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'EXPORT_BACKUP_SNAPSHOT',
      targetCollection: 'financial_ledger',
      requiredPermission: Permission.SYSTEM_MANAGE_DECISIONS,
      allowedPrimaryRoles: [UserRole.SUPER_ADMIN],
      requireVerifiedEmail: true,
    }),
    async (req: Request, res: Response) => {
      if (!(repo instanceof InMemoryDataRepository)) {
        res.status(501).json({
          error: 'FIRESTORE_MANAGED_EXPORT_REQUIRED',
          messageAr: 'في بيئة Firestore الإنتاجية يتم التصدير عبر gcloud firestore export كما هو موثق في DEPLOYMENT.md.',
        });
        return;
      }
      const ctx = req.securityContext!;
      const includePii = req.query.includePii === 'true';
      const snapshot = exportBackupSnapshot(repo, { includePii });
      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        action: 'EXPORT_BACKUP_SNAPSHOT',
        targetCollection: 'financial_ledger',
        targetDocumentId: snapshot.checksumSha256,
        outcome: 'ALLOWED',
        reason: includePii ? 'INCLUDE_PII' : 'PII_REDACTED',
        createdAt: snapshot.exportedAt,
      });
      res.json({ snapshot });
    }
  );

  router.post(
    '/admin/backup/restore',
    sensitiveMutationRateLimiter,
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'RESTORE_BACKUP_SNAPSHOT',
      targetCollection: 'financial_ledger',
      requiredPermission: Permission.SYSTEM_MANAGE_DECISIONS,
      allowedPrimaryRoles: [UserRole.SUPER_ADMIN],
      requireVerifiedEmail: true,
    }),
    validateBody(backupRestoreRequestSchema),
    async (req: Request, res: Response) => {
      if (!(repo instanceof InMemoryDataRepository)) {
        res.status(501).json({
          error: 'FIRESTORE_MANAGED_RESTORE_REQUIRED',
          messageAr: 'في بيئة Firestore الإنتاجية يتم الاستيراد عبر gcloud firestore import كما هو موثق في DEPLOYMENT.md.',
        });
        return;
      }
      const ctx = req.securityContext!;
      const snapshot = req.body.snapshot as BackupSnapshot;
      const check = verifyBackupSnapshotIntegrity(snapshot);
      if (!check.valid) {
        res.status(400).json({
          error: check.reason ?? 'BACKUP_INTEGRITY_FAILED',
          messageAr: 'فشل التحقق من سلامة وبصمة SHA-256 للنسخة الاحتياطية؛ تم رفض الاستعادة.',
        });
        return;
      }

      const report = restoreBackupSnapshot(repo, snapshot, {
        mode: req.body.mode,
      });
      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        action: 'RESTORE_BACKUP_SNAPSHOT',
        targetCollection: 'financial_ledger',
        targetDocumentId: snapshot.checksumSha256,
        outcome: 'ALLOWED',
        reason: `mode=${report.mode};bookings=${report.reconciliation.checkedBookings};ledger=${report.reconciliation.totalLedgerEntries}`,
        createdAt: report.restoredAt,
      });
      res.json({ report });
    }
  );

  return router;
}
