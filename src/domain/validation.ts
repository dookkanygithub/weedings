import { z } from 'zod';
import { MEDIA_CONSTRAINTS } from './constants.ts';
import { BusinessMemberRole, Permission } from './rbac.ts';

export const ID_REGEX = /^[a-zA-Z0-9_-]{3,128}$/;
export const PHONE_EG_REGEX = /^(\+20|0)1[0125][0-9]{8}$/;
export const DATE_CAIRO_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const CATEGORY_ENUM = z.enum([
  'WEDDING_HALL',
  'PHOTOGRAPHER',
  'MEDIA_COVERAGE',
  'BEAUTY_MAKEUP',
  'FLORAL_DECOR',
  'CATERING',
  'ZAFAA_SOUND',
]);

export const PRICING_MODE_ENUM = z.enum(['FIXED', 'STARTING_FROM', 'RANGE', 'ON_REQUEST']);
export const RECORD_STATUS_ENUM = z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'MAINTENANCE', 'ARCHIVED']);
export const RESOURCE_TYPE_ENUM = z.enum([
  'MAIN_HALL',
  'SUB_HALL',
  'PHOTOGRAPHER',
  'TEAM',
  'CAR',
  'EQUIPMENT',
]);

export const safeIdSchema = z
  .string()
  .trim()
  .regex(ID_REGEX, 'المعرف غير صالح: يُسمح فقط بالأحرف والأرقام والشرطات');

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(2, 'الاسم قصير جداً').max(80, 'الاسم طويل جداً'),
    governorateId: safeIdSchema,
    cityId: safeIdSchema,
    phoneNumber: z
      .string()
      .trim()
      .regex(PHONE_EG_REGEX, 'رقم الهاتف المصري غير صحيح')
      .optional()
      .or(z.literal('')),
  })
  .strict();

export const createBusinessSchema = z
  .object({
    legalName: z.string().trim().min(3).max(120),
    tradeNameAr: z.string().trim().min(3).max(100),
    category: CATEGORY_ENUM,
    governorateId: safeIdSchema,
    cityId: safeIdSchema,
    descriptionAr: z.string().trim().max(500).optional(),
  })
  .strict();

export const updateBusinessSchema = z
  .object({
    legalName: z.string().trim().min(3).max(120).optional(),
    tradeNameAr: z.string().trim().min(3).max(100).optional(),
    category: CATEGORY_ENUM.optional(),
    governorateId: safeIdSchema.optional(),
    cityId: safeIdSchema.optional(),
    descriptionAr: z.string().trim().max(500).optional(),
    status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED']).optional(),
  })
  .strict();

export const createBranchSchema = z
  .object({
    nameAr: z.string().trim().min(2).max(100),
    governorateId: safeIdSchema,
    cityId: safeIdSchema,
    districtAr: z.string().trim().min(2).max(60),
    addressAr: z.string().trim().min(5).max(200),
    phonePublic: z.string().trim().regex(PHONE_EG_REGEX, 'رقم الهاتف المصري غير صحيح'),
    isPrimary: z.boolean().default(false),
  })
  .strict();

export const updateBranchSchema = createBranchSchema
  .partial()
  .extend({
    status: RECORD_STATUS_ENUM.optional(),
  })
  .strict();

export const BUSINESS_MEMBER_PERMISSION_ENUM = z.enum([
  Permission.LISTING_READ,
  Permission.LISTING_WRITE,
  Permission.BOOKING_READ_OWN,
  Permission.BOOKING_READ_BUSINESS,
  Permission.BOOKING_MANAGE_BUSINESS,
  Permission.QUOTATION_WRITE,
  Permission.FINANCE_READ_BUSINESS,
  Permission.MEMBER_READ,
  Permission.MEMBER_MANAGE,
  Permission.AUDIT_READ,
]);

export const addBusinessMemberSchema = z
  .object({
    userId: safeIdSchema,
    memberRole: z.nativeEnum(BusinessMemberRole),
    permissions: z.array(BUSINESS_MEMBER_PERMISSION_ENUM).max(15).default([]),
    allowedBranchIds: z.array(safeIdSchema).max(20).default([]),
  })
  .strict();

