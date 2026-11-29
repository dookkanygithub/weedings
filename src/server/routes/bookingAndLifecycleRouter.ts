import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { checkResourceAvailability } from '../../domain/availability.ts';
import { buildFrozenCancellationPolicy } from '../../domain/cancellationPolicy.ts';
import type {
  BookingAdjustmentRecord,
  BookingAgreementSnapshot,
  BookingAgreementSnapshotAddOn,
  BookingRecord,
  EventRecord,
  QuotationRecord,
  ResourceHoldRecord,
  ReviewRecord,
} from '../../domain/entities.ts';
import { Permission, UserRole } from '../../domain/rbac.ts';
import { isBookingTransitionAllowed } from '../../domain/stateMachines.ts';
import {
  acceptQuotationSchema,
  createBookingAdjustmentSchema,
  createDirectPackageBookingSchema,
  createEventSchema,
  createQuotationRequestSchema,
  createResourceHoldSchema,
  createReviewSchema,
  respondBookingAdjustmentSchema,
  suspendBusinessSchema,
  updateProductDecisionStatusSchema,
  vendorSubmitQuotationSchema,
} from '../../domain/validation.ts';
import type { TokenVerifier } from '../firebaseAdmin.ts';
import { enforceFivePointRbac } from '../middleware/rbacFivePoint.ts';
import { sensitiveMutationRateLimiter } from '../middleware/rateLimit.ts';
import { validateBody, validateParamId } from '../middleware/validateInput.ts';
import type { IDataRepository } from '../repositories/dataRepository.ts';
import {
  buildCairoIsoRange,
  checkProductDecisionApproved,
  dispatchLifecycleNotification,
} from '../services/notificationAndGovernance.ts';

export interface BookingLifecycleRouterDeps {
  repo: IDataRepository;
  tokenVerifier: TokenVerifier;
}

function maskPhone(phone: string | undefined): string {
  if (!phone || phone.length < 4) return '01••••••••';
  return `${phone.slice(0, 3)}••••••${phone.slice(-2)}`;
}

