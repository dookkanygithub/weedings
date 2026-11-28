import { BusinessMemberRole, Permission, UserRole } from './rbac.ts';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION';
export type RecordStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
export type BookingStatus =
  | 'PENDING_VENDOR'
  | 'AWAITING_DEPOSIT'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED_CUSTOMER'
  | 'CANCELLED_VENDOR'
  | 'DISPUTED';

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
  category: string;
  governorateId: string;
  cityId: string;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  status: RecordStatus;
  commissionRateBps: number; // e.g., 1000 = 10%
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
  allowedBranchIds: string[]; // empty = all branches in this business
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
  slug: string;
  category: string;
  governorateId: string;
  cityId: string;
  districtAr: string;
  startingPriceEgp: number;
  currency: 'EGP';
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

/** 6. SERVICE */
export interface ServiceRecord {
  id: string;
  businessId: string;
  listingId: string;
  nameAr: string;
  descriptionAr: string;
  basePriceEgp: number;
  unitType: 'PER_EVENT' | 'PER_HOUR' | 'PER_GUEST';
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

/** 7. PACKAGE */
export interface PackageRecord {
  id: string;
  businessId: string;
  listingId: string;
  nameAr: string;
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
  priceEgp: number;
  depositPercent: number;
  includedCapacity: number;
  termsAr: string;
  createdAt: string;
}

/** 9. ADD_ON */
export interface AddOnRecord {
  id: string;
  businessId: string;
  nameAr: string;
  priceEgp: number;
  isQuantitative: boolean;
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

/** 11. RESOURCE (Bookable physical hall, photographer crew, etc.) */
export interface ResourceRecord {
  id: string;
  businessId: string;
  branchId: string;
  listingId: string;
  nameAr: string;
  resourceType: 'HALL' | 'CREW' | 'EQUIPMENT';
  maxCapacity: number;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

/** 12. RESOURCE_HOLD (Prevents double-booking in Africa/Cairo timezone) */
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
  status: 'ACTIVE' | 'RELEASED' | 'CONVERTED';
  createdAt: string;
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
  eventDateCairo: string;
  subtotalEgp: number;
  discountEgp: number;
  totalEgp: number;
  depositRequiredEgp: number;
  paidAmountEgp: number;
  currency: 'EGP';
  status: BookingStatus;
  createdAt: string;
  updatedAt: string;
}

/** 15. BOOKING_ADJUSTMENT */
export interface BookingAdjustmentRecord {
  id: string;
  bookingId: string;
  businessId: string;
  createdByUserId: string;
  adjustmentType: 'EXTRA_GUESTS' | 'ADD_ON_ADDED' | 'DISCOUNT' | 'DAMAGE_FEE';
  amountDeltaEgp: number;
  reasonAr: string;
  status: 'PENDING_CUSTOMER' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

/** 16. QUOTATION */
export interface QuotationRecord {
  id: string;
  bookingId?: string;
  customerId: string;
  businessId: string;
  createdByUserId: string;
  quotedTotalEgp: number;
  validUntilCairo: string;
  notesAr: string;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'EXPIRED' | 'REJECTED';
  createdAt: string;
  updatedAt: string;
}

/** 17. PAYMENT */
export interface PaymentRecord {
  id: string;
  bookingId: string;
  customerId: string;
  businessId: string;
  amountEgp: number;
  currency: 'EGP';
  method: 'INSTAPAY' | 'VODAFONE_CASH' | 'CARD' | 'BANK_TRANSFER' | 'CASH_BRANCH';
  providerRef?: string;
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
  reasonAr: string;
  approvedByUserId?: string;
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
  netVendorEgp: number;
  status: 'ACCRUED' | 'SETTLED' | 'REVERSED';
  createdAt: string;
}

/** 20. SETTLEMENT */
export interface SettlementRecord {
  id: string;
  businessId: string;
  periodStartCairo: string;
  periodEndCairo: string;
  totalNetEgp: number;
  currency: 'EGP';
  approvedByAdminId?: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'DISBURSED' | 'FAILED';
  createdAt: string;
  updatedAt: string;
}

/** 21. FINANCIAL_LEDGER (Immutable append-only double-entry journal) */
export interface FinancialLedgerRecord {
  id: string;
  businessId: string;
  bookingId?: string;
  settlementId?: string;
  entryType: 'PAYMENT_IN' | 'COMMISSION_FEE' | 'REFUND_OUT' | 'SETTLEMENT_PAYOUT';
  direction: 'CREDIT' | 'DEBIT';
  amountEgp: number;
  currency: 'EGP';
  idempotencyKey: string;
  createdAt: string;
}

/** 22. PRODUCT_DECISIONS (Governance, feature flags, city rollouts) */
export interface ProductDecisionRecord {
  id: string;
  key: string;
  titleAr: string;
  descriptionAr: string;
  scope: 'PLATFORM' | 'GOVERNORATE' | 'CITY';
  scopeId: string;
  valueJson: Record<string, unknown>;
  updatedByUserId: string;
  updatedAt: string;
}

/** 23. NOTIFICATIONS */
export interface NotificationRecord {
  id: string;
  recipientId: string;
  businessId?: string;
  channel: 'IN_APP' | 'EMAIL' | 'PHONE_FALLBACK';
  titleAr: string;
  bodyAr: string;
  isRead: boolean;
  createdAt: string;
}

/** 24. AUDIT_LOG (Immutable server-authored security & operational trail) */
export interface AuditLogRecord {
  id: string;
  actorUserId: string;
  actorPrimaryRole: UserRole;
  businessId?: string;
  action: string;
  targetCollection: string;
  targetDocumentId: string;
  outcome: 'ALLOWED' | 'DENIED_401' | 'DENIED_403' | 'VALIDATION_ERROR';
  reason?: string;
  ipHash?: string;
  createdAt: string;
}
