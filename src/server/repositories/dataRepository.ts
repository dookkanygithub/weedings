import type {
  AuditLogRecord,
  BookingRecord,
  BookingStatus,
  BusinessMemberRecord,
  BusinessRecord,
  ListingRecord,
  ProductDecisionRecord,
  ResourceRecord,
  UserPrivatePii,
  UserRecord,
} from '../../domain/entities.ts';
import { getAdminFirestoreDb } from '../firebaseAdmin.ts';

export interface DataContext {
  callerToken?: string;
}

export interface IDataRepository {
  getUserById(userId: string, ctx?: DataContext): Promise<UserRecord | null>;
  upsertUser(user: UserRecord, ctx?: DataContext): Promise<void>;
  getUserPrivatePii(userId: string, ctx?: DataContext): Promise<UserPrivatePii | null>;
  upsertUserPrivatePii(pii: UserPrivatePii, ctx?: DataContext): Promise<void>;

  getBusinessById(businessId: string, ctx?: DataContext): Promise<BusinessRecord | null>;
  listPublicBusinesses(ctx?: DataContext): Promise<BusinessRecord[]>;
  createBusiness(business: BusinessRecord, ctx?: DataContext): Promise<void>;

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

  getListingById(listingId: string, ctx?: DataContext): Promise<ListingRecord | null>;
  listPublicListings(
    filters?: { governorateId?: string; cityId?: string; category?: string },
    ctx?: DataContext
  ): Promise<ListingRecord[]>;
  listListingsByBusiness(businessId: string, ctx?: DataContext): Promise<ListingRecord[]>;
  createListing(listing: ListingRecord, ctx?: DataContext): Promise<void>;

  getResourceById(resourceId: string, ctx?: DataContext): Promise<ResourceRecord | null>;
  createResource(resource: ResourceRecord, ctx?: DataContext): Promise<void>;

  getBookingById(bookingId: string, ctx?: DataContext): Promise<BookingRecord | null>;
  listBookingsByCustomer(customerId: string, ctx?: DataContext): Promise<BookingRecord[]>;
  listBookingsByBusiness(businessId: string, ctx?: DataContext): Promise<BookingRecord[]>;
  createBooking(booking: BookingRecord, ctx?: DataContext): Promise<void>;
  updateBookingStatus(
    bookingId: string,
    status: BookingStatus,
    updatedAt: string,
    ctx?: DataContext
  ): Promise<BookingRecord | null>;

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
  public listings = new Map<string, ListingRecord>();
  public resources = new Map<string, ResourceRecord>();
  public bookings = new Map<string, BookingRecord>();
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

  async getListingById(listingId: string): Promise<ListingRecord | null> {
    return this.listings.get(listingId) ?? null;
  }

  async listPublicListings(filters?: {
    governorateId?: string;
    cityId?: string;
    category?: string;
  }): Promise<ListingRecord[]> {
    return Array.from(this.listings.values()).filter((l) => {
      if (l.status !== 'ACTIVE') return false;
      if (filters?.governorateId && l.governorateId !== filters.governorateId) return false;
      if (filters?.cityId && l.cityId !== filters.cityId) return false;
      if (filters?.category && l.category !== filters.category) return false;
      return true;
    });
  }

  async listListingsByBusiness(businessId: string): Promise<ListingRecord[]> {
    return Array.from(this.listings.values()).filter((l) => l.businessId === businessId);
  }

  async createListing(listing: ListingRecord): Promise<void> {
    this.listings.set(listing.id, { ...listing });
  }

  async getResourceById(resourceId: string): Promise<ResourceRecord | null> {
    return this.resources.get(resourceId) ?? null;
  }

  async createResource(resource: ResourceRecord): Promise<void> {
    this.resources.set(resource.id, { ...resource });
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

  async getListingById(listingId: string): Promise<ListingRecord | null> {
    const snap = await this.db.collection('listings').doc(listingId).get();
    return snap.exists ? (snap.data() as ListingRecord) : null;
  }

  async listPublicListings(filters?: {
    governorateId?: string;
    cityId?: string;
    category?: string;
  }): Promise<ListingRecord[]> {
    let q: FirebaseFirestore.Query = this.db.collection('listings').where('status', '==', 'ACTIVE');
    if (filters?.governorateId) q = q.where('governorateId', '==', filters.governorateId);
    if (filters?.cityId) q = q.where('cityId', '==', filters.cityId);
    if (filters?.category) q = q.where('category', '==', filters.category);
    const snap = await q.limit(50).get();
    return snap.docs.map((d) => d.data() as ListingRecord);
  }

  async listListingsByBusiness(businessId: string): Promise<ListingRecord[]> {
    const snap = await this.db.collection('listings').where('businessId', '==', businessId).get();
    return snap.docs.map((d) => d.data() as ListingRecord);
  }

  async createListing(listing: ListingRecord): Promise<void> {
    await this.db.collection('listings').doc(listing.id).set(listing);
  }

  async getResourceById(resourceId: string): Promise<ResourceRecord | null> {
    const snap = await this.db.collection('resources').doc(resourceId).get();
    return snap.exists ? (snap.data() as ResourceRecord) : null;
  }

  async createResource(resource: ResourceRecord): Promise<void> {
    await this.db.collection('resources').doc(resource.id).set(resource);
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
