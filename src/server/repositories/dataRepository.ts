import { checkResourceAvailability } from '../../domain/availability.ts';
import type {
  AddOnRecord,
  AuditLogRecord,
  BookingAdjustmentRecord,
  BookingRecord,
  BookingStatus,
  BranchRecord,
  BusinessMemberRecord,
  BusinessRecord,
  CommissionRecord,
  EventRecord,
  FinancialLedgerRecord,
  ListingRecord,
  MediaAssetRecord,
  NotificationRecord,
  PackageAddOnRecord,
  PackageRecord,
  PackageVersionRecord,
  PaymentRecord,
  ProductDecisionRecord,
  QuotationRecord,
  RefundRecord,
  ResourceHoldRecord,
  ResourceRecord,
  ReviewRecord,
  ServiceRecord,
  SettlementRecord,
  UserPrivatePii,
  UserRecord,
} from '../../domain/entities.ts';
import { computeBookingFinancialSummary } from '../services/paymentAdapter.ts';
import { buildDefaultTenProductDecisions } from '../../domain/stateMachines.ts';
import { getAdminFirestoreDb } from '../firebaseAdmin.ts';

export interface DataContext {
  callerToken?: string;
}

export interface AcquireHoldParams {
  hold: ResourceHoldRecord;
  dateCairo: string;
  startTimeCairo?: string;
  endTimeCairo?: string;
  guestCount?: number;
  excludeBookingId?: string;
  excludeHoldId?: string;
  nowIso: string;
}

export type AcquireHoldResult =
  | { ok: true; idempotentReplay: boolean; hold: ResourceHoldRecord }
  | { ok: false; errorCode: string; messageAr: string };

export interface CreateBookingAtomicParams {
  booking: BookingRecord;
  dateCairo?: string;
  startTimeCairo?: string;
  endTimeCairo?: string;
  guestCount?: number;
  existingHoldId?: string;
  idempotencyKey?: string;
  nowIso: string;
}

export type CreateBookingAtomicResult =
  | { ok: true; idempotentReplay: boolean; booking: BookingRecord; hold?: ResourceHoldRecord }
  | { ok: false; errorCode: string; messageAr: string };

export interface ProcessPaymentWebhookParams {
  webhookEventId: string;
  paymentId: string;
  eventStatus: 'CAPTURED' | 'FAILED';
  gatewayFeeEgp: number;
  commissionRateBps: number;
  nowIso: string;
}

export type ProcessPaymentWebhookResult =
  | {
      ok: true;
      idempotentReplay: boolean;
      payment: PaymentRecord;
      booking: BookingRecord;
      commission: CommissionRecord | null;
      ledgerEntries: FinancialLedgerRecord[];
    }
  | { ok: false; errorCode: string; messageAr: string };

export interface ProcessRefundAtomicParams {
  refundId: string;
  bookingId: string;
  paymentId: string;
  amountEgp: number;
  refundType: 'FULL' | 'PARTIAL';
  initiatedBy: 'CUSTOMER' | 'VENDOR' | 'ADMIN';
  approvedByUserId: string;
  reasonAr: string;
  idempotencyKey: string;
  nowIso: string;
}

export type ProcessRefundAtomicResult =
  | {
      ok: true;
      idempotentReplay: boolean;
      refund: RefundRecord;
      booking: BookingRecord;
      ledgerEntries: FinancialLedgerRecord[];
    }
  | { ok: false; errorCode: string; messageAr: string };

export interface ListingSearchFilters {
  governorateId?: string;
  cityId?: string;
  districtAr?: string;
  category?: string;
  minPriceEgp?: number;
  maxPriceEgp?: number;
  q?: string;
}

export interface IDataRepository {
  getUserById(userId: string, ctx?: DataContext): Promise<UserRecord | null>;
  upsertUser(user: UserRecord, ctx?: DataContext): Promise<void>;
  getUserPrivatePii(userId: string, ctx?: DataContext): Promise<UserPrivatePii | null>;
  upsertUserPrivatePii(pii: UserPrivatePii, ctx?: DataContext): Promise<void>;

  getBusinessById(businessId: string, ctx?: DataContext): Promise<BusinessRecord | null>;
  listPublicBusinesses(ctx?: DataContext): Promise<BusinessRecord[]>;
  createBusiness(business: BusinessRecord, ctx?: DataContext): Promise<void>;
  updateBusiness(
    businessId: string,
    patch: Partial<BusinessRecord>,
    ctx?: DataContext
  ): Promise<BusinessRecord | null>;

  getBusinessMember(
    businessId: string,
    userId: string,
    ctx?: DataContext
  ): Promise<BusinessMemberRecord | null>;
  listBusinessMembersByUser(userId: string, ctx?: DataContext): Promise<BusinessMemberRecord[]>;
  listBusinessMembersByBusiness(
    businessId: string,
    ctx?: DataContext
  ): Promise<BusinessMemberRecord[]>;
  upsertBusinessMember(member: BusinessMemberRecord, ctx?: DataContext): Promise<void>;

  getBranchById(branchId: string, ctx?: DataContext): Promise<BranchRecord | null>;
  listBranchesByBusiness(businessId: string, ctx?: DataContext): Promise<BranchRecord[]>;
  createBranch(branch: BranchRecord, ctx?: DataContext): Promise<void>;
  updateBranch(
    branchId: string,
    patch: Partial<BranchRecord>,
    ctx?: DataContext
  ): Promise<BranchRecord | null>;

  getListingById(listingId: string, ctx?: DataContext): Promise<ListingRecord | null>;
  listPublicListings(
    filters?: ListingSearchFilters,
    ctx?: DataContext
  ): Promise<ListingRecord[]>;
  listListingsByBusiness(businessId: string, ctx?: DataContext): Promise<ListingRecord[]>;
  createListing(listing: ListingRecord, ctx?: DataContext): Promise<void>;
  updateListing(
    listingId: string,
    patch: Partial<ListingRecord>,
    ctx?: DataContext
  ): Promise<ListingRecord | null>;

  getServiceById(serviceId: string, ctx?: DataContext): Promise<ServiceRecord | null>;
  listServicesByBusiness(businessId: string, ctx?: DataContext): Promise<ServiceRecord[]>;
  listServicesByListing(listingId: string, ctx?: DataContext): Promise<ServiceRecord[]>;
  createService(service: ServiceRecord, ctx?: DataContext): Promise<void>;
  updateService(
    serviceId: string,
    patch: Partial<ServiceRecord>,
    ctx?: DataContext
  ): Promise<ServiceRecord | null>;

  getPackageById(packageId: string, ctx?: DataContext): Promise<PackageRecord | null>;
  getPackageVersionById(versionId: string, ctx?: DataContext): Promise<PackageVersionRecord | null>;
  listPackagesByBusiness(businessId: string, ctx?: DataContext): Promise<PackageRecord[]>;
  listPackagesByListing(listingId: string, ctx?: DataContext): Promise<PackageRecord[]>;
  listPackageVersions(packageId: string, ctx?: DataContext): Promise<PackageVersionRecord[]>;
  createPackageWithVersion(
    pkg: PackageRecord,
    version: PackageVersionRecord,
    ctx?: DataContext
  ): Promise<void>;
  updatePackageCreateNewVersion(
    packageId: string,
    pkgPatch: Partial<PackageRecord>,
    newVersion: PackageVersionRecord,
    ctx?: DataContext
  ): Promise<{ pkg: PackageRecord; version: PackageVersionRecord } | null>;

  getAddOnById(addOnId: string, ctx?: DataContext): Promise<AddOnRecord | null>;
  listAddOnsByBusiness(businessId: string, ctx?: DataContext): Promise<AddOnRecord[]>;
  createAddOn(addOn: AddOnRecord, ctx?: DataContext): Promise<void>;
  updateAddOn(
    addOnId: string,
    patch: Partial<AddOnRecord>,
    ctx?: DataContext
  ): Promise<AddOnRecord | null>;
  attachAddOnToPackage(mapping: PackageAddOnRecord, ctx?: DataContext): Promise<void>;
  listPackageAddOnsByPackage(packageId: string, ctx?: DataContext): Promise<PackageAddOnRecord[]>;

  getResourceById(resourceId: string, ctx?: DataContext): Promise<ResourceRecord | null>;
  listResourcesByBusiness(businessId: string, ctx?: DataContext): Promise<ResourceRecord[]>;
  listResourcesByListing(listingId: string, ctx?: DataContext): Promise<ResourceRecord[]>;
  createResource(resource: ResourceRecord, ctx?: DataContext): Promise<void>;
  updateResource(
    resourceId: string,
    patch: Partial<ResourceRecord>,
    ctx?: DataContext
  ): Promise<ResourceRecord | null>;

  getResourceHoldById(holdId: string, ctx?: DataContext): Promise<ResourceHoldRecord | null>;
  createResourceHold(hold: ResourceHoldRecord, ctx?: DataContext): Promise<void>;
  updateResourceHold(
    holdId: string,
    patch: Partial<ResourceHoldRecord>,
    ctx?: DataContext
  ): Promise<ResourceHoldRecord | null>;
  listResourceHoldsByResource(resourceId: string, ctx?: DataContext): Promise<ResourceHoldRecord[]>;
  acquireResourceHoldAtomic(
    params: AcquireHoldParams,
    ctx?: DataContext
  ): Promise<AcquireHoldResult>;
  sweepExpiredHolds(nowIso: string, ctx?: DataContext): Promise<ResourceHoldRecord[]>;

  createEvent(event: EventRecord, ctx?: DataContext): Promise<void>;
  getEventById(eventId: string, ctx?: DataContext): Promise<EventRecord | null>;
  listEventsByCustomer(customerId: string, ctx?: DataContext): Promise<EventRecord[]>;

  getBookingById(bookingId: string, ctx?: DataContext): Promise<BookingRecord | null>;
  listBookingsByCustomer(customerId: string, ctx?: DataContext): Promise<BookingRecord[]>;
  listBookingsByBusiness(businessId: string, ctx?: DataContext): Promise<BookingRecord[]>;
  listBookingsByResource(resourceId: string, ctx?: DataContext): Promise<BookingRecord[]>;
  listBookingsByEvent(eventId: string, ctx?: DataContext): Promise<BookingRecord[]>;
  createBooking(booking: BookingRecord, ctx?: DataContext): Promise<void>;
  createBookingAtomic(
    params: CreateBookingAtomicParams,
    ctx?: DataContext
  ): Promise<CreateBookingAtomicResult>;
  updateBookingStatus(
    bookingId: string,
    status: BookingStatus,
    updatedAt: string,
    ctx?: DataContext
  ): Promise<BookingRecord | null>;
  updateBookingControlled(
    bookingId: string,
    patch: Partial<
      Pick<
        BookingRecord,
        | 'status'
        | 'resourceId'
        | 'eventDateCairo'
        | 'startAtCairo'
        | 'endAtCairo'
        | 'guestCount'
        | 'totalEgp'
        | 'depositRequiredEgp'
        | 'paidAmountEgp'
        | 'paymentStatus'
        | 'refundStatus'
        | 'disputeStatus'
        | 'settlementStatus'
        | 'cancellationPolicyAr'
        | 'cancellationMeta'
        | 'rescheduleCount'
        | 'completionProof'
        | 'financialSummary'
        | 'suspensionReviewReason'
        | 'holdId'
        | 'updatedAt'
      >
    >,
    ctx?: DataContext
  ): Promise<BookingRecord | null>;

  createQuotation(quotation: QuotationRecord, ctx?: DataContext): Promise<void>;
  getQuotationById(quotationId: string, ctx?: DataContext): Promise<QuotationRecord | null>;
  listQuotationsByCustomer(customerId: string, ctx?: DataContext): Promise<QuotationRecord[]>;
  listQuotationsByBusiness(businessId: string, ctx?: DataContext): Promise<QuotationRecord[]>;
  updateQuotation(
    quotationId: string,
    patch: Partial<QuotationRecord>,
    ctx?: DataContext
  ): Promise<QuotationRecord | null>;

  createBookingAdjustment(adjustment: BookingAdjustmentRecord, ctx?: DataContext): Promise<void>;
  getBookingAdjustmentById(
    adjustmentId: string,
    ctx?: DataContext
  ): Promise<BookingAdjustmentRecord | null>;
  listBookingAdjustmentsByBooking(
    bookingId: string,
    ctx?: DataContext
  ): Promise<BookingAdjustmentRecord[]>;
  updateBookingAdjustment(
    adjustmentId: string,
    patch: Partial<BookingAdjustmentRecord>,
    ctx?: DataContext
  ): Promise<BookingAdjustmentRecord | null>;

  getMediaAssetById(mediaId: string, ctx?: DataContext): Promise<MediaAssetRecord | null>;
  listMediaAssetsByBusiness(businessId: string, ctx?: DataContext): Promise<MediaAssetRecord[]>;
  listMediaAssetsByTarget(
    targetType: MediaAssetRecord['targetType'],
    targetId: string,
    ctx?: DataContext
  ): Promise<MediaAssetRecord[]>;
  createMediaAsset(asset: MediaAssetRecord, ctx?: DataContext): Promise<void>;
  archiveMediaAsset(mediaId: string, ctx?: DataContext): Promise<MediaAssetRecord | null>;

  listProductDecisions(ctx?: DataContext): Promise<ProductDecisionRecord[]>;
  getProductDecisionById(
    decisionId: string,
    ctx?: DataContext
  ): Promise<ProductDecisionRecord | null>;
  upsertProductDecision(decision: ProductDecisionRecord, ctx?: DataContext): Promise<void>;

  createNotification(notification: NotificationRecord, ctx?: DataContext): Promise<void>;
  listNotificationsByRecipient(
    recipientId: string,
    ctx?: DataContext
  ): Promise<NotificationRecord[]>;
  markNotificationRead(
    notificationId: string,
    ctx?: DataContext
  ): Promise<NotificationRecord | null>;

  createReview(review: ReviewRecord, ctx?: DataContext): Promise<void>;
  getReviewByBookingId(bookingId: string, ctx?: DataContext): Promise<ReviewRecord | null>;
  listReviewsByListing(listingId: string, ctx?: DataContext): Promise<ReviewRecord[]>;

