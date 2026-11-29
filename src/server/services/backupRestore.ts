import crypto from 'node:crypto';
import type {
  AddOnRecord,
  AuditLogRecord,
  BookingAdjustmentRecord,
  BookingRecord,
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
import type { InMemoryDataRepository } from '../repositories/dataRepository.ts';
import { computeBookingFinancialSummary } from './paymentAdapter.ts';

export const BACKUP_COLLECTION_NAMES = [
  'users',
  'userPii',
  'businesses',
  'businessMembers',
  'branches',
  'listings',
  'services',
  'packages',
  'packageVersions',
  'addOns',
  'packageAddOns',
  'resources',
  'resourceHolds',
  'events',
  'bookings',
  'quotations',
  'bookingAdjustments',
  'mediaAssets',
  'reviews',
  'payments',
  'refunds',
  'commissions',
  'settlements',
  'financialLedger',
  'processedWebhookEvents',
  'productDecisions',
  'notifications',
  'auditLogs',
] as const;

export type BackupCollectionName = (typeof BACKUP_COLLECTION_NAMES)[number];

export interface BackupCollectionsPayload {
  users: UserRecord[];
  userPii: UserPrivatePii[];
  businesses: BusinessRecord[];
  businessMembers: BusinessMemberRecord[];
  branches: BranchRecord[];
  listings: ListingRecord[];
  services: ServiceRecord[];
  packages: PackageRecord[];
  packageVersions: PackageVersionRecord[];
  addOns: AddOnRecord[];
  packageAddOns: PackageAddOnRecord[];
  resources: ResourceRecord[];
  resourceHolds: ResourceHoldRecord[];
  events: EventRecord[];
  bookings: BookingRecord[];
  quotations: QuotationRecord[];
  bookingAdjustments: BookingAdjustmentRecord[];
  mediaAssets: MediaAssetRecord[];
  reviews: ReviewRecord[];
  payments: PaymentRecord[];
  refunds: RefundRecord[];
  commissions: CommissionRecord[];
  settlements: SettlementRecord[];
  financialLedger: FinancialLedgerRecord[];
  processedWebhookEvents: string[];
  productDecisions: ProductDecisionRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
}

export interface BackupSnapshot {
  schemaVersion: '1.0';
  exportedAt: string;
  environment: 'SANDBOX_OR_TEST';
  piiIncluded: boolean;
  includedCollections: BackupCollectionName[];
  counts: Record<BackupCollectionName, number>;
  checksumSha256: string;
  collections: BackupCollectionsPayload;
}

export interface ExportBackupOptions {
  includePii?: boolean;
  collections?: BackupCollectionName[];
  nowIso?: string;
}

export interface BackupIntegrityResult {
  valid: boolean;
  reason?: string;
  computedChecksum: string;
}

export interface FinancialReconciliationMismatch {
  bookingId: string;
  field: string;
  expected: number;
  actual: number;
}

export interface FinancialReconciliationReport {
  checkedBookings: number;
  mismatchedBookings: FinancialReconciliationMismatch[];
  totalBookingsWithSnapshot: number;
  totalLedgerEntries: number;
  totalOnlineCollectedEgp: number;
  totalOffPlatformEgp: number;
  totalRefundedEgp: number;
  totalCommissionEgp: number;
  totalSettledEgp: number;
  ok: boolean;
}

export interface RestoreBackupOptions {
  mode?: 'FULL_REPLACE' | 'IDEMPOTENT_MERGE';
  selectiveCollections?: BackupCollectionName[];
  nowIso?: string;
}

export interface RestoreReport {
  restoredAt: string;
  mode: 'FULL_REPLACE' | 'IDEMPOTENT_MERGE';
  checksumVerified: boolean;
  restoredCounts: Partial<Record<BackupCollectionName, number>>;
  skippedDuplicatesCount: number;
  reconciliation: FinancialReconciliationReport;
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      if (obj[key] !== undefined) {
        sorted[key] = canonicalizeValue(obj[key]);
      }
    }
    return sorted;
  }
  return value;
}

