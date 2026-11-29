import type { PricingMode, ResourceTypeId, ServiceCategoryId } from './constants.ts';
import { BusinessMemberRole, Permission, UserRole } from './rbac.ts';
import type {
  BookingLifecycleStatus,
  DisputeLifecycleStatus,
  PaymentLifecycleStatus,
  ProductDecisionStatus,
  RefundLifecycleStatus,
  ResourceHoldLifecycleStatus,
  SettlementLifecycleStatus,
} from './stateMachines.ts';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION';
export type RecordStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'MAINTENANCE' | 'ARCHIVED' | 'SUSPENDED';
export type BookingStatus = BookingLifecycleStatus;

/** 1. USER (Public profile + Split PII sub-record) */
export interface UserRecord {
  id: string;
  displayName: string;
  primaryRole: UserRole;
  status: AccountStatus;
  governorateId: string;
  cityId: string;
  preferredLanguage: 'ar';
  authProviders: ('password' | 'google' | 'phone')[];
  createdAt: string;
  updatedAt: string;
}

export interface UserPrivatePii {
  userId: string;
  email: string;
  phoneNumber?: string;
  nationalIdLast4?: string;
  addressLine?: string;
  updatedAt: string;
}

/** 2. BUSINESS */
export interface BusinessRecord {
  id: string;
  ownerUserId: string;
  legalName: string;
  tradeNameAr: string;
  category: ServiceCategoryId;
  governorateId: string;
  cityId: string;
  descriptionAr?: string;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  status: RecordStatus;
  commissionRateBps: number;
  suspensionReasonAr?: string;
  suspendedAt?: string;
  suspendedByUserId?: string;
  createdAt: string;
  updatedAt: string;
}

/** 3. BUSINESS_MEMBER (Supports 1 account belonging to multiple businesses) */
export interface BusinessMemberRecord {
  id: string;
  businessId: string;
  userId: string;
  memberRole: BusinessMemberRole;
  permissions: Permission[];
  allowedBranchIds: string[];
  status: 'ACTIVE' | 'INVITED' | 'REVOKED';
  invitedByUserId: string;
  createdAt: string;
  updatedAt: string;
}