  // Phase 4: Payments, Refunds, Commissions, Settlements & Append-Only Financial Ledger
  createPayment(payment: PaymentRecord, ctx?: DataContext): Promise<void>;
  getPaymentById(paymentId: string, ctx?: DataContext): Promise<PaymentRecord | null>;
  getPaymentByIdempotencyKey(idempotencyKey: string, ctx?: DataContext): Promise<PaymentRecord | null>;
  listPaymentsByBooking(bookingId: string, ctx?: DataContext): Promise<PaymentRecord[]>;
  listPaymentsByBusiness(businessId: string, ctx?: DataContext): Promise<PaymentRecord[]>;
  updatePayment(
    paymentId: string,
    patch: Partial<PaymentRecord>,
    ctx?: DataContext
  ): Promise<PaymentRecord | null>;

  createRefund(refund: RefundRecord, ctx?: DataContext): Promise<void>;
  getRefundById(refundId: string, ctx?: DataContext): Promise<RefundRecord | null>;
  listRefundsByBooking(bookingId: string, ctx?: DataContext): Promise<RefundRecord[]>;
  listRefundsByBusiness(businessId: string, ctx?: DataContext): Promise<RefundRecord[]>;
  updateRefund(
    refundId: string,
    patch: Partial<RefundRecord>,
    ctx?: DataContext
  ): Promise<RefundRecord | null>;

  upsertCommission(commission: CommissionRecord, ctx?: DataContext): Promise<void>;
  getCommissionByBookingId(bookingId: string, ctx?: DataContext): Promise<CommissionRecord | null>;
  listCommissionsByBusiness(businessId: string, ctx?: DataContext): Promise<CommissionRecord[]>;

  createSettlement(settlement: SettlementRecord, ctx?: DataContext): Promise<void>;
  getSettlementById(settlementId: string, ctx?: DataContext): Promise<SettlementRecord | null>;
  listSettlementsByBusiness(businessId: string, ctx?: DataContext): Promise<SettlementRecord[]>;
  updateSettlement(
    settlementId: string,
    patch: Partial<SettlementRecord>,
    ctx?: DataContext
  ): Promise<SettlementRecord | null>;

  appendFinancialLedgerAtomic(
    entry: FinancialLedgerRecord,
    ctx?: DataContext
  ): Promise<{ idempotentReplay: boolean; entry: FinancialLedgerRecord }>;
  getFinancialLedgerById(ledgerId: string, ctx?: DataContext): Promise<FinancialLedgerRecord | null>;
  listFinancialLedgerByBusiness(
    businessId: string,
    ctx?: DataContext
  ): Promise<FinancialLedgerRecord[]>;
  listFinancialLedgerByBooking(
    bookingId: string,
    ctx?: DataContext
  ): Promise<FinancialLedgerRecord[]>;
  updateFinancialLedgerEntry(ledgerId: string, patch: Partial<FinancialLedgerRecord>): Promise<never>;
  deleteFinancialLedgerEntry(ledgerId: string): Promise<never>;

  processPaymentWebhookAtomic(
    params: ProcessPaymentWebhookParams,
    ctx?: DataContext
  ): Promise<ProcessPaymentWebhookResult>;
  processRefundAtomic(
    params: ProcessRefundAtomicParams,
    ctx?: DataContext
  ): Promise<ProcessRefundAtomicResult>;
  recordOffPlatformPaymentAtomic(
    params: {
      payment: PaymentRecord;
      ledgerEntry: FinancialLedgerRecord;
      nowIso: string;
    },
    ctx?: DataContext
  ): Promise<{ idempotentReplay: boolean; payment: PaymentRecord; booking: BookingRecord; ledgerEntry: FinancialLedgerRecord }>;
  listPendingCompletionBookings(ctx?: DataContext): Promise<BookingRecord[]>;

  appendAuditLog(log: AuditLogRecord, ctx?: DataContext): Promise<void>;
  listAuditLogs(businessId?: string, ctx?: DataContext): Promise<AuditLogRecord[]>;
}

/**
 * Deterministic in-memory repository used in automated tests (Vitest)
 * and as a non-persistent fallback when Admin Firestore IAM is disabled.
 */
export class InMemoryDataRepository implements IDataRepository {
  public users = new Map<string, UserRecord>();
  public userPii = new Map<string, UserPrivatePii>();
  public businesses = new Map<string, BusinessRecord>();
  public businessMembers = new Map<string, BusinessMemberRecord>();
  public branches = new Map<string, BranchRecord>();
  public listings = new Map<string, ListingRecord>();
  public services = new Map<string, ServiceRecord>();
  public packages = new Map<string, PackageRecord>();
  public packageVersions = new Map<string, PackageVersionRecord>();
  public addOns = new Map<string, AddOnRecord>();
  public packageAddOns = new Map<string, PackageAddOnRecord>();
  public resources = new Map<string, ResourceRecord>();
  public resourceHolds = new Map<string, ResourceHoldRecord>();
  public events = new Map<string, EventRecord>();
  public bookings = new Map<string, BookingRecord>();
  public quotations = new Map<string, QuotationRecord>();
  public bookingAdjustments = new Map<string, BookingAdjustmentRecord>();
  public mediaAssets = new Map<string, MediaAssetRecord>();
  public productDecisions = new Map<string, ProductDecisionRecord>();
  public notifications = new Map<string, NotificationRecord>();
  public reviews = new Map<string, ReviewRecord>();
  public payments = new Map<string, PaymentRecord>();
  public refunds = new Map<string, RefundRecord>();
  public commissions = new Map<string, CommissionRecord>();
  public settlements = new Map<string, SettlementRecord>();
  public financialLedger = new Map<string, FinancialLedgerRecord>();
  public processedWebhookEvents = new Set<string>();
  public auditLogs: AuditLogRecord[] = [];
  private resourceLocks = new Map<string, Promise<void>>();
  private financeLocks = new Map<string, Promise<void>>();

  constructor() {
    const nowIso = new Date().toISOString();
    for (const dec of buildDefaultTenProductDecisions(nowIso)) {
      this.productDecisions.set(dec.id, dec);
    }
  }