export const createListingSchema = z
  .object({
    branchId: safeIdSchema,
    titleAr: z.string().trim().min(4).max(120),
    summaryAr: z.string().trim().max(500).optional(),
    category: CATEGORY_ENUM,
    governorateId: safeIdSchema,
    cityId: safeIdSchema,
    districtAr: z.string().trim().min(2).max(60),
    pricingMode: PRICING_MODE_ENUM.default('STARTING_FROM'),
    startingPriceEgp: z.number().int().min(0).max(5_000_000),
    maxPriceEgp: z.number().int().min(0).max(5_000_000).optional(),
  })
  .strict();

export const updateListingSchema = createListingSchema
  .partial()
  .extend({
    status: RECORD_STATUS_ENUM.optional(),
  })
  .strict();

export const createServiceSchema = z
  .object({
    listingId: safeIdSchema,
    category: CATEGORY_ENUM,
    nameAr: z.string().trim().min(2).max(100),
    descriptionAr: z.string().trim().min(4).max(600),
    pricingMode: PRICING_MODE_ENUM.default('FIXED'),
    basePriceEgp: z.number().int().min(0).max(5_000_000),
    maxPriceEgp: z.number().int().min(0).max(5_000_000).optional(),
    unitType: z.enum(['PER_EVENT', 'PER_HOUR', 'PER_GUEST']),
    durationMinutes: z.number().int().min(15).max(1440).optional(),
  })
  .strict();

export const updateServiceSchema = createServiceSchema
  .partial()
  .extend({
    status: RECORD_STATUS_ENUM.optional(),
  })
  .strict();

export const categorySpecificFieldsSchema = z
  .object({
    bridalSuiteIncluded: z.boolean().optional(),
    dinnerIncluded: z.boolean().optional(),
    valetParking: z.boolean().optional(),
    editedPhotosCount: z.number().int().min(0).max(5000).optional(),
    rawFilesIncluded: z.boolean().optional(),
    albumIncluded: z.boolean().optional(),
    sessionHours: z.number().int().min(1).max(72).optional(),
    cameraCount: z.number().int().min(1).max(20).optional(),
    droneIncluded: z.boolean().optional(),
    sameDayEditReel: z.boolean().optional(),
    liveBroadcastReady: z.boolean().optional(),
    trialSessionIncluded: z.boolean().optional(),
    lashesIncluded: z.boolean().optional(),
    assistantsCount: z.number().int().min(0).max(20).optional(),
    customSpecsAr: z.string().trim().max(400).optional(),
  })
  .strict();

export const createPackageSchema = z
  .object({
    listingId: safeIdSchema,
    category: CATEGORY_ENUM,
    nameAr: z.string().trim().min(2).max(100),
    pricingMode: PRICING_MODE_ENUM,
    priceEgp: z.number().int().min(0).max(5_000_000),
    priceMaxEgp: z.number().int().min(0).max(5_000_000).optional(),
    depositPercent: z.number().int().min(0).max(100),
    includedCapacity: z.number().int().min(1).max(5000),
    durationMinutes: z.number().int().min(30).max(2880),
    deliverablesAr: z.array(z.string().trim().min(2).max(120)).min(1).max(25),
    includedServiceIds: z.array(safeIdSchema).max(30).default([]),
    termsAr: z.string().trim().min(3).max(800),
    categorySpecific: categorySpecificFieldsSchema.default({}),
  })
  .strict()
  .refine(
    (data) =>
      data.pricingMode !== 'RANGE' ||
      (typeof data.priceMaxEgp === 'number' && data.priceMaxEgp >= data.priceEgp),
    { message: 'في نطاق الأسعار يجب أن يكون الحد الأقصى أكبر من أو يساوي الحد الأدنى.' }
  );

export const updatePackageSchema = z
  .object({
    nameAr: z.string().trim().min(2).max(100).optional(),
    pricingMode: PRICING_MODE_ENUM,
    priceEgp: z.number().int().min(0).max(5_000_000),
    priceMaxEgp: z.number().int().min(0).max(5_000_000).optional(),
    depositPercent: z.number().int().min(0).max(100),
    includedCapacity: z.number().int().min(1).max(5000),
    durationMinutes: z.number().int().min(30).max(2880),
    deliverablesAr: z.array(z.string().trim().min(2).max(120)).min(1).max(25),
    includedServiceIds: z.array(safeIdSchema).max(30).default([]),
    termsAr: z.string().trim().min(3).max(800),
    categorySpecific: categorySpecificFieldsSchema.default({}),
    status: RECORD_STATUS_ENUM.optional(),
  })
  .strict();