export function computeCollectionsChecksum(collections: BackupCollectionsPayload): string {
  const canonical = JSON.stringify(canonicalizeValue(collections));
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function sortById<T extends { id: string }>(items: Iterable<T>): T[] {
  return Array.from(items)
    .map((item) => structuredClone(item))
    .sort((a, b) => a.id.localeCompare(b.id));
}

function buildEmptyCollections(): BackupCollectionsPayload {
  return {
    users: [],
    userPii: [],
    businesses: [],
    businessMembers: [],
    branches: [],
    listings: [],
    services: [],
    packages: [],
    packageVersions: [],
    addOns: [],
    packageAddOns: [],
    resources: [],
    resourceHolds: [],
    events: [],
    bookings: [],
    quotations: [],
    bookingAdjustments: [],
    mediaAssets: [],
    reviews: [],
    payments: [],
    refunds: [],
    commissions: [],
    settlements: [],
    financialLedger: [],
    processedWebhookEvents: [],
    productDecisions: [],
    notifications: [],
    auditLogs: [],
  };
}

export function exportBackupSnapshot(
  repo: InMemoryDataRepository,
  options: ExportBackupOptions = {}
): BackupSnapshot {
  const includePii = options.includePii ?? false;
  const nowIso = options.nowIso ?? new Date().toISOString();
  const targetSet = new Set<BackupCollectionName>(
    options.collections && options.collections.length > 0
      ? options.collections
      : BACKUP_COLLECTION_NAMES
  );

  const collections = buildEmptyCollections();

  if (targetSet.has('users')) collections.users = sortById(repo.users.values());
  if (targetSet.has('userPii') && includePii) {
    collections.userPii = Array.from(repo.userPii.values())
      .map((item) => structuredClone(item))
      .sort((a, b) => a.userId.localeCompare(b.userId));
  }
  if (targetSet.has('businesses')) collections.businesses = sortById(repo.businesses.values());
  if (targetSet.has('businessMembers')) {
    collections.businessMembers = sortById(repo.businessMembers.values());
  }
  if (targetSet.has('branches')) collections.branches = sortById(repo.branches.values());
  if (targetSet.has('listings')) collections.listings = sortById(repo.listings.values());
  if (targetSet.has('services')) collections.services = sortById(repo.services.values());
  if (targetSet.has('packages')) collections.packages = sortById(repo.packages.values());
  if (targetSet.has('packageVersions')) {
    collections.packageVersions = sortById(repo.packageVersions.values());
  }
  if (targetSet.has('addOns')) collections.addOns = sortById(repo.addOns.values());
  if (targetSet.has('packageAddOns')) {
    collections.packageAddOns = sortById(repo.packageAddOns.values());
  }
  if (targetSet.has('resources')) collections.resources = sortById(repo.resources.values());
  if (targetSet.has('resourceHolds')) {
    collections.resourceHolds = sortById(repo.resourceHolds.values());
  }
  if (targetSet.has('events')) collections.events = sortById(repo.events.values());
  if (targetSet.has('bookings')) collections.bookings = sortById(repo.bookings.values());
  if (targetSet.has('quotations')) collections.quotations = sortById(repo.quotations.values());
  if (targetSet.has('bookingAdjustments')) {
    collections.bookingAdjustments = sortById(repo.bookingAdjustments.values());
  }
  if (targetSet.has('mediaAssets')) collections.mediaAssets = sortById(repo.mediaAssets.values());
  if (targetSet.has('reviews')) collections.reviews = sortById(repo.reviews.values());
  if (targetSet.has('payments')) collections.payments = sortById(repo.payments.values());
  if (targetSet.has('refunds')) collections.refunds = sortById(repo.refunds.values());
  if (targetSet.has('commissions')) collections.commissions = sortById(repo.commissions.values());
  if (targetSet.has('settlements')) collections.settlements = sortById(repo.settlements.values());
  if (targetSet.has('financialLedger')) {
    collections.financialLedger = sortById(repo.financialLedger.values());
  }
  if (targetSet.has('processedWebhookEvents')) {
    collections.processedWebhookEvents = Array.from(repo.processedWebhookEvents.values()).sort();
  }
  if (targetSet.has('productDecisions')) {
    collections.productDecisions = sortById(repo.productDecisions.values());
  }
  if (targetSet.has('notifications')) {
    collections.notifications = sortById(repo.notifications.values());
  }
  if (targetSet.has('auditLogs')) collections.auditLogs = sortById(repo.auditLogs);

  const counts = {} as Record<BackupCollectionName, number>;
  for (const name of BACKUP_COLLECTION_NAMES) {
    counts[name] = collections[name].length;
  }

  const checksumSha256 = computeCollectionsChecksum(collections);

  return {
    schemaVersion: '1.0',
    exportedAt: nowIso,
    environment: 'SANDBOX_OR_TEST',
    piiIncluded: includePii && targetSet.has('userPii'),
    includedCollections: BACKUP_COLLECTION_NAMES.filter((name) => targetSet.has(name)),
    counts,
    checksumSha256,
    collections,
  };
}

function hasDuplicateIds(items: Array<{ id: string }>): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || item.id.length === 0) return true;
    if (seen.has(item.id)) return true;
    seen.add(item.id);
  }
  return false;
}