  /**
   * Serializes concurrent transaction attempts per resourceId so parallel Promise.all
   * hold/booking requests never race between availability check and lock insertion.
   */
  private async withResourceLock<T>(resourceId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.resourceLocks.get(resourceId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.then(() => next);
    this.resourceLocks.set(resourceId, tail);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.resourceLocks.get(resourceId) === tail) {
        this.resourceLocks.delete(resourceId);
      }
    }
  }

  async getUserById(userId: string): Promise<UserRecord | null> {
    return this.users.get(userId) ?? null;
  }

  async upsertUser(user: UserRecord): Promise<void> {
    this.users.set(user.id, { ...user });
  }

  async getUserPrivatePii(userId: string): Promise<UserPrivatePii | null> {
    return this.userPii.get(userId) ?? null;
  }

  async upsertUserPrivatePii(pii: UserPrivatePii): Promise<void> {
    this.userPii.set(pii.userId, { ...pii });
  }

  async getBusinessById(businessId: string): Promise<BusinessRecord | null> {
    return this.businesses.get(businessId) ?? null;
  }

  async listPublicBusinesses(): Promise<BusinessRecord[]> {
    return Array.from(this.businesses.values()).filter((b) => b.status === 'ACTIVE');
  }

  async createBusiness(business: BusinessRecord): Promise<void> {
    this.businesses.set(business.id, { ...business });
  }

  async updateBusiness(
    businessId: string,
    patch: Partial<BusinessRecord>
  ): Promise<BusinessRecord | null> {
    const existing = this.businesses.get(businessId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id };
    this.businesses.set(businessId, updated);
    return updated;
  }

  async getBusinessMember(businessId: string, userId: string): Promise<BusinessMemberRecord | null> {
    return this.businessMembers.get(`${businessId}_${userId}`) ?? null;
  }

  async listBusinessMembersByUser(userId: string): Promise<BusinessMemberRecord[]> {
    return Array.from(this.businessMembers.values()).filter((m) => m.userId === userId);
  }

  async listBusinessMembersByBusiness(businessId: string): Promise<BusinessMemberRecord[]> {
    return Array.from(this.businessMembers.values()).filter((m) => m.businessId === businessId);
  }

  async upsertBusinessMember(member: BusinessMemberRecord): Promise<void> {
    this.businessMembers.set(`${member.businessId}_${member.userId}`, { ...member });
  }

  async getBranchById(branchId: string): Promise<BranchRecord | null> {
    return this.branches.get(branchId) ?? null;
  }

  async listBranchesByBusiness(businessId: string): Promise<BranchRecord[]> {
    return Array.from(this.branches.values()).filter((b) => b.businessId === businessId);
  }

  async createBranch(branch: BranchRecord): Promise<void> {
    this.branches.set(branch.id, { ...branch });
  }

  async updateBranch(
    branchId: string,
    patch: Partial<BranchRecord>
  ): Promise<BranchRecord | null> {
    const existing = this.branches.get(branchId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, businessId: existing.businessId };
    this.branches.set(branchId, updated);
    return updated;
  }

  async getListingById(listingId: string): Promise<ListingRecord | null> {
    return this.listings.get(listingId) ?? null;
  }

  async listPublicListings(filters?: ListingSearchFilters): Promise<ListingRecord[]> {
    const qLower = filters?.q?.trim().toLowerCase();
    return Array.from(this.listings.values()).filter((l) => {
      if (l.status !== 'ACTIVE') return false;
      if (filters?.governorateId && l.governorateId !== filters.governorateId) return false;
      if (filters?.cityId && l.cityId !== filters.cityId) return false;
      if (filters?.districtAr && l.districtAr !== filters.districtAr) return false;
      if (filters?.category && l.category !== filters.category) return false;
      if (typeof filters?.minPriceEgp === 'number' && l.startingPriceEgp < filters.minPriceEgp) {
        return false;
      }
      if (typeof filters?.maxPriceEgp === 'number' && l.startingPriceEgp > filters.maxPriceEgp) {
        return false;
      }
      if (qLower) {
        const hay = `${l.titleAr} ${l.summaryAr ?? ''} ${l.districtAr}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }

  async listListingsByBusiness(businessId: string): Promise<ListingRecord[]> {
    return Array.from(this.listings.values()).filter((l) => l.businessId === businessId);
  }

  async createListing(listing: ListingRecord): Promise<void> {
    this.listings.set(listing.id, { ...listing });
  }

  async updateListing(
    listingId: string,
    patch: Partial<ListingRecord>
  ): Promise<ListingRecord | null> {
    const existing = this.listings.get(listingId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, businessId: existing.businessId };
    this.listings.set(listingId, updated);
    return updated;
  }

  async getServiceById(serviceId: string): Promise<ServiceRecord | null> {
    return this.services.get(serviceId) ?? null;
  }

  async listServicesByBusiness(businessId: string): Promise<ServiceRecord[]> {
    return Array.from(this.services.values()).filter((s) => s.businessId === businessId);
  }

  async listServicesByListing(listingId: string): Promise<ServiceRecord[]> {
    return Array.from(this.services.values()).filter((s) => s.listingId === listingId);
  }

  async createService(service: ServiceRecord): Promise<void> {
    this.services.set(service.id, { ...service });
  }

  async updateService(
    serviceId: string,
    patch: Partial<ServiceRecord>
  ): Promise<ServiceRecord | null> {
    const existing = this.services.get(serviceId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, businessId: existing.businessId };
    this.services.set(serviceId, updated);
    return updated;
  }

  async getPackageById(packageId: string): Promise<PackageRecord | null> {
    return this.packages.get(packageId) ?? null;
  }

  async getPackageVersionById(versionId: string): Promise<PackageVersionRecord | null> {
    return this.packageVersions.get(versionId) ?? null;
  }

  async listPackagesByBusiness(businessId: string): Promise<PackageRecord[]> {
    return Array.from(this.packages.values()).filter((p) => p.businessId === businessId);
  }

  async listPackagesByListing(listingId: string): Promise<PackageRecord[]> {
    return Array.from(this.packages.values()).filter((p) => p.listingId === listingId);
  }

  async listPackageVersions(packageId: string): Promise<PackageVersionRecord[]> {
    return Array.from(this.packageVersions.values())
      .filter((v) => v.packageId === packageId)
      .sort((a, b) => b.versionNumber - a.versionNumber);
  }

  async createPackageWithVersion(
    pkg: PackageRecord,
    version: PackageVersionRecord
  ): Promise<void> {
    this.packageVersions.set(version.id, { ...version });
    this.packages.set(pkg.id, { ...pkg });
  }

  async updatePackageCreateNewVersion(
    packageId: string,
    pkgPatch: Partial<PackageRecord>,
    newVersion: PackageVersionRecord
  ): Promise<{ pkg: PackageRecord; version: PackageVersionRecord } | null> {
    const existing = this.packages.get(packageId);
    if (!existing) return null;
    // Immutable historical snapshot: store brand new version without modifying older versions
    this.packageVersions.set(newVersion.id, { ...newVersion });
    const updatedPkg: PackageRecord = {
      ...existing,
      ...pkgPatch,
      id: existing.id,
      businessId: existing.businessId,
      currentVersionNumber: newVersion.versionNumber,
      currentVersionId: newVersion.id,
    };
    this.packages.set(packageId, updatedPkg);
    return { pkg: updatedPkg, version: newVersion };
  }

  async getAddOnById(addOnId: string): Promise<AddOnRecord | null> {
    return this.addOns.get(addOnId) ?? null;
  }

  async listAddOnsByBusiness(businessId: string): Promise<AddOnRecord[]> {
    return Array.from(this.addOns.values()).filter((a) => a.businessId === businessId);
  }

  async createAddOn(addOn: AddOnRecord): Promise<void> {
    this.addOns.set(addOn.id, { ...addOn });
  }

  async updateAddOn(
    addOnId: string,
    patch: Partial<AddOnRecord>
  ): Promise<AddOnRecord | null> {
    const existing = this.addOns.get(addOnId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, businessId: existing.businessId };
    this.addOns.set(addOnId, updated);
    return updated;
  }

  async attachAddOnToPackage(mapping: PackageAddOnRecord): Promise<void> {
    this.packageAddOns.set(mapping.id, { ...mapping });
  }

  async listPackageAddOnsByPackage(packageId: string): Promise<PackageAddOnRecord[]> {
    return Array.from(this.packageAddOns.values()).filter((m) => m.packageId === packageId);
  }

  async getResourceById(resourceId: string): Promise<ResourceRecord | null> {
    return this.resources.get(resourceId) ?? null;
  }

  async listResourcesByBusiness(businessId: string): Promise<ResourceRecord[]> {
    return Array.from(this.resources.values()).filter((r) => r.businessId === businessId);
  }

  async listResourcesByListing(listingId: string): Promise<ResourceRecord[]> {
    return Array.from(this.resources.values()).filter((r) => r.listingId === listingId);
  }

  async createResource(resource: ResourceRecord): Promise<void> {
    this.resources.set(resource.id, { ...resource });
  }

  async updateResource(
    resourceId: string,
    patch: Partial<ResourceRecord>
  ): Promise<ResourceRecord | null> {
    const existing = this.resources.get(resourceId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, businessId: existing.businessId };
    this.resources.set(resourceId, updated);
    return updated;
  }

  async getResourceHoldById(holdId: string): Promise<ResourceHoldRecord | null> {
    return this.resourceHolds.get(holdId) ?? null;
  }

  async createResourceHold(hold: ResourceHoldRecord): Promise<void> {
    this.resourceHolds.set(hold.id, { ...hold });
  }

  async updateResourceHold(
    holdId: string,
    patch: Partial<ResourceHoldRecord>
  ): Promise<ResourceHoldRecord | null> {
    const existing = this.resourceHolds.get(holdId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, resourceId: existing.resourceId };
    this.resourceHolds.set(holdId, updated);
    return updated;
  }

  async listResourceHoldsByResource(resourceId: string): Promise<ResourceHoldRecord[]> {
    return Array.from(this.resourceHolds.values()).filter((h) => h.resourceId === resourceId);
  }

  async acquireResourceHoldAtomic(params: AcquireHoldParams): Promise<AcquireHoldResult> {
    return this.withResourceLock(params.hold.resourceId, async () => {
      const resource = this.resources.get(params.hold.resourceId);
      if (!resource) {
        return { ok: false, errorCode: 'RESOURCE_NOT_FOUND', messageAr: 'المورد غير موجود.' };
      }

      // Idempotency key conflict prevention
      if (params.hold.idempotencyKey) {
        const existingByKey = Array.from(this.resourceHolds.values()).find(
          (h) =>
            h.idempotencyKey === params.hold.idempotencyKey &&
            h.resourceId === params.hold.resourceId &&
            (h.status === 'ACTIVE' || h.status === 'CONVERTED')
        );
        if (existingByKey) {
          return { ok: true, idempotentReplay: true, hold: existingByKey };
        }
      }

      const existingBookings = Array.from(this.bookings.values()).filter(
        (b) => b.resourceId === resource.id
      );
      const existingHolds = Array.from(this.resourceHolds.values()).filter(
        (h) => h.resourceId === resource.id
      );

      const check = checkResourceAvailability({
        resource,
        dateCairo: params.dateCairo,
        startTimeCairo: params.startTimeCairo,
        endTimeCairo: params.endTimeCairo,
        guestCount: params.guestCount,
        existingBookings,
        existingHolds,
        excludeBookingId: params.excludeBookingId,
        excludeHoldId: params.excludeHoldId,
        nowIso: params.nowIso,
      });

      if (!check.available) {
        return {
          ok: false,
          errorCode: check.reasonCode,
          messageAr: check.reasonAr,
        };
      }

      this.resourceHolds.set(params.hold.id, { ...params.hold });
      return { ok: true, idempotentReplay: false, hold: params.hold };
    });
  }

  async sweepExpiredHolds(nowIso: string): Promise<ResourceHoldRecord[]> {
    const nowMs = new Date(nowIso).getTime();
    const expired: ResourceHoldRecord[] = [];
    for (const [id, hold] of this.resourceHolds.entries()) {
      if (hold.status === 'ACTIVE' && new Date(hold.expiresAt).getTime() <= nowMs) {
        const updated: ResourceHoldRecord = {
          ...hold,
          status: 'EXPIRED',
          updatedAt: nowIso,
        };
        this.resourceHolds.set(id, updated);
        expired.push(updated);
      }
    }
    return expired;
  }

  async createEvent(event: EventRecord): Promise<void> {
    this.events.set(event.id, { ...event });
  }

  async getEventById(eventId: string): Promise<EventRecord | null> {
    return this.events.get(eventId) ?? null;
  }

  async listEventsByCustomer(customerId: string): Promise<EventRecord[]> {
    return Array.from(this.events.values()).filter((e) => e.customerId === customerId);
  }

  async getBookingById(bookingId: string): Promise<BookingRecord | null> {
    return this.bookings.get(bookingId) ?? null;
  }

  async listBookingsByCustomer(customerId: string): Promise<BookingRecord[]> {
    return Array.from(this.bookings.values()).filter((b) => b.customerId === customerId);
  }

  async listBookingsByBusiness(businessId: string): Promise<BookingRecord[]> {
    return Array.from(this.bookings.values()).filter((b) => b.businessId === businessId);
  }

  async listBookingsByResource(resourceId: string): Promise<BookingRecord[]> {
    return Array.from(this.bookings.values()).filter((b) => b.resourceId === resourceId);
  }

  async listBookingsByEvent(eventId: string): Promise<BookingRecord[]> {
    return Array.from(this.bookings.values()).filter((b) => b.eventId === eventId);
  }

  async createBooking(booking: BookingRecord): Promise<void> {
    this.bookings.set(booking.id, { ...booking });
  }

  async createBookingAtomic(params: CreateBookingAtomicParams): Promise<CreateBookingAtomicResult> {
    const { booking, existingHoldId, idempotencyKey, nowIso } = params;
    const execute = async (): Promise<CreateBookingAtomicResult> => {
      // Idempotent booking replay check
      if (idempotencyKey && booking.resourceId) {
        const existingHold = Array.from(this.resourceHolds.values()).find(
          (h) => h.idempotencyKey === idempotencyKey && h.status === 'CONVERTED' && h.bookingId
        );
        if (existingHold?.bookingId) {
          const existingBooking = this.bookings.get(existingHold.bookingId);
          if (existingBooking) {
            return {
              ok: true,
              idempotentReplay: true,
              booking: existingBooking,
              hold: existingHold,
            };
          }
        }
      }

      let convertedHold: ResourceHoldRecord | undefined;

      if (booking.resourceId) {
        const resource = this.resources.get(booking.resourceId);
        if (!resource) {
          return { ok: false, errorCode: 'RESOURCE_NOT_FOUND', messageAr: 'المورد غير موجود.' };
        }

        const nowMs = new Date(nowIso).getTime();
        if (existingHoldId) {
          const hold = this.resourceHolds.get(existingHoldId);
          if (!hold || hold.resourceId !== resource.id || hold.holderUserId !== booking.customerId) {
            return {
              ok: false,
              errorCode: 'HOLD_NOT_FOUND',
              messageAr: 'القفل المؤقت المطلوب غير موجود أو لا يخصك.',
            };
          }
          if (hold.status !== 'ACTIVE' || new Date(hold.expiresAt).getTime() <= nowMs) {
            return {
              ok: false,
              errorCode: 'HOLD_EXPIRED',
              messageAr: 'انتهت صلاحية القفل المؤقت للموعد.',
            };
          }
        }

        const existingBookings = Array.from(this.bookings.values()).filter(
          (b) => b.resourceId === resource.id
        );
        const existingHolds = Array.from(this.resourceHolds.values()).filter(
          (h) => h.resourceId === resource.id
        );

        const check = checkResourceAvailability({
          resource,
          dateCairo: params.dateCairo ?? booking.eventDateCairo.slice(0, 10),
          startTimeCairo: params.startTimeCairo,
          endTimeCairo: params.endTimeCairo,
          guestCount: params.guestCount ?? booking.guestCount,
          existingBookings,
          existingHolds,
          excludeHoldId: existingHoldId,
          nowIso,
        });

        if (!check.available) {
          return {
            ok: false,
            errorCode: check.reasonCode,
            messageAr: check.reasonAr,
          };
        }

        if (existingHoldId) {
          const hold = this.resourceHolds.get(existingHoldId)!;
          convertedHold = {
            ...hold,
            bookingId: booking.id,
            status: 'CONVERTED',
            updatedAt: nowIso,
          };
          this.resourceHolds.set(hold.id, convertedHold);
        } else {
          const newHoldId = booking.holdId ?? `hld_${booking.id}`;
          convertedHold = {
            id: newHoldId,
            resourceId: resource.id,
            businessId: booking.businessId,
            bookingId: booking.id,
            holderUserId: booking.customerId,
            startAtCairo: booking.startAtCairo ?? booking.eventDateCairo,
            endAtCairo: booking.endAtCairo ?? booking.eventDateCairo,
            expiresAt: new Date(nowMs + 15 * 60_000).toISOString(),
            holdType: 'BOOKING_LOCK',
            status: 'CONVERTED',
            idempotencyKey,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          this.resourceHolds.set(convertedHold.id, convertedHold);
          booking.holdId = convertedHold.id;
        }
      }

      this.bookings.set(booking.id, { ...booking });
      return { ok: true, idempotentReplay: false, booking, hold: convertedHold };
    };

    if (booking.resourceId) {
      return this.withResourceLock(booking.resourceId, execute);
    }
    return execute();
  }

  async updateBookingStatus(
    bookingId: string,
    status: BookingStatus,
    updatedAt: string
  ): Promise<BookingRecord | null> {
    const existing = this.bookings.get(bookingId);
    if (!existing) return null;
    const updated: BookingRecord = { ...existing, status, updatedAt };
    this.bookings.set(bookingId, updated);
    return updated;
  }

  async updateBookingControlled(
    bookingId: string,
    patch: Partial<BookingRecord>
  ): Promise<BookingRecord | null> {
    const existing = this.bookings.get(bookingId);
    if (!existing) return null;
    // Immutable agreementSnapshot & original subtotalEgp are NEVER overwritten
    const {
      agreementSnapshot: _ignoredSnapshot,
      subtotalEgp: _ignoredSubtotal,
      id: _ignoredId,
      customerId: _ignoredCust,
      businessId: _ignoredBiz,
      ...safePatch
    } = patch;
    const updated: BookingRecord = {
      ...existing,
      ...safePatch,
      id: existing.id,
      customerId: existing.customerId,
      businessId: existing.businessId,
      subtotalEgp: existing.subtotalEgp,
      agreementSnapshot: existing.agreementSnapshot,
    };
    this.bookings.set(bookingId, updated);
    return updated;
  }

  async createQuotation(quotation: QuotationRecord): Promise<void> {
    this.quotations.set(quotation.id, { ...quotation });
  }

  async getQuotationById(quotationId: string): Promise<QuotationRecord | null> {
    return this.quotations.get(quotationId) ?? null;
  }

  async listQuotationsByCustomer(customerId: string): Promise<QuotationRecord[]> {
    return Array.from(this.quotations.values()).filter((q) => q.customerId === customerId);
  }

  async listQuotationsByBusiness(businessId: string): Promise<QuotationRecord[]> {
    return Array.from(this.quotations.values()).filter((q) => q.businessId === businessId);
  }

  async updateQuotation(
    quotationId: string,
    patch: Partial<QuotationRecord>
  ): Promise<QuotationRecord | null> {
    const existing = this.quotations.get(quotationId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, businessId: existing.businessId };
    this.quotations.set(quotationId, updated);
    return updated;
  }

  async createBookingAdjustment(adjustment: BookingAdjustmentRecord): Promise<void> {
    this.bookingAdjustments.set(adjustment.id, { ...adjustment });
  }

  async getBookingAdjustmentById(
    adjustmentId: string
  ): Promise<BookingAdjustmentRecord | null> {
    return this.bookingAdjustments.get(adjustmentId) ?? null;
  }

  async listBookingAdjustmentsByBooking(bookingId: string): Promise<BookingAdjustmentRecord[]> {
    return Array.from(this.bookingAdjustments.values()).filter((a) => a.bookingId === bookingId);
  }

  async updateBookingAdjustment(
    adjustmentId: string,
    patch: Partial<BookingAdjustmentRecord>
  ): Promise<BookingAdjustmentRecord | null> {
    const existing = this.bookingAdjustments.get(adjustmentId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, bookingId: existing.bookingId };
    this.bookingAdjustments.set(adjustmentId, updated);
    return updated;
  }

  async getMediaAssetById(mediaId: string): Promise<MediaAssetRecord | null> {
    return this.mediaAssets.get(mediaId) ?? null;
  }

  async listMediaAssetsByBusiness(businessId: string): Promise<MediaAssetRecord[]> {
    return Array.from(this.mediaAssets.values()).filter(
      (m) => m.businessId === businessId && m.status === 'ACTIVE'
    );
  }

  async listMediaAssetsByTarget(
    targetType: MediaAssetRecord['targetType'],
    targetId: string
  ): Promise<MediaAssetRecord[]> {
    return Array.from(this.mediaAssets.values()).filter(
      (m) => m.targetType === targetType && m.targetId === targetId && m.status === 'ACTIVE'
    );
  }

  async createMediaAsset(asset: MediaAssetRecord): Promise<void> {
    this.mediaAssets.set(asset.id, { ...asset });
  }

  async archiveMediaAsset(mediaId: string): Promise<MediaAssetRecord | null> {
    const existing = this.mediaAssets.get(mediaId);
    if (!existing) return null;
    const updated: MediaAssetRecord = { ...existing, status: 'ARCHIVED' };
    this.mediaAssets.set(mediaId, updated);
    return updated;
  }

  async listProductDecisions(): Promise<ProductDecisionRecord[]> {
    return Array.from(this.productDecisions.values()).sort(
      (a, b) => (a.decisionNumber ?? 99) - (b.decisionNumber ?? 99)
    );
  }

  async getProductDecisionById(decisionId: string): Promise<ProductDecisionRecord | null> {
    return this.productDecisions.get(decisionId) ?? null;
  }

  async upsertProductDecision(decision: ProductDecisionRecord): Promise<void> {
    this.productDecisions.set(decision.id, { ...decision });
  }

  async createNotification(notification: NotificationRecord): Promise<void> {
    this.notifications.set(notification.id, { ...notification });
  }

  async listNotificationsByRecipient(recipientId: string): Promise<NotificationRecord[]> {
    return Array.from(this.notifications.values())
      .filter((n) => n.recipientId === recipientId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async markNotificationRead(notificationId: string): Promise<NotificationRecord | null> {
    const existing = this.notifications.get(notificationId);
    if (!existing) return null;
    const updated = { ...existing, isRead: true };
    this.notifications.set(notificationId, updated);
    return updated;
  }

  async createReview(review: ReviewRecord): Promise<void> {
    this.reviews.set(review.id, { ...review });
  }

  async getReviewByBookingId(bookingId: string): Promise<ReviewRecord | null> {
    return Array.from(this.reviews.values()).find((r) => r.bookingId === bookingId) ?? null;
  }

  async listReviewsByListing(listingId: string): Promise<ReviewRecord[]> {
    return Array.from(this.reviews.values())
      .filter((r) => r.listingId === listingId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private async withFinanceLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.financeLocks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.then(() => next);
    this.financeLocks.set(key, tail);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.financeLocks.get(key) === tail) {
        this.financeLocks.delete(key);
      }
    }
  }

  async createPayment(payment: PaymentRecord): Promise<void> {
    this.payments.set(payment.id, { ...payment });
  }

  async getPaymentById(paymentId: string): Promise<PaymentRecord | null> {
    return this.payments.get(paymentId) ?? null;
  }

  async getPaymentByIdempotencyKey(idempotencyKey: string): Promise<PaymentRecord | null> {
    return Array.from(this.payments.values()).find((p) => p.idempotencyKey === idempotencyKey) ?? null;
  }

  async listPaymentsByBooking(bookingId: string): Promise<PaymentRecord[]> {
    return Array.from(this.payments.values())
      .filter((p) => p.bookingId === bookingId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listPaymentsByBusiness(businessId: string): Promise<PaymentRecord[]> {
    return Array.from(this.payments.values())
      .filter((p) => p.businessId === businessId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async updatePayment(
    paymentId: string,
    patch: Partial<PaymentRecord>
  ): Promise<PaymentRecord | null> {
    const existing = this.payments.get(paymentId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, bookingId: existing.bookingId };
    this.payments.set(paymentId, updated);
    return updated;
  }

  async createRefund(refund: RefundRecord): Promise<void> {
    this.refunds.set(refund.id, { ...refund });
  }

  async getRefundById(refundId: string): Promise<RefundRecord | null> {
    return this.refunds.get(refundId) ?? null;
  }

  async listRefundsByBooking(bookingId: string): Promise<RefundRecord[]> {
    return Array.from(this.refunds.values())
      .filter((r) => r.bookingId === bookingId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listRefundsByBusiness(businessId: string): Promise<RefundRecord[]> {
    return Array.from(this.refunds.values())
      .filter((r) => r.businessId === businessId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async updateRefund(
    refundId: string,
    patch: Partial<RefundRecord>
  ): Promise<RefundRecord | null> {
    const existing = this.refunds.get(refundId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, bookingId: existing.bookingId };
    this.refunds.set(refundId, updated);
    return updated;
  }

  async upsertCommission(commission: CommissionRecord): Promise<void> {
    this.commissions.set(commission.id, { ...commission });
  }

  async getCommissionByBookingId(bookingId: string): Promise<CommissionRecord | null> {
    return Array.from(this.commissions.values()).find((c) => c.bookingId === bookingId) ?? null;
  }

  async listCommissionsByBusiness(businessId: string): Promise<CommissionRecord[]> {
    return Array.from(this.commissions.values())
      .filter((c) => c.businessId === businessId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createSettlement(settlement: SettlementRecord): Promise<void> {
    this.settlements.set(settlement.id, { ...settlement });
  }

  async getSettlementById(settlementId: string): Promise<SettlementRecord | null> {
    return this.settlements.get(settlementId) ?? null;
  }

  async listSettlementsByBusiness(businessId: string): Promise<SettlementRecord[]> {
    return Array.from(this.settlements.values())
      .filter((s) => s.businessId === businessId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async updateSettlement(
    settlementId: string,
    patch: Partial<SettlementRecord>
  ): Promise<SettlementRecord | null> {
    const existing = this.settlements.get(settlementId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id, businessId: existing.businessId };
    this.settlements.set(settlementId, updated);
    return updated;
  }

  async appendFinancialLedgerAtomic(
    entry: FinancialLedgerRecord
  ): Promise<{ idempotentReplay: boolean; entry: FinancialLedgerRecord }> {
    return this.withFinanceLock(`ledger_${entry.businessId}`, async () => {
      const existing = Array.from(this.financialLedger.values()).find(
        (e) => e.idempotencyKey === entry.idempotencyKey
      );
      if (existing) {
        return { idempotentReplay: true, entry: existing };
      }
      const copy = { ...entry };
      this.financialLedger.set(copy.id, copy);
      return { idempotentReplay: false, entry: copy };
    });
  }

  async getFinancialLedgerById(ledgerId: string): Promise<FinancialLedgerRecord | null> {
    return this.financialLedger.get(ledgerId) ?? null;
  }

  async listFinancialLedgerByBusiness(businessId: string): Promise<FinancialLedgerRecord[]> {
    return Array.from(this.financialLedger.values())
      .filter((l) => l.businessId === businessId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listFinancialLedgerByBooking(bookingId: string): Promise<FinancialLedgerRecord[]> {
    return Array.from(this.financialLedger.values())
      .filter((l) => l.bookingId === bookingId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async updateFinancialLedgerEntry(): Promise<never> {
    throw new Error('IMMUTABLE_FINANCIAL_LEDGER: لا يمكن تعديل قيود الدفتر المالي مباشرة؛ استخدم قيد عكسي.');
  }

  async deleteFinancialLedgerEntry(): Promise<never> {
    throw new Error('IMMUTABLE_FINANCIAL_LEDGER: لا يمكن حذف قيود الدفتر المالي نهائياً.');
  }

  async processPaymentWebhookAtomic(
    params: ProcessPaymentWebhookParams
  ): Promise<ProcessPaymentWebhookResult> {
    const prePayment = this.payments.get(params.paymentId);
    if (!prePayment) {
      return { ok: false, errorCode: 'PAYMENT_NOT_FOUND', messageAr: 'عملية الدفع غير موجودة.' };
    }
    return this.withFinanceLock(`booking_${prePayment.bookingId}`, async () => {
      const payment = this.payments.get(params.paymentId);
      if (!payment) {
        return { ok: false, errorCode: 'PAYMENT_NOT_FOUND', messageAr: 'عملية الدفع غير موجودة.' };
      }
      const booking = this.bookings.get(payment.bookingId);
      if (!booking) {
        return { ok: false, errorCode: 'BOOKING_NOT_FOUND', messageAr: 'الحجز المرتبط غير موجود.' };
      }

      const webhookKey = `${params.webhookEventId}:${payment.id}`;
      if (this.processedWebhookEvents.has(webhookKey) || payment.status === 'CAPTURED') {
        const existingEntries = await this.listFinancialLedgerByBooking(booking.id);
        const existingCommission = await this.getCommissionByBookingId(booking.id);
        return {
          ok: true,
          idempotentReplay: true,
          payment,
          booking,
          commission: existingCommission,
          ledgerEntries: existingEntries.filter((l) => l.paymentId === payment.id),
        };
      }

      this.processedWebhookEvents.add(webhookKey);

      if (params.eventStatus === 'FAILED') {
        const failedPay: PaymentRecord = {
          ...payment,
          status: 'FAILED',
          webhookEventId: params.webhookEventId,
          updatedAt: params.nowIso,
        };
        this.payments.set(payment.id, failedPay);
        return {
          ok: true,
          idempotentReplay: false,
          payment: failedPay,
          booking,
          commission: await this.getCommissionByBookingId(booking.id),
          ledgerEntries: [],
        };
      }

      const capturedPay: PaymentRecord = {
        ...payment,
        status: 'CAPTURED',
        gatewayFeeEgp: params.gatewayFeeEgp,
        webhookEventId: params.webhookEventId,
        capturedAt: params.nowIso,
        updatedAt: params.nowIso,
      };
      this.payments.set(payment.id, capturedPay);

      const newLedgerEntries: FinancialLedgerRecord[] = [];
      const payInEntry: FinancialLedgerRecord = {
        id: `led_pay_${payment.id}`,
        businessId: booking.businessId,
        bookingId: booking.id,
        paymentId: payment.id,
        settlementChannel: 'PLATFORM_ELECTRONIC',
        entryType: 'PAYMENT_IN',
        direction: 'CREDIT',
        amountEgp: payment.amountEgp,
        currency: 'EGP',
        mode: payment.mode ?? 'SANDBOX',
        idempotencyKey: `wh_${params.webhookEventId}_payin_${payment.id}`,
        reasonAr: `تحصيل إلكتروني عبر بوابة الدفع التجريبية للحجز ${booking.id}`,
        createdAt: params.nowIso,
      };
      this.financialLedger.set(payInEntry.id, payInEntry);
      newLedgerEntries.push(payInEntry);

      if (params.gatewayFeeEgp > 0) {
        const gwEntry: FinancialLedgerRecord = {
          id: `led_gw_${payment.id}`,
          businessId: booking.businessId,
          bookingId: booking.id,
          paymentId: payment.id,
          settlementChannel: 'PLATFORM_ELECTRONIC',
          entryType: 'GATEWAY_FEE',
          direction: 'DEBIT',
          amountEgp: params.gatewayFeeEgp,
          currency: 'EGP',
          mode: payment.mode ?? 'SANDBOX',
          idempotencyKey: `wh_${params.webhookEventId}_gw_${payment.id}`,
          reasonAr: 'رسوم بوابة الدفع الإلكتروني',
          createdAt: params.nowIso,
        };
        this.financialLedger.set(gwEntry.id, gwEntry);
        newLedgerEntries.push(gwEntry);
      }

      const commissionAmountEgp = Math.round((payment.amountEgp * params.commissionRateBps) / 10_000);
      const existingComm = await this.getCommissionByBookingId(booking.id);
      const updatedCommission: CommissionRecord = existingComm
        ? {
            ...existingComm,
            grossAmountEgp: existingComm.grossAmountEgp + payment.amountEgp,
            commissionAmountEgp: existingComm.commissionAmountEgp + commissionAmountEgp,
            gatewayFeeEgp: (existingComm.gatewayFeeEgp ?? 0) + params.gatewayFeeEgp,
            netVendorEgp:
              existingComm.netVendorEgp +
              (payment.amountEgp - commissionAmountEgp - params.gatewayFeeEgp),
            updatedAt: params.nowIso,
          }
        : {
            id: `com_${booking.id}`,
            bookingId: booking.id,
            businessId: booking.businessId,
            grossAmountEgp: payment.amountEgp,
            rateBps: params.commissionRateBps,
            commissionAmountEgp,
            gatewayFeeEgp: params.gatewayFeeEgp,
            netVendorEgp: payment.amountEgp - commissionAmountEgp - params.gatewayFeeEgp,
            mode: payment.mode ?? 'SANDBOX',
            status: 'ACCRUED',
            createdAt: params.nowIso,
            updatedAt: params.nowIso,
          };
      this.commissions.set(updatedCommission.id, updatedCommission);

      if (commissionAmountEgp > 0) {
        const commEntry: FinancialLedgerRecord = {
          id: `led_com_${payment.id}`,
          businessId: booking.businessId,
          bookingId: booking.id,
          paymentId: payment.id,
          commissionId: updatedCommission.id,
          settlementChannel: 'PLATFORM_ELECTRONIC',
          entryType: 'COMMISSION_FEE',
          direction: 'DEBIT',
          amountEgp: commissionAmountEgp,
          currency: 'EGP',
          mode: payment.mode ?? 'SANDBOX',
          idempotencyKey: `wh_${params.webhookEventId}_com_${payment.id}`,
          reasonAr: `عمولة المنصة (${params.commissionRateBps / 100}%)`,
          createdAt: params.nowIso,
        };
        this.financialLedger.set(commEntry.id, commEntry);
        newLedgerEntries.push(commEntry);
      }

      const bookingPayments = await this.listPaymentsByBooking(booking.id);
      const bookingRefunds = await this.listRefundsByBooking(booking.id);
      const bookingLedger = await this.listFinancialLedgerByBooking(booking.id);
      const summary = computeBookingFinancialSummary({
        booking,
        payments: bookingPayments,
        refunds: bookingRefunds,
        commission: updatedCommission,
        ledgerEntries: bookingLedger,
        nowIso: params.nowIso,
      });

      const updatedBooking: BookingRecord = {
        ...booking,
        paidAmountEgp: summary.collectedOnlineEgp + summary.paidDirectOffPlatformEgp,
        paymentStatus: 'CAPTURED',
        financialSummary: summary,
        updatedAt: params.nowIso,
      };
      this.bookings.set(booking.id, updatedBooking);

      return {
        ok: true,
        idempotentReplay: false,
        payment: capturedPay,
        booking: updatedBooking,
        commission: updatedCommission,
        ledgerEntries: newLedgerEntries,
      };
    });
  }

  async processRefundAtomic(params: ProcessRefundAtomicParams): Promise<ProcessRefundAtomicResult> {
    return this.withFinanceLock(`booking_${params.bookingId}`, async () => {
      const existingByIdem = Array.from(this.refunds.values()).find(
        (r) => r.idempotencyKey === params.idempotencyKey && r.status === 'PROCESSED'
      );
      const booking = this.bookings.get(params.bookingId);
      if (!booking) {
        return { ok: false, errorCode: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' };
      }
      if (existingByIdem) {
        const entries = (await this.listFinancialLedgerByBooking(booking.id)).filter(
          (l) => l.refundId === existingByIdem.id
        );
        return {
          ok: true,
          idempotentReplay: true,
          refund: existingByIdem,
          booking,
          ledgerEntries: entries,
        };
      }

      const payment = this.payments.get(params.paymentId);
      if (!payment || payment.bookingId !== booking.id) {
        return { ok: false, errorCode: 'PAYMENT_NOT_FOUND', messageAr: 'عملية الدفع غير موجودة.' };
      }
      if (payment.status !== 'CAPTURED' || payment.settlementChannel === 'DIRECT_OFF_PLATFORM') {
        return {
          ok: false,
          errorCode: 'PAYMENT_NOT_REFUNDABLE_ONLINE',
          messageAr: 'لا يمكن إجراء استرداد إلكتروني إلا على دفعة إلكترونية محصّلة.',
        };
      }

      const existingRefundsForPay = Array.from(this.refunds.values()).filter(
        (r) => r.paymentId === payment.id && r.status === 'PROCESSED'
      );
      const alreadyRefunded = existingRefundsForPay.reduce((s, r) => s + r.amountEgp, 0);
      if (alreadyRefunded + params.amountEgp > payment.amountEgp) {
        return {
          ok: false,
          errorCode: 'REFUND_EXCEEDS_CAPTURED',
          messageAr: 'مبلغ الاسترداد المطلوب يتجاوز صافي المبلغ المحصّل المتاح للاسترداد.',
        };
      }

      const existingRefundRecord = this.refunds.get(params.refundId);
      const refund: RefundRecord = {
        id: params.refundId,
        paymentId: payment.id,
        bookingId: booking.id,
        customerId: booking.customerId,
        businessId: booking.businessId,
        amountEgp: params.amountEgp,
        refundType: params.refundType,
        initiatedBy: params.initiatedBy,
        reasonAr: params.reasonAr,
        approvedByUserId: params.approvedByUserId,
        idempotencyKey: params.idempotencyKey,
        processedAt: params.nowIso,
        status: 'PROCESSED',
        createdAt: existingRefundRecord?.createdAt ?? params.nowIso,
        updatedAt: params.nowIso,
      };
      this.refunds.set(refund.id, refund);

      const newEntries: FinancialLedgerRecord[] = [];
      const refundOutEntry: FinancialLedgerRecord = {
        id: `led_ref_${refund.id}`,
        businessId: booking.businessId,
        bookingId: booking.id,
        paymentId: payment.id,
        refundId: refund.id,
        settlementChannel: 'PLATFORM_ELECTRONIC',
        entryType: 'REFUND_OUT',
        direction: 'DEBIT',
        amountEgp: params.amountEgp,
        currency: 'EGP',
        mode: payment.mode ?? 'SANDBOX',
        idempotencyKey: `ref_${params.idempotencyKey}_out`,
        reasonAr: params.reasonAr,
        createdAt: params.nowIso,
      };
      this.financialLedger.set(refundOutEntry.id, refundOutEntry);
      newEntries.push(refundOutEntry);

      const comm = await this.getCommissionByBookingId(booking.id);
      if (comm && comm.commissionAmountEgp > 0 && comm.grossAmountEgp > 0) {
        const proportionalCommRev = Math.min(
          comm.commissionAmountEgp - (comm.reversedAmountEgp ?? 0),
          Math.round((params.amountEgp / comm.grossAmountEgp) * comm.commissionAmountEgp)
        );
        if (proportionalCommRev > 0) {
          const commRevEntry: FinancialLedgerRecord = {
            id: `led_comrev_${refund.id}`,
            businessId: booking.businessId,
            bookingId: booking.id,
            refundId: refund.id,
            commissionId: comm.id,
            settlementChannel: 'PLATFORM_ELECTRONIC',
            entryType: 'COMMISSION_REVERSAL',
            direction: 'CREDIT',
            amountEgp: proportionalCommRev,
            currency: 'EGP',
            mode: payment.mode ?? 'SANDBOX',
            idempotencyKey: `ref_${params.idempotencyKey}_comrev`,
            reasonAr: `عكس نسبي لعمولة المنصة بسبب الاسترداد (${params.refundType})`,
            createdAt: params.nowIso,
          };
          this.financialLedger.set(commRevEntry.id, commRevEntry);
          newEntries.push(commRevEntry);

          const totalReversed = (comm.reversedAmountEgp ?? 0) + proportionalCommRev;
          this.commissions.set(comm.id, {
            ...comm,
            reversedAmountEgp: totalReversed,
            status: totalReversed >= comm.commissionAmountEgp ? 'REVERSED' : comm.status,
            updatedAt: params.nowIso,
          });
        }
      }

      const bookingPayments = await this.listPaymentsByBooking(booking.id);
      const bookingRefunds = await this.listRefundsByBooking(booking.id);
      const bookingLedger = await this.listFinancialLedgerByBooking(booking.id);
      const updatedComm = await this.getCommissionByBookingId(booking.id);
      const summary = computeBookingFinancialSummary({
        booking,
        payments: bookingPayments,
        refunds: bookingRefunds,
        commission: updatedComm,
        ledgerEntries: bookingLedger,
        nowIso: params.nowIso,
      });

      const updatedBooking: BookingRecord = {
        ...booking,
        refundStatus: 'PROCESSED',
        financialSummary: summary,
        updatedAt: params.nowIso,
      };
      this.bookings.set(booking.id, updatedBooking);

      return {
        ok: true,
        idempotentReplay: false,
        refund,
        booking: updatedBooking,
        ledgerEntries: newEntries,
      };
    });
  }

  async recordOffPlatformPaymentAtomic(params: {
    payment: PaymentRecord;
    ledgerEntry: FinancialLedgerRecord;
    nowIso: string;
  }): Promise<{
    idempotentReplay: boolean;
    payment: PaymentRecord;
    booking: BookingRecord;
    ledgerEntry: FinancialLedgerRecord;
  }> {
    return this.withFinanceLock(`booking_${params.payment.bookingId}`, async () => {
      const booking = this.bookings.get(params.payment.bookingId)!;
      const existing = await this.getPaymentByIdempotencyKey(params.payment.idempotencyKey ?? '');
      if (existing) {
        const entry = Array.from(this.financialLedger.values()).find(
          (l) => l.paymentId === existing.id
        )!;
        return { idempotentReplay: true, payment: existing, booking, ledgerEntry: entry };
      }

      this.payments.set(params.payment.id, { ...params.payment });
      this.financialLedger.set(params.ledgerEntry.id, { ...params.ledgerEntry });

      const bookingPayments = await this.listPaymentsByBooking(booking.id);
      const bookingRefunds = await this.listRefundsByBooking(booking.id);
      const bookingLedger = await this.listFinancialLedgerByBooking(booking.id);
      const comm = await this.getCommissionByBookingId(booking.id);
      const summary = computeBookingFinancialSummary({
        booking,
        payments: bookingPayments,
        refunds: bookingRefunds,
        commission: comm,
        ledgerEntries: bookingLedger,
        nowIso: params.nowIso,
      });

      const updatedBooking: BookingRecord = {
        ...booking,
        paidAmountEgp: summary.collectedOnlineEgp + summary.paidDirectOffPlatformEgp,
        financialSummary: summary,
        updatedAt: params.nowIso,
      };
      this.bookings.set(booking.id, updatedBooking);

      return {
        idempotentReplay: false,
        payment: params.payment,
        booking: updatedBooking,
        ledgerEntry: params.ledgerEntry,
      };
    });
  }

  async listPendingCompletionBookings(): Promise<BookingRecord[]> {
    return Array.from(this.bookings.values()).filter(
      (b) =>
        b.completionProof?.status === 'PENDING_CUSTOMER_CONFIRMATION' ||
        b.completionProof?.status === 'DISPUTED_HOLD'
    );
  }

  async appendAuditLog(log: AuditLogRecord): Promise<void> {
    this.auditLogs.unshift({ ...log });
  }

  async listAuditLogs(businessId?: string): Promise<AuditLogRecord[]> {
    if (!businessId) return [...this.auditLogs];
    return this.auditLogs.filter((l) => l.businessId === businessId);
  }
}

/**
 * Production Firestore Admin SDK Repository (used when ADMIN_FIRESTORE_ENABLED === 'true'
 * on a user-owned GCP/Firebase project with IAM roles/datastore.user granted).
 */
export class FirestoreAdminRepository implements IDataRepository {
  private get db() {
    return getAdminFirestoreDb();
  }

  async getUserById(userId: string): Promise<UserRecord | null> {
    const snap = await this.db.collection('users').doc(userId).get();
    return snap.exists ? (snap.data() as UserRecord) : null;
  }

  async upsertUser(user: UserRecord): Promise<void> {
    await this.db.collection('users').doc(user.id).set(user, { merge: true });
  }

  async getUserPrivatePii(userId: string): Promise<UserPrivatePii | null> {
    const snap = await this.db.collection('users').doc(userId).collection('private').doc('pii').get();
    return snap.exists ? (snap.data() as UserPrivatePii) : null;
  }

  async upsertUserPrivatePii(pii: UserPrivatePii): Promise<void> {
    await this.db.collection('users').doc(pii.userId).collection('private').doc('pii').set(pii, { merge: true });
  }

  async getBusinessById(businessId: string): Promise<BusinessRecord | null> {
    const snap = await this.db.collection('businesses').doc(businessId).get();
    return snap.exists ? (snap.data() as BusinessRecord) : null;
  }

  async listPublicBusinesses(): Promise<BusinessRecord[]> {
    const snap = await this.db.collection('businesses').where('status', '==', 'ACTIVE').limit(50).get();
    return snap.docs.map((d) => d.data() as BusinessRecord);
  }

  async createBusiness(business: BusinessRecord): Promise<void> {
    await this.db.collection('businesses').doc(business.id).set(business);
  }

  async updateBusiness(
    businessId: string,
    patch: Partial<BusinessRecord>
  ): Promise<BusinessRecord | null> {
    const ref = this.db.collection('businesses').doc(businessId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    const after = await ref.get();
    return after.data() as BusinessRecord;
  }

  async getBusinessMember(businessId: string, userId: string): Promise<BusinessMemberRecord | null> {
    const snap = await this.db.collection('business_members').doc(`${businessId}_${userId}`).get();
    return snap.exists ? (snap.data() as BusinessMemberRecord) : null;
  }

  async listBusinessMembersByUser(userId: string): Promise<BusinessMemberRecord[]> {
    const snap = await this.db
      .collection('business_members')
      .where('userId', '==', userId)
      .where('status', '==', 'ACTIVE')
      .get();
    return snap.docs.map((d) => d.data() as BusinessMemberRecord);
  }

  async listBusinessMembersByBusiness(businessId: string): Promise<BusinessMemberRecord[]> {
    const snap = await this.db
      .collection('business_members')
      .where('businessId', '==', businessId)
      .get();
    return snap.docs.map((d) => d.data() as BusinessMemberRecord);
  }

  async upsertBusinessMember(member: BusinessMemberRecord): Promise<void> {
    await this.db
      .collection('business_members')
      .doc(`${member.businessId}_${member.userId}`)
      .set(member, { merge: true });
  }

  async getBranchById(branchId: string): Promise<BranchRecord | null> {
    const snap = await this.db.collection('branches').doc(branchId).get();
    return snap.exists ? (snap.data() as BranchRecord) : null;
  }

  async listBranchesByBusiness(businessId: string): Promise<BranchRecord[]> {
    const snap = await this.db.collection('branches').where('businessId', '==', businessId).get();
    return snap.docs.map((d) => d.data() as BranchRecord);
  }

  async createBranch(branch: BranchRecord): Promise<void> {
    await this.db.collection('branches').doc(branch.id).set(branch);
  }

  async updateBranch(
    branchId: string,
    patch: Partial<BranchRecord>
  ): Promise<BranchRecord | null> {
    const ref = this.db.collection('branches').doc(branchId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    const after = await ref.get();
    return after.data() as BranchRecord;
  }

  async getListingById(listingId: string): Promise<ListingRecord | null> {
    const snap = await this.db.collection('listings').doc(listingId).get();
    return snap.exists ? (snap.data() as ListingRecord) : null;
  }

  async listPublicListings(filters?: ListingSearchFilters): Promise<ListingRecord[]> {
    let q: FirebaseFirestore.Query = this.db.collection('listings').where('status', '==', 'ACTIVE');
    if (filters?.governorateId) q = q.where('governorateId', '==', filters.governorateId);
    if (filters?.cityId) q = q.where('cityId', '==', filters.cityId);
    if (filters?.category) q = q.where('category', '==', filters.category);
    const snap = await q.limit(100).get();
    const qLower = filters?.q?.trim().toLowerCase();
    return snap.docs
      .map((d) => d.data() as ListingRecord)
      .filter((l) => {
        if (filters?.districtAr && l.districtAr !== filters.districtAr) return false;
        if (typeof filters?.minPriceEgp === 'number' && l.startingPriceEgp < filters.minPriceEgp) {
          return false;
        }
        if (typeof filters?.maxPriceEgp === 'number' && l.startingPriceEgp > filters.maxPriceEgp) {
          return false;
        }
        if (qLower) {
          const hay = `${l.titleAr} ${l.summaryAr ?? ''} ${l.districtAr}`.toLowerCase();
          if (!hay.includes(qLower)) return false;
        }
        return true;
      });
  }

  async listListingsByBusiness(businessId: string): Promise<ListingRecord[]> {
    const snap = await this.db.collection('listings').where('businessId', '==', businessId).get();
    return snap.docs.map((d) => d.data() as ListingRecord);
  }

  async createListing(listing: ListingRecord): Promise<void> {
    await this.db.collection('listings').doc(listing.id).set(listing);
  }

  async updateListing(
    listingId: string,
    patch: Partial<ListingRecord>
  ): Promise<ListingRecord | null> {
    const ref = this.db.collection('listings').doc(listingId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    const after = await ref.get();
    return after.data() as ListingRecord;
  }

  async getServiceById(serviceId: string): Promise<ServiceRecord | null> {
    const snap = await this.db.collection('services').doc(serviceId).get();
    return snap.exists ? (snap.data() as ServiceRecord) : null;
  }

  async listServicesByBusiness(businessId: string): Promise<ServiceRecord[]> {
    const snap = await this.db.collection('services').where('businessId', '==', businessId).get();
    return snap.docs.map((d) => d.data() as ServiceRecord);
  }

  async listServicesByListing(listingId: string): Promise<ServiceRecord[]> {
    const snap = await this.db.collection('services').where('listingId', '==', listingId).get();
    return snap.docs.map((d) => d.data() as ServiceRecord);
  }

  async createService(service: ServiceRecord): Promise<void> {
    await this.db.collection('services').doc(service.id).set(service);
  }

  async updateService(
    serviceId: string,
    patch: Partial<ServiceRecord>
  ): Promise<ServiceRecord | null> {
    const ref = this.db.collection('services').doc(serviceId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    const after = await ref.get();
    return after.data() as ServiceRecord;
  }

  async getPackageById(packageId: string): Promise<PackageRecord | null> {
    const snap = await this.db.collection('packages').doc(packageId).get();
    return snap.exists ? (snap.data() as PackageRecord) : null;
  }

  async getPackageVersionById(versionId: string): Promise<PackageVersionRecord | null> {
    const snap = await this.db.collection('package_versions').doc(versionId).get();
    return snap.exists ? (snap.data() as PackageVersionRecord) : null;
  }

  async listPackagesByBusiness(businessId: string): Promise<PackageRecord[]> {
    const snap = await this.db.collection('packages').where('businessId', '==', businessId).get();
    return snap.docs.map((d) => d.data() as PackageRecord);
  }

  async listPackagesByListing(listingId: string): Promise<PackageRecord[]> {
    const snap = await this.db.collection('packages').where('listingId', '==', listingId).get();
    return snap.docs.map((d) => d.data() as PackageRecord);
  }

  async listPackageVersions(packageId: string): Promise<PackageVersionRecord[]> {
    const snap = await this.db
      .collection('package_versions')
      .where('packageId', '==', packageId)
      .orderBy('versionNumber', 'desc')
      .get();
    return snap.docs.map((d) => d.data() as PackageVersionRecord);
  }

  async createPackageWithVersion(
    pkg: PackageRecord,
    version: PackageVersionRecord
  ): Promise<void> {
    const batch = this.db.batch();
    batch.set(this.db.collection('package_versions').doc(version.id), version);
    batch.set(this.db.collection('packages').doc(pkg.id), pkg);
    await batch.commit();
  }

  async updatePackageCreateNewVersion(
    packageId: string,
    pkgPatch: Partial<PackageRecord>,
    newVersion: PackageVersionRecord
  ): Promise<{ pkg: PackageRecord; version: PackageVersionRecord } | null> {
    const pkgRef = this.db.collection('packages').doc(packageId);
    const snap = await pkgRef.get();
    if (!snap.exists) return null;
    const batch = this.db.batch();
    batch.set(this.db.collection('package_versions').doc(newVersion.id), newVersion);
    batch.update(pkgRef, {
      ...pkgPatch,
      currentVersionNumber: newVersion.versionNumber,
      currentVersionId: newVersion.id,
    });
    await batch.commit();
    const after = await pkgRef.get();
    return { pkg: after.data() as PackageRecord, version: newVersion };
  }

  async getAddOnById(addOnId: string): Promise<AddOnRecord | null> {
    const snap = await this.db.collection('add_ons').doc(addOnId).get();
    return snap.exists ? (snap.data() as AddOnRecord) : null;
  }

  async listAddOnsByBusiness(businessId: string): Promise<AddOnRecord[]> {
    const snap = await this.db.collection('add_ons').where('businessId', '==', businessId).get();
    return snap.docs.map((d) => d.data() as AddOnRecord);
  }

  async createAddOn(addOn: AddOnRecord): Promise<void> {
    await this.db.collection('add_ons').doc(addOn.id).set(addOn);
  }

  async updateAddOn(
    addOnId: string,
    patch: Partial<AddOnRecord>
  ): Promise<AddOnRecord | null> {
    const ref = this.db.collection('add_ons').doc(addOnId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    const after = await ref.get();
    return after.data() as AddOnRecord;
  }

  async attachAddOnToPackage(mapping: PackageAddOnRecord): Promise<void> {
    await this.db.collection('package_add_ons').doc(mapping.id).set(mapping);
  }

  async listPackageAddOnsByPackage(packageId: string): Promise<PackageAddOnRecord[]> {
    const snap = await this.db
      .collection('package_add_ons')
      .where('packageId', '==', packageId)
      .get();
    return snap.docs.map((d) => d.data() as PackageAddOnRecord);
  }

  async getResourceById(resourceId: string): Promise<ResourceRecord | null> {
    const snap = await this.db.collection('resources').doc(resourceId).get();
    return snap.exists ? (snap.data() as ResourceRecord) : null;
  }

  async listResourcesByBusiness(businessId: string): Promise<ResourceRecord[]> {
    const snap = await this.db.collection('resources').where('businessId', '==', businessId).get();
    return snap.docs.map((d) => d.data() as ResourceRecord);
  }

  async listResourcesByListing(listingId: string): Promise<ResourceRecord[]> {
    const snap = await this.db.collection('resources').where('listingId', '==', listingId).get();
    return snap.docs.map((d) => d.data() as ResourceRecord);
  }

  async createResource(resource: ResourceRecord): Promise<void> {
    await this.db.collection('resources').doc(resource.id).set(resource);
  }

  async updateResource(
    resourceId: string,
    patch: Partial<ResourceRecord>
  ): Promise<ResourceRecord | null> {
    const ref = this.db.collection('resources').doc(resourceId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    const after = await ref.get();
    return after.data() as ResourceRecord;
  }

  async getResourceHoldById(holdId: string): Promise<ResourceHoldRecord | null> {
    const snap = await this.db.collection('resource_holds').doc(holdId).get();
    return snap.exists ? (snap.data() as ResourceHoldRecord) : null;
  }

  async createResourceHold(hold: ResourceHoldRecord): Promise<void> {
    await this.db.collection('resource_holds').doc(hold.id).set(hold);
  }

  async updateResourceHold(
    holdId: string,
    patch: Partial<ResourceHoldRecord>
  ): Promise<ResourceHoldRecord | null> {
    const ref = this.db.collection('resource_holds').doc(holdId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    const after = await ref.get();
    return after.data() as ResourceHoldRecord;
  }

  async listResourceHoldsByResource(resourceId: string): Promise<ResourceHoldRecord[]> {
    const snap = await this.db
      .collection('resource_holds')
      .where('resourceId', '==', resourceId)
      .get();
    return snap.docs.map((d) => d.data() as ResourceHoldRecord);
  }

  async acquireResourceHoldAtomic(params: AcquireHoldParams): Promise<AcquireHoldResult> {
    return this.db.runTransaction(async (tx) => {
      const resRef = this.db.collection('resources').doc(params.hold.resourceId);
      const resSnap = await tx.get(resRef);
      if (!resSnap.exists) {
        return { ok: false, errorCode: 'RESOURCE_NOT_FOUND', messageAr: 'المورد غير موجود.' };
      }
      const resource = resSnap.data() as ResourceRecord;

      const holdsSnap = await tx.get(
        this.db.collection('resource_holds').where('resourceId', '==', resource.id)
      );
      const existingHolds = holdsSnap.docs.map((d) => d.data() as ResourceHoldRecord);

      if (params.hold.idempotencyKey) {
        const replay = existingHolds.find(
          (h) =>
            h.idempotencyKey === params.hold.idempotencyKey &&
            (h.status === 'ACTIVE' || h.status === 'CONVERTED')
        );
        if (replay) {
          return { ok: true, idempotentReplay: true, hold: replay };
        }
      }

      const bookingsSnap = await tx.get(
        this.db.collection('bookings').where('resourceId', '==', resource.id)
      );
      const existingBookings = bookingsSnap.docs.map((d) => d.data() as BookingRecord);

      const check = checkResourceAvailability({
        resource,
        dateCairo: params.dateCairo,
        startTimeCairo: params.startTimeCairo,
        endTimeCairo: params.endTimeCairo,
        guestCount: params.guestCount,
        existingBookings,
        existingHolds,
        excludeBookingId: params.excludeBookingId,
        excludeHoldId: params.excludeHoldId,
        nowIso: params.nowIso,
      });

      if (!check.available) {
        return { ok: false, errorCode: check.reasonCode, messageAr: check.reasonAr };
      }

      tx.set(this.db.collection('resource_holds').doc(params.hold.id), params.hold);
      return { ok: true, idempotentReplay: false, hold: params.hold };
    });
  }

  async sweepExpiredHolds(nowIso: string): Promise<ResourceHoldRecord[]> {
    const snap = await this.db
      .collection('resource_holds')
      .where('status', '==', 'ACTIVE')
      .limit(200)
      .get();
    const nowMs = new Date(nowIso).getTime();
    const expired: ResourceHoldRecord[] = [];
    const batch = this.db.batch();
    for (const docSnap of snap.docs) {
      const hold = docSnap.data() as ResourceHoldRecord;
      if (new Date(hold.expiresAt).getTime() <= nowMs) {
        const updated: ResourceHoldRecord = { ...hold, status: 'EXPIRED', updatedAt: nowIso };
        batch.update(docSnap.ref, { status: 'EXPIRED', updatedAt: nowIso });
        expired.push(updated);
      }
    }
    if (expired.length > 0) {
      await batch.commit();
    }
    return expired;
  }

  async createEvent(event: EventRecord): Promise<void> {
    await this.db.collection('events').doc(event.id).set(event);
  }

  async getEventById(eventId: string): Promise<EventRecord | null> {
    const snap = await this.db.collection('events').doc(eventId).get();
    return snap.exists ? (snap.data() as EventRecord) : null;
  }

  async listEventsByCustomer(customerId: string): Promise<EventRecord[]> {
    const snap = await this.db.collection('events').where('customerId', '==', customerId).get();
    return snap.docs.map((d) => d.data() as EventRecord);
  }

  async getBookingById(bookingId: string): Promise<BookingRecord | null> {
    const snap = await this.db.collection('bookings').doc(bookingId).get();
    return snap.exists ? (snap.data() as BookingRecord) : null;
  }

  async listBookingsByCustomer(customerId: string): Promise<BookingRecord[]> {
    const snap = await this.db.collection('bookings').where('customerId', '==', customerId).get();
    return snap.docs.map((d) => d.data() as BookingRecord);
  }

  async listBookingsByBusiness(businessId: string): Promise<BookingRecord[]> {
    const snap = await this.db.collection('bookings').where('businessId', '==', businessId).get();
    return snap.docs.map((d) => d.data() as BookingRecord);
  }

  async listBookingsByResource(resourceId: string): Promise<BookingRecord[]> {
    const snap = await this.db.collection('bookings').where('resourceId', '==', resourceId).get();
    return snap.docs.map((d) => d.data() as BookingRecord);
  }

  async listBookingsByEvent(eventId: string): Promise<BookingRecord[]> {
    const snap = await this.db.collection('bookings').where('eventId', '==', eventId).get();
    return snap.docs.map((d) => d.data() as BookingRecord);
  }

  async createBooking(booking: BookingRecord): Promise<void> {
    await this.db.collection('bookings').doc(booking.id).set(booking);
  }

  async createBookingAtomic(params: CreateBookingAtomicParams): Promise<CreateBookingAtomicResult> {
    const { booking, existingHoldId, idempotencyKey, nowIso } = params;
    if (!booking.resourceId) {
      await this.db.collection('bookings').doc(booking.id).set(booking);
      return { ok: true, idempotentReplay: false, booking };
    }

    return this.db.runTransaction(async (tx) => {
      const resSnap = await tx.get(this.db.collection('resources').doc(booking.resourceId!));
      if (!resSnap.exists) {
        return { ok: false, errorCode: 'RESOURCE_NOT_FOUND', messageAr: 'المورد غير موجود.' };
      }
      const resource = resSnap.data() as ResourceRecord;

      const holdsSnap = await tx.get(
        this.db.collection('resource_holds').where('resourceId', '==', resource.id)
      );
      const existingHolds = holdsSnap.docs.map((d) => d.data() as ResourceHoldRecord);

      if (idempotencyKey) {
        const replayHold = existingHolds.find(
          (h) => h.idempotencyKey === idempotencyKey && h.status === 'CONVERTED' && h.bookingId
        );
        if (replayHold?.bookingId) {
          const existingSnap = await tx.get(this.db.collection('bookings').doc(replayHold.bookingId));
          if (existingSnap.exists) {
            return {
              ok: true,
              idempotentReplay: true,
              booking: existingSnap.data() as BookingRecord,
              hold: replayHold,
            };
          }
        }
      }

      const nowMs = new Date(nowIso).getTime();
      let convertedHold: ResourceHoldRecord | undefined;

      if (existingHoldId) {
        const hold = existingHolds.find((h) => h.id === existingHoldId);
        if (!hold || hold.holderUserId !== booking.customerId) {
          return {
            ok: false,
            errorCode: 'HOLD_NOT_FOUND',
            messageAr: 'القفل المؤقت المطلوب غير موجود أو لا يخصك.',
          };
        }
        if (hold.status !== 'ACTIVE' || new Date(hold.expiresAt).getTime() <= nowMs) {
          return {
            ok: false,
            errorCode: 'HOLD_EXPIRED',
            messageAr: 'انتهت صلاحية القفل المؤقت للموعد.',
          };
        }
      }

      const bookingsSnap = await tx.get(
        this.db.collection('bookings').where('resourceId', '==', resource.id)
      );
      const existingBookings = bookingsSnap.docs.map((d) => d.data() as BookingRecord);

      const check = checkResourceAvailability({
        resource,
        dateCairo: params.dateCairo ?? booking.eventDateCairo.slice(0, 10),
        startTimeCairo: params.startTimeCairo,
        endTimeCairo: params.endTimeCairo,
        guestCount: params.guestCount ?? booking.guestCount,
        existingBookings,
        existingHolds,
        excludeHoldId: existingHoldId,
        nowIso,
      });

      if (!check.available) {
        return { ok: false, errorCode: check.reasonCode, messageAr: check.reasonAr };
      }

      if (existingHoldId) {
        const hold = existingHolds.find((h) => h.id === existingHoldId)!;
        convertedHold = {
          ...hold,
          bookingId: booking.id,
          status: 'CONVERTED',
          updatedAt: nowIso,
        };
        tx.update(this.db.collection('resource_holds').doc(hold.id), {
          bookingId: booking.id,
          status: 'CONVERTED',
          updatedAt: nowIso,
        });
      } else {
        const newHoldId = booking.holdId ?? `hld_${booking.id}`;
        convertedHold = {
          id: newHoldId,
          resourceId: resource.id,
          businessId: booking.businessId,
          bookingId: booking.id,
          holderUserId: booking.customerId,
          startAtCairo: booking.startAtCairo ?? booking.eventDateCairo,
          endAtCairo: booking.endAtCairo ?? booking.eventDateCairo,
          expiresAt: new Date(nowMs + 15 * 60_000).toISOString(),
          holdType: 'BOOKING_LOCK',
          status: 'CONVERTED',
          idempotencyKey,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        booking.holdId = convertedHold.id;
        tx.set(this.db.collection('resource_holds').doc(convertedHold.id), convertedHold);
      }

      tx.set(this.db.collection('bookings').doc(booking.id), booking);
      return { ok: true, idempotentReplay: false, booking, hold: convertedHold };
    });
  }

  async updateBookingStatus(
    bookingId: string,
    status: BookingStatus,
    updatedAt: string
  ): Promise<BookingRecord | null> {
    const ref = this.db.collection('bookings').doc(bookingId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update({ status, updatedAt });
    const after = await ref.get();
    return after.data() as BookingRecord;
  }

  async updateBookingControlled(
    bookingId: string,
    patch: Partial<BookingRecord>
  ): Promise<BookingRecord | null> {
    const ref = this.db.collection('bookings').doc(bookingId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const {
      agreementSnapshot: _ignoredSnapshot,
      subtotalEgp: _ignoredSubtotal,
      id: _ignoredId,
      customerId: _ignoredCust,
      businessId: _ignoredBiz,
      ...safePatch
    } = patch;
    await ref.update(safePatch);
    const after = await ref.get();
    return after.data() as BookingRecord;
  }

  async createQuotation(quotation: QuotationRecord): Promise<void> {
    await this.db.collection('quotations').doc(quotation.id).set(quotation);
  }

  async getQuotationById(quotationId: string): Promise<QuotationRecord | null> {
    const snap = await this.db.collection('quotations').doc(quotationId).get();
    return snap.exists ? (snap.data() as QuotationRecord) : null;
  }

  async listQuotationsByCustomer(customerId: string): Promise<QuotationRecord[]> {
    const snap = await this.db
      .collection('quotations')
      .where('customerId', '==', customerId)
      .get();
    return snap.docs.map((d) => d.data() as QuotationRecord);
  }

  async listQuotationsByBusiness(businessId: string): Promise<QuotationRecord[]> {
    const snap = await this.db
      .collection('quotations')
      .where('businessId', '==', businessId)
      .get();
    return snap.docs.map((d) => d.data() as QuotationRecord);
  }

  async updateQuotation(
    quotationId: string,
    patch: Partial<QuotationRecord>
  ): Promise<QuotationRecord | null> {
    const ref = this.db.collection('quotations').doc(quotationId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    const after = await ref.get();
    return after.data() as QuotationRecord;
  }

  async createBookingAdjustment(adjustment: BookingAdjustmentRecord): Promise<void> {
    await this.db.collection('booking_adjustments').doc(adjustment.id).set(adjustment);
  }

  async getBookingAdjustmentById(
    adjustmentId: string
  ): Promise<BookingAdjustmentRecord | null> {
    const snap = await this.db.collection('booking_adjustments').doc(adjustmentId).get();
    return snap.exists ? (snap.data() as BookingAdjustmentRecord) : null;
  }

  async listBookingAdjustmentsByBooking(bookingId: string): Promise<BookingAdjustmentRecord[]> {
    const snap = await this.db
      .collection('booking_adjustments')
      .where('bookingId', '==', bookingId)
      .get();
    return snap.docs.map((d) => d.data() as BookingAdjustmentRecord);
  }

  async updateBookingAdjustment(
    adjustmentId: string,
    patch: Partial<BookingAdjustmentRecord>
  ): Promise<BookingAdjustmentRecord | null> {
    const ref = this.db.collection('booking_adjustments').doc(adjustmentId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    const after = await ref.get();
    return after.data() as BookingAdjustmentRecord;
  }

  async getMediaAssetById(mediaId: string): Promise<MediaAssetRecord | null> {
    const snap = await this.db.collection('media_assets').doc(mediaId).get();
    return snap.exists ? (snap.data() as MediaAssetRecord) : null;
  }

  async listMediaAssetsByBusiness(businessId: string): Promise<MediaAssetRecord[]> {
    const snap = await this.db
      .collection('media_assets')
      .where('businessId', '==', businessId)
      .where('status', '==', 'ACTIVE')
      .get();
    return snap.docs.map((d) => d.data() as MediaAssetRecord);
  }

  async listMediaAssetsByTarget(
    targetType: MediaAssetRecord['targetType'],
    targetId: string
  ): Promise<MediaAssetRecord[]> {
    const snap = await this.db
      .collection('media_assets')
      .where('targetType', '==', targetType)
      .where('targetId', '==', targetId)
      .where('status', '==', 'ACTIVE')
      .get();
    return snap.docs.map((d) => d.data() as MediaAssetRecord);
  }

  async createMediaAsset(asset: MediaAssetRecord): Promise<void> {
    await this.db.collection('media_assets').doc(asset.id).set(asset);
  }

  async archiveMediaAsset(mediaId: string): Promise<MediaAssetRecord | null> {
    const ref = this.db.collection('media_assets').doc(mediaId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update({ status: 'ARCHIVED' });
    const after = await ref.get();
    return after.data() as MediaAssetRecord;
  }

  async listProductDecisions(): Promise<ProductDecisionRecord[]> {
    const snap = await this.db.collection('product_decisions').limit(50).get();
    const docs = snap.docs.map((d) => d.data() as ProductDecisionRecord);
    if (docs.length === 0) {
      return buildDefaultTenProductDecisions(new Date().toISOString());
    }
    return docs.sort((a, b) => (a.decisionNumber ?? 99) - (b.decisionNumber ?? 99));
  }

  async getProductDecisionById(decisionId: string): Promise<ProductDecisionRecord | null> {
    const snap = await this.db.collection('product_decisions').doc(decisionId).get();
    if (snap.exists) return snap.data() as ProductDecisionRecord;
    return (
      buildDefaultTenProductDecisions(new Date().toISOString()).find((d) => d.id === decisionId) ??
      null
    );
  }

  async upsertProductDecision(decision: ProductDecisionRecord): Promise<void> {
    await this.db.collection('product_decisions').doc(decision.id).set(decision, { merge: true });
  }

  async createNotification(notification: NotificationRecord): Promise<void> {
    await this.db.collection('notifications').doc(notification.id).set(notification);
  }

  async listNotificationsByRecipient(recipientId: string): Promise<NotificationRecord[]> {
    const snap = await this.db
      .collection('notifications')
      .where('recipientId', '==', recipientId)
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();
    return snap.docs.map((d) => d.data() as NotificationRecord);
  }

  async markNotificationRead(notificationId: string): Promise<NotificationRecord | null> {
    const ref = this.db.collection('notifications').doc(notificationId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update({ isRead: true });
    const after = await ref.get();
    return after.data() as NotificationRecord;
  }

  async createReview(review: ReviewRecord): Promise<void> {
    await this.db.collection('reviews').doc(review.id).set(review);
  }

  async getReviewByBookingId(bookingId: string): Promise<ReviewRecord | null> {
    const snap = await this.db
      .collection('reviews')
      .where('bookingId', '==', bookingId)
      .limit(1)
      .get();
    return snap.empty ? null : (snap.docs[0].data() as ReviewRecord);
  }

  async listReviewsByListing(listingId: string): Promise<ReviewRecord[]> {
    const snap = await this.db
      .collection('reviews')
      .where('listingId', '==', listingId)
      .limit(50)
      .get();
    return snap.docs.map((d) => d.data() as ReviewRecord);
  }

  async createPayment(payment: PaymentRecord): Promise<void> {
    await this.db.collection('payments').doc(payment.id).set(payment);
  }

  async getPaymentById(paymentId: string): Promise<PaymentRecord | null> {
    const snap = await this.db.collection('payments').doc(paymentId).get();
    return snap.exists ? (snap.data() as PaymentRecord) : null;
  }

  async getPaymentByIdempotencyKey(idempotencyKey: string): Promise<PaymentRecord | null> {
    const snap = await this.db
      .collection('payments')
      .where('idempotencyKey', '==', idempotencyKey)
      .limit(1)
      .get();
    return snap.empty ? null : (snap.docs[0].data() as PaymentRecord);
  }

  async listPaymentsByBooking(bookingId: string): Promise<PaymentRecord[]> {
    const snap = await this.db.collection('payments').where('bookingId', '==', bookingId).get();
    return snap.docs.map((d) => d.data() as PaymentRecord);
  }

  async listPaymentsByBusiness(businessId: string): Promise<PaymentRecord[]> {
    const snap = await this.db.collection('payments').where('businessId', '==', businessId).get();
    return snap.docs.map((d) => d.data() as PaymentRecord);
  }

  async updatePayment(
    paymentId: string,
    patch: Partial<PaymentRecord>
  ): Promise<PaymentRecord | null> {
    const ref = this.db.collection('payments').doc(paymentId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    return (await ref.get()).data() as PaymentRecord;
  }

  async createRefund(refund: RefundRecord): Promise<void> {
    await this.db.collection('refunds').doc(refund.id).set(refund);
  }

  async getRefundById(refundId: string): Promise<RefundRecord | null> {
    const snap = await this.db.collection('refunds').doc(refundId).get();
    return snap.exists ? (snap.data() as RefundRecord) : null;
  }

  async listRefundsByBooking(bookingId: string): Promise<RefundRecord[]> {
    const snap = await this.db.collection('refunds').where('bookingId', '==', bookingId).get();
    return snap.docs.map((d) => d.data() as RefundRecord);
  }

  async listRefundsByBusiness(businessId: string): Promise<RefundRecord[]> {
    const snap = await this.db.collection('refunds').where('businessId', '==', businessId).get();
    return snap.docs.map((d) => d.data() as RefundRecord);
  }

  async updateRefund(
    refundId: string,
    patch: Partial<RefundRecord>
  ): Promise<RefundRecord | null> {
    const ref = this.db.collection('refunds').doc(refundId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    return (await ref.get()).data() as RefundRecord;
  }

  async upsertCommission(commission: CommissionRecord): Promise<void> {
    await this.db.collection('commissions').doc(commission.id).set(commission, { merge: true });
  }

  async getCommissionByBookingId(bookingId: string): Promise<CommissionRecord | null> {
    const snap = await this.db
      .collection('commissions')
      .where('bookingId', '==', bookingId)
      .limit(1)
      .get();
    return snap.empty ? null : (snap.docs[0].data() as CommissionRecord);
  }

  async listCommissionsByBusiness(businessId: string): Promise<CommissionRecord[]> {
    const snap = await this.db
      .collection('commissions')
      .where('businessId', '==', businessId)
      .get();
    return snap.docs.map((d) => d.data() as CommissionRecord);
  }

  async createSettlement(settlement: SettlementRecord): Promise<void> {
    await this.db.collection('settlements').doc(settlement.id).set(settlement);
  }

  async getSettlementById(settlementId: string): Promise<SettlementRecord | null> {
    const snap = await this.db.collection('settlements').doc(settlementId).get();
    return snap.exists ? (snap.data() as SettlementRecord) : null;
  }

  async listSettlementsByBusiness(businessId: string): Promise<SettlementRecord[]> {
    const snap = await this.db
      .collection('settlements')
      .where('businessId', '==', businessId)
      .get();
    return snap.docs.map((d) => d.data() as SettlementRecord);
  }

  async updateSettlement(
    settlementId: string,
    patch: Partial<SettlementRecord>
  ): Promise<SettlementRecord | null> {
    const ref = this.db.collection('settlements').doc(settlementId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update(patch);
    return (await ref.get()).data() as SettlementRecord;
  }

  async appendFinancialLedgerAtomic(
    entry: FinancialLedgerRecord
  ): Promise<{ idempotentReplay: boolean; entry: FinancialLedgerRecord }> {
    return this.db.runTransaction(async (tx) => {
      const existingSnap = await tx.get(
        this.db
          .collection('financial_ledger')
          .where('idempotencyKey', '==', entry.idempotencyKey)
          .limit(1)
      );
      if (!existingSnap.empty) {
        return {
          idempotentReplay: true,
          entry: existingSnap.docs[0].data() as FinancialLedgerRecord,
        };
      }
      tx.set(this.db.collection('financial_ledger').doc(entry.id), entry);
      return { idempotentReplay: false, entry };
    });
  }

  async getFinancialLedgerById(ledgerId: string): Promise<FinancialLedgerRecord | null> {
    const snap = await this.db.collection('financial_ledger').doc(ledgerId).get();
    return snap.exists ? (snap.data() as FinancialLedgerRecord) : null;
  }

  async listFinancialLedgerByBusiness(businessId: string): Promise<FinancialLedgerRecord[]> {
    const snap = await this.db
      .collection('financial_ledger')
      .where('businessId', '==', businessId)
      .orderBy('createdAt', 'desc')
      .limit(200)
      .get();
    return snap.docs.map((d) => d.data() as FinancialLedgerRecord);
  }

  async listFinancialLedgerByBooking(bookingId: string): Promise<FinancialLedgerRecord[]> {
    const snap = await this.db
      .collection('financial_ledger')
      .where('bookingId', '==', bookingId)
      .get();
    return snap.docs.map((d) => d.data() as FinancialLedgerRecord);
  }

  async updateFinancialLedgerEntry(): Promise<never> {
    throw new Error('IMMUTABLE_FINANCIAL_LEDGER: لا يمكن تعديل قيود الدفتر المالي مباشرة؛ استخدم قيد عكسي.');
  }

  async deleteFinancialLedgerEntry(): Promise<never> {
    throw new Error('IMMUTABLE_FINANCIAL_LEDGER: لا يمكن حذف قيود الدفتر المالي نهائياً.');
  }

  async processPaymentWebhookAtomic(
    params: ProcessPaymentWebhookParams
  ): Promise<ProcessPaymentWebhookResult> {
    return this.db.runTransaction(async (tx) => {
      const payRef = this.db.collection('payments').doc(params.paymentId);
      const paySnap = await tx.get(payRef);
      if (!paySnap.exists) {
        return { ok: false, errorCode: 'PAYMENT_NOT_FOUND', messageAr: 'عملية الدفع غير موجودة.' };
      }
      const payment = paySnap.data() as PaymentRecord;
      const bookingRef = this.db.collection('bookings').doc(payment.bookingId);
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists) {
        return { ok: false, errorCode: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' };
      }
      const booking = bookingSnap.data() as BookingRecord;
      const existingLedgerSnap = await tx.get(
        this.db.collection('financial_ledger').where('bookingId', '==', booking.id)
      );
      const existingLedger = existingLedgerSnap.docs.map((d) => d.data() as FinancialLedgerRecord);
      const commSnap = await tx.get(
        this.db.collection('commissions').where('bookingId', '==', booking.id).limit(1)
      );
      const existingComm = commSnap.empty ? null : (commSnap.docs[0].data() as CommissionRecord);

      if (payment.status === 'CAPTURED' || payment.webhookEventId === params.webhookEventId) {
        return {
          ok: true,
          idempotentReplay: true,
          payment,
          booking,
          commission: existingComm,
          ledgerEntries: existingLedger.filter((l) => l.paymentId === payment.id),
        };
      }

      if (params.eventStatus === 'FAILED') {
        const failedPay: PaymentRecord = {
          ...payment,
          status: 'FAILED',
          webhookEventId: params.webhookEventId,
          updatedAt: params.nowIso,
        };
        tx.set(payRef, failedPay);
        return {
          ok: true,
          idempotentReplay: false,
          payment: failedPay,
          booking,
          commission: existingComm,
          ledgerEntries: [],
        };
      }

      const capturedPay: PaymentRecord = {
        ...payment,
        status: 'CAPTURED',
        gatewayFeeEgp: params.gatewayFeeEgp,
        webhookEventId: params.webhookEventId,
        capturedAt: params.nowIso,
        updatedAt: params.nowIso,
      };
      tx.set(payRef, capturedPay);

      const payInEntry: FinancialLedgerRecord = {
        id: `led_pay_${payment.id}`,
        businessId: booking.businessId,
        bookingId: booking.id,
        paymentId: payment.id,
        settlementChannel: 'PLATFORM_ELECTRONIC',
        entryType: 'PAYMENT_IN',
        direction: 'CREDIT',
        amountEgp: payment.amountEgp,
        currency: 'EGP',
        mode: payment.mode ?? 'SANDBOX',
        idempotencyKey: `wh_${params.webhookEventId}_payin_${payment.id}`,
        reasonAr: `تحصيل إلكتروني عبر بوابة الدفع للحجز ${booking.id}`,
        createdAt: params.nowIso,
      };
      tx.set(this.db.collection('financial_ledger').doc(payInEntry.id), payInEntry);

      const createdEntries = [payInEntry];
      if (params.gatewayFeeEgp > 0) {
        const gwEntry: FinancialLedgerRecord = {
          id: `led_gw_${payment.id}`,
          businessId: booking.businessId,
          bookingId: booking.id,
          paymentId: payment.id,
          settlementChannel: 'PLATFORM_ELECTRONIC',
          entryType: 'GATEWAY_FEE',
          direction: 'DEBIT',
          amountEgp: params.gatewayFeeEgp,
          currency: 'EGP',
          mode: payment.mode ?? 'SANDBOX',
          idempotencyKey: `wh_${params.webhookEventId}_gw_${payment.id}`,
          reasonAr: 'رسوم بوابة الدفع الإلكتروني',
          createdAt: params.nowIso,
        };
        tx.set(this.db.collection('financial_ledger').doc(gwEntry.id), gwEntry);
        createdEntries.push(gwEntry);
      }

      const commissionAmountEgp = Math.round((payment.amountEgp * params.commissionRateBps) / 10_000);
      const updatedComm: CommissionRecord = existingComm
        ? {
            ...existingComm,
            grossAmountEgp: existingComm.grossAmountEgp + payment.amountEgp,
            commissionAmountEgp: existingComm.commissionAmountEgp + commissionAmountEgp,
            gatewayFeeEgp: (existingComm.gatewayFeeEgp ?? 0) + params.gatewayFeeEgp,
            netVendorEgp:
              existingComm.netVendorEgp +
              (payment.amountEgp - commissionAmountEgp - params.gatewayFeeEgp),
            updatedAt: params.nowIso,
          }
        : {
            id: `com_${booking.id}`,
            bookingId: booking.id,
            businessId: booking.businessId,
            grossAmountEgp: payment.amountEgp,
            rateBps: params.commissionRateBps,
            commissionAmountEgp,
            gatewayFeeEgp: params.gatewayFeeEgp,
            netVendorEgp: payment.amountEgp - commissionAmountEgp - params.gatewayFeeEgp,
            mode: payment.mode ?? 'SANDBOX',
            status: 'ACCRUED',
            createdAt: params.nowIso,
            updatedAt: params.nowIso,
          };
      tx.set(this.db.collection('commissions').doc(updatedComm.id), updatedComm);

      if (commissionAmountEgp > 0) {
        const commEntry: FinancialLedgerRecord = {
          id: `led_com_${payment.id}`,
          businessId: booking.businessId,
          bookingId: booking.id,
          paymentId: payment.id,
          commissionId: updatedComm.id,
          settlementChannel: 'PLATFORM_ELECTRONIC',
          entryType: 'COMMISSION_FEE',
          direction: 'DEBIT',
          amountEgp: commissionAmountEgp,
          currency: 'EGP',
          mode: payment.mode ?? 'SANDBOX',
          idempotencyKey: `wh_${params.webhookEventId}_com_${payment.id}`,
          reasonAr: `عمولة المنصة (${params.commissionRateBps / 100}%)`,
          createdAt: params.nowIso,
        };
        tx.set(this.db.collection('financial_ledger').doc(commEntry.id), commEntry);
        createdEntries.push(commEntry);
      }

      const paymentsSnap = await tx.get(
        this.db.collection('payments').where('bookingId', '==', booking.id)
      );
      const refundsSnap = await tx.get(
        this.db.collection('refunds').where('bookingId', '==', booking.id)
      );
      const payments = paymentsSnap.docs.map((d) =>
        d.id === capturedPay.id ? capturedPay : (d.data() as PaymentRecord)
      );
      const refunds = refundsSnap.docs.map((d) => d.data() as RefundRecord);
      const summary = computeBookingFinancialSummary({
        booking,
        payments,
        refunds,
        commission: updatedComm,
        ledgerEntries: [...existingLedger, ...createdEntries],
        nowIso: params.nowIso,
      });

      const updatedBooking: BookingRecord = {
        ...booking,
        paidAmountEgp: summary.collectedOnlineEgp + summary.paidDirectOffPlatformEgp,
        paymentStatus: 'CAPTURED',
        financialSummary: summary,
        updatedAt: params.nowIso,
      };
      tx.update(bookingRef, {
        paidAmountEgp: updatedBooking.paidAmountEgp,
        paymentStatus: 'CAPTURED',
        financialSummary: summary,
        updatedAt: params.nowIso,
      });

      return {
        ok: true,
        idempotentReplay: false,
        payment: capturedPay,
        booking: updatedBooking,
        commission: updatedComm,
        ledgerEntries: createdEntries,
      };
    });
  }

  async processRefundAtomic(params: ProcessRefundAtomicParams): Promise<ProcessRefundAtomicResult> {
    return this.db.runTransaction(async (tx) => {
      const bookingRef = this.db.collection('bookings').doc(params.bookingId);
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists) {
        return { ok: false, errorCode: 'BOOKING_NOT_FOUND', messageAr: 'الحجز غير موجود.' };
      }
      const booking = bookingSnap.data() as BookingRecord;

      const idemSnap = await tx.get(
        this.db
          .collection('refunds')
          .where('idempotencyKey', '==', params.idempotencyKey)
          .where('status', '==', 'PROCESSED')
          .limit(1)
      );
      if (!idemSnap.empty) {
        const existingRef = idemSnap.docs[0].data() as RefundRecord;
        const ledSnap = await tx.get(
          this.db.collection('financial_ledger').where('refundId', '==', existingRef.id)
        );
        return {
          ok: true,
          idempotentReplay: true,
          refund: existingRef,
          booking,
          ledgerEntries: ledSnap.docs.map((d) => d.data() as FinancialLedgerRecord),
        };
      }

      const paySnap = await tx.get(this.db.collection('payments').doc(params.paymentId));
      if (!paySnap.exists) {
        return { ok: false, errorCode: 'PAYMENT_NOT_FOUND', messageAr: 'عملية الدفع غير موجودة.' };
      }
      const payment = paySnap.data() as PaymentRecord;
      if (payment.status !== 'CAPTURED' || payment.settlementChannel === 'DIRECT_OFF_PLATFORM') {
        return {
          ok: false,
          errorCode: 'PAYMENT_NOT_REFUNDABLE_ONLINE',
          messageAr: 'الاسترداد الإلكتروني متاح فقط على الدفعات المحصلة عبر المنصة.',
        };
      }

      const refundsSnap = await tx.get(
        this.db.collection('refunds').where('bookingId', '==', booking.id)
      );
      const allRefunds = refundsSnap.docs.map((d) => d.data() as RefundRecord);
      const alreadyRefunded = allRefunds
        .filter((r) => r.paymentId === payment.id && r.status === 'PROCESSED')
        .reduce((s, r) => s + r.amountEgp, 0);
      if (alreadyRefunded + params.amountEgp > payment.amountEgp) {
        return {
          ok: false,
          errorCode: 'REFUND_EXCEEDS_CAPTURED',
          messageAr: 'مبلغ الاسترداد يتجاوز المبلغ المحصل.',
        };
      }

      const refund: RefundRecord = {
        id: params.refundId,
        paymentId: payment.id,
        bookingId: booking.id,
        customerId: booking.customerId,
        businessId: booking.businessId,
        amountEgp: params.amountEgp,
        refundType: params.refundType,
        initiatedBy: params.initiatedBy,
        reasonAr: params.reasonAr,
        approvedByUserId: params.approvedByUserId,
        idempotencyKey: params.idempotencyKey,
        processedAt: params.nowIso,
        status: 'PROCESSED',
        createdAt: params.nowIso,
        updatedAt: params.nowIso,
      };
      tx.set(this.db.collection('refunds').doc(refund.id), refund);

      const refundOut: FinancialLedgerRecord = {
        id: `led_ref_${refund.id}`,
        businessId: booking.businessId,
        bookingId: booking.id,
        paymentId: payment.id,
        refundId: refund.id,
        settlementChannel: 'PLATFORM_ELECTRONIC',
        entryType: 'REFUND_OUT',
        direction: 'DEBIT',
        amountEgp: params.amountEgp,
        currency: 'EGP',
        mode: payment.mode ?? 'SANDBOX',
        idempotencyKey: `ref_${params.idempotencyKey}_out`,
        reasonAr: params.reasonAr,
        createdAt: params.nowIso,
      };
      tx.set(this.db.collection('financial_ledger').doc(refundOut.id), refundOut);

      tx.update(bookingRef, {
        refundStatus: 'PROCESSED',
        updatedAt: params.nowIso,
      });

      return {
        ok: true,
        idempotentReplay: false,
        refund,
        booking: { ...booking, refundStatus: 'PROCESSED', updatedAt: params.nowIso },
        ledgerEntries: [refundOut],
      };
    });
  }

  async recordOffPlatformPaymentAtomic(params: {
    payment: PaymentRecord;
    ledgerEntry: FinancialLedgerRecord;
    nowIso: string;
  }): Promise<{
    idempotentReplay: boolean;
    payment: PaymentRecord;
    booking: BookingRecord;
    ledgerEntry: FinancialLedgerRecord;
  }> {
    return this.db.runTransaction(async (tx) => {
      const bookingRef = this.db.collection('bookings').doc(params.payment.bookingId);
      const booking = (await tx.get(bookingRef)).data() as BookingRecord;
      const existingSnap = await tx.get(
        this.db
          .collection('payments')
          .where('idempotencyKey', '==', params.payment.idempotencyKey)
          .limit(1)
      );
      if (!existingSnap.empty) {
        const pay = existingSnap.docs[0].data() as PaymentRecord;
        const ledSnap = await tx.get(
          this.db.collection('financial_ledger').where('paymentId', '==', pay.id).limit(1)
        );
        return {
          idempotentReplay: true,
          payment: pay,
          booking,
          ledgerEntry: ledSnap.docs[0].data() as FinancialLedgerRecord,
        };
      }
      tx.set(this.db.collection('payments').doc(params.payment.id), params.payment);
      tx.set(this.db.collection('financial_ledger').doc(params.ledgerEntry.id), params.ledgerEntry);
      return {
        idempotentReplay: false,
        payment: params.payment,
        booking,
        ledgerEntry: params.ledgerEntry,
      };
    });
  }

  async listPendingCompletionBookings(): Promise<BookingRecord[]> {
    const snap = await this.db
      .collection('bookings')
      .where('status', 'in', ['CONFIRMED', 'IN_PROGRESS', 'DISPUTED'])
      .limit(200)
      .get();
    return snap.docs
      .map((d) => d.data() as BookingRecord)
      .filter(
        (b) =>
          b.completionProof?.status === 'PENDING_CUSTOMER_CONFIRMATION' ||
          b.completionProof?.status === 'DISPUTED_HOLD'
      );
  }

  async appendAuditLog(log: AuditLogRecord): Promise<void> {
    await this.db.collection('audit_logs').doc(log.id).set(log);
  }

  async listAuditLogs(businessId?: string): Promise<AuditLogRecord[]> {
    let q: FirebaseFirestore.Query = this.db.collection('audit_logs').orderBy('createdAt', 'desc');
    if (businessId) q = q.where('businessId', '==', businessId);
    const snap = await q.limit(100).get();
    return snap.docs.map((d) => d.data() as AuditLogRecord);
  }
}