export const createAddOnSchema = z
  .object({
    nameAr: z.string().trim().min(2).max(100),
    descriptionAr: z.string().trim().max(400).optional(),
    pricingMode: PRICING_MODE_ENUM.default('FIXED'),
    priceEgp: z.number().int().min(0).max(2_000_000),
    priceMaxEgp: z.number().int().min(0).max(2_000_000).optional(),
    isQuantitative: z.boolean().default(false),
    unitLabelAr: z.string().trim().max(40).optional(),
    isVenueManaged: z.boolean().default(false),
    sellerParty: z.enum(['VENUE', 'VENDOR']),
    sellerNameAr: z.string().trim().min(2).max(100),
    executorParty: z.enum(['VENUE', 'VENDOR', 'EXTERNAL_PARTNER']),
    executorNameAr: z.string().trim().min(2).max(100),
    liablePartyToCustomer: z.enum(['VENUE', 'VENDOR']),
    liablePartyNameAr: z.string().trim().min(2).max(100),
  })
  .strict()
  .refine(
    (data) => !data.isVenueManaged || data.liablePartyToCustomer === 'VENUE',
    {
      message:
        'في الإضافات المُدارة عبر القاعة (Venue-Managed) يجب أن تكون القاعة هي الجهة المسؤولة أمام العميل.',
    }
  );

export const attachPackageAddOnSchema = z
  .object({
    addOnId: safeIdSchema,
    overridePriceEgp: z.number().int().min(0).max(2_000_000).optional(),
    isIncludedByDefault: z.boolean().default(false),
  })
  .strict();

export const workingHourSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    isOpen: z.boolean(),
    startTime: z.string().regex(HHMM_REGEX),
    endTime: z.string().regex(HHMM_REGEX),
  })
  .strict();

export const createResourceSchema = z
  .object({
    branchId: safeIdSchema,
    listingId: safeIdSchema,
    nameAr: z.string().trim().min(2).max(100),
    resourceType: RESOURCE_TYPE_ENUM,
    minCapacity: z.number().int().min(1).max(5000).default(1),
    maxCapacity: z.number().int().min(1).max(5000),
    bookingDurationMinutes: z.number().int().min(30).max(1440).default(240),
    preparationTimeMinutes: z.number().int().min(0).max(480).default(60),
    bufferTimeMinutes: z.number().int().min(0).max(480).default(30),
    allowMultipleBookingsPerDay: z.boolean().default(false),
    maxBookingsPerDay: z.number().int().min(1).max(10).default(1),
    workingHours: z.array(workingHourSchema).max(7).default([]),
    availabilityRules: z
      .object({
        advanceNoticeHours: z.number().int().min(0).max(720).default(24),
        maxAdvanceDays: z.number().int().min(1).max(730).default(365),
        requiresDeposit: z.boolean().default(true),
      })
      .strict()
      .default({ advanceNoticeHours: 24, maxAdvanceDays: 365, requiresDeposit: true }),
    blockedDates: z.array(z.string().regex(DATE_CAIRO_REGEX)).max(365).default([]),
  })
  .strict()
  .refine((d) => d.maxCapacity >= d.minCapacity, {
    message: 'السعة القصوى يجب أن تكون أكبر من أو تساوي الحد الأدنى.',
  });

export const updateResourceSchema = z
  .object({
    nameAr: z.string().trim().min(2).max(100).optional(),
    minCapacity: z.number().int().min(1).max(5000).optional(),
    maxCapacity: z.number().int().min(1).max(5000).optional(),
    bookingDurationMinutes: z.number().int().min(30).max(1440).optional(),
    preparationTimeMinutes: z.number().int().min(0).max(480).optional(),
    bufferTimeMinutes: z.number().int().min(0).max(480).optional(),
    allowMultipleBookingsPerDay: z.boolean().optional(),
    maxBookingsPerDay: z.number().int().min(1).max(10).optional(),
    workingHours: z.array(workingHourSchema).max(7).optional(),
    availabilityRules: z
      .object({
        advanceNoticeHours: z.number().int().min(0).max(720),
        maxAdvanceDays: z.number().int().min(1).max(730),
        requiresDeposit: z.boolean(),
      })
      .strict()
      .optional(),
    blockedDates: z.array(z.string().regex(DATE_CAIRO_REGEX)).max(365).optional(),
    status: RECORD_STATUS_ENUM.optional(),
  })
  .strict();

