import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { PLATFORM_DEFAULTS, SUPPORTED_LOCATIONS } from '../../domain/constants.ts';
import type {
  BookingRecord,
  BusinessMemberRecord,
  BusinessRecord,
  UserRecord,
} from '../../domain/entities.ts';
import { BusinessMemberRole, Permission, UserRole } from '../../domain/rbac.ts';
import {
  addBusinessMemberSchema,
  createBookingSchema,
  createBusinessSchema,
  updateBookingStatusSchema,
  updateProductDecisionSchema,
  updateProfileSchema,
} from '../../domain/validation.ts';
import { buildFrozenCancellationPolicy } from '../../domain/cancellationPolicy.ts';
import { createBookingAndLifecycleRouter } from './bookingAndLifecycleRouter.ts';
import { createCatalogRouter } from './catalogRouter.ts';
import { createFinanceAndCompletionRouter } from './financeAndCompletionRouter.ts';
import type { TokenVerifier } from '../firebaseAdmin.ts';
import { isBookingTransitionAllowed, TERMINAL_BOOKING_STATUSES } from '../../domain/stateMachines.ts';
import {
  enforceFivePointRbac,
  requireVerifiedTokenOnly,
} from '../middleware/rbacFivePoint.ts';
import { dispatchLifecycleNotification } from '../services/notificationAndGovernance.ts';
import {
  generalApiRateLimiter,
  sensitiveMutationRateLimiter,
} from '../middleware/rateLimit.ts';
import { validateBody, validateParamId } from '../middleware/validateInput.ts';
import type { IDataRepository } from '../repositories/dataRepository.ts';

export interface ApiRouterDeps {
  repo: IDataRepository;
  tokenVerifier: TokenVerifier;
  bootstrapAdminEmail?: string;
  webhookSecret?: string;
}

