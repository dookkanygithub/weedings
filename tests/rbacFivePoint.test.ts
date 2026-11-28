import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PLATFORM_DEFAULTS } from '../src/domain/constants.ts';
import type {
  BookingRecord,
  BusinessMemberRecord,
  BusinessRecord,
  UserRecord,
} from '../src/domain/entities.ts';
import { BusinessMemberRole, Permission, UserRole } from '../src/domain/rbac.ts';
import { createServerApp } from '../src/server/app.ts';
import type { TokenVerifier, VerifiedCallerToken } from '../src/server/firebaseAdmin.ts';
import { InMemoryDataRepository } from '../src/server/repositories/dataRepository.ts';

describe('Phase 1 Security, Auth, Multi-Business & 5-Point Backend RBAC', () => {
  let server: http.Server;
  let baseUrl: string;
  let repo: InMemoryDataRepository;

  const TOKENS: Record<string, VerifiedCallerToken> = {
    'tok-cust-a': {
      uid: 'cust_a',
      email: 'cust_a@example.com',
      emailVerified: true,
      rawToken: 'tok-cust-a',
    },
    'tok-cust-unverified': {
      uid: 'cust_unverified',
      email: 'unverified@example.com',
      emailVerified: false,
      rawToken: 'tok-cust-unverified',
    },
    'tok-cust-b': {
      uid: 'cust_b',
      email: 'cust_b@example.com',
      emailVerified: true,
      rawToken: 'tok-cust-b',
    },
    'tok-multi-vendor': {
      uid: 'user_multi',
      email: 'multi@example.com',
      emailVerified: true,
      rawToken: 'tok-multi-vendor',
    },
    'tok-branch-staff': {
      uid: 'user_branch_staff',
      email: 'staff@example.com',
      emailVerified: true,
      rawToken: 'tok-branch-staff',
    },
    'tok-revoked-staff': {
      uid: 'user_revoked',
      email: 'revoked@example.com',
      emailVerified: true,
      rawToken: 'tok-revoked-staff',
    },
    'tok-suspended': {
      uid: 'user_suspended',
      email: 'suspended@example.com',
      emailVerified: true,
      rawToken: 'tok-suspended',
    },
    'tok-admin': {
      uid: 'user_admin',
      email: 'admin@example.com',
      emailVerified: true,
      rawToken: 'tok-admin',
    },
    'tok-super-admin': {
      uid: 'user_super',
      email: 'Aboyousof33@gmail.com',
      emailVerified: true,
      rawToken: 'tok-super-admin',
    },
  };

  const mockTokenVerifier: TokenVerifier = async (idToken: string) => {
    const found = TOKENS[idToken];
    if (!found) {
      throw new Error('INVALID_TOKEN');
    }
    return found;
  };

  const seedUser = (id: string, primaryRole: UserRole, status: UserRecord['status'] = 'ACTIVE') => {
    const now = new Date().toISOString();
    repo.users.set(id, {
      id,
      displayName: `مستخدم ${id}`,
      primaryRole,
      status,
      governorateId: PLATFORM_DEFAULTS.defaultGovernorateId,
      cityId: PLATFORM_DEFAULTS.defaultCityId,
      preferredLanguage: 'ar',
      authProviders: ['password'],
      createdAt: now,
      updatedAt: now,
    });
  };

  const seedBusiness = (id: string, ownerUserId: string, tradeNameAr: string) => {
    const now = new Date().toISOString();
    const biz: BusinessRecord = {
      id,
      ownerUserId,
      legalName: tradeNameAr,
      tradeNameAr,
      category: 'WEDDING_HALL',
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      verificationStatus: 'VERIFIED',
      status: 'ACTIVE',
      commissionRateBps: 1000,
      createdAt: now,
      updatedAt: now,
    };
    repo.businesses.set(id, biz);
  };

  const seedMember = (
    businessId: string,
    userId: string,
    memberRole: BusinessMemberRole,
    options: {
      status?: BusinessMemberRecord['status'];
      permissions?: Permission[];
      allowedBranchIds?: string[];
    } = {}
  ) => {
    const now = new Date().toISOString();
    repo.businessMembers.set(`${businessId}_${userId}`, {
      id: `${businessId}_${userId}`,
      businessId,
      userId,
      memberRole,
      permissions: options.permissions ?? [],
      allowedBranchIds: options.allowedBranchIds ?? [],
      status: options.status ?? 'ACTIVE',
      invitedByUserId: 'user_super',
      createdAt: now,
      updatedAt: now,
    });
  };

  const seedBooking = (
    id: string,
    customerId: string,
    businessId: string,
    branchId: string
  ) => {
    const now = new Date().toISOString();
    const booking: BookingRecord = {
      id,
      eventId: 'evt_001',
      customerId,
      businessId,
      branchId,
      listingId: 'lst_001',
      eventDateCairo: '2026-12-20T18:00:00+02:00',
      subtotalEgp: 35000,
      discountEgp: 0,
      totalEgp: 35000,
      depositRequiredEgp: 10000,
      paidAmountEgp: 0,
      currency: 'EGP',
      status: 'PENDING_VENDOR',
      createdAt: now,
      updatedAt: now,
    };
    repo.bookings.set(id, booking);
  };

  beforeAll(async () => {
    repo = new InMemoryDataRepository();
    seedUser('cust_a', UserRole.CUSTOMER);
    seedUser('cust_unverified', UserRole.CUSTOMER);
    seedUser('cust_b', UserRole.CUSTOMER);
    seedUser('user_multi', UserRole.VENDOR_OWNER);
    seedUser('user_branch_staff', UserRole.VENDOR_STAFF);
    seedUser('user_revoked', UserRole.VENDOR_STAFF);
    seedUser('user_suspended', UserRole.VENDOR_OWNER, 'SUSPENDED');
    seedUser('user_admin', UserRole.ADMIN);
    seedUser('user_super', UserRole.SUPER_ADMIN);

    seedBusiness('biz_zagazig_hall', 'user_multi', 'قاعات النيل بالزقازيق');
    seedBusiness('biz_sharqia_photo', 'other_owner', 'استوديو الشرقية');
    seedBusiness('biz_rival_hall', 'rival_owner', 'قاعة منافسة');

    // Multi-business account: VENDOR_OWNER in biz_zagazig_hall, VENDOR_STAFF in biz_sharqia_photo
    seedMember('biz_zagazig_hall', 'user_multi', BusinessMemberRole.VENDOR_OWNER);
    seedMember('biz_sharqia_photo', 'user_multi', BusinessMemberRole.VENDOR_STAFF);

    // Branch-scoped staff in biz_zagazig_hall (only br_qawmia)
    seedMember('biz_zagazig_hall', 'user_branch_staff', BusinessMemberRole.VENDOR_STAFF, {
      permissions: [Permission.BOOKING_MANAGE_BUSINESS],
      allowedBranchIds: ['br_qawmia'],
    });

    // Revoked membership
    seedMember('biz_zagazig_hall', 'user_revoked', BusinessMemberRole.VENDOR_STAFF, {
      status: 'REVOKED',
    });

    // Bookings
    seedBooking('bkg_cust_a_hall', 'cust_a', 'biz_zagazig_hall', 'br_qawmia');
    seedBooking('bkg_cust_b_hall', 'cust_b', 'biz_zagazig_hall', 'br_university');
    seedBooking('bkg_photo_1', 'cust_a', 'biz_sharqia_photo', 'br_main');
    seedBooking('bkg_rival_1', 'cust_b', 'biz_rival_hall', 'br_rival');

    const app = createServerApp({
      repo,
      tokenVerifier: mockTokenVerifier,
      bootstrapAdminEmail: 'Aboyousof33@gmail.com',
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('Point 1: Rejects missing or forged Firebase ID tokens with 401', async () => {
    const noAuth = await fetch(`${baseUrl}/api/v1/auth/me`);
    expect(noAuth.status).toBe(401);

    const forged = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: 'Bearer forged-token' },
    });
    expect(forged.status).toBe(401);
  });

  it('Point 1: Blocks unverified email from creating bookings with 403', async () => {
    const res = await fetch(`${baseUrl}/api/v1/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-cust-unverified',
      },
      body: JSON.stringify({
        eventId: 'evt_001',
        businessId: 'biz_zagazig_hall',
        branchId: 'br_qawmia',
        listingId: 'lst_001',
        eventDateCairo: '2026-12-20T18:00:00+02:00',
        subtotalEgp: 20000,
        depositRequiredEgp: 5000,
      }),
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('EMAIL_NOT_VERIFIED');
  });

  it('Point 2: Blocks suspended accounts and rejects privilege escalation on /auth/sync', async () => {
    const suspendedRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: 'Bearer tok-suspended' },
    });
    expect(suspendedRes.status).toBe(403);

    // Shadow field / role injection attempt rejected by strict Zod schema (400)
    const syncHack = await fetch(`${baseUrl}/api/v1/auth/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-cust-a',
      },
      body: JSON.stringify({
        displayName: 'عميل عادي',
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
        primaryRole: 'SUPER_ADMIN',
      }),
    });
    expect(syncHack.status).toBe(400);
  });

  it('Point 2 & 5: Restricts PRODUCT_DECISIONS strictly to ADMIN/SUPER_ADMIN (403 for customers/vendors)', async () => {
    const custRes = await fetch(`${baseUrl}/api/v1/admin/decisions`, {
      headers: { Authorization: 'Bearer tok-cust-a' },
    });
    expect(custRes.status).toBe(403);

    const vendorRes = await fetch(`${baseUrl}/api/v1/admin/decisions`, {
      headers: { Authorization: 'Bearer tok-multi-vendor' },
    });
    expect(vendorRes.status).toBe(403);

    // ADMIN cannot mutate SUPER_ADMIN decision
    const adminPut = await fetch(`${baseUrl}/api/v1/admin/decisions/dec_zagazig_launch`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-admin',
      },
      body: JSON.stringify({
        titleAr: 'توسع العاشر من رمضان',
        descriptionAr: 'تفعيل مدينة جديدة',
        valueJson: { enabled: true },
      }),
    });
    expect(adminPut.status).toBe(403);

    // SUPER_ADMIN succeeds
    const superPut = await fetch(`${baseUrl}/api/v1/admin/decisions/dec_zagazig_launch`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-super-admin',
      },
      body: JSON.stringify({
        titleAr: 'إطلاق الزقازيق',
        descriptionAr: 'تفعيل نطاق الإطلاق الأول في محافظة الشرقية',
        valueJson: { enabled: true },
      }),
    });
    expect(superPut.status).toBe(200);
  });

  it('Point 3 & 5: Supports multi-business account with distinct roles per business and blocks non-members/revoked', async () => {
    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: 'Bearer tok-multi-vendor' },
    });
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as { memberships: BusinessMemberRecord[] };
    expect(meJson.memberships).toHaveLength(2);

    // Can read bookings in BOTH businesses
    const hallBookings = await fetch(`${baseUrl}/api/v1/bookings?businessId=biz_zagazig_hall`, {
      headers: { Authorization: 'Bearer tok-multi-vendor' },
    });
    expect(hallBookings.status).toBe(200);

    const photoBookings = await fetch(`${baseUrl}/api/v1/bookings?businessId=biz_sharqia_photo`, {
      headers: { Authorization: 'Bearer tok-multi-vendor' },
    });
    expect(photoBookings.status).toBe(200);

    // Can manage members in biz_zagazig_hall (VENDOR_OWNER)
    const addMemberOk = await fetch(`${baseUrl}/api/v1/businesses/biz_zagazig_hall/members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-multi-vendor',
      },
      body: JSON.stringify({
        userId: 'new_staff_1',
        memberRole: BusinessMemberRole.VENDOR_STAFF,
        permissions: [],
        allowedBranchIds: ['br_qawmia'],
      }),
    });
    expect(addMemberOk.status).toBe(201);

    // CANNOT manage members in biz_sharqia_photo where user_multi is only VENDOR_STAFF -> 403
    const addMemberDenied = await fetch(`${baseUrl}/api/v1/businesses/biz_sharqia_photo/members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-multi-vendor',
      },
      body: JSON.stringify({
        userId: 'new_staff_2',
        memberRole: BusinessMemberRole.VENDOR_STAFF,
        permissions: [],
        allowedBranchIds: [],
      }),
    });
    expect(addMemberDenied.status).toBe(403);
    expect((await addMemberDenied.json()).pointFailed).toBe(5);

    // CANNOT read rival business bookings -> 403 (Point 3)
    const rivalBookings = await fetch(`${baseUrl}/api/v1/bookings?businessId=biz_rival_hall`, {
      headers: { Authorization: 'Bearer tok-multi-vendor' },
    });
    expect(rivalBookings.status).toBe(403);
    expect((await rivalBookings.json()).pointFailed).toBe(3);

    // Revoked member immediately blocked -> 403 (Point 3)
    const revokedRes = await fetch(`${baseUrl}/api/v1/bookings?businessId=biz_zagazig_hall`, {
      headers: { Authorization: 'Bearer tok-revoked-staff' },
    });
    expect(revokedRes.status).toBe(403);
    expect((await revokedRes.json()).pointFailed).toBe(3);
  });

  it('Point 4: Enforces strict Customer isolation, Cross-Business isolation, and Branch scoping', async () => {
    // Customer A listing only sees Customer A bookings
    const custAList = await fetch(`${baseUrl}/api/v1/bookings`, {
      headers: { Authorization: 'Bearer tok-cust-a' },
    });
    expect(custAList.status).toBe(200);
    const listData = (await custAList.json()) as { bookings: BookingRecord[] };
    expect(listData.bookings.every((b) => b.customerId === 'cust_a')).toBe(true);

    // Customer A attempting to read Customer B's booking -> 403 (Point 4)
    const crossCustomer = await fetch(`${baseUrl}/api/v1/bookings/bkg_cust_b_hall`, {
      headers: { Authorization: 'Bearer tok-cust-a' },
    });
    expect(crossCustomer.status).toBe(403);
    expect((await crossCustomer.json()).pointFailed).toBe(4);

    // Vendor A attempting to mutate Rival Vendor's booking while passing own businessId -> 403 (Point 4)
    const crossVendor = await fetch(`${baseUrl}/api/v1/bookings/bkg_rival_1/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-multi-vendor',
        'x-business-id': 'biz_zagazig_hall',
      },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    expect(crossVendor.status).toBe(403);
    expect((await crossVendor.json()).pointFailed).toBe(4);

    // Branch-scoped staff (br_qawmia only) CANNOT mutate booking in br_university -> 403 (Point 4)
    const branchDenied = await fetch(`${baseUrl}/api/v1/bookings/bkg_cust_b_hall/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-branch-staff',
        'x-business-id': 'biz_zagazig_hall',
      },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    expect(branchDenied.status).toBe(403);
    expect((await branchDenied.json()).error).toBe('FORBIDDEN_BRANCH_SCOPE');

    // Branch-scoped staff CAN mutate booking in their allowed branch br_qawmia -> 200
    const branchAllowed = await fetch(`${baseUrl}/api/v1/bookings/bkg_cust_a_hall/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-branch-staff',
        'x-business-id': 'biz_zagazig_hall',
      },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    expect(branchAllowed.status).toBe(200);
    expect((await branchAllowed.json()).booking.status).toBe('CONFIRMED');
  });

  it('Input Validation & Audit Trail: Rejects invalid IDs (400) and records DENIED_403 in AUDIT_LOG', async () => {
    const badIdRes = await fetch(`${baseUrl}/api/v1/bookings/bad$id!!/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-multi-vendor',
      },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    expect(badIdRes.status).toBe(400);

    // Vendor cannot view global audit log without businessId -> 403
    const vendorGlobalAudit = await fetch(`${baseUrl}/api/v1/audit-logs`, {
      headers: { Authorization: 'Bearer tok-multi-vendor' },
    });
    expect(vendorGlobalAudit.status).toBe(403);

    // Super Admin can view global audit log including recorded DENIED_403 events
    const superAudit = await fetch(`${baseUrl}/api/v1/audit-logs`, {
      headers: { Authorization: 'Bearer tok-super-admin' },
    });
    expect(superAudit.status).toBe(200);
    const auditBody = (await superAudit.json()) as { logs: { outcome: string }[] };
    expect(auditBody.logs.some((l) => l.outcome === 'DENIED_403')).toBe(true);
  });
});