export const uploadMediaSchema = z
  .object({
    targetType: z.enum(['LISTING', 'SERVICE', 'PACKAGE', 'RESOURCE']),
    targetId: safeIdSchema,
    fileName: z.string().trim().min(3).max(120),
    mimeType: z.enum([
      ...MEDIA_CONSTRAINTS.allowedImageMimeTypes,
      ...MEDIA_CONSTRAINTS.allowedVideoMimeTypes,
    ]),
    base64Content: z.string().min(8).max(8_000_000),
    captionAr: z.string().trim().max(160).optional(),
  })
  .strict();

export const createBookingSchema = z
  .object({
    eventId: safeIdSchema,
    businessId: safeIdSchema,
    branchId: safeIdSchema,
    listingId: safeIdSchema,
    resourceId: safeIdSchema.optional(),
    eventDateCairo: z.string().datetime({ offset: true }),
    subtotalEgp: z.number().int().min(100).max(5_000_000),
    depositRequiredEgp: z.number().int().min(0).max(5_000_000),
  })
  .strict();

export const updateBookingStatusSchema = z
  .object({
    status: z.enum([
      'AWAITING_DEPOSIT',
      'ADMIN_REVIEW_REQUIRED',
      'CONFIRMED',
      'IN_PROGRESS',
      'COMPLETED',
      'CANCELLED_CUSTOMER',
      'CANCELLED_VENDOR',
      'DISPUTED',
    ]),
    reasonAr: z.string().trim().min(2).max(300).optional(),
  })
  .strict();

export const updateProductDecisionSchema = z
  .object({
    titleAr: z.string().trim().min(3).max(120),
    descriptionAr: z.string().trim().min(5).max(500),
    valueJson: z.record(z.string(), z.unknown()),
    status: z.enum(['PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED']).optional(),
    reviewNotesAr: z.string().trim().max(400).optional(),
  })
  .strict();