/** 4. BRANCH */
export interface BranchRecord {
  id: string;
  businessId: string;
  nameAr: string;
  governorateId: string;
  cityId: string;
  districtAr: string;
  addressAr: string;
  phonePublic: string;
  isPrimary: boolean;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

/** 5. LISTING */
export interface ListingRecord {
  id: string;
  businessId: string;
  branchId: string;
  titleAr: string;
  summaryAr?: string;
  slug: string;
  category: ServiceCategoryId;
  governorateId: string;
  cityId: string;
  districtAr: string;
  pricingMode?: PricingMode;
  startingPriceEgp: number;
  maxPriceEgp?: number;
  currency: 'EGP';
  coverMediaUrl?: string;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

/** 6. SERVICE */
export interface ServiceRecord {
  id: string;
  businessId: string;
  listingId: string;
  category: ServiceCategoryId;
  nameAr: string;
  descriptionAr: string;
  pricingMode: PricingMode;
  basePriceEgp: number;
  maxPriceEgp?: number;
  unitType: 'PER_EVENT' | 'PER_HOUR' | 'PER_GUEST';
  durationMinutes?: number;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

/** Common & Category-Specific fields for Package Versions */
export interface CategorySpecificPackageFields {
  // WEDDING_HALL
  bridalSuiteIncluded?: boolean;
  dinnerIncluded?: boolean;
  valetParking?: boolean;
  // PHOTOGRAPHER
  editedPhotosCount?: number;
  rawFilesIncluded?: boolean;
  albumIncluded?: boolean;
  sessionHours?: number;
  // MEDIA_COVERAGE
  cameraCount?: number;
  droneIncluded?: boolean;
  sameDayEditReel?: boolean;
  liveBroadcastReady?: boolean;
  // BEAUTY_MAKEUP
  trialSessionIncluded?: boolean;
  lashesIncluded?: boolean;
  assistantsCount?: number;
  // FLORAL_DECOR / CATERING / ZAFAA_SOUND
  customSpecsAr?: string;
}

/** 7. PACKAGE */
export interface PackageRecord {
  id: string;
  businessId: string;
  listingId: string;
  category: ServiceCategoryId;
  nameAr: string;
  currentVersionNumber: number;
  currentVersionId: string;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

/** 8. PACKAGE_VERSION (Immutable pricing/terms snapshot per version) */
export interface PackageVersionRecord {
  id: string;
  packageId: string;
  businessId: string;
  versionNumber: number;
  pricingMode: PricingMode;
  priceEgp: number;
  priceMaxEgp?: number;
  depositPercent: number;
  // Common Package Fields
  includedCapacity: number;
  durationMinutes: number;
  deliverablesAr: string[];
  includedServiceIds: string[];
  termsAr: string;
  // Category-Specific Fields
  categorySpecific: CategorySpecificPackageFields;
  createdByUserId: string;
  createdAt: string;
}

/** 9. ADD_ON (Explicit seller, actual executor, and customer-facing liable party) */
export interface AddOnRecord {
  id: string;
  businessId: string;
  nameAr: string;
  descriptionAr?: string;
  pricingMode: PricingMode;
  priceEgp: number;
  priceMaxEgp?: number;
  isQuantitative: boolean;
  unitLabelAr?: string;
  // Accountability chain
  isVenueManaged: boolean;
  sellerParty: 'VENUE' | 'VENDOR';
  sellerNameAr: string;
  executorParty: 'VENUE' | 'VENDOR' | 'EXTERNAL_PARTNER';
  executorNameAr: string;
  liablePartyToCustomer: 'VENUE' | 'VENDOR';
  liablePartyNameAr: string;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

/** 10. PACKAGE_ADD_ON */
export interface PackageAddOnRecord {
  id: string;
  packageId: string;
  addOnId: string;
  businessId: string;
  overridePriceEgp?: number;
  isIncludedByDefault: boolean;
  createdAt: string;
}

export interface WorkingHoursRule {
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  isOpen: boolean;
  startTime: string; // HH:mm in Africa/Cairo
  endTime: string; // HH:mm in Africa/Cairo
}

export interface ResourceAvailabilityRules {
  advanceNoticeHours: number;
  maxAdvanceDays: number;
  requiresDeposit: boolean;
}

/** 11. RESOURCE (Independent bookable hall, sub-hall, photographer, team, car, equipment) */
export interface ResourceRecord {
  id: string;
  businessId: string;
  branchId: string;
  listingId: string;
  nameAr: string;
  resourceType: ResourceTypeId;
  minCapacity: number;
  maxCapacity: number;
  bookingDurationMinutes: number;
  preparationTimeMinutes: number;
  bufferTimeMinutes: number;
  allowMultipleBookingsPerDay: boolean;
  maxBookingsPerDay: number;
  workingHours: WorkingHoursRule[];
  availabilityRules: ResourceAvailabilityRules;
  blockedDates: string[]; // YYYY-MM-DD in Africa/Cairo
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

/** 12. RESOURCE_HOLD (Atomic lock preventing double-booking in Africa/Cairo timezone) */
export interface ResourceHoldRecord {
  id: string;
  resourceId: string;
  businessId: string;
  bookingId?: string;
  holderUserId: string;
  startAtCairo: string;
  endAtCairo: string;
  expiresAt: string;
  holdType: 'SOFT_CHECKOUT' | 'BOOKING_LOCK' | 'VENDOR_BLOCK';
  status: ResourceHoldLifecycleStatus;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt?: string;
}

/** 13. EVENT (Customer's wedding/engagement occasion) */
export interface EventRecord {
  id: string;
  customerId: string;
  titleAr: string;
  eventType: 'WEDDING' | 'ENGAGEMENT' | 'KATB_KETAB' | 'HENNA' | 'OTHER';
  eventDateCairo: string;
  governorateId: string;
  cityId: string;
  estimatedGuests: number;
  createdAt: string;
  updatedAt: string;
}

/** Immutable frozen agreement snapshot captured at booking creation */
export interface BookingAgreementSnapshotAddOn {
  addOnId: string;
  nameAr: string;
  unitPriceEgp: number;
  quantity: number;
  totalEgp: number;
  isVenueManaged: boolean;
  sellerParty: 'VENUE' | 'VENDOR';
  sellerNameAr: string;
  executorParty: 'VENUE' | 'VENDOR' | 'EXTERNAL_PARTNER';
  executorNameAr: string;
  liablePartyToCustomer: 'VENUE' | 'VENDOR';
  liablePartyNameAr: string;
}

export interface CancellationPolicyTier {
  freeCancelDaysBefore: number;
  partialRefundDaysBefore: number;
  partialRefundPercent: number;
  lateCancelRefundPercent: number;
  vendorFaultRefundPercent: number;
  allowReschedule: boolean;
  rescheduleMinDaysBefore: number;
  rescheduleFeePercent: number;
}

export interface CancellationPolicySnapshot extends CancellationPolicyTier {
  category: ServiceCategoryId;
  policyVersion: string;
  summaryAr: string;
  capturedAt: string;
}

export interface BookingAgreementSnapshot {
  snapshotVersion: number;
  capturedAt: string;
  bookingSource: 'DIRECT_PACKAGE' | 'QUOTATION' | 'LEGACY_DIRECT';
  business: {
    id: string;
    tradeNameAr: string;
    category: ServiceCategoryId;
  };
  branch: {
    id: string;
    nameAr: string;
    districtAr: string;
    addressAr: string;
  };
  listing: {
    id: string;
    titleAr: string;
    category: ServiceCategoryId;
  };
  packageSnapshot?: {
    packageId: string;
    packageNameAr: string;
    versionId: string;
    versionNumber: number;
    pricingMode: PricingMode;
    priceEgp: number;
    depositPercent: number;
    includedCapacity: number;
    durationMinutes: number;
    deliverablesAr: string[];
    termsAr: string;
  };
  quotationSnapshot?: {
    quotationId: string;
    quotedTotalEgp: number;
    notesAr: string;
    validUntilCairo: string;
  };
  addOns: BookingAgreementSnapshotAddOn[];
  resourceSnapshot?: {
    resourceId: string;
    nameAr: string;
    resourceType: ResourceTypeId;
  };
  schedule: {
    eventDateCairo: string;
    startAtCairo?: string;
    endAtCairo?: string;
    guestCount?: number;
    timezone: 'Africa/Cairo';
  };
  pricing: {
    basePriceEgp: number;
    addOnsTotalEgp: number;
    subtotalEgp: number;
    discountEgp: number;
    totalEgp: number;
    depositRequiredEgp: number;
    currency: 'EGP';
  };
  cancellationPolicyAr: string;
  cancellationPolicy?: CancellationPolicySnapshot;
  termsAr: string;
}

export interface BookingFinancialSummary {
  agreedTotalEgp: number;
  collectedOnlineEgp: number;
  paidDirectOffPlatformEgp: number;
  refundedEgp: number;
  commissionEgp: number;
  gatewayFeeEgp: number;
  vendorNetReceivableEgp: number;
  settledToVendorEgp: number;
  remainingCustomerBalanceEgp: number;
  lastReconciledAt: string;
}

export interface BookingCompletionProof {
  status:
    | 'NOT_SUBMITTED'
    | 'PENDING_CUSTOMER_CONFIRMATION'
    | 'CONFIRMED_BY_CUSTOMER'
    | 'AUTO_COMPLETED'
    | 'DISPUTED_HOLD';
  windowHours: number;
  vendorSubmittedAt?: string;
  vendorSubmittedByUserId?: string;
  proofNotesAr?: string;
  windowOpensAt?: string;
  windowClosesAt?: string;
  customerConfirmedAt?: string;
  customerConfirmedByUserId?: string;
  autoCompletedAt?: string;
  disputeOpenedAt?: string;
  disputeReasonAr?: string;
}

export interface BookingCancellationMeta {
  cancelledAt: string;
  cancelledByUserId: string;
  cancelledByRole: 'CUSTOMER' | 'VENDOR' | 'ADMIN';
  reasonCategory: 'CUSTOMER_CHANGE_MIND' | 'VENDOR_UNAVAILABLE' | 'FORCE_MAJEURE' | 'POLICY_BREACH';
  reasonAr: string;
  refundPercentApplied: number;
  refundAmountEgp: number;
  policyRuleAppliedAr: string;
}

/** 14. BOOKING */
export interface BookingRecord {
  id: string;
  eventId: string;
  customerId: string;
  businessId: string;
  branchId: string;
  listingId: string;
  packageVersionId?: string;
  resourceId?: string;
  quotationId?: string;
  holdId?: string;
  bookingSource?: 'DIRECT_PACKAGE' | 'QUOTATION' | 'LEGACY_DIRECT';
  eventDateCairo: string;
  startAtCairo?: string;
  endAtCairo?: string;
  guestCount?: number;
  subtotalEgp: number;
  discountEgp: number;
  totalEgp: number;
  depositRequiredEgp: number;
  paidAmountEgp: number;
  currency: 'EGP';
  status: BookingStatus;
  paymentStatus?: PaymentLifecycleStatus;
  refundStatus?: RefundLifecycleStatus;
  disputeStatus?: DisputeLifecycleStatus;
  settlementStatus?: SettlementLifecycleStatus;
  cancellationPolicyAr?: string;
  cancellationMeta?: BookingCancellationMeta;
  rescheduleCount?: number;
  completionProof?: BookingCompletionProof;
  financialSummary?: BookingFinancialSummary;
  suspensionReviewReason?: string;
  agreementSnapshot?: BookingAgreementSnapshot;
  createdAt: string;
  updatedAt: string;
}

export type BookingAdjustmentType =
  | 'SCHEDULE_CHANGE'
  | 'RESOURCE_CHANGE'
  | 'PACKAGE_CHANGE'
  | 'EXTRA_GUESTS'
  | 'ADD_ON_ADDED'
  | 'HOURS_EXTENSION'
  | 'DISCOUNT'
  | 'DAMAGE_FEE';

export interface BookingAdjustmentProposedChanges {
  newEventDateCairo?: string;
  newStartTimeCairo?: string;
  newEndTimeCairo?: string;
  newResourceId?: string;
  newPackageVersionId?: string;
  guestCountDelta?: number;
  extraHours?: number;
  addOnIds?: string[];
}

/** 15. BOOKING_ADJUSTMENT (Mutual customer/vendor consent with availability re-check) */
export interface BookingAdjustmentRecord {
  id: string;
  bookingId: string;
  businessId: string;
  createdByUserId: string;
  proposedByRole: 'CUSTOMER' | 'VENDOR';
  adjustmentType: BookingAdjustmentType;
  proposedChanges?: BookingAdjustmentProposedChanges;
  amountDeltaEgp: number;
  reasonAr: string;
  customerApproved: boolean;
  vendorApproved: boolean;
  requiresAvailabilityRecheck?: boolean;
  status: 'PENDING_CUSTOMER' | 'PENDING_VENDOR' | 'APPROVED' | 'REJECTED';
  resolvedByUserId?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

/** 16. QUOTATION */
export interface QuotationRecord {
  id: string;
  bookingId?: string;
  convertedBookingId?: string;
  eventId?: string;
  customerId: string;
  businessId: string;
  branchId?: string;
  listingId?: string;
  resourceId?: string;
  createdByUserId: string;
  eventDateCairo?: string;
  startAtCairo?: string;
  endAtCairo?: string;
  guestCount?: number;
  requestedNotesAr?: string;
  lineItems?: { titleAr: string; amountEgp: number }[];
  quotedTotalEgp: number;
  validUntilCairo: string;
  notesAr: string;
  status: 'REQUESTED' | 'DRAFT' | 'SENT' | 'ACCEPTED' | 'EXPIRED' | 'REJECTED';
  acceptedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PaymentSettlementChannel = 'PLATFORM_ELECTRONIC' | 'DIRECT_OFF_PLATFORM';

/** 17. PAYMENT (Never stores card PAN/CVV/expiry; strictly Sandbox unless decision enables Live) */
export interface PaymentRecord {
  id: string;
  bookingId: string;
  customerId: string;
  businessId: string;
  amountEgp: number;
  gatewayFeeEgp?: number;
  currency: 'EGP';
  method: 'INSTAPAY' | 'VODAFONE_CASH' | 'CARD' | 'BANK_TRANSFER' | 'CASH_BRANCH';
  mode?: 'SANDBOX' | 'LIVE';
  settlementChannel?: PaymentSettlementChannel;
  providerRef?: string;
  idempotencyKey?: string;
  webhookEventId?: string;
  clientReturnObservedAt?: string;
  capturedAt?: string;
  recordedByUserId?: string;
  notesAr?: string;
  status: 'PENDING' | 'CAPTURED' | 'FAILED' | 'VOIDED';
  createdAt: string;
  updatedAt: string;
}

/** 18. REFUND */
export interface RefundRecord {
  id: string;
  paymentId: string;
  bookingId: string;
  customerId: string;
  businessId: string;
  amountEgp: number;
  refundType?: 'FULL' | 'PARTIAL';
  initiatedBy?: 'CUSTOMER' | 'VENDOR' | 'ADMIN';
  reasonAr: string;
  approvedByUserId?: string;
  idempotencyKey?: string;
  processedAt?: string;
  status: 'REQUESTED' | 'APPROVED' | 'PROCESSED' | 'REJECTED';
  createdAt: string;
  updatedAt: string;
}

/** 19. COMMISSION */
export interface CommissionRecord {
  id: string;
  bookingId: string;
  businessId: string;
  grossAmountEgp: number;
  rateBps: number;
  commissionAmountEgp: number;
  gatewayFeeEgp?: number;
  netVendorEgp: number;
  reversedAmountEgp?: number;
  mode?: 'SANDBOX' | 'LIVE';
  settlementId?: string;
  status: 'ACCRUED' | 'SETTLED' | 'REVERSED';
  createdAt: string;
  updatedAt?: string;
}

/** 20. SETTLEMENT */
export interface SettlementRecord {
  id: string;
  businessId: string;
  periodStartCairo: string;
  periodEndCairo: string;
  totalNetEgp: number;
  currency: 'EGP';
  mode?: 'SANDBOX' | 'LIVE';
  commissionIds?: string[];
  bookingIds?: string[];
  idempotencyKey?: string;
  approvedByAdminId?: string;
  disbursedAt?: string;
  notesAr?: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'DISBURSED' | 'FAILED';
  createdAt: string;
  updatedAt: string;
}

export type FinancialLedgerEntryType =
  | 'PAYMENT_IN'
  | 'GATEWAY_FEE'
  | 'COMMISSION_FEE'
  | 'REFUND_OUT'
  | 'COMMISSION_REVERSAL'
  | 'SETTLEMENT_PAYOUT'
  | 'OFF_PLATFORM_DIRECT_RECORD'
  | 'REVERSAL_ENTRY'
  | 'ADJUSTMENT_ENTRY';

/** 21. FINANCIAL_LEDGER (Immutable append-only double-entry journal) */
export interface FinancialLedgerRecord {
  id: string;
  businessId: string;
  bookingId?: string;
  paymentId?: string;
  refundId?: string;
  commissionId?: string;
  settlementId?: string;
  settlementChannel?: PaymentSettlementChannel;
  entryType: FinancialLedgerEntryType;
  direction: 'CREDIT' | 'DEBIT';
  amountEgp: number;
  currency: 'EGP';
  mode?: 'SANDBOX' | 'LIVE';
  idempotencyKey: string;
  reversesEntryId?: string;
  reasonAr?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

/** 22. PRODUCT_DECISIONS */
export interface ProductDecisionRecord {
  id: string;
  decisionNumber?: number;
  key: string;
  commercialFeatureKey?: string;
  titleAr: string;
  descriptionAr: string;
  scope: 'PLATFORM' | 'GOVERNORATE' | 'CITY';
  scopeId: string;
  status?: ProductDecisionStatus;
  valueJson: Record<string, unknown>;
  reviewNotesAr?: string;
  reviewedByUserId?: string;
  updatedByUserId: string;
  updatedAt: string;
}

export interface EmailReadyNotificationPayload {
  toUserIdOrRole: string;
  subjectAr: string;
  bodyAr: string;
  queuedAt: string;
}

/** 23. NOTIFICATIONS */
export interface NotificationRecord {
  id: string;
  recipientId: string;
  businessId?: string;
  channel: 'IN_APP' | 'EMAIL' | 'PHONE_FALLBACK';
  eventType?: string;
  relatedEntityType?:
    | 'BOOKING'
    | 'QUOTATION'
    | 'HOLD'
    | 'ADJUSTMENT'
    | 'BUSINESS'
    | 'REVIEW'
    | 'PAYMENT'
    | 'REFUND'
    | 'SETTLEMENT';
  relatedEntityId?: string;
  titleAr: string;
  bodyAr: string;
  emailReadyPayload?: EmailReadyNotificationPayload;
  isRead: boolean;
  createdAt: string;
}

/** 24. AUDIT_LOG */
export interface AuditLogRecord {
  id: string;
  actorUserId: string;
  actorPrimaryRole: UserRole;
  businessId?: string;
  action: string;
  targetCollection: string;
  targetDocumentId: string;
  outcome: 'ALLOWED' | 'DENIED_401' | 'DENIED_403' | 'VALIDATION_ERROR';
  previousState?: string;
  newState?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
  ipHash?: string;
  createdAt: string;
}

/** 25. MEDIA_ASSET (Validated Cloud Storage / Media reference linked to catalog entities) */
export interface MediaAssetRecord {
  id: string;
  businessId: string;
  ownerUserId: string;
  targetType: 'LISTING' | 'SERVICE' | 'PACKAGE' | 'RESOURCE';
  targetId: string;
  mediaKind: 'IMAGE' | 'VIDEO';
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  publicUrl: string;
  captionAr?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
}

/** 26. REVIEW (Strictly gated post-completion verified customer rating) */
export interface ReviewRecord {
  id: string;
  bookingId: string;
  listingId: string;
  businessId: string;
  customerId: string;
  rating: number;
  commentAr: string;
  createdAt: string;
}