export function verifyBackupSnapshotIntegrity(snapshot: BackupSnapshot): BackupIntegrityResult {
  if (!snapshot || snapshot.schemaVersion !== '1.0' || !snapshot.collections) {
    return {
      valid: false,
      reason: 'INVALID_BACKUP_SCHEMA',
      computedChecksum: '',
    };
  }

  const computedChecksum = computeCollectionsChecksum(snapshot.collections);
  if (computedChecksum !== snapshot.checksumSha256) {
    return {
      valid: false,
      reason: 'BACKUP_CHECKSUM_MISMATCH',
      computedChecksum,
    };
  }

  if (
    hasDuplicateIds(snapshot.collections.businesses) ||
    hasDuplicateIds(snapshot.collections.bookings) ||
    hasDuplicateIds(snapshot.collections.financialLedger) ||
    hasDuplicateIds(snapshot.collections.packageVersions) ||
    hasDuplicateIds(snapshot.collections.payments) ||
    hasDuplicateIds(snapshot.collections.refunds) ||
    hasDuplicateIds(snapshot.collections.commissions) ||
    hasDuplicateIds(snapshot.collections.settlements)
  ) {
    return {
      valid: false,
      reason: 'DUPLICATE_PRIMARY_KEYS_IN_BACKUP',
      computedChecksum,
    };
  }

  for (const booking of snapshot.collections.bookings) {
    if (!booking.businessId || !booking.customerId || !Number.isInteger(booking.totalEgp)) {
      return {
        valid: false,
        reason: `INVALID_BOOKING_RECORD_${booking.id}`,
        computedChecksum,
      };
    }
    if (booking.agreementSnapshot && !Number.isInteger(booking.agreementSnapshot.pricing.totalEgp)) {
      return {
        valid: false,
        reason: `CORRUPT_AGREEMENT_SNAPSHOT_${booking.id}`,
        computedChecksum,
      };
    }
  }

  return { valid: true, computedChecksum };
}