export const updateProductDecisionStatusSchema = z
  .object({
    status: z.enum(['PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED']),
    reviewNotesAr: z.string().trim().min(2).max(400).optional(),
    valueJson: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const createResourceHoldSchema = z
  .object({
    resourceId: safeIdSchema,
    dateCairo: z.string().regex(DATE_CAIRO_REGEX, 'التاريخ يجب أن يكون بصيغة YYYY-MM-DD'),
    startTimeCairo: z.string().regex(HHMM_REGEX).default('18:00'),
    endTimeCairo: z.string().regex(HHMM_REGEX).optional(),
    guestCount: z.number().int().min(1).max(5000).optional(),
    ttlMinutes: z.number().int().min(1).max(60).default(15),
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
    holdType: z.enum(['SOFT_CHECKOUT', 'BOOKING_LOCK', 'VENDOR_BLOCK']).default('SOFT_CHECKOUT'),
  })
  .strict();

export const createEventSchema = z
  .object({
    titleAr: z.string().trim().min(2).max(120),
    eventType: z.enum(['WEDDING', 'ENGAGEMENT', 'KATB_KETAB', 'HENNA', 'OTHER']),
    eventDateCairo: z.string().regex(DATE_CAIRO_REGEX, 'تاريخ المناسبة يجب أن يكون YYYY-MM-DD'),
    governorateId: safeIdSchema.default('gov_sharqia'),
    cityId: safeIdSchema.default('city_zagazig'),
    estimatedGuests: z.number().int().min(1).max(5000),
  })
  .strict();

export const createDirectPackageBookingSchema = z
  .object({
    eventId: safeIdSchema,
    listingId: safeIdSchema,
    packageId: safeIdSchema,
    resourceId: safeIdSchema.optional(),
    holdId: safeIdSchema.optional(),
    selectedAddOns: z
      .array(
        z
          .object({
            addOnId: safeIdSchema,
            quantity: z.number().int().min(1).max(100).default(1),
          })
          .strict()
      )
      .max(20)
      .default([]),
    dateCairo: z.string().regex(DATE_CAIRO_REGEX),
    startTimeCairo: z.string().regex(HHMM_REGEX).default('18:00'),
    endTimeCairo: z.string().regex(HHMM_REGEX).optional(),
    guestCount: z.number().int().min(1).max(5000).optional(),
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
    cancellationPolicyAr: z.string().trim().max(400).optional(),
  })
  .strict();

export const createQuotationRequestSchema = z
  .object({
    eventId: safeIdSchema.optional(),
    businessId: safeIdSchema,
    listingId: safeIdSchema,
    resourceId: safeIdSchema.optional(),
    dateCairo: z.string().regex(DATE_CAIRO_REGEX),
    startTimeCairo: z.string().regex(HHMM_REGEX).default('18:00'),
    endTimeCairo: z.string().regex(HHMM_REGEX).optional(),
    guestCount: z.number().int().min(1).max(5000).optional(),
    requestedNotesAr: z.string().trim().min(4).max(800),
  })
  .strict();

export const vendorSubmitQuotationSchema = z
  .object({
    quotedTotalEgp: z.number().int().min(100).max(5_000_000),
    validUntilCairo: z.string().datetime({ offset: true }),
    notesAr: z.string().trim().min(3).max(1000),
    lineItems: z
      .array(
        z
          .object({
            titleAr: z.string().trim().min(2).max(120),
            amountEgp: z.number().int().min(0).max(5_000_000),
          })
          .strict()
      )
      .max(20)
      .optional(),
  })
  .strict();

export const acceptQuotationSchema = z
  .object({
    eventId: safeIdSchema,
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
  })
  .strict();

export const createBookingAdjustmentSchema = z
  .object({
    adjustmentType: z.enum([
      'SCHEDULE_CHANGE',
      'RESOURCE_CHANGE',
      'PACKAGE_CHANGE',
      'EXTRA_GUESTS',
      'ADD_ON_ADDED',
      'HOURS_EXTENSION',
      'DISCOUNT',
      'DAMAGE_FEE',
    ]),
    proposedChanges: z
      .object({
        newEventDateCairo: z.string().regex(DATE_CAIRO_REGEX).optional(),
        newStartTimeCairo: z.string().regex(HHMM_REGEX).optional(),
        newEndTimeCairo: z.string().regex(HHMM_REGEX).optional(),
        newResourceId: safeIdSchema.optional(),
        newPackageVersionId: safeIdSchema.optional(),
        guestCountDelta: z.number().int().min(-1000).max(2000).optional(),
        extraHours: z.number().int().min(1).max(24).optional(),
        addOnIds: z.array(safeIdSchema).max(10).optional(),
      })
      .strict()
      .optional(),
    amountDeltaEgp: z.number().int().min(-2_000_000).max(2_000_000),
    reasonAr: z.string().trim().min(3).max(400),
  })
  .strict();

export const respondBookingAdjustmentSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    reasonAr: z.string().trim().min(2).max(300).optional(),
  })
  .strict();

export const suspendBusinessSchema = z
  .object({
    action: z.enum(['SUSPEND', 'REACTIVATE']),
    reasonAr: z.string().trim().min(5).max(400),
  })
  .strict();

export const createReviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    commentAr: z.string().trim().min(4).max(600),
  })
  .strict();

export const cancellationPolicyOverrideSchema = z
  .object({
    freeCancelDaysBefore: z.number().int().min(0).max(365).optional(),
    partialRefundDaysBefore: z.number().int().min(0).max(365).optional(),
    partialRefundPercent: z.number().int().min(0).max(100).optional(),
    lateCancelRefundPercent: z.number().int().min(0).max(100).optional(),
    vendorFaultRefundPercent: z.number().int().min(0).max(100).optional(),
    allowReschedule: z.boolean().optional(),
    rescheduleMinDaysBefore: z.number().int().min(0).max(365).optional(),
    rescheduleFeePercent: z.number().int().min(0).max(100).optional(),
  })
  .strict();

export const createSandboxPaymentIntentSchema = z
  .object({
    amountEgp: z.number().int().min(10).max(5_000_000),
    method: z.enum(['INSTAPAY', 'VODAFONE_CASH', 'CARD', 'BANK_TRANSFER']),
    mode: z.enum(['SANDBOX', 'LIVE']).default('SANDBOX'),
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
    notesAr: z.string().trim().max(300).optional(),
  })
  .strict();

export const recordOffPlatformPaymentSchema = z
  .object({
    amountEgp: z.number().int().min(10).max(5_000_000),
    method: z.enum(['CASH_BRANCH', 'BANK_TRANSFER', 'INSTAPAY', 'VODAFONE_CASH']),
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
    notesAr: z.string().trim().min(3).max(300),
  })
  .strict();

