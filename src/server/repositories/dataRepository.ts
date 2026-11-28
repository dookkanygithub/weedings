import type {
  AddOnRecord,
  AuditLogRecord,
  BookingRecord,
  BookingStatus,
  BranchRecord,
  BusinessMemberRecord,
  BusinessRecord,
  ListingRecord,
  MediaAssetRecord,
  PackageAddOnRecord,
  PackageRecord,
  PackageVersionRecord,
  ProductDecisionRecord,
  ResourceHoldRecord,
  ResourceRecord,
  ServiceRecord,
  UserPrivatePii,
  UserRecord,
} from '../../domain/entities.ts';
import { getAdminFirestoreDb } from '../firebaseAdmin.ts';

export interface DataContext {
  callerToken?: string;
}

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

  createResourceHold(hold: ResourceHoldRecord, ctx?: DataContext): Promise<void>;
  listResourceHoldsByResource(resourceId: string, ctx?: DataContext): Promise<ResourceHoldRecord[]>;

  getBookingById(bookingId: string, ctx?: DataContext): Promise<BookingRecord | null>;
  listBookingsByCustomer(customerId: string, ctx?: DataContext): Promise<BookingRecord[]>;
  listBookingsByBusiness(businessId: string, ctx?: DataContext): Promise<BookingRecord[]>;
  listBookingsByResource(resourceId: string, ctx?: DataContext): Promise<BookingRecord[]>;
  createBooking(booking: BookingRecord, ctx?: DataContext): Promise<void>;
  updateBookingStatus(
    bookingId: string,
    status: BookingStatus,
    updatedAt: string,
    ctx?: DataContext
  ): Promise<BookingRecord | null>;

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
  upsertProductDecision(decision: ProductDecisionRecord, ctx?: DataContext): Promise<void>;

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
  public bookings = new Map<string, BookingRecord>();
  public mediaAssets = new Map<string, MediaAssetRecord>();
  public productDecisions = new Map<string, ProductDecisionRecord>();
  public auditLogs: AuditLogRecord[] = [];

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

  async createResourceHold(hold: ResourceHoldRecord): Promise<void> {
    this.resourceHolds.set(hold.id, { ...hold });
  }

  async listResourceHoldsByResource(resourceId: string): Promise<ResourceHoldRecord[]> {
    return Array.from(this.resourceHolds.values()).filter((h) => h.resourceId === resourceId);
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

  async createBooking(booking: BookingRecord): Promise<void> {
    this.bookings.set(booking.id, { ...booking });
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
    return Array.from(this.productDecisions.values());
  }

  async upsertProductDecision(decision: ProductDecisionRecord): Promise<void> {
    this.productDecisions.set(decision.id, { ...decision });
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

  async createResourceHold(hold: ResourceHoldRecord): Promise<void> {
    await this.db.collection('resource_holds').doc(hold.id).set(hold);
  }

  async listResourceHoldsByResource(resourceId: string): Promise<ResourceHoldRecord[]> {
    const snap = await this.db
      .collection('resource_holds')
      .where('resourceId', '==', resourceId)
      .get();
    return snap.docs.map((d) => d.data() as ResourceHoldRecord);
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

  async createBooking(booking: BookingRecord): Promise<void> {
    await this.db.collection('bookings').doc(booking.id).set(booking);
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
    return snap.docs.map((d) => d.data() as ProductDecisionRecord);
  }

  async upsertProductDecision(decision: ProductDecisionRecord): Promise<void> {
    await this.db.collection('product_decisions').doc(decision.id).set(decision, { merge: true });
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
