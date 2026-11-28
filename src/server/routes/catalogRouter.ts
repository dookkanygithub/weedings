import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { Router, type Request, type Response } from 'express';
import { checkResourceAvailability } from '../../domain/availability.ts';
import { PLATFORM_DEFAULTS } from '../../domain/constants.ts';
import type {
  AddOnRecord,
  BranchRecord,
  ListingRecord,
  MediaAssetRecord,
  PackageAddOnRecord,
  PackageRecord,
  PackageVersionRecord,
  ResourceRecord,
  ServiceRecord,
} from '../../domain/entities.ts';
import { Permission } from '../../domain/rbac.ts';
import {
  attachPackageAddOnSchema,
  CATEGORY_ENUM,
  createAddOnSchema,
  createBranchSchema,
  createListingSchema,
  createPackageSchema,
  createResourceSchema,
  createServiceSchema,
  DATE_CAIRO_REGEX,
  HHMM_REGEX,
  updateBranchSchema,
  updateBusinessSchema,
  updateListingSchema,
  updatePackageSchema,
  updateResourceSchema,
  updateServiceSchema,
  uploadMediaSchema,
} from '../../domain/validation.ts';
import type { TokenVerifier } from '../firebaseAdmin.ts';
import { enforceFivePointRbac } from '../middleware/rbacFivePoint.ts';
import { sensitiveMutationRateLimiter } from '../middleware/rateLimit.ts';
import { validateBody, validateParamId } from '../middleware/validateInput.ts';
import type { IDataRepository } from '../repositories/dataRepository.ts';
import {
  deleteStoredMediaFile,
  MediaValidationError,
  resolveConfinedMediaFilePath,
  validateAndStoreMedia,
} from '../services/mediaStorage.ts';

export interface CatalogRouterDeps {
  repo: IDataRepository;
  tokenVerifier: TokenVerifier;
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
  webm: 'video/webm',
};