export function verifyRestoredFinancialConsistency(
  repo: InMemoryDataRepository,
  nowIso = new Date().toISOString()
): FinancialReconciliationReport {
  const mismatches: FinancialReconciliationMismatch[] = [];
  let totalBookingsWithSnapshot = 0;
  let totalOnlineCollectedEgp = 0;
  let totalOffPlatformEgp = 0;
  let totalRefundedEgp = 0;
  let totalCommissionEgp = 0;
  let totalSettledEgp = 0;

  for (const booking of repo.bookings.values()) {
    if (booking.agreementSnapshot) {
      totalBookingsWithSnapshot += 1;
    }

    const payments = Array.from(repo.payments.values()).filter((p) => p.bookingId === booking.id);
    const refunds = Array.from(repo.refunds.values()).filter((r) => r.bookingId === booking.id);
    const commission =
      Array.from(repo.commissions.values()).find((c) => c.bookingId === booking.id) ?? null;
    const ledgerEntries = Array.from(repo.financialLedger.values()).filter(
      (l) => l.bookingId === booking.id
    );

    const recomputed = computeBookingFinancialSummary({
      booking,
      payments,
      refunds,
      commission,
      ledgerEntries,
      nowIso,
    });

    totalOnlineCollectedEgp += recomputed.collectedOnlineEgp;
    totalOffPlatformEgp += recomputed.paidDirectOffPlatformEgp;
    totalRefundedEgp += recomputed.refundedEgp;
    totalCommissionEgp += recomputed.commissionEgp;
    totalSettledEgp += recomputed.settledToVendorEgp;

    if (booking.financialSummary) {
      const fields: Array<keyof typeof recomputed & string> = [
        'agreedTotalEgp',
        'collectedOnlineEgp',
        'paidDirectOffPlatformEgp',
        'refundedEgp',
        'commissionEgp',
        'gatewayFeeEgp',
        'settledToVendorEgp',
        'vendorNetReceivableEgp',
        'remainingCustomerBalanceEgp',
      ];
      for (const field of fields) {
        const expected = Number(recomputed[field]);
        const actual = Number(booking.financialSummary[field]);
        if (expected !== actual) {
          mismatches.push({
            bookingId: booking.id,
            field,
            expected,
            actual,
          });
        }
      }
    }
  }

  return {
    checkedBookings: repo.bookings.size,
    mismatchedBookings: mismatches,
    totalBookingsWithSnapshot,
    totalLedgerEntries: repo.financialLedger.size,
    totalOnlineCollectedEgp,
    totalOffPlatformEgp,
    totalRefundedEgp,
    totalCommissionEgp,
    totalSettledEgp,
    ok: mismatches.length === 0,
  };
}

function restoreMapCollection<T extends { id: string }>(
  targetMap: Map<string, T>,
  records: T[],
  mode: 'FULL_REPLACE' | 'IDEMPOTENT_MERGE',
  immutableExisting: boolean
): { restored: number; skippedDuplicates: number } {
  if (mode === 'FULL_REPLACE') {
    targetMap.clear();
  }
  let restored = 0;
  let skippedDuplicates = 0;
  for (const record of records) {
    if (mode === 'IDEMPOTENT_MERGE' && targetMap.has(record.id)) {
      skippedDuplicates += 1;
      if (immutableExisting) {
        continue;
      }
      continue;
    }
    targetMap.set(record.id, structuredClone(record));
    restored += 1;
  }
  return { restored, skippedDuplicates };
}