export const paymentWebhookPayloadSchema = z
  .object({
    webhookEventId: z.string().trim().min(6).max(128).regex(ID_REGEX),
    paymentId: safeIdSchema,
    providerRef: z.string().trim().min(3).max(128),
    eventStatus: z.enum(['CAPTURED', 'FAILED']),
    amountEgp: z.number().int().min(10).max(5_000_000),
    currency: z.literal('EGP'),
    gatewayFeeEgp: z.number().int().min(0).max(500_000).default(0),
    timestamp: z.string().trim().min(10).max(64),
  })
  .strict();

export const simulateSandboxWebhookSchema = z
  .object({
    webhookEventId: z.string().trim().min(6).max(128).regex(ID_REGEX),
    eventStatus: z.enum(['CAPTURED', 'FAILED']).default('CAPTURED'),
    gatewayFeeEgp: z.number().int().min(0).max(500_000).optional(),
  })
  .strict();

export const cancelBookingWithPolicySchema = z
  .object({
    reasonCategory: z.enum([
      'CUSTOMER_CHANGE_MIND',
      'VENDOR_UNAVAILABLE',
      'FORCE_MAJEURE',
      'POLICY_BREACH',
    ]),
    reasonAr: z.string().trim().min(4).max(500),
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
  })
  .strict();

export const rescheduleBookingSchema = z
  .object({
    newDateCairo: z.string().regex(DATE_CAIRO_REGEX),
    newStartTimeCairo: z.string().regex(HHMM_REGEX).default('18:00'),
    newEndTimeCairo: z.string().regex(HHMM_REGEX).optional(),
    reasonAr: z.string().trim().min(4).max(400),
  })
  .strict();

export const createRefundRequestSchema = z
  .object({
    paymentId: safeIdSchema,
    amountEgp: z.number().int().min(1).max(5_000_000),
    reasonAr: z.string().trim().min(4).max(500),
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
  })
  .strict();

export const processRefundSchema = z
  .object({
    decision: z.enum(['PROCESSED', 'REJECTED']),
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
    reasonAr: z.string().trim().min(3).max(400).optional(),
  })
  .strict();

export const reverseLedgerEntrySchema = z
  .object({
    originalEntryId: safeIdSchema,
    amountEgp: z.number().int().min(1).max(5_000_000).optional(),
    reasonAr: z.string().trim().min(4).max(500),
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
  })
  .strict();

export const vendorSubmitCompletionSchema = z
  .object({
    proofNotesAr: z.string().trim().min(4).max(800),
    windowHoursOverride: z.number().int().min(1).max(336).optional(),
  })
  .strict();

export const customerConfirmCompletionSchema = z
  .object({
    notesAr: z.string().trim().max(400).optional(),
  })
  .strict();

export const openBookingDisputeSchema = z
  .object({
    reasonAr: z.string().trim().min(5).max(800),
  })
  .strict();

export const resolveDisputeSchema = z
  .object({
    resolution: z.enum(['RESOLVED_CUSTOMER', 'RESOLVED_VENDOR']),
    notesAr: z.string().trim().min(4).max(600),
  })
  .strict();

export const createSettlementSchema = z
  .object({
    businessId: safeIdSchema,
    periodStartCairo: z.string().regex(DATE_CAIRO_REGEX),
    periodEndCairo: z.string().regex(DATE_CAIRO_REGEX),
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
    notesAr: z.string().trim().max(400).optional(),
  })
  .strict();

export const disburseSettlementSchema = z
  .object({
    mode: z.enum(['SANDBOX', 'LIVE']).default('SANDBOX'),
    idempotencyKey: z.string().trim().min(6).max(128).regex(ID_REGEX),
    notesAr: z.string().trim().max(400).optional(),
  })
  .strict();

export const backupRestoreRequestSchema = z
  .object({
    mode: z.enum(['FULL_REPLACE', 'IDEMPOTENT_MERGE']).default('FULL_REPLACE'),
    snapshot: z
      .object({
        schemaVersion: z.literal('1.0'),
        exportedAt: z.string().min(10).max(64),
        environment: z.literal('SANDBOX_OR_TEST'),
        piiIncluded: z.boolean(),
        includedCollections: z.array(z.string().min(1).max(64)).min(1).max(32),
        counts: z.record(z.string(), z.number().int().min(0)),
        checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
        collections: z.record(z.string(), z.array(z.unknown())),
      })
      .strict(),
  })
  .strict();