export function createCatalogRouter({ repo, tokenVerifier }: CatalogRouterDeps): Router {
  const router = Router();

  const writeAllowedAudit = async (params: {
    userId: string;
    primaryRole: Parameters<IDataRepository['appendAuditLog']>[0]['actorPrimaryRole'];
    businessId: string;
    action: string;
    targetCollection: string;
    targetDocumentId: string;
  }) => {
    await repo.appendAuditLog({
      id: `aud_${crypto.randomUUID()}`,
      actorUserId: params.userId,
      actorPrimaryRole: params.primaryRole,
      businessId: params.businessId,
      action: params.action,
      targetCollection: params.targetCollection,
      targetDocumentId: params.targetDocumentId,
      outcome: 'ALLOWED',
      createdAt: new Date().toISOString(),
    });
  };

  // =========================================================================
  // 1. PUBLIC SEARCH, LISTING DETAILS, AVAILABILITY & SAFE MEDIA SERVING
  // =========================================================================

  router.get('/search', async (req: Request, res: Response) => {
    const categoryRaw = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const governorateId =
      typeof req.query.governorateId === 'string' && req.query.governorateId.trim()
        ? req.query.governorateId.trim()
        : undefined;
    const cityId =
      typeof req.query.cityId === 'string' && req.query.cityId.trim()
        ? req.query.cityId.trim()
        : undefined;
    const districtAr =
      typeof req.query.districtAr === 'string' && req.query.districtAr.trim()
        ? req.query.districtAr.trim()
        : undefined;
    const q = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : undefined;
    const dateCairo =
      typeof req.query.dateCairo === 'string' && req.query.dateCairo.trim()
        ? req.query.dateCairo.trim()
        : undefined;
    const startTime =
      typeof req.query.startTime === 'string' && req.query.startTime.trim()
        ? req.query.startTime.trim()
        : undefined;
    const endTime =
      typeof req.query.endTime === 'string' && req.query.endTime.trim()
        ? req.query.endTime.trim()
        : undefined;

    if (categoryRaw) {
      const catCheck = CATEGORY_ENUM.safeParse(categoryRaw);
      if (!catCheck.success) {
        res.status(400).json({
          error: 'INVALID_CATEGORY',
          messageAr: 'فئة الخدمة غير صالحة.',
        });
        return;
      }
    }

    if (dateCairo && !DATE_CAIRO_REGEX.test(dateCairo)) {
      res.status(400).json({
        error: 'INVALID_DATE_CAIRO',
        messageAr: 'صيغة التاريخ يجب أن تكون YYYY-MM-DD بتوقيت القاهرة.',
      });
      return;
    }

    if ((startTime && !HHMM_REGEX.test(startTime)) || (endTime && !HHMM_REGEX.test(endTime))) {
      res.status(400).json({
        error: 'INVALID_TIME_CAIRO',
        messageAr: 'صيغة الوقت يجب أن تكون HH:mm.',
      });
      return;
    }

    const minPriceEgp =
      typeof req.query.minPriceEgp === 'string' && req.query.minPriceEgp.trim() !== ''
        ? Number(req.query.minPriceEgp)
        : undefined;
    const maxPriceEgp =
      typeof req.query.maxPriceEgp === 'string' && req.query.maxPriceEgp.trim() !== ''
        ? Number(req.query.maxPriceEgp)
        : undefined;
    const guestCount =
      typeof req.query.guestCount === 'string' && req.query.guestCount.trim() !== ''
        ? Number(req.query.guestCount)
        : undefined;

    if (
      (minPriceEgp !== undefined && (!Number.isFinite(minPriceEgp) || minPriceEgp < 0)) ||
      (maxPriceEgp !== undefined && (!Number.isFinite(maxPriceEgp) || maxPriceEgp < 0)) ||
      (guestCount !== undefined && (!Number.isInteger(guestCount) || guestCount < 1))
    ) {
      res.status(400).json({
        error: 'INVALID_NUMERIC_FILTER',
        messageAr: 'معاملات السعر أو عدد الضيوف غير صالحة.',
      });
      return;
    }

    const listings = await repo.listPublicListings({
      category: categoryRaw || undefined,
      governorateId,
      cityId,
      districtAr,
      minPriceEgp,
      maxPriceEgp,
      q,
    });

    const enriched: {
      listing: ListingRecord;
      businessTradeNameAr: string;
      packagesCount: number;
      resourcesCount: number;
      availableResourcesCount: number;
      media: MediaAssetRecord[];
    }[] = [];

    for (const listing of listings) {
      const [business, packages, resources, media] = await Promise.all([
        repo.getBusinessById(listing.businessId),
        repo.listPackagesByListing(listing.id),
        repo.listResourcesByListing(listing.id),
        repo.listMediaAssetsByTarget('LISTING', listing.id),
      ]);

      if (business && (business.status === 'SUSPENDED' || business.status === 'ARCHIVED')) {
        continue;
      }

      const activeResources = resources.filter((r) => r.status === 'ACTIVE');
      let availableResourcesCount = activeResources.length;

      if (dateCairo || typeof guestCount === 'number') {
        const targetDate = dateCairo || new Date().toISOString().slice(0, 10);
        let passCount = 0;
        for (const resItem of activeResources) {
          if (!dateCairo) {
            if (typeof guestCount === 'number' && guestCount <= resItem.maxCapacity) {
              passCount += 1;
            }
          } else {
            const [bookings, holds] = await Promise.all([
              repo.listBookingsByResource(resItem.id),
              repo.listResourceHoldsByResource(resItem.id),
            ]);
            const check = checkResourceAvailability({
              resource: resItem,
              dateCairo: targetDate,
              startTimeCairo: startTime,
              endTimeCairo: endTime,
              guestCount,
              existingBookings: bookings,
              existingHolds: holds,
            });
            if (check.available) passCount += 1;
          }
        }
        availableResourcesCount = passCount;
        if (passCount === 0) continue;
      }

      enriched.push({
        listing,
        businessTradeNameAr: business?.tradeNameAr ?? '',
        packagesCount: packages.filter((p) => p.status === 'ACTIVE').length,
        resourcesCount: activeResources.length,
        availableResourcesCount,
        media,
      });
    }

    res.json({
      items: enriched,
      currency: PLATFORM_DEFAULTS.currency,
      timezone: PLATFORM_DEFAULTS.timezone,
    });
  });

  router.get(
    '/listings/:listingId/details',
    validateParamId('listingId'),
    async (req: Request, res: Response) => {
      const listingId = String(req.params.listingId);
      const listing = await repo.getListingById(listingId);
      if (!listing || listing.status !== 'ACTIVE') {
        res.status(404).json({
          error: 'LISTING_NOT_FOUND',
          messageAr: 'العرض غير موجود أو غير منشور حالياً.',
        });
        return;
      }

      const [business, branch, services, packages, resources, listingMedia] = await Promise.all([
        repo.getBusinessById(listing.businessId),
        repo.getBranchById(listing.branchId),
        repo.listServicesByListing(listing.id),
        repo.listPackagesByListing(listing.id),
        repo.listResourcesByListing(listing.id),
        repo.listMediaAssetsByTarget('LISTING', listing.id),
      ]);

      if (business && (business.status === 'SUSPENDED' || business.status === 'ARCHIVED')) {
        res.status(404).json({
          error: 'LISTING_NOT_FOUND',
          messageAr: 'النشاط التجاري لهذا العرض موقوف حالياً.',
        });
        return;
      }

      const activePackages = packages.filter((p) => p.status === 'ACTIVE');
      const packagesWithDetails = await Promise.all(
        activePackages.map(async (pkg) => {
          const [currentVersion, mappings, pkgMedia] = await Promise.all([
            repo.getPackageVersionById(pkg.currentVersionId),
            repo.listPackageAddOnsByPackage(pkg.id),
            repo.listMediaAssetsByTarget('PACKAGE', pkg.id),
          ]);
          const addOns = (
            await Promise.all(
              mappings.map(async (m) => {
                const addOn = await repo.getAddOnById(m.addOnId);
                if (!addOn || addOn.status !== 'ACTIVE') return null;
                return { mapping: m, addOn };
              })
            )
          ).filter((x): x is { mapping: PackageAddOnRecord; addOn: AddOnRecord } => x !== null);

          return {
            package: pkg,
            currentVersion,
            addOns,
            media: pkgMedia,
          };
        })
      );

      res.json({
        listing,
        business: business
          ? {
              id: business.id,
              tradeNameAr: business.tradeNameAr,
              category: business.category,
              verificationStatus: business.verificationStatus,
            }
          : null,
        branch,
        services: services.filter((s) => s.status === 'ACTIVE'),
        packages: packagesWithDetails,
        resources: resources.filter((r) => r.status === 'ACTIVE'),
        media: listingMedia,
      });
    }
  );

  router.get(
    '/resources/:resourceId/availability',
    validateParamId('resourceId'),
    async (req: Request, res: Response) => {
      const resourceId = String(req.params.resourceId);
      const dateCairo = typeof req.query.dateCairo === 'string' ? req.query.dateCairo.trim() : '';
      if (!DATE_CAIRO_REGEX.test(dateCairo)) {
        res.status(400).json({
          error: 'INVALID_DATE_CAIRO',
          messageAr: 'التاريخ مطلوب بصيغة YYYY-MM-DD بتوقيت القاهرة.',
        });
        return;
      }

      const startTime =
        typeof req.query.startTime === 'string' && req.query.startTime.trim()
          ? req.query.startTime.trim()
          : undefined;
      const endTime =
        typeof req.query.endTime === 'string' && req.query.endTime.trim()
          ? req.query.endTime.trim()
          : undefined;

      if ((startTime && !HHMM_REGEX.test(startTime)) || (endTime && !HHMM_REGEX.test(endTime))) {
        res.status(400).json({
          error: 'INVALID_TIME_CAIRO',
          messageAr: 'صيغة الوقت غير صحيحة.',
        });
        return;
      }

      const guestCountRaw =
        typeof req.query.guestCount === 'string' && req.query.guestCount.trim() !== ''
          ? Number(req.query.guestCount)
          : undefined;

      if (guestCountRaw !== undefined && (!Number.isInteger(guestCountRaw) || guestCountRaw < 1)) {
        res.status(400).json({
          error: 'INVALID_GUEST_COUNT',
          messageAr: 'عدد الضيوف يجب أن يكون رقماً صحيحاً موجباً.',
        });
        return;
      }

      const resource = await repo.getResourceById(resourceId);
      if (!resource) {
        res.status(404).json({
          error: 'RESOURCE_NOT_FOUND',
          messageAr: 'المورد المطلوب غير موجود.',
        });
        return;
      }

      const [existingBookings, existingHolds] = await Promise.all([
        repo.listBookingsByResource(resource.id),
        repo.listResourceHoldsByResource(resource.id),
      ]);

      const result = checkResourceAvailability({
        resource,
        dateCairo,
        startTimeCairo: startTime,
        endTimeCairo: endTime,
        guestCount: guestCountRaw,
        existingBookings,
        existingHolds,
      });

      res.json({
        resourceId: resource.id,
        resourceNameAr: resource.nameAr,
        dateCairo,
        timezone: PLATFORM_DEFAULTS.timezone,
        ...result,
      });
    }
  );

  router.get('/media/files/:businessId/:fileName', async (req: Request, res: Response) => {
    const businessId = String(req.params.businessId);
    const fileName = String(req.params.fileName);
    const resolved = resolveConfinedMediaFilePath(businessId, fileName);
    if (!resolved) {
      res.status(400).json({ error: 'INVALID_MEDIA_PATH', messageAr: 'مسار الملف غير صالح.' });
      return;
    }

    try {
      const data = await fs.readFile(resolved);
      const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
      res.setHeader('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(data);
    } catch {
      res.status(404).json({ error: 'MEDIA_FILE_NOT_FOUND', messageAr: 'ملف الوسائط غير موجود.' });
    }
  });

  // =========================================================================
  // 2. BUSINESS & BRANCH MANAGEMENT (5-POINT RBAC)
  // =========================================================================

  router.get(
    '/businesses/mine',
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_MY_BUSINESSES',
      targetCollection: 'businesses',
      requiredPermission: Permission.BOOKING_READ_OWN,
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const memberships = await repo.listBusinessMembersByUser(ctx.user.id, {
        callerToken: ctx.token.rawToken,
      });
      const activeMemberships = memberships.filter((m) => m.status === 'ACTIVE');
      const items = await Promise.all(
        activeMemberships.map(async (membership) => ({
          membership,
          business: await repo.getBusinessById(membership.businessId, {
            callerToken: ctx.token.rawToken,
          }),
        }))
      );
      res.json({ items: items.filter((i) => i.business !== null) });
    }
  );

  router.patch(
    '/businesses/:businessId',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'UPDATE_BUSINESS',
      targetCollection: 'businesses',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
      resolveResourceScope: async (req, r) => {
        const biz = await r.getBusinessById(String(req.params.businessId));
        if (!biz) return { found: false, id: String(req.params.businessId) };
        return { found: true, id: biz.id, businessId: biz.id };
      },
    }),
    validateBody(updateBusinessSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const now = new Date().toISOString();
      const updated = await repo.updateBusiness(
        businessId,
        { ...req.body, updatedAt: now },
        { callerToken: ctx.token.rawToken }
      );
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'UPDATE_BUSINESS',
        targetCollection: 'businesses',
        targetDocumentId: businessId,
      });
      res.json({ business: updated });
    }
  );

  router.get(
    '/businesses/:businessId/branches',
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_BRANCHES',
      targetCollection: 'branches',
      requiredPermission: Permission.LISTING_READ,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      let branches = await repo.listBranchesByBusiness(businessId, {
        callerToken: ctx.token.rawToken,
      });
      if (ctx.businessMember && ctx.businessMember.allowedBranchIds.length > 0) {
        branches = branches.filter((b) => ctx.businessMember!.allowedBranchIds.includes(b.id));
      }
      res.json({ branches });
    }
  );

  router.post(
    '/businesses/:businessId/branches',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_BRANCH',
      targetCollection: 'branches',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    validateBody(createBranchSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const business = await repo.getBusinessById(businessId, { callerToken: ctx.token.rawToken });
      if (!business) {
        res.status(404).json({ error: 'BUSINESS_NOT_FOUND', messageAr: 'النشاط التجاري غير موجود.' });
        return;
      }

      const now = new Date().toISOString();
      const branchId = `br_${crypto.randomUUID().slice(0, 10)}`;
      const branch: BranchRecord = {
        id: branchId,
        businessId,
        nameAr: req.body.nameAr,
        governorateId: req.body.governorateId,
        cityId: req.body.cityId,
        districtAr: req.body.districtAr,
        addressAr: req.body.addressAr,
        phonePublic: req.body.phonePublic,
        isPrimary: req.body.isPrimary,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      await repo.createBranch(branch, { callerToken: ctx.token.rawToken });
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'CREATE_BRANCH',
        targetCollection: 'branches',
        targetDocumentId: branchId,
      });
      res.status(201).json({ branch });
    }
  );

  router.patch(
    '/businesses/:businessId/branches/:branchId',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    validateParamId('branchId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'UPDATE_BRANCH',
      targetCollection: 'branches',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
      resolveResourceScope: async (req, r) => {
        const branch = await r.getBranchById(String(req.params.branchId));
        if (!branch) return { found: false, id: String(req.params.branchId) };
        return { found: true, id: branch.id, businessId: branch.businessId, branchId: branch.id };
      },
    }),
    validateBody(updateBranchSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const branchId = String(req.params.branchId);
      const updated = await repo.updateBranch(
        branchId,
        { ...req.body, updatedAt: new Date().toISOString() },
        { callerToken: ctx.token.rawToken }
      );
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'UPDATE_BRANCH',
        targetCollection: 'branches',
        targetDocumentId: branchId,
      });
      res.json({ branch: updated });
    }
  );

  // =========================================================================
  // 3. LISTINGS & ATOMIC SERVICES (Photographer vs Media Coverage)
  // =========================================================================

  router.get(
    '/businesses/:businessId/listings',
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_BUSINESS_LISTINGS',
      targetCollection: 'listings',
      requiredPermission: Permission.LISTING_READ,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      let listings = await repo.listListingsByBusiness(businessId, {
        callerToken: ctx.token.rawToken,
      });
      if (ctx.businessMember && ctx.businessMember.allowedBranchIds.length > 0) {
        listings = listings.filter((l) =>
          ctx.businessMember!.allowedBranchIds.includes(l.branchId)
        );
      }
      res.json({ listings });
    }
  );

  router.post(
    '/businesses/:businessId/listings',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_LISTING',
      targetCollection: 'listings',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    validateBody(createListingSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const branch = await repo.getBranchById(req.body.branchId, {
        callerToken: ctx.token.rawToken,
      });
      if (!branch || branch.businessId !== businessId) {
        res.status(400).json({
          error: 'INVALID_BRANCH_REFERENCE',
          messageAr: 'الفرع المحدد غير موجود أو لا يتبع هذا النشاط التجاري.',
        });
        return;
      }

      if (
        ctx.businessMember &&
        ctx.businessMember.allowedBranchIds.length > 0 &&
        !ctx.businessMember.allowedBranchIds.includes(branch.id)
      ) {
        res.status(403).json({
          error: 'FORBIDDEN_BRANCH_SCOPE',
          pointFailed: 4,
          messageAr: 'ممنوع: صلاحياتك لا تشمل هذا الفرع.',
        });
        return;
      }

      const now = new Date().toISOString();
      const listingId = `lst_${crypto.randomUUID().slice(0, 12)}`;
      const listing: ListingRecord = {
        id: listingId,
        businessId,
        branchId: req.body.branchId,
        titleAr: req.body.titleAr,
        summaryAr: req.body.summaryAr,
        slug: listingId,
        category: req.body.category,
        governorateId: req.body.governorateId,
        cityId: req.body.cityId,
        districtAr: req.body.districtAr,
        pricingMode: req.body.pricingMode,
        startingPriceEgp: req.body.startingPriceEgp,
        maxPriceEgp: req.body.maxPriceEgp,
        currency: 'EGP',
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      await repo.createListing(listing, { callerToken: ctx.token.rawToken });
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'CREATE_LISTING',
        targetCollection: 'listings',
        targetDocumentId: listingId,
      });
      res.status(201).json({ listing });
    }
  );

  router.patch(
    '/businesses/:businessId/listings/:listingId',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    validateParamId('listingId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'UPDATE_LISTING',
      targetCollection: 'listings',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
      resolveResourceScope: async (req, r) => {
        const listing = await r.getListingById(String(req.params.listingId));
        if (!listing) return { found: false, id: String(req.params.listingId) };
        return {
          found: true,
          id: listing.id,
          businessId: listing.businessId,
          branchId: listing.branchId,
        };
      },
    }),
    validateBody(updateListingSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const listingId = String(req.params.listingId);
      const updated = await repo.updateListing(
        listingId,
        { ...req.body, updatedAt: new Date().toISOString() },
        { callerToken: ctx.token.rawToken }
      );
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'UPDATE_LISTING',
        targetCollection: 'listings',
        targetDocumentId: listingId,
      });
      res.json({ listing: updated });
    }
  );

  router.get(
    '/businesses/:businessId/services',
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_SERVICES',
      targetCollection: 'services',
      requiredPermission: Permission.LISTING_READ,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    async (req: Request, res: Response) => {
      const services = await repo.listServicesByBusiness(String(req.params.businessId), {
        callerToken: req.securityContext!.token.rawToken,
      });
      res.json({ services });
    }
  );

  router.post(
    '/businesses/:businessId/services',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_SERVICE',
      targetCollection: 'services',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    validateBody(createServiceSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const listing = await repo.getListingById(req.body.listingId, {
        callerToken: ctx.token.rawToken,
      });
      if (!listing || listing.businessId !== businessId) {
        res.status(400).json({
          error: 'INVALID_LISTING_REFERENCE',
          messageAr: 'العرض المرتبط بالخدمة غير موجود أو يتبع نشاطاً آخر.',
        });
        return;
      }

      const now = new Date().toISOString();
      const serviceId = `srv_${crypto.randomUUID().slice(0, 12)}`;
      const service: ServiceRecord = {
        id: serviceId,
        businessId,
        listingId: req.body.listingId,
        category: req.body.category,
        nameAr: req.body.nameAr,
        descriptionAr: req.body.descriptionAr,
        pricingMode: req.body.pricingMode,
        basePriceEgp: req.body.basePriceEgp,
        maxPriceEgp: req.body.maxPriceEgp,
        unitType: req.body.unitType,
        durationMinutes: req.body.durationMinutes,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      await repo.createService(service, { callerToken: ctx.token.rawToken });
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'CREATE_SERVICE',
        targetCollection: 'services',
        targetDocumentId: serviceId,
      });
      res.status(201).json({ service });
    }
  );

  router.patch(
    '/businesses/:businessId/services/:serviceId',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    validateParamId('serviceId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'UPDATE_SERVICE',
      targetCollection: 'services',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
      resolveResourceScope: async (req, r) => {
        const svc = await r.getServiceById(String(req.params.serviceId));
        if (!svc) return { found: false, id: String(req.params.serviceId) };
        return { found: true, id: svc.id, businessId: svc.businessId };
      },
    }),
    validateBody(updateServiceSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const serviceId = String(req.params.serviceId);
      const updated = await repo.updateService(
        serviceId,
        { ...req.body, updatedAt: new Date().toISOString() },
        { callerToken: ctx.token.rawToken }
      );
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'UPDATE_SERVICE',
        targetCollection: 'services',
        targetDocumentId: serviceId,
      });
      res.json({ service: updated });
    }
  );

  // =========================================================================
  // 4. VERSIONED PACKAGES (PACKAGE + IMMUTABLE PACKAGE_VERSION)
  // =========================================================================

  router.get(
    '/businesses/:businessId/packages',
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_PACKAGES',
      targetCollection: 'packages',
      requiredPermission: Permission.LISTING_READ,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const packages = await repo.listPackagesByBusiness(businessId, {
        callerToken: ctx.token.rawToken,
      });
      const enriched = await Promise.all(
        packages.map(async (pkg) => ({
          package: pkg,
          currentVersion: await repo.getPackageVersionById(pkg.currentVersionId, {
            callerToken: ctx.token.rawToken,
          }),
          addOns: await repo.listPackageAddOnsByPackage(pkg.id, {
            callerToken: ctx.token.rawToken,
          }),
        }))
      );
      res.json({ packages: enriched });
    }
  );

  router.post(
    '/businesses/:businessId/packages',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_PACKAGE',
      targetCollection: 'packages',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    validateBody(createPackageSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const listing = await repo.getListingById(req.body.listingId, {
        callerToken: ctx.token.rawToken,
      });
      if (!listing || listing.businessId !== businessId) {
        res.status(400).json({
          error: 'INVALID_LISTING_REFERENCE',
          messageAr: 'العرض المرتبط بالباقة غير موجود أو لا يتبع هذا النشاط التجاري.',
        });
        return;
      }

      const now = new Date().toISOString();
      const packageId = `pkg_${crypto.randomUUID().slice(0, 12)}`;
      const versionId = `pkv_${crypto.randomUUID().slice(0, 12)}`;

      const version: PackageVersionRecord = {
        id: versionId,
        packageId,
        businessId,
        versionNumber: 1,
        pricingMode: req.body.pricingMode,
        priceEgp: req.body.priceEgp,
        priceMaxEgp: req.body.priceMaxEgp,
        depositPercent: req.body.depositPercent,
        includedCapacity: req.body.includedCapacity,
        durationMinutes: req.body.durationMinutes,
        deliverablesAr: req.body.deliverablesAr,
        includedServiceIds: req.body.includedServiceIds,
        termsAr: req.body.termsAr,
        categorySpecific: req.body.categorySpecific,
        createdByUserId: ctx.user.id,
        createdAt: now,
      };

      const pkg: PackageRecord = {
        id: packageId,
        businessId,
        listingId: req.body.listingId,
        category: req.body.category,
        nameAr: req.body.nameAr,
        currentVersionNumber: 1,
        currentVersionId: versionId,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };

      await repo.createPackageWithVersion(pkg, version, { callerToken: ctx.token.rawToken });
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'CREATE_PACKAGE',
        targetCollection: 'packages',
        targetDocumentId: packageId,
      });
      res.status(201).json({ package: pkg, version });
    }
  );

  // Editing a package ALWAYS creates a new immutable PACKAGE_VERSION without mutating prior versions
  router.patch(
    '/businesses/:businessId/packages/:packageId',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    validateParamId('packageId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_PACKAGE_VERSION',
      targetCollection: 'packages',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
      resolveResourceScope: async (req, r) => {
        const pkg = await r.getPackageById(String(req.params.packageId));
        if (!pkg) return { found: false, id: String(req.params.packageId) };
        return { found: true, id: pkg.id, businessId: pkg.businessId };
      },
    }),
    validateBody(updatePackageSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const packageId = String(req.params.packageId);
      const existing = await repo.getPackageById(packageId, { callerToken: ctx.token.rawToken });
      if (!existing) {
        res.status(404).json({ error: 'PACKAGE_NOT_FOUND', messageAr: 'الباقة غير موجودة.' });
        return;
      }

      const nextVersionNumber = existing.currentVersionNumber + 1;
      const now = new Date().toISOString();
      const newVersionId = `pkv_${crypto.randomUUID().slice(0, 12)}`;

      const newVersion: PackageVersionRecord = {
        id: newVersionId,
        packageId,
        businessId,
        versionNumber: nextVersionNumber,
        pricingMode: req.body.pricingMode,
        priceEgp: req.body.priceEgp,
        priceMaxEgp: req.body.priceMaxEgp,
        depositPercent: req.body.depositPercent,
        includedCapacity: req.body.includedCapacity,
        durationMinutes: req.body.durationMinutes,
        deliverablesAr: req.body.deliverablesAr,
        includedServiceIds: req.body.includedServiceIds,
        termsAr: req.body.termsAr,
        categorySpecific: req.body.categorySpecific,
        createdByUserId: ctx.user.id,
        createdAt: now,
      };

      const result = await repo.updatePackageCreateNewVersion(
        packageId,
        {
          nameAr: req.body.nameAr ?? existing.nameAr,
          status: req.body.status ?? existing.status,
          updatedAt: now,
        },
        newVersion,
        { callerToken: ctx.token.rawToken }
      );

      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'CREATE_PACKAGE_VERSION',
        targetCollection: 'package_versions',
        targetDocumentId: newVersionId,
      });

      res.json({ package: result?.pkg, version: result?.version });
    }
  );

  router.get(
    '/businesses/:businessId/packages/:packageId/versions',
    validateParamId('businessId'),
    validateParamId('packageId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_PACKAGE_VERSIONS',
      targetCollection: 'package_versions',
      requiredPermission: Permission.LISTING_READ,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
      resolveResourceScope: async (req, r) => {
        const pkg = await r.getPackageById(String(req.params.packageId));
        if (!pkg) return { found: false, id: String(req.params.packageId) };
        return { found: true, id: pkg.id, businessId: pkg.businessId };
      },
    }),
    async (req: Request, res: Response) => {
      const versions = await repo.listPackageVersions(String(req.params.packageId), {
        callerToken: req.securityContext!.token.rawToken,
      });
      res.json({ versions });
    }
  );

  // =========================================================================
  // 5. ADD-ONS & VENUE-MANAGED ACCOUNTABILITY (ADD_ON + PACKAGE_ADD_ON)
  // =========================================================================

  router.get(
    '/businesses/:businessId/add-ons',
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_ADD_ONS',
      targetCollection: 'add_ons',
      requiredPermission: Permission.LISTING_READ,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    async (req: Request, res: Response) => {
      const addOns = await repo.listAddOnsByBusiness(String(req.params.businessId), {
        callerToken: req.securityContext!.token.rawToken,
      });
      res.json({ addOns });
    }
  );

  router.post(
    '/businesses/:businessId/add-ons',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_ADD_ON',
      targetCollection: 'add_ons',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    validateBody(createAddOnSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const now = new Date().toISOString();
      const addOnId = `adn_${crypto.randomUUID().slice(0, 12)}`;

      const addOn: AddOnRecord = {
        id: addOnId,
        businessId,
        nameAr: req.body.nameAr,
        descriptionAr: req.body.descriptionAr,
        pricingMode: req.body.pricingMode,
        priceEgp: req.body.priceEgp,
        priceMaxEgp: req.body.priceMaxEgp,
        isQuantitative: req.body.isQuantitative,
        unitLabelAr: req.body.unitLabelAr,
        isVenueManaged: req.body.isVenueManaged,
        sellerParty: req.body.sellerParty,
        sellerNameAr: req.body.sellerNameAr,
        executorParty: req.body.executorParty,
        executorNameAr: req.body.executorNameAr,
        liablePartyToCustomer: req.body.liablePartyToCustomer,
        liablePartyNameAr: req.body.liablePartyNameAr,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };

      await repo.createAddOn(addOn, { callerToken: ctx.token.rawToken });
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'CREATE_ADD_ON',
        targetCollection: 'add_ons',
        targetDocumentId: addOnId,
      });
      res.status(201).json({ addOn });
    }
  );

  router.post(
    '/businesses/:businessId/packages/:packageId/add-ons',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    validateParamId('packageId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'ATTACH_PACKAGE_ADD_ON',
      targetCollection: 'package_add_ons',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
      resolveResourceScope: async (req, r) => {
        const pkg = await r.getPackageById(String(req.params.packageId));
        if (!pkg) return { found: false, id: String(req.params.packageId) };
        return { found: true, id: pkg.id, businessId: pkg.businessId };
      },
    }),
    validateBody(attachPackageAddOnSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const packageId = String(req.params.packageId);

      const addOn = await repo.getAddOnById(req.body.addOnId, {
        callerToken: ctx.token.rawToken,
      });
      if (!addOn || addOn.businessId !== businessId) {
        res.status(400).json({
          error: 'INVALID_ADD_ON_REFERENCE',
          messageAr: 'الإضافة المحددة غير موجودة أو لا تتبع هذا النشاط التجاري.',
        });
        return;
      }

      const mappingId = `pka_${packageId}_${addOn.id}`;
      const mapping: PackageAddOnRecord = {
        id: mappingId,
        packageId,
        addOnId: addOn.id,
        businessId,
        overridePriceEgp: req.body.overridePriceEgp,
        isIncludedByDefault: req.body.isIncludedByDefault,
        createdAt: new Date().toISOString(),
      };

      await repo.attachAddOnToPackage(mapping, { callerToken: ctx.token.rawToken });
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'ATTACH_PACKAGE_ADD_ON',
        targetCollection: 'package_add_ons',
        targetDocumentId: mappingId,
      });
      res.status(201).json({ mapping, addOn });
    }
  );

  // =========================================================================
  // 6. INDEPENDENT RESOURCES & AVAILABILITY CONFIGURATION (RESOURCE)
  // =========================================================================

  router.get(
    '/businesses/:businessId/resources',
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_RESOURCES',
      targetCollection: 'resources',
      requiredPermission: Permission.LISTING_READ,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      let resources = await repo.listResourcesByBusiness(String(req.params.businessId), {
        callerToken: ctx.token.rawToken,
      });
      if (ctx.businessMember && ctx.businessMember.allowedBranchIds.length > 0) {
        resources = resources.filter((r) =>
          ctx.businessMember!.allowedBranchIds.includes(r.branchId)
        );
      }
      res.json({ resources });
    }
  );

  router.post(
    '/businesses/:businessId/resources',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'CREATE_RESOURCE',
      targetCollection: 'resources',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    validateBody(createResourceSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const [branch, listing] = await Promise.all([
        repo.getBranchById(req.body.branchId, { callerToken: ctx.token.rawToken }),
        repo.getListingById(req.body.listingId, { callerToken: ctx.token.rawToken }),
      ]);

      if (!branch || branch.businessId !== businessId || !listing || listing.businessId !== businessId) {
        res.status(400).json({
          error: 'INVALID_RESOURCE_PARENT',
          messageAr: 'الفرع أو العرض المرتبط بالمورد غير موجود أو لا يتبع هذا النشاط.',
        });
        return;
      }

      const now = new Date().toISOString();
      const resourceId = `res_${crypto.randomUUID().slice(0, 12)}`;
      const resource: ResourceRecord = {
        id: resourceId,
        businessId,
        branchId: req.body.branchId,
        listingId: req.body.listingId,
        nameAr: req.body.nameAr,
        resourceType: req.body.resourceType,
        minCapacity: req.body.minCapacity,
        maxCapacity: req.body.maxCapacity,
        bookingDurationMinutes: req.body.bookingDurationMinutes,
        preparationTimeMinutes: req.body.preparationTimeMinutes,
        bufferTimeMinutes: req.body.bufferTimeMinutes,
        allowMultipleBookingsPerDay: req.body.allowMultipleBookingsPerDay,
        maxBookingsPerDay: req.body.allowMultipleBookingsPerDay ? req.body.maxBookingsPerDay : 1,
        workingHours: req.body.workingHours,
        availabilityRules: req.body.availabilityRules,
        blockedDates: req.body.blockedDates,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };

      await repo.createResource(resource, { callerToken: ctx.token.rawToken });
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'CREATE_RESOURCE',
        targetCollection: 'resources',
        targetDocumentId: resourceId,
      });
      res.status(201).json({ resource });
    }
  );

  router.patch(
    '/businesses/:businessId/resources/:resourceId',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    validateParamId('resourceId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'UPDATE_RESOURCE',
      targetCollection: 'resources',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
      resolveResourceScope: async (req, r) => {
        const resource = await r.getResourceById(String(req.params.resourceId));
        if (!resource) return { found: false, id: String(req.params.resourceId) };
        return {
          found: true,
          id: resource.id,
          businessId: resource.businessId,
          branchId: resource.branchId,
        };
      },
    }),
    validateBody(updateResourceSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const resourceId = String(req.params.resourceId);
      const updated = await repo.updateResource(
        resourceId,
        { ...req.body, updatedAt: new Date().toISOString() },
        { callerToken: ctx.token.rawToken }
      );
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'UPDATE_RESOURCE',
        targetCollection: 'resources',
        targetDocumentId: resourceId,
      });
      res.json({ resource: updated });
    }
  );

  // =========================================================================
  // 7. MEDIA ASSET UPLOAD & MANAGEMENT (CLOUD STORAGE / CONFINED STORAGE)
  // =========================================================================

  router.get(
    '/businesses/:businessId/media',
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'LIST_MEDIA_ASSETS',
      targetCollection: 'media_assets',
      requiredPermission: Permission.LISTING_READ,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    async (req: Request, res: Response) => {
      const assets = await repo.listMediaAssetsByBusiness(String(req.params.businessId), {
        callerToken: req.securityContext!.token.rawToken,
      });
      res.json({ assets });
    }
  );

  router.post(
    '/businesses/:businessId/media',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'UPLOAD_MEDIA_ASSET',
      targetCollection: 'media_assets',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
    }),
    validateBody(uploadMediaSchema),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const { targetType, targetId, fileName, mimeType, base64Content, captionAr } = req.body;

      // Verify target entity exists and belongs to the same businessId
      let targetOwned = false;
      if (targetType === 'LISTING') {
        const t = await repo.getListingById(targetId, { callerToken: ctx.token.rawToken });
        targetOwned = Boolean(t && t.businessId === businessId);
      } else if (targetType === 'SERVICE') {
        const t = await repo.getServiceById(targetId, { callerToken: ctx.token.rawToken });
        targetOwned = Boolean(t && t.businessId === businessId);
      } else if (targetType === 'PACKAGE') {
        const t = await repo.getPackageById(targetId, { callerToken: ctx.token.rawToken });
        targetOwned = Boolean(t && t.businessId === businessId);
      } else if (targetType === 'RESOURCE') {
        const t = await repo.getResourceById(targetId, { callerToken: ctx.token.rawToken });
        targetOwned = Boolean(t && t.businessId === businessId);
      }

      if (!targetOwned) {
        res.status(400).json({
          error: 'INVALID_MEDIA_TARGET',
          messageAr: 'العنصر المستهدف لربط الوسائط غير موجود أو لا يتبع هذا النشاط التجاري.',
        });
        return;
      }

      try {
        const stored = await validateAndStoreMedia({
          businessId,
          fileName,
          mimeType,
          base64Content,
        });

        const mediaId = `med_${crypto.randomUUID().slice(0, 12)}`;
        const asset: MediaAssetRecord = {
          id: mediaId,
          businessId,
          ownerUserId: ctx.user.id,
          targetType,
          targetId,
          mediaKind: stored.mediaKind,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          storagePath: stored.storagePath,
          publicUrl: stored.publicUrl,
          captionAr,
          status: 'ACTIVE',
          createdAt: new Date().toISOString(),
        };

        await repo.createMediaAsset(asset, { callerToken: ctx.token.rawToken });

        if (targetType === 'LISTING' && stored.mediaKind === 'IMAGE') {
          const listing = await repo.getListingById(targetId);
          if (listing && !listing.coverMediaUrl) {
            await repo.updateListing(targetId, {
              coverMediaUrl: stored.publicUrl,
              updatedAt: new Date().toISOString(),
            });
          }
        }

        await writeAllowedAudit({
          userId: ctx.user.id,
          primaryRole: ctx.user.primaryRole,
          businessId,
          action: 'UPLOAD_MEDIA_ASSET',
          targetCollection: 'media_assets',
          targetDocumentId: mediaId,
        });

        res.status(201).json({ asset });
      } catch (err) {
        if (err instanceof MediaValidationError) {
          res.status(err.statusCode).json({ error: err.code, messageAr: err.message });
          return;
        }
        throw err;
      }
    }
  );

  router.delete(
    '/businesses/:businessId/media/:mediaId',
    sensitiveMutationRateLimiter,
    validateParamId('businessId'),
    validateParamId('mediaId'),
    enforceFivePointRbac(repo, tokenVerifier, {
      action: 'DELETE_MEDIA_ASSET',
      targetCollection: 'media_assets',
      requiredPermission: Permission.LISTING_WRITE,
      requireVerifiedEmail: true,
      requireBusinessMembership: true,
      resolveBusinessId: (req) => String(req.params.businessId),
      resolveResourceScope: async (req, r) => {
        const asset = await r.getMediaAssetById(String(req.params.mediaId));
        if (!asset) return { found: false, id: String(req.params.mediaId) };
        return { found: true, id: asset.id, businessId: asset.businessId };
      },
    }),
    async (req: Request, res: Response) => {
      const ctx = req.securityContext!;
      const businessId = String(req.params.businessId);
      const mediaId = String(req.params.mediaId);
      const archived = await repo.archiveMediaAsset(mediaId, {
        callerToken: ctx.token.rawToken,
      });
      if (archived) {
        await deleteStoredMediaFile(archived.storagePath);
      }
      await writeAllowedAudit({
        userId: ctx.user.id,
        primaryRole: ctx.user.primaryRole,
        businessId,
        action: 'DELETE_MEDIA_ASSET',
        targetCollection: 'media_assets',
        targetDocumentId: mediaId,
      });
      res.json({ asset: archived });
    }
  );

  return router;
}