export function createApiRouter({
  repo,
  tokenVerifier,
  bootstrapAdminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL || 'Aboyousof33@gmail.com',
  webhookSecret,
}: ApiRouterDeps): Router {
  const router = Router();
  router.use(generalApiRateLimiter);

  // Background sweep timer (unref'd so tests/CLI exit cleanly) releasing expired RESOURCE_HOLD locks
  const sweepTimer = setInterval(() => {
    void repo.sweepExpiredHolds(new Date().toISOString()).catch(() => undefined);
  }, 60_000);
  if (typeof sweepTimer.unref === 'function') {
    sweepTimer.unref();
  }

  // Public health & regional launch configuration (no secrets)
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      currency: PLATFORM_DEFAULTS.currency,
      timezone: PLATFORM_DEFAULTS.timezone,
      launchScope: {
        governorateId: PLATFORM_DEFAULTS.defaultGovernorateId,
        cityId: PLATFORM_DEFAULTS.defaultCityId,
      },
      authCapabilities: {
        emailPassword: true,
        googleSignIn: process.env.ENABLE_GOOGLE_SIGN_IN !== 'false',
        phoneAuth: process.env.ENABLE_PHONE_AUTH === 'true',
      },
      supportedLocations: SUPPORTED_LOCATIONS,
    });
  });

  // Public marketplace listings discovery (Zagazig / Sharqia filterable)
  router.get('/listings', async (req: Request, res: Response) => {
    const governorateId =
      typeof req.query.governorateId === 'string' ? req.query.governorateId : undefined;
    const cityId = typeof req.query.cityId === 'string' ? req.query.cityId : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const items = await repo.listPublicListings({ governorateId, cityId, category });
    res.json({ items, currency: PLATFORM_DEFAULTS.currency });
  });

  // Initial authenticated user provisioning / sync (strictly prohibits role self-escalation)
  router.post(
    '/auth/sync',
    sensitiveMutationRateLimiter,
    requireVerifiedTokenOnly(tokenVerifier),
    validateBody(updateProfileSchema),
    async (req: Request, res: Response) => {
      const token = req.callerToken!;
      const now = new Date().toISOString();
      const existingUser = await repo.getUserById(token.uid, { callerToken: token.rawToken });

      const isBootstrapAdmin =
        Boolean(bootstrapAdminEmail) &&
        token.email?.toLowerCase() === bootstrapAdminEmail.toLowerCase() &&
        token.emailVerified;

      const resolvedRole: UserRole = existingUser
        ? existingUser.primaryRole
        : isBootstrapAdmin
          ? UserRole.SUPER_ADMIN
          : UserRole.CUSTOMER;

      const user: UserRecord = {
        id: token.uid,
        displayName: req.body.displayName,
        primaryRole: resolvedRole,
        status: existingUser?.status ?? 'ACTIVE',
        governorateId: req.body.governorateId,
        cityId: req.body.cityId,
        preferredLanguage: 'ar',
        authProviders: existingUser?.authProviders ?? [
          token.signInProvider === 'google.com' ? 'google' : 'password',
        ],
        createdAt: existingUser?.createdAt ?? now,
        updatedAt: now,
      };

      await repo.upsertUser(user, { callerToken: token.rawToken });

      if (token.email) {
        await repo.upsertUserPrivatePii(
          {
            userId: token.uid,
            email: token.email,
            phoneNumber: req.body.phoneNumber || undefined,
            updatedAt: now,
          },
          { callerToken: token.rawToken }
        );
      }

      const memberships = await repo.listBusinessMembersByUser(token.uid, {
        callerToken: token.rawToken,
      });

      res.json({
        user,
        memberships: memberships.filter((m) => m.status === 'ACTIVE'),
      });
    }
  );

  // Authenticated caller profile + active business memberships (multi-business support)
  router.get(
    '/auth/me',
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'READ_OWN_PROFILE',
      targetCollection: 'users',
      requiredPermission: Permission.BOOKING_READ_OWN,
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const memberships = await repo.listBusinessMembersByUser(ctx.user.id, {
        callerToken: ctx.token.rawToken,
      });
      const pii = await repo.getUserPrivatePii(ctx.user.id, {
        callerToken: ctx.token.rawToken,
      });
      res.json({
        user: ctx.user,
        pii,
        memberships: memberships.filter((m) => m.status === 'ACTIVE'),
      });
    }
  );

  // Create a new Vendor Business (attaches caller as VENDOR_OWNER in BUSINESS_MEMBER)
  router.post(
    '/businesses',
    sensitiveMutationRateLimiter,
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_BUSINESS',
      targetCollection: 'businesses',
      requiredPermission: Permission.BOOKING_CREATE,
      requireVerifiedEmail: true,
    }),
    validateBody(createBusinessSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const now = new Date().toISOString();
      const businessId = `biz_${crypto.randomUUID().slice(0, 12)}`;

      const business: BusinessRecord = {
        id: businessId,
        ownerUserId: ctx.user.id,
        legalName: req.body.legalName,
        tradeNameAr: req.body.tradeNameAr,
        category: req.body.category,
        governorateId: req.body.governorateId,
        cityId: req.body.cityId,
        verificationStatus: 'PENDING',
        status: 'ACTIVE',
        commissionRateBps: 1000,
        createdAt: now,
        updatedAt: now,
      };

      const ownerMembership: BusinessMemberRecord = {
        id: `${businessId}_${ctx.user.id}`,
        businessId,
        userId: ctx.user.id,
        memberRole: BusinessMemberRole.VENDOR_OWNER,
        permissions: [],
        allowedBranchIds: [],
        status: 'ACTIVE',
        invitedByUserId: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      };

      await repo.createBusiness(business, { callerToken: ctx.token.rawToken });
      await repo.upsertBusinessMember(ownerMembership, { callerToken: ctx.token.rawToken });

      if (ctx.user.primaryRole === UserRole.CUSTOMER) {
        await repo.upsertUser(
          { ...ctx.user, primaryRole: UserRole.VENDOR_OWNER, updatedAt: now },
          { callerToken: ctx.token.rawToken }
        );
      }

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId,
        action: 'CREATE_BUSINESS',
        targetCollection: 'businesses',
        targetDocumentId: businessId,
        outcome: 'ALLOWED',
        createdAt: now,
      });

      res.status(201).json({ business, membership: ownerMembership });
    }
  );

  // List business members (5-Point RBAC: requires active membership + MEMBER_READ)
  router.get(
    '/businesses/:businessId/members',
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_BUSINESS_MEMBERS',
      targetCollection: 'business_members',
      requiredPermission: Permission.MEMBER_READ,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const members = await repo.listBusinessMembersByBusiness(String(req.params.businessId), {
        callerToken: ctx.token.rawToken,
      });
      res.json({ members });
    }
  );

  // Add or update a business member (5-Point RBAC: VENDOR_OWNER / ADMIN with MEMBER_MANAGE)
  router.post(
    '/businesses/:businessId/members',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'UPSERT_BUSINESS_MEMBER',
      targetCollection: 'business_members',
      requiredPermission: Permission.MEMBER_MANAGE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    validateBody(addBusinessMemberSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const isOwnerOrAdmin =
        ctx.user.primaryRole === UserRole.ADMIN ||
        ctx.user.primaryRole === UserRole.SUPER_ADMIN ||
        ctx.businessMember?.memberRole === BusinessMemberRole.VENDOR_OWNER;
      if (req.body.memberRole === BusinessMemberRole.VENDOR_OWNER && !isOwnerOrAdmin) {
        res.status(403).json({
          error: 'FORBIDDEN_OWNER_ESCALATION',
          messageAr: 'ممنوع: لا يمكن لموظف النشاط ترقية عضو إلى مالك نشاط تجاري.',
        });
        return;
      }
      const now = new Date().toISOString();

      const member: BusinessMemberRecord = {
        id: `${businessId}_${req.body.userId}`,
        businessId,
        userId: req.body.userId,
        memberRole: req.body.memberRole,
        permissions: req.body.permissions,
        allowedBranchIds: req.body.allowedBranchIds,
        status: 'ACTIVE',
        invitedByUserId: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      };

      await repo.upsertBusinessMember(member, { callerToken: ctx.token.rawToken });
      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId,
        action: 'UPSERT_BUSINESS_MEMBER',
        targetCollection: 'business_members',
        targetDocumentId: member.id,
        outcome: 'ALLOWED',
        createdAt: now,
      });

      res.status(201).json({ member });
    }
  );

  // Phase 2 Catalog, Packages, Add-ons, Independent Resources, Media & Search routes
  router.use(createCatalogRouter({ repo, tokenVerifier }));

  // Phase 3 Atomic Holds, Direct & Quotation Bookings, Events Dashboard, Adjustments, Suspension & Governance
  router.use(createBookingAndLifecycleRouter({ repo, tokenVerifier }));

  // Phase 4 Sandbox Payments, Signed Webhooks, Append-Only Financial Ledger, Cancellations, Refunds, Completion & Settlements
  router.use(createFinanceAndCompletionRouter({ repo, tokenVerifier, webhookSecret }));

  // List bookings: strictly isolated by Customer OR verified Business Membership
  router.get('/bookings', async (req: Request, res: Response, next) => {
    const businessId =
      typeof req.query.businessId === 'string' ? req.query.businessId : undefined;

    if (businessId) {
      return enforceFivePointRbac(repo, tokenVerifier, {
        action: 'LIST_BUSINESS_BOOKINGS',
        targetCollection: 'bookings',
        requiredPermission: Permission.BOOKING_READ_BUSINESS,
        requireBusinessMembership: true,
        resolveBusinessId: () => businessId,
      })(req, res, async () => {
        const ctx = req.securityContext!;
        let items = await repo.listBookingsByBusiness(businessId, {
          callerToken: ctx.token.rawToken,
        });
        if (ctx.businessMember && ctx.businessMember.allowedBranchIds.length > 0) {
          items = items.filter((b) => ctx.businessMember!.allowedBranchIds.includes(b.branchId));
        }
        res.json({ bookings: items });
      });
    }

    return enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_OWN_BOOKINGS',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_READ_OWN,
    })(req, res, async () => {
      const ctx = req.securityContext!;
      const items = await repo.listBookingsByCustomer(ctx.user.id, {
        callerToken: ctx.token.rawToken,
      });
      res.json({ bookings: items });
    });
  });

  // Read single booking with 5-point ownership/business scope verification
  router.get(
    '/bookings/:bookingId',
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'READ_BOOKING',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_READ_OWN,
      resolveBusinessId: (req) =>
        typeof req.query.businessId === 'string' ? req.query.businessId : undefined,
      resolveResourceScope: async (req, r) => {
        const booking = await r.getBookingById(String(req.params.bookingId));
        if (!booking) return { found: false, id: String(req.params.bookingId) };
        return {
          found: true,
          id: booking.id,
          businessId: booking.businessId,
          branchId: booking.branchId,
          customerId: booking.customerId,
        };
      },
    }),
    async (req: Request, res: Response) => {
      const booking = await repo.getBookingById(String(req.params.bookingId));
      res.json({ booking });
    }
  );

  // Create booking (CUSTOMER creates under their own UID)
  router.post(
    '/bookings',
    sensitiveMutationRateLimiter,
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_BOOKING',
      targetCollection: 'bookings',
      requiredPermission: Permission.BOOKING_CREATE,
      requireVerifiedEmail: true,
    }),
    validateBody(createBookingSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const biz = await repo.getBusinessById(req.body.businessId);
      if (biz && (biz.status === 'SUSPENDED' || biz.status === 'ARCHIVED')) {
        res.status(403).json({
          error: 'BUSINESS_SUSPENDED',
          messageAr: 'النشاط التجاري موقوف حالياً ولا يمكن إنشاء حجوزات جديدة لديه.',
        });
        return;
      }

      const now = new Date().toISOString();
      const bookingId = `bkg_${crypto.randomUUID().slice(0, 12)}`;
      const frozenPolicy = buildFrozenCancellationPolicy(biz?.category ?? 'WEDDING_HALL', now);

      const booking: BookingRecord = {
        id: bookingId,
        eventId: req.body.eventId,
        customerId: ctx.user.id,
        businessId: req.body.businessId,
        branchId: req.body.branchId,
        listingId: req.body.listingId,
        resourceId: req.body.resourceId,
        bookingSource: 'LEGACY_DIRECT',
        eventDateCairo: req.body.eventDateCairo,
        subtotalEgp: req.body.subtotalEgp,
        discountEgp: 0,
        totalEgp: req.body.subtotalEgp,
        depositRequiredEgp: req.body.depositRequiredEgp,
        paidAmountEgp: 0,
        currency: 'EGP',
        status: 'PENDING_VENDOR',
        paymentStatus: 'PENDING',
        disputeStatus: 'NONE',
        cancellationPolicyAr: frozenPolicy.summaryAr,
        rescheduleCount: 0,
        financialSummary: {
          agreedTotalEgp: req.body.subtotalEgp,
          collectedOnlineEgp: 0,
          paidDirectOffPlatformEgp: 0,
          refundedEgp: 0,
          commissionEgp: 0,
          gatewayFeeEgp: 0,
          vendorNetReceivableEgp: 0,
          settledToVendorEgp: 0,
          remainingCustomerBalanceEgp: req.body.subtotalEgp,
          lastReconciledAt: now,
        },
        agreementSnapshot: {
          snapshotVersion: 1,
          capturedAt: now,
          bookingSource: 'LEGACY_DIRECT',
          business: {
            id: req.body.businessId,
            tradeNameAr: biz?.tradeNameAr ?? req.body.businessId,
            category: biz?.category ?? 'WEDDING_HALL',
          },
          branch: {
            id: req.body.branchId,
            nameAr: req.body.branchId,
            districtAr: 'الزقازيق',
            addressAr: 'الزقازيق - الشرقية',
          },
          listing: {
            id: req.body.listingId,
            titleAr: req.body.listingId,
            category: biz?.category ?? 'WEDDING_HALL',
          },
          addOns: [],
          schedule: {
            eventDateCairo: req.body.eventDateCairo,
            timezone: 'Africa/Cairo',
          },
          pricing: {
            basePriceEgp: req.body.subtotalEgp,
            addOnsTotalEgp: 0,
            subtotalEgp: req.body.subtotalEgp,
            discountEgp: 0,
            totalEgp: req.body.subtotalEgp,
            depositRequiredEgp: req.body.depositRequiredEgp,
            currency: 'EGP',
          },
          cancellationPolicyAr: frozenPolicy.summaryAr,
          cancellationPolicy: frozenPolicy,
          termsAr: 'حجز مباشر مسجل بتوقيت Africa/Cairo وبعملة EGP.',
        },
        createdAt: now,
        updatedAt: now,
      };

      await repo.createBooking(booking, { callerToken: ctx.token.rawToken });
      res.status(201).json({ booking });
    }
  );

  // Manage booking status (5-point RBAC: requires BOOKING_MANAGE_BUSINESS + business ownership)
  router.patch(
    '/bookings/:bookingId/status',
    sensitiveMutationRateLimiter,
    validateParamId('bookingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'UPDATE_BOOKING_STATUS',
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
      resolveResourceScope: async (req, r) => {
        const booking = await r.getBookingById(String(req.params.bookingId));
        if (!booking) return { found: false, id: String(req.params.bookingId) };
        return {
          found: true,
          id: booking.id,
          businessId: booking.businessId,
          branchId: booking.branchId,
          customerId: booking.customerId,
        };
      },
    }),
    validateBody(updateBookingStatusSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const bookingId = String(req.params.bookingId);
      const current = await repo.getBookingById(bookingId);
      if (!current) {
        res.status(404).json({ error: 'NOT_FOUND', messageAr: 'الحجز غير موجود.' });
        return;
      }

      if (TERMINAL_BOOKING_STATUSES.has(current.status)) {
        res.status(409).json({
          error: 'TERMINAL_BOOKING_STATE',
          messageAr: 'لا يمكن تعديل حالة حجز منتهٍ أو ملغي.',
        });
        return;
      }

      if (!isBookingTransitionAllowed(current.status, req.body.status)) {
        res.status(409).json({
          error: 'INVALID_STATE_TRANSITION',
          fromStatus: current.status,
          toStatus: req.body.status,
          messageAr: `الانتقال من (${current.status}) إلى (${req.body.status}) غير مسموح وفق دورة حالات الحجز.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const updated = await repo.updateBookingStatus(
        bookingId,
        req.body.status,
        nowIso,
        { callerToken: ctx.token.rawToken }
      );

      // Release temporary hold if cancelled
      if (
        (req.body.status === 'CANCELLED_CUSTOMER' || req.body.status === 'CANCELLED_VENDOR') &&
        current.holdId
      ) {
        await repo.updateResourceHold(current.holdId, { status: 'RELEASED', updatedAt: nowIso });
      }

      await repo.appendAuditLog({
        id: `aud_${crypto.randomUUID()}`,
        actorUserId: ctx.user.id,
        actorPrimaryRole: ctx.user.primaryRole,
        businessId: current.businessId,
        action: 'UPDATE_BOOKING_STATUS',
        targetCollection: 'bookings',
        targetDocumentId: bookingId,
        outcome: 'ALLOWED',
        previousState: current.status,
        newState: req.body.status,
        reason: req.body.reasonAr,
        createdAt: nowIso,
      });

      await dispatchLifecycleNotification(repo, {
        recipientId: current.customerId,
        businessId: current.businessId,
        eventType: 'BOOKING_STATUS_CHANGED',
        relatedEntityType: 'BOOKING',
        relatedEntityId: bookingId,
        titleAr: `تحديث حالة الحجز إلى ${req.body.status}`,
        bodyAr: req.body.reasonAr
          ? `تم تحديث حالة الحجز (#${bookingId}): ${req.body.reasonAr}`
          : `تم تحديث حالة الحجز (#${bookingId}) من ${current.status} إلى ${req.body.status}.`,
      });

      res.json({ booking: updated });
    }
  );

  // Admin / Super Admin governance: PRODUCT_DECISIONS
  router.get(
    '/admin/decisions',
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'READ_PRODUCT_DECISIONS',
      targetCollection: 'product_decisions',
      requiredPermission: Permission.ADMIN_MODERATE,
      allowedPrimaryRoles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
    }),
    async (req: Request, res: Response) => {
      const decisions = await repo.listProductDecisions({
        callerToken: req.securityContext!.token.rawToken,
      });
      res.json({ decisions });
    }
  );

  router.put(
    '/admin/decisions/:decisionId',
    sensitiveMutationRateLimiter,
    validateParamId('decisionId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'UPDATE_PRODUCT_DECISION',
      targetCollection: 'product_decisions',
      requiredPermission: Permission.SYSTEM_MANAGE_DECISIONS,
      allowedPrimaryRoles: [UserRole.SUPER_ADMIN],
      requireVerifiedEmail: true,
    }),
    validateBody(updateProductDecisionSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const decisionId = String(req.params.decisionId);
      const existing = await repo.getProductDecisionById(decisionId);
      const record = {
        id: decisionId,
        decisionNumber: existing?.decisionNumber,
        key: existing?.key ?? decisionId,
        commercialFeatureKey: existing?.commercialFeatureKey,
        titleAr: req.body.titleAr,
        descriptionAr: req.body.descriptionAr,
        scope: existing?.scope ?? ('PLATFORM' as const),
        scopeId: existing?.scopeId ?? 'egypt',
        status: req.body.status ?? existing?.status ?? ('APPROVED' as const),
        valueJson: req.body.valueJson,
        reviewNotesAr: req.body.reviewNotesAr ?? existing?.reviewNotesAr,
        reviewedByUserId: ctx.user.id,
        updatedByUserId: ctx.user.id,
        updatedAt: new Date().toISOString(),
      };
      await repo.upsertProductDecision(record, { callerToken: ctx.token.rawToken });
      res.json({ decision: record });
    }
  );

  // Audit log viewer (Business owner scoped or Platform Admin)
  router.get(
    '/audit-logs',
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'READ_AUDIT_LOGS',
      targetCollection: 'audit_logs',
      requiredPermission: Permission.AUDIT_READ,
      requireBusinessMembership: false,
      resolveBusinessId: (req) =>
        typeof req.query.businessId === 'string' ? req.query.businessId : undefined,
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId =
        typeof req.query.businessId === 'string' ? req.query.businessId : undefined;
      const isPlatformAdmin =
        ctx.user.primaryRole === UserRole.ADMIN || ctx.user.primaryRole === UserRole.SUPER_ADMIN;

      if (!isPlatformAdmin && !businessId) {
        res.status(403).json({
          error: 'FORBIDDEN_GLOBAL_AUDIT',
          pointFailed: 4,
          messageAr: 'ممنوع: عرض سجل التدقيق العام متاح لمشرفي المنصة فقط.',
        });
        return;
      }

      const logs = await repo.listAuditLogs(businessId, { callerToken: ctx.token.rawToken });
      res.json({ logs });
    }
  );

  return router;
}