export function restoreBackupSnapshot(
  targetRepo: InMemoryDataRepository,
  snapshot: BackupSnapshot,
  options: RestoreBackupOptions = {}
): RestoreReport {
  const integrity = verifyBackupSnapshotIntegrity(snapshot);
  if (!integrity.valid) {
    throw new Error(`BACKUP_INTEGRITY_FAILED: ${integrity.reason ?? 'UNKNOWN'}`);
  }

  const mode = options.mode ?? 'FULL_REPLACE';
  const nowIso = options.nowIso ?? new Date().toISOString();
  const includedSet = new Set<BackupCollectionName>(
    options.selectiveCollections && options.selectiveCollections.length > 0
      ? options.selectiveCollections
      : snapshot.includedCollections
  );

  const restoredCounts: Partial<Record<BackupCollectionName, number>> = {};
  let skippedDuplicatesCount = 0;

  const applyMap = <T extends { id: string }>(
    name: BackupCollectionName,
    map: Map<string, T>,
    items: T[],
    immutableExisting = false
  ) => {
    if (!includedSet.has(name)) return;
    const res = restoreMapCollection(map, items, mode, immutableExisting);
    restoredCounts[name] = res.restored;
    skippedDuplicatesCount += res.skippedDuplicates;
  };

  applyMap('users', targetRepo.users, snapshot.collections.users);
  if (includedSet.has('userPii') && snapshot.piiIncluded) {
    if (mode === 'FULL_REPLACE') targetRepo.userPii.clear();
    let piiRestored = 0;
    for (const pii of snapshot.collections.userPii) {
      if (mode === 'IDEMPOTENT_MERGE' && targetRepo.userPii.has(pii.userId)) {
        skippedDuplicatesCount += 1;
        continue;
      }
      targetRepo.userPii.set(pii.userId, structuredClone(pii));
      piiRestored += 1;
    }
    restoredCounts.userPii = piiRestored;
  }

  applyMap('businesses', targetRepo.businesses, snapshot.collections.businesses);
  applyMap('businessMembers', targetRepo.businessMembers, snapshot.collections.businessMembers);
  applyMap('branches', targetRepo.branches, snapshot.collections.branches);
  applyMap('listings', targetRepo.listings, snapshot.collections.listings);
  applyMap('services', targetRepo.services, snapshot.collections.services);
  applyMap('packages', targetRepo.packages, snapshot.collections.packages);
  applyMap('packageVersions', targetRepo.packageVersions, snapshot.collections.packageVersions, true);
  applyMap('addOns', targetRepo.addOns, snapshot.collections.addOns);
  applyMap('packageAddOns', targetRepo.packageAddOns, snapshot.collections.packageAddOns);
  applyMap('resources', targetRepo.resources, snapshot.collections.resources);
  applyMap('resourceHolds', targetRepo.resourceHolds, snapshot.collections.resourceHolds);
  applyMap('events', targetRepo.events, snapshot.collections.events);
  applyMap('bookings', targetRepo.bookings, snapshot.collections.bookings);
  applyMap('quotations', targetRepo.quotations, snapshot.collections.quotations);
  applyMap('bookingAdjustments', targetRepo.bookingAdjustments, snapshot.collections.bookingAdjustments);
  applyMap('mediaAssets', targetRepo.mediaAssets, snapshot.collections.mediaAssets);
  applyMap('reviews', targetRepo.reviews, snapshot.collections.reviews);
  applyMap('payments', targetRepo.payments, snapshot.collections.payments);
  applyMap('refunds', targetRepo.refunds, snapshot.collections.refunds);
  applyMap('commissions', targetRepo.commissions, snapshot.collections.commissions);
  applyMap('settlements', targetRepo.settlements, snapshot.collections.settlements);
  applyMap('financialLedger', targetRepo.financialLedger, snapshot.collections.financialLedger, true);
  applyMap('productDecisions', targetRepo.productDecisions, snapshot.collections.productDecisions);
  applyMap('notifications', targetRepo.notifications, snapshot.collections.notifications);

  if (includedSet.has('processedWebhookEvents')) {
    if (mode === 'FULL_REPLACE') targetRepo.processedWebhookEvents.clear();
    let count = 0;
    for (const evtId of snapshot.collections.processedWebhookEvents) {
      if (targetRepo.processedWebhookEvents.has(evtId)) {
        skippedDuplicatesCount += 1;
        continue;
      }
      targetRepo.processedWebhookEvents.add(evtId);
      count += 1;
    }
    restoredCounts.processedWebhookEvents = count;
  }

  if (includedSet.has('auditLogs')) {
    if (mode === 'FULL_REPLACE') {
      targetRepo.auditLogs = snapshot.collections.auditLogs.map((l) => structuredClone(l));
      restoredCounts.auditLogs = targetRepo.auditLogs.length;
    } else {
      const existingIds = new Set(targetRepo.auditLogs.map((l) => l.id));
      let count = 0;
      for (const log of snapshot.collections.auditLogs) {
        if (existingIds.has(log.id)) {
          skippedDuplicatesCount += 1;
          continue;
        }
        targetRepo.auditLogs.push(structuredClone(log));
        existingIds.add(log.id);
        count += 1;
      }
      restoredCounts.auditLogs = count;
    }
  }

  const reconciliation = verifyRestoredFinancialConsistency(targetRepo, nowIso);

  return {
    restoredAt: nowIso,
    mode,
    checksumVerified: true,
    restoredCounts,
    skippedDuplicatesCount,
    reconciliation,
  };
}