export function createBookingAndLifecycleRouter({
  repo,
  tokenVerifier,
}: BookingLifecycleRouterDeps): Router {
  const router = Router();

  // =========================================================================
  // 1. ATOMIC RESOURCE_HOLD (Lock, Release, and Background Expiry Sweep)
  // =========================================================================

  router.post(
    '/holds',
    sensitiveMutationRateLimiter,
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_RESOURCE_HOLD',
      targetCollection: 'resource_holds',
      requiredPermission: Permission.BOOKING_CREATE,
      requireVerifiedEmail: true,
    }),
    validateBody(createResourceHoldSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const holdPolicy = await checkProductDecisionApproved(repo, 'dec_04_atomic_hold_ttl');
      if (!holdPolicy.approved) {
        res.status(403).json({
          error: 'PRODUCT_DECISION_NOT_APPROVED',
          decisionId: 'dec_04_atomic_hold_ttl',
          messageAr: 'ميزة القفل المؤقت للموارد غير معتمدة حالياً في سجل القرارات.',
        });
        return;
      }

      const resource = await repo.getResourceById(req.body.resourceId);
      if (!resource) {
        res.status(404).json({ error: 'RESOURCE_NOT_FOUND', messageAr: 'المورد غير موجود.' });
        return;
      }

      const business = await repo.getBusinessById(resource.businessId);
      if (!business || business.status === 'SUSPENDED' || business.status === 'ARCHIVED') {
        res.status(403).json({
          error: 'BUSINESS_SUSPENDED',
          messageAr: 'النشاط التجاري موقوف أو غير متاح لاستقبال أقفال حجز جديدة.',
        });
        return;
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const expiresAt = new Date(now.getTime() + req.body.ttlMinutes * 60_000).toISOString();
      const range = buildCairoIsoRange(
        req.body.dateCairo,
        req.body.startTimeCairo,
        req.body.endTimeCairo,
        resource.bookingDurationMinutes
      );

      const hold: ResourceHoldRecord = {
        id: `hld_${crypto.randomUUID().slice(0, 12)}`,
        resourceId: resource.id,
        businessId: resource.businessId,
        holderUserId: ctx.user.id,
        startAtCairo: range.startAtCairo,
        endAtCairo: range.endAtCairo,
        expiresAt,
        holdType: req.body.holdType,
        status: 'ACTIVE',
        idempotencyKey: req.body.idempotencyKey,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const txResult = await repo.acquireResourceHoldAtomic({
        hold,
        dateCairo: req.body.dateCairo,
        startTimeCairo: req.body.startTimeCairo,
        endTimeCairo: req.body.endTimeCairo,
        guestCount: req.body.guestCount,
        nowIso,
      });

      if (!txResult.ok) {
        res.status(409).json({
          error: 'RESOURCE_CONFLICT',
          reasonCode: txResult.errorCode,
          messageAr: txResult.messageAr,
        });
        return;
      }

      // Post-commit side effects ONLY (outside retryable transaction body)
      if (!txResult.idempotentReplay) {
        await repo.appendAuditLog({
          id: `aud_${crypto.randomUUID()}`,
          actorUserId: ctx.user.id,
          actorPrimaryRole: ctx.user.primaryRole,
          businessId: resource.businessId,
          action: 'CREATE_RESOURCE_HOLD',
          targetCollection: 'resource_holds',
          targetDocumentId: txResult.hold.id,
          outcome: 'ALLOWED',
          newState: 'ACTIVE',
          createdAt: nowIso,
        });
      }

      res.status(txResult.idempotentReplay ? 200 : 201).json({
        hold: txResult.hold,
        idempotentReplay: txResult.idempotentReplay,
      });
    }
  );

  router.post(
    '/holds/:holdId/release',
    sensitiveMutationRateLimiter,
    validateParamId('holdId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'RELEASE_RESOURCE_HOLD',
      targetCollection: 'resource_holds',
      requiredPermission: Permission.BOOKING_READ_OWN,
      resolveResourceScope: async (req, r) => {
        const hold = await r.getResourceHoldById(String(req.params.holdId));
        if (!hold) return { found: false, id: String(req.params.holdId) };
        return {
          found: true,
          id: hold.id,
          businessId: hold.businessId,
          customerId: hold.holderUserId,
        };
      },
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const holdId = String(req.params.holdId);
      const hold = await repo.getResourceHoldById(holdId);
      if (!hold) {
        res.status(404).json({ error: 'HOLD_NOT_FOUND', messageAr: 'القفل غير موجود.' });
        return;
      }
      if (hold.status !== 'ACTIVE') {
        res.status(409).json({
          error: 'INVALID_STATE_TRANSITION',
          messageAr: 'لا يمكن تحرير قفل غير نشط.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const updated = await repo.updateResourceHold(holdId, {
        status: 'RELEASED',
        updatedAt: nowIso,
      });

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: hold.businessId,
        action: 'RELEASE_RESOURCE_HOLD',
        targetCollection: 'resource_holds',
        targetDocumentId: holdId,
        outcome: 'ALLOWED',
        previousState: hold.status,
        newState: 'RELEASED',
        createdAt: nowIso,
      });

      res.json({ hold: updated });
    }
  );

  router.post(
    '/admin/holds/sweep-expired',
    sensitiveMutationRateLimiter,
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'SWEEP_EXPIRED_HOLDS',
      targetCollection: 'resource_holds',
      requiredPermission: Permission.ADMIN_MODERATE,
      allowedPrimaryRoles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const nowIso = new Date().toISOString();
      const expired = await repo.sweepExpiredHolds(nowIso);

      for (const hold of expired) {
        await dispatchLifecycleNotification(repo, {
          recipientId: hold.holderUserId,
          businessId: hold.businessId,
          eventType: 'HOLD_EXPIRED',
          relatedEntityType: 'HOLD',
          relatedEntityId: hold.id,
          titleAr: 'انتهت صلاحية تجميد الموعد المؤقت',
          bodyAr: 'تم تحرير الموعد المؤقت تلقائياً بعد انتهاء المهلة الزمنية المحددة.',
        });
      }

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        action: 'SWEEP_EXPIRED_HOLDS',
        targetCollection: 'resource_holds',
        targetDocumentId: 'batch_sweep',
        outcome: 'ALLOWED',
        metadata: { sweptCount: expired.length },
        createdAt: nowIso,
      });

      res.json({ sweptCount: expired.length, expiredHolds: expired });
    }
  );

  // =========================================================================
  // 2. MULTI-BOOKING EVENT (WEDDING_PROJECT) & MY WEDDING DASHBOARD
  // =========================================================================

  router.post(
    '/events',
    sensitiveMutationRateLimiter,
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_EVENT',
      targetCollection: 'events',
      requiredPermission: Permission.BOOKING_CREATE,
      requireVerifiedEmail: true,
    }),
    validateBody(createEventSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const now = new Date().toISOString();
      const event: EventRecord = {
        id: `evt_${crypto.randomUUID().slice(0, 12)}`,
        customerId: ctx.user.id,
        titleAr: req.body.titleAr,
        eventType: req.body.eventType,
        eventDateCairo: `${req.body.eventDateCairo}T18:00:00+02:00`,
        governorateId: req.body.governorateId,
        cityId: req.body.cityId,
        estimatedGuests: req.body.estimatedGuests,
        createdAt: now,
        updatedAt: now,
      };
      await repo.createEvent(event);
      res.status(201).json({ event });
    }
  );

  router.get(
    '/events',
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_EVENTS',
      targetCollection: 'events',
      requiredPermission: Permission.BOOKING_READ_OWN,
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const events = await repo.listEventsByCustomer(ctx.user.id);
      res.json({ events });
    }
  );

  router.get(
    '/events/:eventId/dashboard',
    validateParamId('eventId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'READ_EVENT_DASHBOARD',
      targetCollection: 'events',
      requiredPermission: Permission.BOOKING_READ_OWN,
      resolveResourceScope: async (req, r) => {
        const evt = await r.getEventById(String(req.params.eventId));
        if (!evt) return { found: false, id: String(req.params.eventId) };
        return { found: true, id: evt.id, customerId: evt.customerId };
      },
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const eventId = String(req.params.eventId);
      const event = await repo.getEventById(eventId);
      if (!event) {
        res.status(404).json({ error: 'EVENT_NOT_FOUND', messageAr: 'المناسبة غير موجودة.' });
        return;
      }

      const bookings = await repo.listBookingsByEvent(eventId);
      const activeNonCancelled = bookings.filter(
        (b) => b.status !== 'CANCELLED_CUSTOMER' && b.status !== 'CANCELLED_VENDOR'
      );
      const totalBudgetEgp = activeNonCancelled.reduce((sum, b) => sum + b.totalEgp, 0);
      const totalPaidEgp = activeNonCancelled.reduce((sum, b) => sum + b.paidAmountEgp, 0);
      const totalDepositRequiredEgp = activeNonCancelled.reduce(
        (sum, b) => sum + b.depositRequiredEgp,
        0
      );

      const allQuotations = await repo.listQuotationsByCustomer(event.customerId);
      const quotations = allQuotations.filter((q) => q.eventId === eventId);

      const notifications = await repo.listNotificationsByRecipient(ctx.user.id);
      const adjustmentsByBooking = await Promise.all(
        bookings.map((b) => repo.listBookingAdjustmentsByBooking(b.id))
      );
      const pendingAdjustments = adjustmentsByBooking
        .flat()
        .filter((a) => a.status === 'PENDING_CUSTOMER' || a.status === 'PENDING_VENDOR');

      res.json({
        event,
        summary: {
          bookingsCount: bookings.length,
          activeBookingsCount: activeNonCancelled.length,
          confirmedCount: bookings.filter((b) => b.status === 'CONFIRMED').length,
          pendingCount: bookings.filter(
            (b) => b.status === 'PENDING_VENDOR' || b.status === 'AWAITING_DEPOSIT'
          ).length,
          adminReviewCount: bookings.filter((b) => b.status === 'ADMIN_REVIEW_REQUIRED').length,
          completedCount: bookings.filter((b) => b.status === 'COMPLETED').length,
          totalBudgetEgp,
          totalPaidEgp,
          totalDepositRequiredEgp,
          remainingBalanceEgp: Math.max(0, totalBudgetEgp - totalPaidEgp),
          currency: 'EGP',
        },
        bookings,
        quotations,
        pendingAdjustments,
        alerts: notifications.slice(0, 15),
      });
    }
  );

  // =========================================================================
  // 3. PATH A: DIRECT PACKAGE BOOKING (NO DUMMY QUOTATION + FROZEN SNAPSHOT)
  // =========================================================================

  router.post(
    '/bookings/direct',
    sensitiveMutationRateLimiter,
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_DIRECT_PACKAGE_BOOKING',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_CREATE,
      requireVerifiedEmail: true,
    }),
    validateBody(createDirectPackageBookingSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;

      const directGate = await checkProductDecisionApproved(repo, 'dec_02_direct_package_booking');
      if (!directGate.approved) {
        res.status(403).json({
          error: 'PRODUCT_DECISION_NOT_APPROVED',
          decisionId: 'dec_02_direct_package_booking',
          messageAr: 'ميزة الحجز المباشر للباقات غير معتمدة حالياً في سجل القرارات.',
        });
        return;
      }

      const event = await repo.getEventById(req.body.eventId);
      if (!event || event.customerId !== ctx.user.id) {
        res.status(403).json({
          error: 'FORBIDDEN_EVENT_OWNERSHIP',
          messageAr: 'المناسبة المحددة غير موجودة أو لا تخص حسابك.',
        });
        return;
      }

      const listing = await repo.getListingById(req.body.listingId);
      if (!listing || listing.status !== 'ACTIVE') {
        res.status(404).json({
          error: 'LISTING_NOT_FOUND',
          messageAr: 'العرض غير موجود أو غير متاح حالياً.',
        });
        return;
      }

      if (listing.cityId === 'city_10th_ramadan') {
        const cityGate = await checkProductDecisionApproved(
          repo,
          'dec_08_tenth_ramadan_expansion'
        );
        if (!cityGate.approved) {
          res.status(403).json({
            error: 'PRODUCT_DECISION_NOT_APPROVED',
            decisionId: 'dec_08_tenth_ramadan_expansion',
            messageAr: 'الحجز التجاري في مدينة العاشر من رمضان لم يُعتمد بعد في سجل القرارات.',
          });
          return;
        }
      }

      const [business, branch, pkg] = await Promise.all([
        repo.getBusinessById(listing.businessId),
        repo.getBranchById(listing.branchId),
        repo.getPackageById(req.body.packageId),
      ]);

      if (!business || business.status === 'SUSPENDED' || business.status === 'ARCHIVED') {
        res.status(403).json({
          error: 'BUSINESS_SUSPENDED',
          messageAr: 'النشاط التجاري موقوف حالياً ولا يمكن إنشاء حجوزات جديدة لديه.',
        });
        return;
      }
      if (!branch) {
        res.status(404).json({ error: 'BRANCH_NOT_FOUND', messageAr: 'الفرع غير موجود.' });
        return;
      }
      if (!pkg || pkg.status !== 'ACTIVE' || pkg.listingId !== listing.id) {
        res.status(400).json({
          error: 'INVALID_PACKAGE',
          messageAr: 'الباقة المحددة غير فعالة أو لا تنتمي لهذا العرض.',
        });
        return;
      }

      const pkgVersion = await repo.getPackageVersionById(pkg.currentVersionId);
      if (!pkgVersion) {
        res.status(404).json({
          error: 'PACKAGE_VERSION_NOT_FOUND',
          messageAr: 'إصدار الباقة غير موجود.',
        });
        return;
      }

      let resourceSnapshot: BookingAgreementSnapshot['resourceSnapshot'];
      let durationMinutes = pkgVersion.durationMinutes;
      if (req.body.resourceId) {
        const resource = await repo.getResourceById(req.body.resourceId);
        if (!resource || resource.listingId !== listing.id) {
          res.status(400).json({
            error: 'INVALID_RESOURCE',
            messageAr: 'المورد المحدد لا يتبع هذا العرض.',
          });
          return;
        }
        durationMinutes = resource.bookingDurationMinutes;
        resourceSnapshot = {
          resourceId: resource.id,
          nameAr: resource.nameAr,
          resourceType: resource.resourceType,
        };
      }

      const pkgAddOnMappings = await repo.listPackageAddOnsByPackage(pkg.id);
      const snapshotAddOns: BookingAgreementSnapshotAddOn[] = [];
      let addOnsTotalEgp = 0;

      for (const sel of req.body.selectedAddOns as { addOnId: string; quantity: number }[]) {
        const mapping = pkgAddOnMappings.find((m) => m.addOnId === sel.addOnId);
        const addOn = await repo.getAddOnById(sel.addOnId);
        if (!addOn || addOn.businessId !== business.id || addOn.status !== 'ACTIVE') {
          res.status(400).json({
            error: 'INVALID_ADD_ON',
            messageAr: `الإضافة (${sel.addOnId}) غير صالحة أو لا تتبع هذا النشاط.`,
          });
          return;
        }
        const unitPriceEgp = mapping?.overridePriceEgp ?? addOn.priceEgp;
        const lineTotal = unitPriceEgp * sel.quantity;
        addOnsTotalEgp += lineTotal;
        snapshotAddOns.push({
          addOnId: addOn.id,
          nameAr: addOn.nameAr,
          unitPriceEgp,
          quantity: sel.quantity,
          totalEgp: lineTotal,
          isVenueManaged: addOn.isVenueManaged,
          sellerParty: addOn.sellerParty,
          sellerNameAr: addOn.sellerNameAr,
          executorParty: addOn.executorParty,
          executorNameAr: addOn.executorNameAr,
          liablePartyToCustomer: addOn.liablePartyToCustomer,
          liablePartyNameAr: addOn.liablePartyNameAr,
        });
      }

      const basePriceEgp = pkgVersion.priceEgp;
      const subtotalEgp = basePriceEgp + addOnsTotalEgp;
      const totalEgp = subtotalEgp;
      const depositRequiredEgp = Math.round((totalEgp * pkgVersion.depositPercent) / 100);
      const nowIso = new Date().toISOString();
      const range = buildCairoIsoRange(
        req.body.dateCairo,
        req.body.startTimeCairo,
        req.body.endTimeCairo,
        durationMinutes
      );

      const bookingId = `bkg_${crypto.randomUUID().slice(0, 12)}`;
      const frozenPolicy = buildFrozenCancellationPolicy(listing.category, nowIso);
      const cancellationPolicyAr = req.body.cancellationPolicyAr ?? frozenPolicy.summaryAr;

      const agreementSnapshot: BookingAgreementSnapshot = {
        snapshotVersion: 1,
        capturedAt: nowIso,
        bookingSource: 'DIRECT_PACKAGE',
        business: {
          id: business.id,
          tradeNameAr: business.tradeNameAr,
          category: business.category,
        },
        branch: {
          id: branch.id,
          nameAr: branch.nameAr,
          districtAr: branch.districtAr,
          addressAr: branch.addressAr,
        },
        listing: {
          id: listing.id,
          titleAr: listing.titleAr,
          category: listing.category,
        },
        packageSnapshot: {
          packageId: pkg.id,
          packageNameAr: pkg.nameAr,
          versionId: pkgVersion.id,
          versionNumber: pkgVersion.versionNumber,
          pricingMode: pkgVersion.pricingMode,
          priceEgp: pkgVersion.priceEgp,
          depositPercent: pkgVersion.depositPercent,
          includedCapacity: pkgVersion.includedCapacity,
          durationMinutes: pkgVersion.durationMinutes,
          deliverablesAr: [...pkgVersion.deliverablesAr],
          termsAr: pkgVersion.termsAr,
        },
        addOns: snapshotAddOns,
        resourceSnapshot,
        schedule: {
          eventDateCairo: range.eventDateCairo,
          startAtCairo: range.startAtCairo,
          endAtCairo: range.endAtCairo,
          guestCount: req.body.guestCount,
          timezone: 'Africa/Cairo',
        },
        pricing: {
          basePriceEgp,
          addOnsTotalEgp,
          subtotalEgp,
          discountEgp: 0,
          totalEgp,
          depositRequiredEgp,
          currency: 'EGP',
        },
        cancellationPolicyAr,
        cancellationPolicy: frozenPolicy,
        termsAr: pkgVersion.termsAr,
      };

      const booking: BookingRecord = {
        id: bookingId,
        eventId: event.id,
        customerId: ctx.user.id,
        businessId: business.id,
        branchId: branch.id,
        listingId: listing.id,
        packageVersionId: pkgVersion.id,
        resourceId: req.body.resourceId,
        holdId: req.body.holdId,
        bookingSource: 'DIRECT_PACKAGE',
        eventDateCairo: range.eventDateCairo,
        startAtCairo: range.startAtCairo,
        endAtCairo: range.endAtCairo,
        guestCount: req.body.guestCount,
        subtotalEgp,
        discountEgp: 0,
        totalEgp,
        depositRequiredEgp,
        paidAmountEgp: 0,
        currency: 'EGP',
        status: 'PENDING_VENDOR',
        paymentStatus: 'PENDING',
        disputeStatus: 'NONE',
        cancellationPolicyAr,
        rescheduleCount: 0,
        financialSummary: {
          agreedTotalEgp: totalEgp,
          collectedOnlineEgp: 0,
          paidDirectOffPlatformEgp: 0,
          refundedEgp: 0,
          commissionEgp: 0,
          gatewayFeeEgp: 0,
          vendorNetReceivableEgp: 0,
          settledToVendorEgp: 0,
          remainingCustomerBalanceEgp: totalEgp,
          lastReconciledAt: nowIso,
        },
        agreementSnapshot,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const txResult = await repo.createBookingAtomic({
        booking,
        dateCairo: req.body.dateCairo,
        startTimeCairo: req.body.startTimeCairo,
        endTimeCairo: req.body.endTimeCairo,
        guestCount: req.body.guestCount,
        existingHoldId: req.body.holdId,
        idempotencyKey: req.body.idempotencyKey,
        nowIso,
      });

      if (!txResult.ok) {
        res.status(409).json({
          error: txResult.errorCode,
          messageAr: txResult.messageAr,
        });
        return;
      }

      if (!txResult.idempotentReplay) {
        await repo.appendAuditLog({
          id: `aud_${crypto.randomUUID()}`,
          actorUserId: ctx.user.id,
          actorPrimaryRole: ctx.user.primaryRole,
          businessId: business.id,
          action: 'CREATE_DIRECT_PACKAGE_BOOKING',
          targetCollection: 'bookings',
          targetDocumentId: txResult.booking.id,
          outcome: 'ALLOWED',
          newState: txResult.booking.status,
          createdAt: nowIso,
        });

        await Promise.all([
          dispatchLifecycleNotification(repo, {
            recipientId: ctx.user.id,
            businessId: business.id,
            eventType: 'BOOKING_CREATED',
            relatedEntityType: 'BOOKING',
            relatedEntityId: txResult.booking.id,
            titleAr: 'تم استلام طلب الحجز المباشر',
            bodyAr: `تم إنشاء حجز باقة "${pkg.nameAr}" لدى "${business.tradeNameAr}" بقيمة ${totalEgp} EGP.`,
          }),
          dispatchLifecycleNotification(repo, {
            recipientId: business.ownerUserId,
            businessId: business.id,
            eventType: 'BOOKING_RECEIVED',
            relatedEntityType: 'BOOKING',
            relatedEntityId: txResult.booking.id,
            titleAr: 'طلب حجز جديد على باقة معتمدة',
            bodyAr: `وصلك طلب حجز جديد (#${txResult.booking.id}) بمبلغ ${totalEgp} EGP.`,
          }),
        ]);
      }

      res.status(txResult.idempotentReplay ? 200 : 201).json({
        booking: txResult.booking,
        hold: txResult.hold,
        idempotentReplay: txResult.idempotentReplay,
      });
    }
  );

  // =========================================================================
  // 4. PATH B: QUOTATION FLOW (REQUEST -> VENDOR QUOTE -> ACCEPT TO BOOKING)
  // =========================================================================

  router.get('/quotations', async (req: Request, res: Response) => {
    const businessId =
      typeof req.query.businessId === 'string' ? req.query.businessId : undefined;

    if (businessId) {
      return enforceFivePointRbac(repo, tokenVerifier, {
        action: 'LIST_BUSINESS_QUOTATIONS',
        targetCollection: 'quotations',
        requiredPermission: Permission.BOOKING_READ_BUSINESS,
        requireBusinessMembership: true,
        resolveBusinessId: () => businessId,
      })(req, res, async () => {
        const quotations = await repo.listQuotationsByBusiness(businessId);
        res.json({ quotations });
      });
    }

    return enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_OWN_QUOTATIONS',
      targetCollection: 'quotations',
      requiredPermission: Permission.BOOKING_READ_OWN,
    })(req, res, async () => {
      const ctx = req.securityContext!;
      const quotations = await repo.listQuotationsByCustomer(ctx.user.id);
      res.json({ quotations });
    });
  });

  router.post(
    '/quotations',
    sensitiveMutationRateLimiter,
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'REQUEST_QUOTATION',
      targetCollection: 'quotations',
      requiredPermission: Permission.BOOKING_CREATE,
      requireVerifiedEmail: true,
    }),
    validateBody(createQuotationRequestSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;

      const quoteGate = await checkProductDecisionApproved(repo, 'dec_03_custom_quotation_flow');
      if (!quoteGate.approved) {
        res.status(403).json({
          error: 'PRODUCT_DECISION_NOT_APPROVED',
          decisionId: 'dec_03_custom_quotation_flow',
          messageAr: 'مسار طلب عروض الأسعار غير معتمد حالياً في سجل القرارات.',
        });
        return;
      }

      const business = await repo.getBusinessById(req.body.businessId);
      if (!business || business.status === 'SUSPENDED' || business.status === 'ARCHIVED') {
        res.status(403).json({
          error: 'BUSINESS_SUSPENDED',
          messageAr: 'النشاط التجاري موقوف حالياً ولا يستقبل طلبات عروض أسعار.',
        });
        return;
      }

      const listing = await repo.getListingById(req.body.listingId);
      if (!listing || listing.businessId !== business.id) {
        res.status(400).json({
          error: 'INVALID_LISTING',
          messageAr: 'العرض غير موجود أو لا يتبع النشاط التجاري المحدد.',
        });
        return;
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const range = buildCairoIsoRange(req.body.dateCairo, req.body.startTimeCairo, req.body.endTimeCairo);

      const quotation: QuotationRecord = {
        id: `quo_${crypto.randomUUID().slice(0, 12)}`,
        eventId: req.body.eventId,
        customerId: ctx.user.id,
        businessId: business.id,
        branchId: listing.branchId,
        listingId: listing.id,
        resourceId: req.body.resourceId,
        createdByUserId: ctx.user.id,
        eventDateCairo: range.eventDateCairo,
        startAtCairo: range.startAtCairo,
        endAtCairo: range.endAtCairo,
        guestCount: req.body.guestCount,
        requestedNotesAr: req.body.requestedNotesAr,
        quotedTotalEgp: 0,
        validUntilCairo: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
        notesAr: req.body.requestedNotesAr,
        status: 'REQUESTED',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await repo.createQuotation(quotation);
      await dispatchLifecycleNotification(repo, {
        recipientId: business.ownerUserId,
        businessId: business.id,
        eventType: 'QUOTATION_REQUESTED',
        relatedEntityType: 'QUOTATION',
        relatedEntityId: quotation.id,
        titleAr: 'طلب عرض سعر مخصص جديد',
        bodyAr: `طلب العميل عرض سعر على "${listing.titleAr}" بتاريخ ${req.body.dateCairo}.`,
      });

      res.status(201).json({ quotation });
    }
  );

  router.patch(
    '/quotations/:quotationId/quote',
    sensitiveMutationRateLimiter,
    validateParamId('quotationId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'SUBMIT_QUOTATION_OFFER',
      targetCollection: 'quotations',
      requiredPermission: Permission.QUOTATION_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) =>
        typeof req.headers['x-business-id'] === 'string'
          ? req.headers['x-business-id']
          : typeof req.query.businessId === 'string'
            ? req.query.businessId
            : undefined,
      resolveResourceScope: async (req, r) => {
        const q = await r.getQuotationById(String(req.params.quotationId));
        if (!q) return { found: false, id: String(req.params.quotationId) };
        return { found: true, id: q.id, businessId: q.businessId, branchId: q.branchId };
      },
    }),
    validateBody(vendorSubmitQuotationSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const quotationId = String(req.params.quotationId);
      const current = await repo.getQuotationById(quotationId);
      if (!current) {
        res.status(404).json({ error: 'QUOTATION_NOT_FOUND', messageAr: 'عرض السعر غير موجود.' });
        return;
      }
      if (current.status === 'ACCEPTED' || current.status === 'REJECTED') {
        res.status(409).json({
          error: 'INVALID_STATE_TRANSITION',
          messageAr: 'لا يمكن تعديل عرض سعر تم قبوله أو رفضه.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const updated = await repo.updateQuotation(quotationId, {
        quotedTotalEgp: req.body.quotedTotalEgp,
        validUntilCairo: req.body.validUntilCairo,
        notesAr: req.body.notesAr,
        lineItems: req.body.lineItems,
        status: 'SENT',
        updatedAt: nowIso,
      });

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: current.businessId,
        action: 'SUBMIT_QUOTATION_OFFER',
        targetCollection: 'quotations',
        targetDocumentId: quotationId,
        outcome: 'ALLOWED',
        previousState: current.status,
        newState: 'SENT',
        createdAt: nowIso,
      });

      await dispatchLifecycleNotification(repo, {
        recipientId: current.customerId,
        businessId: current.businessId,
        eventType: 'QUOTATION_SENT',
        relatedEntityType: 'QUOTATION',
        relatedEntityId: quotationId,
        titleAr: 'وصلك عرض سعر مخصص',
        bodyAr: `تم إرسال عرض سعر بقيمة ${req.body.quotedTotalEgp} EGP. يمكنك مراجعته وقبوله لتحويله إلى حجز.`,
      });

      res.json({ quotation: updated });
    }
  );

  router.post(
    '/quotations/:quotationId/accept',
    sensitiveMutationRateLimiter,
    validateParamId('quotationId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'ACCEPT_QUOTATION_TO_BOOKING',
      targetCollection: 'quotations',
      requiredPermission: Permission.BOOKING_CREATE,
      requireVerifiedEmail: true,
      resolveResourceScope: async (req, r) => {
        const q = await r.getQuotationById(String(req.params.quotationId));
        if (!q) return { found: false, id: String(req.params.quotationId) };
        return { found: true, id: q.id, customerId: q.customerId, businessId: q.businessId };
      },
    }),
    validateBody(acceptQuotationSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const quotationId = String(req.params.quotationId);
      const quotation = await repo.getQuotationById(quotationId);
      if (!quotation) {
        res.status(404).json({ error: 'QUOTATION_NOT_FOUND', messageAr: 'عرض السعر غير موجود.' });
        return;
      }

      if (quotation.status !== 'SENT') {
        res.status(409).json({
          error: 'INVALID_STATE_TRANSITION',
          messageAr: 'لا يمكن قبول عرض سعر إلا إذا كان في حالة SENT.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      if (new Date(quotation.validUntilCairo).getTime() <= Date.now()) {
        await repo.updateQuotation(quotationId, { status: 'EXPIRED', updatedAt: nowIso });
        res.status(409).json({
          error: 'QUOTATION_EXPIRED',
          messageAr: 'انتهت صلاحية عرض السعر المخصص.',
        });
        return;
      }

      const business = await repo.getBusinessById(quotation.businessId);
      if (!business || business.status === 'SUSPENDED' || business.status === 'ARCHIVED') {
        res.status(403).json({
          error: 'BUSINESS_SUSPENDED',
          messageAr: 'النشاط التجاري موقوف حالياً ولا يمكن تحويل عرض السعر إلى حجز.',
        });
        return;
      }

      const event = await repo.getEventById(req.body.eventId);
      if (!event || event.customerId !== ctx.user.id) {
        res.status(403).json({
          error: 'FORBIDDEN_EVENT_OWNERSHIP',
          messageAr: 'المناسبة المحددة غير موجودة أو لا تخص حسابك.',
        });
        return;
      }

      const listing = quotation.listingId ? await repo.getListingById(quotation.listingId) : null;
      const branch = quotation.branchId ? await repo.getBranchById(quotation.branchId) : null;
      const resource = quotation.resourceId ? await repo.getResourceById(quotation.resourceId) : null;

      const totalEgp = quotation.quotedTotalEgp;
      const depositRequiredEgp = Math.round(totalEgp * 0.25);
      const bookingId = `bkg_${crypto.randomUUID().slice(0, 12)}`;
      const frozenPolicy = buildFrozenCancellationPolicy(listing?.category ?? business.category, nowIso);
      const cancellationPolicyAr = frozenPolicy.summaryAr;

      const agreementSnapshot: BookingAgreementSnapshot = {
        snapshotVersion: 1,
        capturedAt: nowIso,
        bookingSource: 'QUOTATION',
        business: {
          id: business.id,
          tradeNameAr: business.tradeNameAr,
          category: business.category,
        },
        branch: {
          id: branch?.id ?? quotation.branchId ?? 'br_unknown',
          nameAr: branch?.nameAr ?? 'الفرع الرئيسي',
          districtAr: branch?.districtAr ?? 'الزقازيق',
          addressAr: branch?.addressAr ?? 'الزقازيق - الشرقية',
        },
        listing: {
          id: listing?.id ?? quotation.listingId ?? 'lst_unknown',
          titleAr: listing?.titleAr ?? 'خدمة بعرض سعر مخصص',
          category: listing?.category ?? business.category,
        },
        quotationSnapshot: {
          quotationId: quotation.id,
          quotedTotalEgp: quotation.quotedTotalEgp,
          notesAr: quotation.notesAr,
          validUntilCairo: quotation.validUntilCairo,
        },
        addOns: [],
        resourceSnapshot: resource
          ? {
              resourceId: resource.id,
              nameAr: resource.nameAr,
              resourceType: resource.resourceType,
            }
          : undefined,
        schedule: {
          eventDateCairo: quotation.eventDateCairo ?? event.eventDateCairo,
          startAtCairo: quotation.startAtCairo,
          endAtCairo: quotation.endAtCairo,
          guestCount: quotation.guestCount,
          timezone: 'Africa/Cairo',
        },
        pricing: {
          basePriceEgp: totalEgp,
          addOnsTotalEgp: 0,
          subtotalEgp: totalEgp,
          discountEgp: 0,
          totalEgp,
          depositRequiredEgp,
          currency: 'EGP',
        },
        cancellationPolicyAr,
        cancellationPolicy: frozenPolicy,
        termsAr: quotation.notesAr,
      };

      const booking: BookingRecord = {
        id: bookingId,
        eventId: event.id,
        customerId: ctx.user.id,
        businessId: business.id,
        branchId: branch?.id ?? quotation.branchId ?? 'br_default',
        listingId: listing?.id ?? quotation.listingId ?? 'lst_default',
        resourceId: quotation.resourceId,
        quotationId: quotation.id,
        bookingSource: 'QUOTATION',
        eventDateCairo: quotation.eventDateCairo ?? event.eventDateCairo,
        startAtCairo: quotation.startAtCairo,
        endAtCairo: quotation.endAtCairo,
        guestCount: quotation.guestCount,
        subtotalEgp: totalEgp,
        discountEgp: 0,
        totalEgp,
        depositRequiredEgp,
        paidAmountEgp: 0,
        currency: 'EGP',
        status: 'AWAITING_DEPOSIT',
        paymentStatus: 'PENDING',
        disputeStatus: 'NONE',
        cancellationPolicyAr,
        rescheduleCount: 0,
        financialSummary: {
          agreedTotalEgp: totalEgp,
          collectedOnlineEgp: 0,
          paidDirectOffPlatformEgp: 0,
          refundedEgp: 0,
          commissionEgp: 0,
          gatewayFeeEgp: 0,
          vendorNetReceivableEgp: 0,
          settledToVendorEgp: 0,
          remainingCustomerBalanceEgp: totalEgp,
          lastReconciledAt: nowIso,
        },
        agreementSnapshot,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const txResult = await repo.createBookingAtomic({
        booking,
        dateCairo: (quotation.eventDateCairo ?? event.eventDateCairo).slice(0, 10),
        guestCount: quotation.guestCount,
        idempotencyKey: req.body.idempotencyKey,
        nowIso,
      });

      if (!txResult.ok) {
        res.status(409).json({ error: txResult.errorCode, messageAr: txResult.messageAr });
        return;
      }

      const updatedQuotation = await repo.updateQuotation(quotation.id, {
        status: 'ACCEPTED',
        convertedBookingId: txResult.booking.id,
        bookingId: txResult.booking.id,
        acceptedAt: nowIso,
        updatedAt: nowIso,
      });

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: business.id,
        action: 'ACCEPT_QUOTATION_TO_BOOKING',
        targetCollection: 'quotations',
        targetDocumentId: quotation.id,
        outcome: 'ALLOWED',
        previousState: 'SENT',
        newState: 'ACCEPTED',
        createdAt: nowIso,
      });

      await dispatchLifecycleNotification(repo, {
        recipientId: business.ownerUserId,
        businessId: business.id,
        eventType: 'QUOTATION_ACCEPTED',
        relatedEntityType: 'BOOKING',
        relatedEntityId: txResult.booking.id,
        titleAr: 'تم قبول عرض السعر وتحويله لحجز',
        bodyAr: `قبل العميل عرض السعر (#${quotation.id}) وتم إنشاء الحجز (#${txResult.booking.id}).`,
      });

      res.status(201).json({
        quotation: updatedQuotation,
        booking: txResult.booking,
        hold: txResult.hold,
      });
    }
  );

  // =========================================================================
  // 5. IMMUTABLE SNAPSHOT GUARD & MUTUAL BOOKING_ADJUSTMENT
  // =========================================================================

  router.patch(
    '/bookings/:bookingId/snapshot',
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'ATTEMPT_MUTATE_SNAPSHOT',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_READ_OWN,
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        action: 'ATTEMPT_MUTATE_SNAPSHOT',
        targetCollection: 'bookings',
        targetDocumentId: bookingId,
        outcome: 'DENIED_403',
        reason: 'IMMUTABLE_AGREEMENT_SNAPSHOT',
        createdAt: new Date().toISOString(),
      });
      res.status(403).json({
        error: 'IMMUTABLE_AGREEMENT_SNAPSHOT',
        messageAr:
          'ممنوع: نسخة الاتفاق المجمدة (agreementSnapshot) غير قابلة للتعديل المباشر. استخدم مسار تعديل الحجز (BOOKING_ADJUSTMENT) بموافقة الطرفين.',
      });
    }
  );

  router.get(
    '/bookings/:bookingId/adjustments',
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_BOOKING_ADJUSTMENTS',
      targetCollection: 'booking_adjustments',
      requiredPermission: Permission.BOOKING_READ_OWN,
      resolveResourceScope: async (req, r) => {
        const b = await r.getBookingById(String(req.params.bookingId));
        if (!b) return { found: false, id: String(req.params.bookingId) };
        return {
          found: true,
          id: b.id,
          businessId: b.businessId,
          branchId: b.branchId,
          customerId: b.customerId,
        };
      },
    }),
    async (req: Request, res: Response) => {
      const adjustments = await repo.listBookingAdjustmentsByBooking(
        String(req.params.bookingId)
      );
      res.json({ adjustments });
    }
  );

  router.post(
    '/bookings/:bookingId/adjustments',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_BOOKING_ADJUSTMENT',
      targetCollection: 'booking_adjustments',
      requiredPermission: Permission.BOOKING_READ_OWN,
      requireVerifiedEmail: true,
      resolveResourceScope: async (req, r) => {
        const b = await r.getBookingById(String(req.params.bookingId));
        if (!b) return { found: false, id: String(req.params.bookingId) };
        return {
          found: true,
          id: b.id,
          businessId: b.businessId,
          branchId: b.branchId,
          customerId: b.customerId,
        };
      },
    }),
    validateBody(createBookingAdjustmentSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      if (
        booking.status === 'COMPLETED' ||
        booking.status === 'CANCELLED_CUSTOMER' ||
        booking.status === 'CANCELLED_VENDOR'
      ) {
        res.status(409).json({
          error: 'TERMINAL_BOOKING_STATE',
          messageAr: 'لا يمكن طلب تعديل على حجز منتهٍ أو ملغي.',
        });
        return;
      }

      const adjDecision = await checkProductDecisionApproved(
        repo,
        'dec_06_booking_adjustment_mutual_consent'
      );
      if (!adjDecision.approved) {
        res.status(403).json({
          error: 'PRODUCT_DECISION_NOT_APPROVED',
          decisionId: 'dec_06_booking_adjustment_mutual_consent',
          messageAr: 'تعديلات الحجز موقوفة بقرار إداري في سجل القرارات.',
        });
        return;
      }

      const isCustomer = booking.customerId === ctx.user.id && !ctx.businessMember;
      const proposedByRole: 'CUSTOMER' | 'VENDOR' = isCustomer ? 'CUSTOMER' : 'VENDOR';

      const proposed = req.body.proposedChanges;
      const requiresAvailabilityRecheck = Boolean(
        proposed?.newEventDateCairo ||
          proposed?.newStartTimeCairo ||
          proposed?.newEndTimeCairo ||
          proposed?.newResourceId ||
          typeof proposed?.guestCountDelta === 'number'
      );

      const nowIso = new Date().toISOString();
      const adjustment: BookingAdjustmentRecord = {
        id: `adj_${crypto.randomUUID().slice(0, 12)}`,
        bookingId: booking.id,
        businessId: booking.businessId,
        createdByUserId: ctx.user.id,
        proposedByRole,
        adjustmentType: req.body.adjustmentType,
        proposedChanges: proposed,
        amountDeltaEgp: req.body.amountDeltaEgp,
        reasonAr: req.body.reasonAr,
        customerApproved: proposedByRole === 'CUSTOMER',
        vendorApproved: proposedByRole === 'VENDOR',
        requiresAvailabilityRecheck,
        status: proposedByRole === 'CUSTOMER' ? 'PENDING_VENDOR' : 'PENDING_CUSTOMER',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await repo.createBookingAdjustment(adjustment);
      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: booking.businessId,
        action: 'CREATE_BOOKING_ADJUSTMENT',
        targetCollection: 'booking_adjustments',
        targetDocumentId: adjustment.id,
        outcome: 'ALLOWED',
        newState: adjustment.status,
        reason: req.body.reasonAr,
        createdAt: nowIso,
      });

      const business = await repo.getBusinessById(booking.businessId);
      const notifyTarget =
        proposedByRole === 'CUSTOMER' ? (business?.ownerUserId ?? booking.businessId) : booking.customerId;
      await dispatchLifecycleNotification(repo, {
        recipientId: notifyTarget,
        businessId: booking.businessId,
        eventType: 'ADJUSTMENT_REQUESTED',
        relatedEntityType: 'ADJUSTMENT',
        relatedEntityId: adjustment.id,
        titleAr: 'طلب تعديل على الحجز يتطلب موافقتك',
        bodyAr: `${req.body.reasonAr} (أثر مالي: ${req.body.amountDeltaEgp} EGP).`,
      });

      res.status(201).json({ adjustment });
    }
  );

  router.post(
    '/bookings/:bookingId/adjustments/:adjustmentId/respond',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    validateParamId('adjustmentId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'RESPOND_BOOKING_ADJUSTMENT',
      targetCollection: 'booking_adjustments',
      requiredPermission: Permission.BOOKING_READ_OWN,
      requireVerifiedEmail: true,
      resolveResourceScope: async (req, r) => {
        const b = await r.getBookingById(String(req.params.bookingId));
        if (!b) return { found: false, id: String(req.params.bookingId) };
        return {
          found: true,
          id: b.id,
          businessId: b.businessId,
          branchId: b.branchId,
          customerId: b.customerId,
        };
      },
    }),
    validateBody(respondBookingAdjustmentSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const adjustmentId = String(req.params.adjustmentId);
      const [booking, adjustment] = await Promise.all([
        repo.getBookingById(bookingId),
        repo.getBookingAdjustmentById(adjustmentId),
      ]);

      if (!booking || !adjustment || adjustment.bookingId !== booking.id) {
        res.status(404).json({ error: 'ADJUSTMENT_NOT_FOUND', messageAr: 'طلب التعديل غير موجود.' });
        return;
      }

      if (adjustment.status === 'APPROVED' || adjustment.status === 'REJECTED') {
        res.status(409).json({
          error: 'ADJUSTMENT_ALREADY_RESOLVED',
          messageAr: 'تم البت في طلب التعديل مسبقاً.',
        });
        return;
      }

      // Enforce mutual counterparty authority
      const isCustomer = booking.customerId === ctx.user.id && !ctx.businessMember;
      if (adjustment.status === 'PENDING_CUSTOMER' && !isCustomer && ctx.user.primaryRole !== UserRole.SUPER_ADMIN) {
        res.status(403).json({
          error: 'AWAITING_CUSTOMER_APPROVAL',
          messageAr: 'مطلوب موافقة العميل صاحب الحجز على هذا التعديل.',
        });
        return;
      }
      if (
        adjustment.status === 'PENDING_VENDOR' &&
        isCustomer &&
        ctx.user.primaryRole !== UserRole.SUPER_ADMIN
      ) {
        res.status(403).json({
          error: 'AWAITING_VENDOR_APPROVAL',
          messageAr: 'مطلوب موافقة مقدم الخدمة على هذا التعديل.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      if (req.body.decision === 'REJECTED') {
        const rejected = await repo.updateBookingAdjustment(adjustment.id, {
          status: 'REJECTED',
          resolvedByUserId: ctx.user.id,
          resolvedAt: nowIso,
          updatedAt: nowIso,
        });
        await repo.appendAuditLog({
          id: `aud_${crypto.randomUUID()}`,
          actorUserId: ctx.user.id,
          actorPrimaryRole: ctx.user.primaryRole,
          businessId: booking.businessId,
          action: 'REJECT_BOOKING_ADJUSTMENT',
          targetCollection: 'booking_adjustments',
          targetDocumentId: adjustment.id,
          outcome: 'ALLOWED',
          previousState: adjustment.status,
          newState: 'REJECTED',
          reason: req.body.reasonAr ?? adjustment.reasonAr,
          createdAt: nowIso,
        });
        res.json({ adjustment: rejected, booking });
        return;
      }

      // APPROVED: Re-check availability & atomic hold if resource/schedule/capacity changed
      const changes = adjustment.proposedChanges;
      const targetResourceId = changes?.newResourceId ?? booking.resourceId;
      const targetDate = changes?.newEventDateCairo ?? booking.eventDateCairo.slice(0, 10);
      const targetGuestCount =
        typeof changes?.guestCountDelta === 'number'
          ? (booking.guestCount ?? 0) + changes.guestCountDelta
          : booking.guestCount;
      const newRange =
        changes?.newEventDateCairo || changes?.newStartTimeCairo || changes?.newEndTimeCairo
          ? buildCairoIsoRange(
              targetDate,
              changes?.newStartTimeCairo ?? '18:00',
              changes?.newEndTimeCairo
            )
          : undefined;

      if (targetResourceId && adjustment.requiresAvailabilityRecheck) {
        const resource = await repo.getResourceById(targetResourceId);
        if (!resource) {
          res.status(404).json({ error: 'RESOURCE_NOT_FOUND', messageAr: 'المورد المطلوب غير موجود.' });
          return;
        }
        const [existingBookings, existingHolds] = await Promise.all([
          repo.listBookingsByResource(resource.id),
          repo.listResourceHoldsByResource(resource.id),
        ]);
        const avail = checkResourceAvailability({
          resource,
          dateCairo: targetDate,
          startTimeCairo: changes?.newStartTimeCairo,
          endTimeCairo: changes?.newEndTimeCairo,
          guestCount: targetGuestCount,
          existingBookings,
          existingHolds,
          excludeBookingId: booking.id,
          excludeHoldId: booking.holdId,
          nowIso,
        });
        if (!avail.available) {
          res.status(409).json({
            error: avail.reasonCode,
            messageAr: avail.reasonAr,
          });
          return;
        }
      }

      const updatedTotalEgp = Math.max(0, booking.totalEgp + adjustment.amountDeltaEgp);
      // Controlled update: preserves frozen booking.agreementSnapshot & original subtotalEgp
      const updatedBooking = await repo.updateBookingControlled(booking.id, {
        resourceId: targetResourceId,
        eventDateCairo: newRange?.eventDateCairo ?? booking.eventDateCairo,
        startAtCairo: newRange?.startAtCairo ?? booking.startAtCairo,
        endAtCairo: newRange?.endAtCairo ?? booking.endAtCairo,
        guestCount: targetGuestCount,
        totalEgp: updatedTotalEgp,
        updatedAt: nowIso,
      });

      const approved = await repo.updateBookingAdjustment(adjustment.id, {
        customerApproved: true,
        vendorApproved: true,
        status: 'APPROVED',
        resolvedByUserId: ctx.user.id,
        resolvedAt: nowIso,
        updatedAt: nowIso,
      });

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: booking.businessId,
        action: 'APPROVE_BOOKING_ADJUSTMENT',
        targetCollection: 'booking_adjustments',
        targetDocumentId: adjustment.id,
        outcome: 'ALLOWED',
        previousState: adjustment.status,
        newState: 'APPROVED',
        reason: req.body.reasonAr ?? adjustment.reasonAr,
        createdAt: nowIso,
      });

      await dispatchLifecycleNotification(repo, {
        recipientId: adjustment.createdByUserId,
        businessId: booking.businessId,
        eventType: 'ADJUSTMENT_APPROVED',
        relatedEntityType: 'BOOKING',
        relatedEntityId: booking.id,
        titleAr: 'تم اعتماد تعديل الحجز بموافقة الطرفين',
        bodyAr: `تم تحديث إجمالي الحجز الحالي إلى ${updatedTotalEgp} EGP مع الاحتفاظ بنسخة الاتفاق الأصلية.`,
      });

      res.json({ adjustment: approved, booking: updatedBooking });
    }
  );

  // =========================================================================
  // 6. VENDOR SUSPENSION & PRODUCT DECISIONS REGISTER (10 DECISIONS)
  // =========================================================================

  router.post(
    '/admin/businesses/:businessId/suspend',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'SUSPEND_OR_REACTIVATE_BUSINESS',
      targetCollection: 'businesses',
      requiredPermission: Permission.ADMIN_MODERATE,
      allowedPrimaryRoles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
      requireVerifiedEmail: true,
    }),
    validateBody(suspendBusinessSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const business = await repo.getBusinessById(businessId);
      if (!business) {
        res.status(404).json({ error: 'BUSINESS_NOT_FOUND', messageAr: 'النشاط التجاري غير موجود.' });
        return;
      }

      const nowIso = new Date().toISOString();
      if (req.body.action === 'REACTIVATE') {
        const reactivated = await repo.updateBusiness(businessId, {
          status: 'ACTIVE',
          suspensionReasonAr: undefined,
          updatedAt: nowIso,
        });
        await repo.appendAuditLog({
          id: `aud_${crypto.randomUUID()}`,
          actorUserId: ctx.user.id,
          actorPrimaryRole: ctx.user.primaryRole,
          businessId,
          action: 'REACTIVATE_BUSINESS',
          targetCollection: 'businesses',
          targetDocumentId: businessId,
          outcome: 'ALLOWED',
          previousState: business.status,
          newState: 'ACTIVE',
          reason: req.body.reasonAr,
          createdAt: nowIso,
        });
        res.json({ business: reactivated, affectedBookings: [] });
        return;
      }

      // SUSPEND BUSINESS
      const suspendedBiz = await repo.updateBusiness(businessId, {
        status: 'SUSPENDED',
        suspensionReasonAr: req.body.reasonAr,
        suspendedAt: nowIso,
        suspendedByUserId: ctx.user.id,
        updatedAt: nowIso,
      });

      const bizBookings = await repo.listBookingsByBusiness(businessId);
      const affected: { bookingId: string; fromStatus: string; toStatus: string }[] = [];
      const preservedConfirmedIds: string[] = [];

      for (const b of bizBookings) {
        if (b.status === 'CONFIRMED' || b.status === 'IN_PROGRESS' || b.status === 'COMPLETED') {
          // CRITICAL: Confirmed & historical bookings are NEVER auto-cancelled!
          preservedConfirmedIds.push(b.id);
          await dispatchLifecycleNotification(repo, {
            recipientId: b.customerId,
            businessId,
            eventType: 'VENDOR_SUSPENDED_CONFIRMED_PRESERVED',
            relatedEntityType: 'BOOKING',
            relatedEntityId: b.id,
            titleAr: 'تنبيه بخصوص حجزك المؤكد',
            bodyAr: `تم تعليق استقبال حجوزات جديدة لدى "${business.tradeNameAr}"، ويظل حجزك المؤكد (#${b.id}) سارياً ومحفوظاً بالكامل.`,
          });
          continue;
        }

        if (b.status === 'PENDING_VENDOR') {
          await repo.updateBookingControlled(b.id, {
            status: 'ADMIN_REVIEW_REQUIRED',
            suspensionReviewReason: req.body.reasonAr,
            updatedAt: nowIso,
          });
          affected.push({ bookingId: b.id, fromStatus: 'PENDING_VENDOR', toStatus: 'ADMIN_REVIEW_REQUIRED' });
          await dispatchLifecycleNotification(repo, {
            recipientId: b.customerId,
            businessId,
            eventType: 'BOOKING_MOVED_TO_ADMIN_REVIEW',
            relatedEntityType: 'BOOKING',
            relatedEntityId: b.id,
            titleAr: 'إحالة طلب الحجز لمراجعة الإدارة',
            bodyAr: `تم تحويل طلب الحجز (#${b.id}) إلى مراجعة الإدارة بسبب تعليق النشاط مؤقتاً: ${req.body.reasonAr}`,
          });
        } else if (b.status === 'AWAITING_DEPOSIT') {
          await repo.updateBookingControlled(b.id, {
            status: 'CANCELLED_VENDOR',
            suspensionReviewReason: req.body.reasonAr,
            updatedAt: nowIso,
          });
          affected.push({ bookingId: b.id, fromStatus: 'AWAITING_DEPOSIT', toStatus: 'CANCELLED_VENDOR' });
          if (b.holdId) {
            await repo.updateResourceHold(b.holdId, { status: 'RELEASED', updatedAt: nowIso });
          }
          await dispatchLifecycleNotification(repo, {
            recipientId: b.customerId,
            businessId,
            eventType: 'BOOKING_CANCELLED_ON_SUSPENSION',
            relatedEntityType: 'BOOKING',
            relatedEntityId: b.id,
            titleAr: 'إلغاء حجز بانتظار العربون وتحرير الموعد',
            bodyAr: `تم إلغاء الحجز (#${b.id}) الذي كان بانتظار سداد العربون بسبب إيقاف النشاط: ${req.body.reasonAr}`,
          });
        }
      }

      // Release all remaining ACTIVE temporary holds for resources of this business
      const bizResources = await repo.listResourcesByBusiness(businessId);
      let releasedHoldsCount = 0;
      for (const r of bizResources) {
        const holds = await repo.listResourceHoldsByResource(r.id);
        for (const h of holds) {
          if (h.status === 'ACTIVE') {
            await repo.updateResourceHold(h.id, { status: 'RELEASED', updatedAt: nowIso });
            releasedHoldsCount += 1;
          }
        }
      }

      await dispatchLifecycleNotification(repo, {
        recipientId: business.ownerUserId,
        businessId,
        eventType: 'BUSINESS_SUSPENDED',
        relatedEntityType: 'BUSINESS',
        relatedEntityId: businessId,
        titleAr: 'تم تعليق النشاط التجاري إدارياً',
        bodyAr: `تم إيقاف استقبال الحجوزات الجديدة للسبب التالي: ${req.body.reasonAr}. تم الحفاظ على الحجوزات المؤكدة (${preservedConfirmedIds.length}).`,
      });

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId,
        action: 'SUSPEND_BUSINESS',
        targetCollection: 'businesses',
        targetDocumentId: businessId,
        outcome: 'ALLOWED',
        previousState: business.status,
        newState: 'SUSPENDED',
        reason: req.body.reasonAr,
        metadata: {
          preservedConfirmedIds,
          affectedBookings: affected,
          releasedHoldsCount,
        },
        createdAt: nowIso,
      });

      res.json({
        business: suspendedBiz,
        preservedConfirmedCount: preservedConfirmedIds.length,
        affectedBookings: affected,
        releasedHoldsCount,
      });
    }
  );

  router.patch(
    '/admin/decisions/:decisionId/status',
    sensitiveMutationRateLimiter,
    validateParamId('decisionId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'UPDATE_PRODUCT_DECISION_STATUS',
      targetCollection: 'product_decisions',
      requiredPermission: Permission.ADMIN_MODERATE,
      allowedPrimaryRoles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
      requireVerifiedEmail: true,
    }),
    validateBody(updateProductDecisionStatusSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const decisionId = String(req.params.decisionId);
      const current = await repo.getProductDecisionById(decisionId);
      if (!current) {
        res.status(404).json({ error: 'DECISION_NOT_FOUND', messageAr: 'القرار غير موجود في السجل.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const updated = {
        ...current,
        status: req.body.status,
        valueJson: req.body.valueJson ?? current.valueJson,
        reviewNotesAr: req.body.reviewNotesAr ?? current.reviewNotesAr,
        reviewedByUserId: ctx.user.id,
        updatedByUserId: ctx.user.id,
        updatedAt: nowIso,
      };
      await repo.upsertProductDecision(updated);

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        action: 'UPDATE_PRODUCT_DECISION_STATUS',
        targetCollection: 'product_decisions',
        targetDocumentId: decisionId,
        outcome: 'ALLOWED',
        previousState: current.status ?? 'APPROVED',
        newState: req.body.status,
        reason: req.body.reviewNotesAr,
        createdAt: nowIso,
      });

      res.json({ decision: updated });
    }
  );

  // =========================================================================
  // 7. NOTIFICATIONS, CONTACT VISIBILITY GATE & POST-COMPLETION REVIEWS
  // =========================================================================

  router.get(
    '/notifications',
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_NOTIFICATIONS',
      targetCollection: 'notifications',
      requiredPermission: Permission.BOOKING_READ_OWN,
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const notifications = await repo.listNotificationsByRecipient(ctx.user.id);
      const unreadCount = notifications.filter((n) => !n.isRead).length;
      res.json({ notifications, unreadCount });
    }
  );

  router.patch(
    '/notifications/:notificationId/read',
    validateParamId('notificationId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'MARK_NOTIFICATION_READ',
      targetCollection: 'notifications',
      requiredPermission: Permission.BOOKING_READ_OWN,
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const notificationId = String(req.params.notificationId);
      const mine = await repo.listNotificationsByRecipient(ctx.user.id);
      const target = mine.find((n) => n.id === notificationId);
      if (!target && ctx.user.primaryRole !== UserRole.SUPER_ADMIN) {
        res.status(403).json({
          error: 'FORBIDDEN_NOTIFICATION_ACCESS',
          messageAr: 'لا تملك صلاحية تعديل إشعار لا يخص حسابك.',
        });
        return;
      }
      const updated = await repo.markNotificationRead(notificationId);
      res.json({ notification: updated });
    }
  );

  router.get(
    '/bookings/:bookingId/contact',
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'READ_BOOKING_COUNTERPARTY_CONTACT',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_READ_OWN,
      resolveResourceScope: async (req, r) => {
        const b = await r.getBookingById(String(req.params.bookingId));
        if (!b) return { found: false, id: String(req.params.bookingId) };
        return {
          found: true,
          id: b.id,
          businessId: b.businessId,
          branchId: b.branchId,
          customerId: b.customerId,
        };
      },
    }),
    async (req: Request, res: Response) => {
      const booking = await repo.getBookingById(String(req.params.bookingId));
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      const contactPolicy = await checkProductDecisionApproved(
        repo,
        'dec_05_contact_visibility_policy'
      );
      if (!contactPolicy.approved) {
        res.status(403).json({
          error: 'PRODUCT_DECISION_NOT_APPROVED',
          decisionId: 'dec_05_contact_visibility_policy',
          messageAr: 'سياسة كشف بيانات التواصل غير معتمدة حالياً في سجل القرارات.',
        });
        return;
      }

      const allowedRevealStatuses = new Set(['CONFIRMED', 'IN_PROGRESS', 'COMPLETED']);
      const isRevealed = allowedRevealStatuses.has(booking.status);

      const [branch, customer, customerPii] = await Promise.all([
        repo.getBranchById(booking.branchId),
        repo.getUserById(booking.customerId),
        repo.getUserPrivatePii(booking.customerId),
      ]);

      if (!isRevealed) {
        res.json({
          revealed: false,
          bookingStatus: booking.status,
          vendorPhoneMasked: maskPhone(branch?.phonePublic),
          customerPhoneMasked: maskPhone(customerPii?.phoneNumber),
          messageAr: 'بيانات التواصل المباشر محجوبة وفق حوكمة المنصة حتى تأكيد الحجز (CONFIRMED).',
        });
        return;
      }

      res.json({
        revealed: true,
        bookingStatus: booking.status,
        vendorPhonePublic: branch?.phonePublic ?? null,
        customerDisplayName: customer?.displayName ?? null,
        customerPhoneNumber: customerPii?.phoneNumber ?? null,
      });
    }
  );

  router.post(
    '/bookings/:bookingId/reviews',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_BOOKING_REVIEW',
      targetCollection: 'reviews',
      requiredPermission: Permission.BOOKING_READ_OWN,
      requireVerifiedEmail: true,
      resolveResourceScope: async (req, r) => {
        const b = await r.getBookingById(String(req.params.bookingId));
        if (!b) return { found: false, id: String(req.params.bookingId) };
        return {
          found: true,
          id: b.id,
          businessId: b.businessId,
          customerId: b.customerId,
        };
      },
    }),
    validateBody(createReviewSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const booking = await repo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      const reviewDecision = await checkProductDecisionApproved(
        repo,
        'dec_09_review_after_completion_only'
      );
      if (!reviewDecision.approved) {
        res.status(403).json({
          error: 'PRODUCT_DECISION_NOT_APPROVED',
          decisionId: 'dec_09_review_after_completion_only',
          messageAr: 'نظام التقييمات غير مفعل حالياً في سجل القرارات.',
        });
        return;
      }

      if (booking.customerId !== ctx.user.id) {
        res.status(403).json({
          error: 'FORBIDDEN_REVIEW_AUTHOR',
          messageAr: 'فقط العميل صاحب الحجز يمكنه إضافة تقييم للخدمة.',
        });
        return;
      }

      if (booking.status !== 'COMPLETED') {
        res.status(409).json({
          error: 'REVIEW_REQUIRES_COMPLETED_BOOKING',
          currentStatus: booking.status,
          messageAr:
            'لا يمكن تقييم الخدمة قبل إتمامها فعلياً ووصول الحجز إلى حالة مكتمل (COMPLETED).',
        });
        return;
      }

      if (
        booking.disputeStatus === 'OPEN' ||
        booking.disputeStatus === 'UNDER_INVESTIGATION' ||
        booking.completionProof?.status === 'DISPUTED_HOLD' ||
        booking.completionProof?.status === 'PENDING_CUSTOMER_CONFIRMATION'
      ) {
        res.status(409).json({
          error: 'REVIEW_BLOCKED_BY_DISPUTE_OR_PENDING_PROOF',
          disputeStatus: booking.disputeStatus,
          completionProofStatus: booking.completionProof?.status,
          messageAr:
            'لا يمكن التقييم أثناء وجود نزاع مفتوح أو قبل إغلاق نافذة إثبات إتمام الخدمة.',
        });
        return;
      }

      const existingReview = await repo.getReviewByBookingId(booking.id);
      if (existingReview) {
        res.status(409).json({
          error: 'REVIEW_ALREADY_SUBMITTED',
          messageAr: 'تم إرسال تقييم لهذا الحجز مسبقاً.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const review: ReviewRecord = {
        id: `rev_${crypto.randomUUID().slice(0, 12)}`,
        bookingId: booking.id,
        listingId: booking.listingId,
        businessId: booking.businessId,
        customerId: ctx.user.id,
        rating: req.body.rating,
        commentAr: req.body.commentAr,
        createdAt: nowIso,
      };
      await repo.createReview(review);
      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: booking.businessId,
        action: 'CREATE_BOOKING_REVIEW',
        targetCollection: 'reviews',
        targetDocumentId: review.id,
        outcome: 'ALLOWED',
        createdAt: nowIso,
      });

      res.status(201).json({ review });
    }
  );

  router.get(
    '/listings/:listingId/reviews',
    validateParamId('listingId'),
    async (req: Request, res: Response) => {
      const reviews = await repo.listReviewsByListing(String(req.params.listingId));
      res.json({ reviews });
    }
  );

  // Lifecycle transition helper re-exported for use in apiRouter PATCH /bookings/:id/status
  void isBookingTransitionAllowed;

  return router;
}
