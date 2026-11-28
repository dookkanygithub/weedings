import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PLATFORM_DEFAULTS } from '../src/domain/constants.ts';
import type {
  AddOnRecord,
  BranchRecord,
  BusinessMemberRecord,
  BusinessRecord,
  ListingRecord,
  PackageAddOnRecord,
  PackageRecord,
  PackageVersionRecord,
  ResourceHoldRecord,
  ResourceRecord,
  UserPrivatePii,
  UserRecord,
} from '../src/domain/entities.ts';
import { BusinessMemberRole, Permission, UserRole } from '../src/domain/rbac.ts';
import { createServerApp } from '../src/server/app.ts';
import type { TokenVerifier, VerifiedCallerToken } from '../src/server/firebaseAdmin.ts';
import { InMemoryDataRepository } from '../src/server/repositories/dataRepository.ts';

describe('Phase 3 Atomic RESOURCE_HOLD, Bookings, Quotations, EVENT, Adjustments, Suspension, 10 Decisions & Reviews', () => {
  let server: http.Server;
  let baseUrl: string;
  let repo: InMemoryDataRepository;

  const TOKENS: Record<string, VerifiedCallerToken> = {
    'tok-cust1': {
      uid: 'cust_p3_1',
      email: 'cust1@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-cust1',
    },
    'tok-cust2': {
      uid: 'cust_p3_2',
      email: 'cust2@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-cust2',
    },
    'tok-vendor-hall': {
      uid: 'owner_hall_p3',
      email: 'hall@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-vendor-hall',
    },
    'tok-vendor-photo': {
      uid: 'owner_photo_p3',
      email: 'photo@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-vendor-photo',
    },
    'tok-vendor-media': {
      uid: 'owner_media_p3',
      email: 'media@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-vendor-media',
    },
    'tok-admin': {
      uid: 'admin_p3',
      email: 'admin@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-admin',
    },
  };

  const mockVerifier: TokenVerifier = async (token) => {
    const found = TOKENS[token];
    if (!found) throw new Error('INVALID_TOKEN');
    return found;
  };

  async function api(
    method: string,
    urlPath: string,
    token?: string,
    body?: unknown
  ): Promise<{ status: number; data: any }> {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  beforeAll(async () => {
    repo = new InMemoryDataRepository();
    const now = new Date().toISOString();

    const users: [string, UserRole, string, string][] = [
      ['cust_p3_1', UserRole.CUSTOMER, 'عروس الزقازيق', '01011112222'],
      ['cust_p3_2', UserRole.CUSTOMER, 'عريس الزقازيق', '01033334444'],
      ['owner_hall_p3', UserRole.VENDOR_OWNER, 'مالك قاعة الأندلس', '01055556666'],
      ['owner_photo_p3', UserRole.VENDOR_OWNER, 'فوتوغرافي الشرقية', '01077778888'],
      ['owner_media_p3', UserRole.VENDOR_OWNER, 'تغطية إعلامية الزقازيق', '01099990000'],
      ['admin_p3', UserRole.ADMIN, 'مدير منصة الزقازيق', '01000001111'],
    ];

    for (const [id, role, displayName, phone] of users) {
      const u: UserRecord = {
        id,
        displayName,
        primaryRole: role,
        status: 'ACTIVE',
        governorateId: PLATFORM_DEFAULTS.defaultGovernorateId,
        cityId: PLATFORM_DEFAULTS.defaultCityId,
        preferredLanguage: 'ar',
        authProviders: ['password'],
        createdAt: now,
        updatedAt: now,
      };
      repo.users.set(id, u);
      const pii: UserPrivatePii = {
        userId: id,
        email: `${id}@zagazig.test`,
        phoneNumber: phone,
        updatedAt: now,
      };
      repo.userPii.set(id, pii);
    }

    const seedBusinesses: {
      bizId: string;
      ownerId: string;
      nameAr: string;
      cat: BusinessRecord['category'];
      cityId: string;
      branchId: string;
      listingId: string;
      pkgId: string;
      pkgVerId: string;
      resId: string;
      priceEgp: number;
      phone: string;
    }[] = [
      {
        bizId: 'biz_p3_hall',
        ownerId: 'owner_hall_p3',
        nameAr: 'قاعة الأندلس الملكية بالزقازيق',
        cat: 'WEDDING_HALL',
        cityId: 'city_zagazig',
        branchId: 'br_p3_hall',
        listingId: 'lst_p3_hall',
        pkgId: 'pkg_p3_hall',
        pkgVerId: 'pkgv_p3_hall_v1',
        resId: 'res_p3_hall_main',
        priceEgp: 40000,
        phone: '01055556666',
      },
      {
        bizId: 'biz_p3_photo',
        ownerId: 'owner_photo_p3',
        nameAr: 'استوديو العدسة الذهبية - مصور',
        cat: 'PHOTOGRAPHER',
        cityId: 'city_zagazig',
        branchId: 'br_p3_photo',
        listingId: 'lst_p3_photo',
        pkgId: 'pkg_p3_photo',
        pkgVerId: 'pkgv_p3_photo_v1',
        resId: 'res_p3_photo_crew',
        priceEgp: 9000,
        phone: '01077778888',
      },
      {
        bizId: 'biz_p3_media',
        ownerId: 'owner_media_p3',
        nameAr: 'فريق الميديا والتغطية - الزقازيق',
        cat: 'MEDIA_COVERAGE',
        cityId: 'city_zagazig',
        branchId: 'br_p3_media',
        listingId: 'lst_p3_media',
        pkgId: 'pkg_p3_media',
        pkgVerId: 'pkgv_p3_media_v1',
        resId: 'res_p3_media_crew',
        priceEgp: 7000,
        phone: '01099990000',
      },
      {
        bizId: 'biz_p3_ramadan',
        ownerId: 'owner_hall_p3',
        nameAr: 'قاعة العاشر من رمضان',
        cat: 'WEDDING_HALL',
        cityId: 'city_10th_ramadan',
        branchId: 'br_p3_ramadan',
        listingId: 'lst_p3_ramadan',
        pkgId: 'pkg_p3_ramadan',
        pkgVerId: 'pkgv_p3_ramadan_v1',
        resId: 'res_p3_ramadan_main',
        priceEgp: 35000,
        phone: '01055559999',
      },
    ];

    for (const item of seedBusinesses) {
      const biz: BusinessRecord = {
        id: item.bizId,
        ownerUserId: item.ownerId,
        legalName: item.nameAr,
        tradeNameAr: item.nameAr,
        category: item.cat,
        governorateId: 'gov_sharqia',
        cityId: item.cityId,
        verificationStatus: 'VERIFIED',
        status: 'ACTIVE',
        commissionRateBps: 1000,
        createdAt: now,
        updatedAt: now,
      };
      repo.businesses.set(biz.id, biz);

      const member: BusinessMemberRecord = {
        id: `${item.bizId}_${item.ownerId}`,
        businessId: item.bizId,
        userId: item.ownerId,
        memberRole: BusinessMemberRole.VENDOR_OWNER,
        permissions: [
          Permission.BOOKING_READ_OWN,
          Permission.BOOKING_MANAGE_BUSINESS,
          Permission.LISTING_WRITE,
          Permission.QUOTATION_WRITE,
        ],
        allowedBranchIds: [],
        status: 'ACTIVE',
        invitedByUserId: item.ownerId,
        createdAt: now,
        updatedAt: now,
      };
      repo.businessMembers.set(member.id, member);

      const branch: BranchRecord = {
        id: item.branchId,
        businessId: item.bizId,
        nameAr: `فرع ${item.nameAr}`,
        governorateId: 'gov_sharqia',
        cityId: item.cityId,
        districtAr: 'القومية',
        addressAr: 'شارع طلبة عويضة، الزقازيق، الشرقية',
        phonePublic: item.phone,
        isPrimary: true,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      repo.branches.set(branch.id, branch);

      const listing: ListingRecord = {
        id: item.listingId,
        businessId: item.bizId,
        branchId: item.branchId,
        titleAr: item.nameAr,
        summaryAr: 'خدمة أفراح متكاملة في محافظة الشرقية',
        slug: item.listingId,
        category: item.cat,
        governorateId: 'gov_sharqia',
        cityId: item.cityId,
        districtAr: 'القومية',
        pricingMode: 'FIXED',
        startingPriceEgp: item.priceEgp,
        currency: 'EGP',
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      repo.listings.set(listing.id, listing);

      const pkg: PackageRecord = {
        id: item.pkgId,
        businessId: item.bizId,
        listingId: item.listingId,
        category: item.cat,
        nameAr: `الباقة الماسية - ${item.nameAr}`,
        currentVersionNumber: 1,
        currentVersionId: item.pkgVerId,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      repo.packages.set(pkg.id, pkg);

      const pkgVer: PackageVersionRecord = {
        id: item.pkgVerId,
        packageId: item.pkgId,
        businessId: item.bizId,
        versionNumber: 1,
        pricingMode: 'FIXED',
        priceEgp: item.priceEgp,
        depositPercent: 25,
        includedCapacity: 300,
        durationMinutes: 240,
        deliverablesAr: ['تجهيز كامل', 'إشراف ميداني'],
        includedServiceIds: [],
        termsAr: 'إلغاء مجاني قبل الموعد بـ 30 يوماً، وخصم 25% بعد ذلك.',
        categorySpecific: {},
        createdByUserId: item.ownerId,
        createdAt: now,
      };
      repo.packageVersions.set(pkgVer.id, pkgVer);

      const resource: ResourceRecord = {
        id: item.resId,
        businessId: item.bizId,
        branchId: item.branchId,
        listingId: item.listingId,
        nameAr: `مورد ${item.nameAr}`,
        resourceType: item.cat === 'WEDDING_HALL' ? 'MAIN_HALL' : 'TEAM',
        minCapacity: 10,
        maxCapacity: 350,
        bookingDurationMinutes: 240,
        preparationTimeMinutes: 30,
        bufferTimeMinutes: 30,
        allowMultipleBookingsPerDay: false,
        maxBookingsPerDay: 1,
        workingHours: [
          { dayOfWeek: 0, startTime: '12:00', endTime: '23:59', isOpen: true },
          { dayOfWeek: 1, startTime: '12:00', endTime: '23:59', isOpen: true },
          { dayOfWeek: 2, startTime: '12:00', endTime: '23:59', isOpen: true },
          { dayOfWeek: 3, startTime: '12:00', endTime: '23:59', isOpen: true },
          { dayOfWeek: 4, startTime: '12:00', endTime: '23:59', isOpen: true },
          { dayOfWeek: 5, startTime: '12:00', endTime: '23:59', isOpen: true },
          { dayOfWeek: 6, startTime: '12:00', endTime: '23:59', isOpen: true },
        ],
        availabilityRules: {
          advanceNoticeHours: 24,
          maxAdvanceDays: 365,
          requiresDeposit: true,
        },
        blockedDates: [],
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      repo.resources.set(resource.id, resource);
    }

    // Add-on on hall package with Venue-Managed external partner accountability
    const venueAddOn: AddOnRecord = {
      id: 'addon_p3_kosha',
      businessId: 'biz_p3_hall',
      nameAr: 'كوشة ورد طبيعي فاخرة',
      descriptionAr: 'تصميم وتنفيذ خارجي تحت مسؤولية القاعة',
      pricingMode: 'FIXED',
      priceEgp: 3500,
      isQuantitative: false,
      isVenueManaged: true,
      sellerParty: 'VENUE',
      sellerNameAr: 'قاعة الأندلس الملكية',
      executorParty: 'EXTERNAL_PARTNER',
      executorNameAr: 'استوديو زهور الشرقية',
      liablePartyToCustomer: 'VENUE',
      liablePartyNameAr: 'قاعة الأندلس الملكية',
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    repo.addOns.set(venueAddOn.id, venueAddOn);
    const pkgAddOnMap: PackageAddOnRecord = {
      id: 'pao_p3_1',
      packageId: 'pkg_p3_hall',
      addOnId: venueAddOn.id,
      businessId: 'biz_p3_hall',
      isIncludedByDefault: false,
      createdAt: now,
    };
    repo.packageAddOns.set(pkgAddOnMap.id, pkgAddOnMap);

    const app = createServerApp({
      repo,
      tokenVerifier: mockVerifier,
      bootstrapAdminEmail: 'Aboyousof33@gmail.com',
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (typeof addr === 'object' && addr) {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('1. Enforces atomic RESOURCE_HOLD concurrency locking, idempotencyKey replay, and concurrent direct booking race protection', async () => {
    const slotDate = '2026-12-24';

    // Two concurrent hold requests for same resource/slot
    const [r1, r2] = await Promise.all([
      api('POST', '/api/v1/holds', 'tok-cust1', {
        resourceId: 'res_p3_hall_main',
        dateCairo: slotDate,
        startTimeCairo: '18:00',
        ttlMinutes: 15,
        guestCount: 200,
        idempotencyKey: 'idem_hold_race_cust1',
      }),
      api('POST', '/api/v1/holds', 'tok-cust2', {
        resourceId: 'res_p3_hall_main',
        dateCairo: slotDate,
        startTimeCairo: '18:00',
        ttlMinutes: 15,
        guestCount: 200,
        idempotencyKey: 'idem_hold_race_cust2',
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winner = r1.status === 201 ? r1 : r2;
    const winnerToken = r1.status === 201 ? 'tok-cust1' : 'tok-cust2';
    const winnerKey = r1.status === 201 ? 'idem_hold_race_cust1' : 'idem_hold_race_cust2';

    // Idempotent replay returns same hold ID (200) without self-conflict
    const replay = await api('POST', '/api/v1/holds', winnerToken, {
      resourceId: 'res_p3_hall_main',
      dateCairo: slotDate,
      startTimeCairo: '18:00',
      ttlMinutes: 15,
      guestCount: 200,
      idempotencyKey: winnerKey,
    });
    expect(replay.status).toBe(200);
    expect(replay.data.idempotentReplay).toBe(true);
    expect(replay.data.hold.id).toBe(winner.data.hold.id);

    // Release winner hold cleanly
    const rel = await api('POST', `/api/v1/holds/${winner.data.hold.id}/release`, winnerToken);
    expect(rel.status).toBe(200);
    expect(rel.data.hold.status).toBe('RELEASED');

    // Now test concurrent Direct Package Bookings race condition on the same slot
    const [ev1, ev2] = await Promise.all([
      api('POST', '/api/v1/events', 'tok-cust1', {
        titleAr: 'فرح سباق 1',
        eventType: 'WEDDING',
        eventDateCairo: '2026-12-25',
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
        estimatedGuests: 200,
      }),
      api('POST', '/api/v1/events', 'tok-cust2', {
        titleAr: 'فرح سباق 2',
        eventType: 'WEDDING',
        eventDateCairo: '2026-12-25',
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
        estimatedGuests: 200,
      }),
    ]);

    const [b1, b2] = await Promise.all([
      api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
        eventId: ev1.data.event.id,
        listingId: 'lst_p3_hall',
        packageId: 'pkg_p3_hall',
        resourceId: 'res_p3_hall_main',
        dateCairo: '2026-12-25',
        startTimeCairo: '18:00',
        guestCount: 200,
        idempotencyKey: 'idem_direct_race_1',
      }),
      api('POST', '/api/v1/bookings/direct', 'tok-cust2', {
        eventId: ev2.data.event.id,
        listingId: 'lst_p3_hall',
        packageId: 'pkg_p3_hall',
        resourceId: 'res_p3_hall_main',
        dateCairo: '2026-12-25',
        startTimeCairo: '18:00',
        guestCount: 200,
        idempotencyKey: 'idem_direct_race_2',
      }),
    ]);

    expect([b1.status, b2.status].sort((a, b) => a - b)).toEqual([201, 409]);
  });

  it('2. Never treats holds with expiresAt <= server time as active AND sweeps expired holds without Firestore TTL reliance', async () => {
    const pastIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const expiredHold: ResourceHoldRecord = {
      id: 'hold_expired_test_1',
      resourceId: 'res_p3_hall_main',
      businessId: 'biz_p3_hall',
      holderUserId: 'cust_p3_1',
      startAtCairo: '2026-12-26T18:00:00+02:00',
      endAtCairo: '2026-12-26T22:00:00+02:00',
      expiresAt: pastIso,
      holdType: 'SOFT_CHECKOUT',
      status: 'ACTIVE', // Intentionally still ACTIVE in DB before sweep!
      idempotencyKey: 'idem_expired_test_1',
      createdAt: pastIso,
      updatedAt: pastIso,
    };
    repo.resourceHolds.set(expiredHold.id, expiredHold);

    // (a) Availability check must immediately ignore expired hold even before sweep!
    const avail = await api(
      'GET',
      '/api/v1/resources/res_p3_hall_main/availability?dateCairo=2026-12-26&startTimeCairo=18:00'
    );
    expect(avail.status).toBe(200);
    expect(avail.data.available).toBe(true);

    // (b) Attempting direct booking using expired holdId fails with HOLD_EXPIRED
    const ev = await api('POST', '/api/v1/events', 'tok-cust1', {
      titleAr: 'فرح اختبار انتهاء القفل',
      eventType: 'WEDDING',
      eventDateCairo: '2026-12-26',
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 150,
    });
    const useExpired = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId: ev.data.event.id,
      listingId: 'lst_p3_hall',
      packageId: 'pkg_p3_hall',
      resourceId: 'res_p3_hall_main',
      holdId: expiredHold.id,
      dateCairo: '2026-12-26',
      startTimeCairo: '18:00',
      guestCount: 150,
      idempotencyKey: 'idem_use_expired_hold_1',
    });
    expect(useExpired.status).toBe(409);
    expect(useExpired.data.error).toBe('HOLD_EXPIRED');

    // (c) Background/Admin sweep transitions remaining ACTIVE expired holds to EXPIRED + notifies
    // Ensure fresh past hold for sweep assertion
    repo.resourceHolds.set('hold_expired_sweep_target', {
      ...expiredHold,
      id: 'hold_expired_sweep_target',
      status: 'ACTIVE',
      idempotencyKey: 'idem_sweep_target',
    });
    const sweep = await api('POST', '/api/v1/admin/holds/sweep-expired', 'tok-admin');
    expect(sweep.status).toBe(200);
    expect(sweep.data.sweptCount).toBeGreaterThanOrEqual(1);
    expect(sweep.data.expiredHolds.map((h: any) => h.id)).toContain('hold_expired_sweep_target');
    expect(repo.resourceHolds.get('hold_expired_sweep_target')?.status).toBe('EXPIRED');
  });

  it('3. Supports Direct Package Booking (no dummy quotation) AND Custom Quotation -> Accept -> Booking conversion', async () => {
    const quotationsCountBefore = repo.quotations.size;

    const ev = await api('POST', '/api/v1/events', 'tok-cust1', {
      titleAr: 'مشروع فرح الزقازيق الكامل',
      eventType: 'WEDDING',
      eventDateCairo: '2026-12-28',
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 220,
    });
    expect(ev.status).toBe(201);
    const eventId = ev.data.event.id;

    // Path A: Direct booking with package + venue-managed add-on
    const directRes = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId,
      listingId: 'lst_p3_hall',
      packageId: 'pkg_p3_hall',
      resourceId: 'res_p3_hall_main',
      dateCairo: '2026-12-28',
      startTimeCairo: '18:00',
      guestCount: 220,
      selectedAddOns: [{ addOnId: 'addon_p3_kosha', quantity: 1 }],
      idempotencyKey: 'idem_direct_path_a_1',
    });
    expect(directRes.status).toBe(201);
    expect(directRes.data.booking.bookingSource).toBe('DIRECT_PACKAGE');
    expect(directRes.data.booking.quotationId).toBeUndefined();
    expect(directRes.data.booking.totalEgp).toBe(43500);
    expect(directRes.data.booking.agreementSnapshot.addOns[0].liablePartyToCustomer).toBe('VENUE');
    // Must NOT have created any dummy quotation!
    expect(repo.quotations.size).toBe(quotationsCountBefore);

    // Path B: Custom Quotation Request -> Vendor Quote -> Customer Accept
    const reqQuote = await api('POST', '/api/v1/quotations', 'tok-cust1', {
      eventId,
      businessId: 'biz_p3_photo',
      listingId: 'lst_p3_photo',
      resourceId: 'res_p3_photo_crew',
      dateCairo: '2026-12-28',
      startTimeCairo: '16:00',
      guestCount: 220,
      requestedNotesAr: 'مطلوب مصور رئيسي ومساعد لمدة 8 ساعات في الزقازيق',
    });
    expect(reqQuote.status).toBe(201);
    expect(reqQuote.data.quotation.status).toBe('REQUESTED');
    const quotationId = reqQuote.data.quotation.id;

    const vendorQuote = await api('PATCH', `/api/v1/quotations/${quotationId}/quote`, 'tok-vendor-photo', {
      quotedTotalEgp: 11500,
      validUntilCairo: '2026-12-31T23:59:59+02:00',
      notesAr: 'تم تسعير التصوير الفوتوغرافي 8 ساعات شاملة الألبوم المطبوع.',
    });
    expect(vendorQuote.status).toBe(200);
    expect(vendorQuote.data.quotation.status).toBe('SENT');
    expect(vendorQuote.data.quotation.quotedTotalEgp).toBe(11500);

    const acceptRes = await api('POST', `/api/v1/quotations/${quotationId}/accept`, 'tok-cust1', {
      eventId,
      idempotencyKey: 'idem_accept_quote_path_b',
    });
    expect(acceptRes.status).toBe(201);
    expect(acceptRes.data.quotation.status).toBe('ACCEPTED');
    expect(acceptRes.data.booking.bookingSource).toBe('QUOTATION');
    expect(acceptRes.data.booking.quotationId).toBe(quotationId);
    expect(acceptRes.data.booking.totalEgp).toBe(11500);
    expect(acceptRes.data.quotation.convertedBookingId).toBe(acceptRes.data.booking.id);
  });

  it('4 & 5. Protects frozen agreementSnapshot (403), enforces state transitions + audit log, and runs mutual BOOKING_ADJUSTMENT with availability re-check', async () => {
    const ev = await api('POST', '/api/v1/events', 'tok-cust1', {
      titleAr: 'مناسبة تجميد الاتفاق والتعديل',
      eventType: 'ENGAGEMENT',
      eventDateCairo: '2026-12-29',
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 150,
    });
    const bRes = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId: ev.data.event.id,
      listingId: 'lst_p3_hall',
      packageId: 'pkg_p3_hall',
      resourceId: 'res_p3_hall_main',
      dateCairo: '2026-12-29',
      startTimeCairo: '18:00',
      guestCount: 150,
      idempotencyKey: 'idem_snapshot_booking_1',
    });
    expect(bRes.status).toBe(201);
    const bookingId = bRes.data.booking.id;

    // Attempt direct snapshot mutation -> 403 IMMUTABLE_AGREEMENT_SNAPSHOT
    const mutSnap = await api('PATCH', `/api/v1/bookings/${bookingId}/snapshot`, 'tok-vendor-hall', {
      totalEgp: 1000,
    });
    expect(mutSnap.status).toBe(403);
    expect(mutSnap.data.error).toBe('IMMUTABLE_AGREEMENT_SNAPSHOT');

    // Verify editing package price later (v2) leaves booking's agreementSnapshot intact!
    const pkgPatch = await api(
      'PATCH',
      '/api/v1/businesses/biz_p3_hall/packages/pkg_p3_hall',
      'tok-vendor-hall',
      {
        pricingMode: 'FIXED',
        priceEgp: 55000,
        depositPercent: 25,
        includedCapacity: 300,
        durationMinutes: 240,
        deliverablesAr: ['تجهيز كامل', 'إشراف ميداني'],
        termsAr: 'سياسة محدثة للنسخة الثانية فقط',
      }
    );
    expect(pkgPatch.status).toBe(200);
    expect(pkgPatch.data.version.versionNumber).toBe(2);
    const bookingAfterPkgEdit = repo.bookings.get(bookingId)!;
    expect(bookingAfterPkgEdit.agreementSnapshot?.packageSnapshot?.versionNumber).toBe(1);
    expect(bookingAfterPkgEdit.agreementSnapshot?.pricing.totalEgp).toBe(40000);

    // State machine: PENDING_VENDOR -> COMPLETED invalid jump must return 409
    const badJump = await api('PATCH', `/api/v1/bookings/${bookingId}/status`, 'tok-vendor-hall', {
      status: 'COMPLETED',
      reasonAr: 'محاولة قفز غير مسموح بها',
    });
    expect(badJump.status).toBe(409);
    expect(badJump.data.error).toBe('INVALID_STATE_TRANSITION');

    // Valid transition: PENDING_VENDOR -> CONFIRMED writes previousState/newState/reason in AUDIT_LOG
    const confirmJump = await api('PATCH', `/api/v1/bookings/${bookingId}/status`, 'tok-vendor-hall', {
      status: 'CONFIRMED',
      reasonAr: 'استلام العربون وتأكيد القاعة',
    });
    expect(confirmJump.status).toBe(200);
    const stateAudit = repo.auditLogs.find(
      (l) =>
        l.targetDocumentId === bookingId &&
        l.previousState === 'PENDING_VENDOR' &&
        l.newState === 'CONFIRMED'
    );
    expect(stateAudit).toBeDefined();
    expect(stateAudit?.reason).toContain('استلام العربون');

    // BOOKING_ADJUSTMENT mutual consent workflow
    const adjReq = await api('POST', `/api/v1/bookings/${bookingId}/adjustments`, 'tok-cust1', {
      adjustmentType: 'EXTRA_GUESTS',
      amountDeltaEgp: 2500,
      reasonAr: 'إضافة 40 ضيف مع مقاعد إضافية',
      proposedChanges: { guestCountDelta: 40 },
    });
    expect(adjReq.status).toBe(201);
    expect(adjReq.data.adjustment.status).toBe('PENDING_VENDOR');

    // Customer cannot self-approve their own PENDING_VENDOR adjustment -> 403
    const selfApprove = await api(
      'POST',
      `/api/v1/bookings/${bookingId}/adjustments/${adjReq.data.adjustment.id}/respond`,
      'tok-cust1',
      { decision: 'APPROVED' }
    );
    expect(selfApprove.status).toBe(403);

    // Vendor approves adjustment -> updates current totalEgp while keeping agreementSnapshot frozen!
    const vendorApprove = await api(
      'POST',
      `/api/v1/bookings/${bookingId}/adjustments/${adjReq.data.adjustment.id}/respond`,
      'tok-vendor-hall',
      { decision: 'APPROVED' }
    );
    expect(vendorApprove.status).toBe(200);
    expect(vendorApprove.data.adjustment.status).toBe('APPROVED');
    expect(vendorApprove.data.booking.totalEgp).toBe(42500);
    expect(vendorApprove.data.booking.subtotalEgp).toBe(40000);
    expect(vendorApprove.data.booking.agreementSnapshot.pricing.totalEgp).toBe(40000);

    // SCHEDULE_CHANGE adjustment pointing to an already booked date (2026-12-28) must fail with 409!
    const conflictAdj = await api('POST', `/api/v1/bookings/${bookingId}/adjustments`, 'tok-cust1', {
      adjustmentType: 'SCHEDULE_CHANGE',
      amountDeltaEgp: 0,
      reasonAr: 'نقل الموعد لتاريخ محجوز مسبقاً',
      proposedChanges: { newEventDateCairo: '2026-12-28', newStartTimeCairo: '18:00' },
    });
    expect(conflictAdj.status).toBe(201);
    const approveConflict = await api(
      'POST',
      `/api/v1/bookings/${bookingId}/adjustments/${conflictAdj.data.adjustment.id}/respond`,
      'tok-vendor-hall',
      { decision: 'APPROVED' }
    );
    expect(approveConflict.status).toBe(409);
  });

  it('6. Aggregates multi-booking EVENT (Hall + Photographer + Media Coverage) into My Wedding Dashboard while preserving independent policies', async () => {
    const ev = await api('POST', '/api/v1/events', 'tok-cust2', {
      titleAr: 'حفل زفاف مجمع - 3 خدمات',
      eventType: 'WEDDING',
      eventDateCairo: '2027-01-10',
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 240,
    });
    const eventId = ev.data.event.id;

    // Link Hall + Photographer + Media Coverage under the single EVENT
    const bHall = await api('POST', '/api/v1/bookings/direct', 'tok-cust2', {
      eventId,
      listingId: 'lst_p3_hall',
      packageId: 'pkg_p3_hall',
      resourceId: 'res_p3_hall_main',
      dateCairo: '2027-01-10',
      startTimeCairo: '18:00',
      guestCount: 240,
      idempotencyKey: 'idem_multi_hall',
    });
    const bPhoto = await api('POST', '/api/v1/bookings/direct', 'tok-cust2', {
      eventId,
      listingId: 'lst_p3_photo',
      packageId: 'pkg_p3_photo',
      resourceId: 'res_p3_photo_crew',
      dateCairo: '2027-01-10',
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_multi_photo',
    });
    const bMedia = await api('POST', '/api/v1/bookings/direct', 'tok-cust2', {
      eventId,
      listingId: 'lst_p3_media',
      packageId: 'pkg_p3_media',
      resourceId: 'res_p3_media_crew',
      dateCairo: '2027-01-10',
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_multi_media',
    });

    expect(bHall.status).toBe(201);
    expect(bPhoto.status).toBe(201);
    expect(bMedia.status).toBe(201);

    // Confirm photographer booking independently while others stay PENDING_VENDOR
    await api('PATCH', `/api/v1/bookings/${bPhoto.data.booking.id}/status`, 'tok-vendor-photo', {
      status: 'CONFIRMED',
      reasonAr: 'تأكيد مستقل للمصور',
    });

    const dash = await api('GET', `/api/v1/events/${eventId}/dashboard`, 'tok-cust2');
    expect(dash.status).toBe(200);
    expect(dash.data.summary.bookingsCount).toBe(3);
    expect(dash.data.summary.confirmedCount).toBe(1);
    expect(dash.data.summary.pendingCount).toBe(2);
    // Hall v2 is 55,000 + Photo 9,000 + Media 7,000 = 71,000
    expect(dash.data.summary.totalBudgetEgp).toBe(71000);
    expect(dash.data.bookings).toHaveLength(3);
  });

  it('7. Vendor Suspension blocks new bookings/quotations, hides from search, PRESERVES CONFIRMED bookings, moves PENDING_VENDOR -> ADMIN_REVIEW_REQUIRED, cancels AWAITING_DEPOSIT + releases holds', async () => {
    // Create 3 bookings on biz_p3_photo: 1 CONFIRMED, 1 PENDING_VENDOR, 1 AWAITING_DEPOSIT
    const ev = await api('POST', '/api/v1/events', 'tok-cust1', {
      titleAr: 'اختبار تعليق المصور',
      eventType: 'WEDDING',
      eventDateCairo: '2027-01-15',
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 120,
    });
    const eventId = ev.data.event.id;

    const bConfirmed = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId,
      listingId: 'lst_p3_photo',
      packageId: 'pkg_p3_photo',
      resourceId: 'res_p3_photo_crew',
      dateCairo: '2027-01-15',
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_susp_confirmed',
    });
    await api('PATCH', `/api/v1/bookings/${bConfirmed.data.booking.id}/status`, 'tok-vendor-photo', {
      status: 'CONFIRMED',
      reasonAr: 'تأكيد قبل التعليق',
    });

    const bPending = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId,
      listingId: 'lst_p3_photo',
      packageId: 'pkg_p3_photo',
      resourceId: 'res_p3_photo_crew',
      dateCairo: '2027-01-16',
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_susp_pending',
    });

    const bAwaiting = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId,
      listingId: 'lst_p3_photo',
      packageId: 'pkg_p3_photo',
      resourceId: 'res_p3_photo_crew',
      dateCairo: '2027-01-17',
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_susp_awaiting',
    });
    await api('PATCH', `/api/v1/bookings/${bAwaiting.data.booking.id}/status`, 'tok-vendor-photo', {
      status: 'AWAITING_DEPOSIT',
      reasonAr: 'طلب عربون',
    });

    // Also hold an active slot on 2027-01-18
    const extraHold = await api('POST', '/api/v1/holds', 'tok-cust2', {
      resourceId: 'res_p3_photo_crew',
      dateCairo: '2027-01-18',
      startTimeCairo: '18:00',
      ttlMinutes: 15,
      idempotencyKey: 'idem_susp_extra_hold',
    });
    expect(extraHold.status).toBe(201);

    // Admin suspends biz_p3_photo
    const suspRes = await api('POST', '/api/v1/admin/businesses/biz_p3_photo/suspend', 'tok-admin', {
      action: 'SUSPEND',
      reasonAr: 'تأخر متكرر في تسليم ألبومات الزفاف',
    });
    expect(suspRes.status).toBe(200);
    expect(suspRes.data.business.status).toBe('SUSPENDED');

    // Assert CONFIRMED booking is NEVER cancelled!
    expect(repo.bookings.get(bConfirmed.data.booking.id)?.status).toBe('CONFIRMED');
    // Assert PENDING_VENDOR moved to ADMIN_REVIEW_REQUIRED
    expect(repo.bookings.get(bPending.data.booking.id)?.status).toBe('ADMIN_REVIEW_REQUIRED');
    // Assert AWAITING_DEPOSIT cancelled & holds released
    expect(repo.bookings.get(bAwaiting.data.booking.id)?.status).toBe('CANCELLED_VENDOR');
    expect(repo.resourceHolds.get(extraHold.data.hold.id)?.status).toBe('RELEASED');

    // Suspended business hidden from public search
    const searchRes = await api('GET', '/api/v1/search?governorateId=gov_sharqia');
    expect(
      searchRes.data.items.some((x: any) => x.listing.businessId === 'biz_p3_photo')
    ).toBe(false);

    // Suspended business blocks new direct booking & new quotation
    const blockedBooking = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId,
      listingId: 'lst_p3_photo',
      packageId: 'pkg_p3_photo',
      resourceId: 'res_p3_photo_crew',
      dateCairo: '2027-01-22',
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_blocked_suspended',
    });
    expect(blockedBooking.status).toBe(403);
    expect(blockedBooking.data.error).toBe('BUSINESS_SUSPENDED');

    const blockedQuote = await api('POST', '/api/v1/quotations', 'tok-cust1', {
      eventId,
      businessId: 'biz_p3_photo',
      listingId: 'lst_p3_photo',
      dateCairo: '2027-01-22',
      requestedNotesAr: 'طلب أثناء التعليق',
    });
    expect(blockedQuote.status).toBe(403);
    expect(blockedQuote.data.error).toBe('BUSINESS_SUSPENDED');

    // Verify In-App + Email-ready notifications dispatched
    const custNotifs = await api('GET', '/api/v1/notifications', 'tok-cust1');
    expect(custNotifs.status).toBe(200);
    expect(
      custNotifs.data.notifications.some(
        (n: any) =>
          n.eventType === 'VENDOR_SUSPENDED_CONFIRMED_PRESERVED' &&
          n.emailReadyPayload?.subjectAr
      )
    ).toBe(true);
  });

  it('8. Pre-seeds 10 Product Decisions Register entries and gates commercial features unless status === APPROVED', async () => {
    const listRes = await api('GET', '/api/v1/admin/decisions', 'tok-admin');
    expect(listRes.status).toBe(200);
    expect(listRes.data.decisions.length).toBeGreaterThanOrEqual(10);

    // dec_08_tenth_ramadan_expansion starts PENDING -> booking in city_10th_ramadan is blocked
    const evRamadan = await api('POST', '/api/v1/events', 'tok-cust1', {
      titleAr: 'فرح العاشر من رمضان',
      eventType: 'WEDDING',
      eventDateCairo: '2027-02-05',
      governorateId: 'gov_sharqia',
      cityId: 'city_10th_ramadan',
      estimatedGuests: 200,
    });
    const blockedCity = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId: evRamadan.data.event.id,
      listingId: 'lst_p3_ramadan',
      packageId: 'pkg_p3_ramadan',
      resourceId: 'res_p3_ramadan_main',
      dateCairo: '2027-02-05',
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_ramadan_blocked',
    });
    expect(blockedCity.status).toBe(403);
    expect(blockedCity.data.error).toBe('PRODUCT_DECISION_NOT_APPROVED');
    expect(blockedCity.data.decisionId).toBe('dec_08_tenth_ramadan_expansion');

    // Approve dec_08 -> booking succeeds
    const approveDec = await api(
      'PATCH',
      '/api/v1/admin/decisions/dec_08_tenth_ramadan_expansion/status',
      'tok-admin',
      { status: 'APPROVED', reviewNotesAr: 'فتح التوسع الرسمي للعاشر من رمضان' }
    );
    expect(approveDec.status).toBe(200);

    const allowedCity = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId: evRamadan.data.event.id,
      listingId: 'lst_p3_ramadan',
      packageId: 'pkg_p3_ramadan',
      resourceId: 'res_p3_ramadan_main',
      dateCairo: '2027-02-05',
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_ramadan_allowed',
    });
    expect(allowedCity.status).toBe(201);

    // Move dec_03_custom_quotation_flow to UNDER_REVIEW -> quotation requests blocked
    await api('PATCH', '/api/v1/admin/decisions/dec_03_custom_quotation_flow/status', 'tok-admin', {
      status: 'UNDER_REVIEW',
    });
    const gatedQuote = await api('POST', '/api/v1/quotations', 'tok-cust1', {
      eventId: evRamadan.data.event.id,
      businessId: 'biz_p3_media',
      listingId: 'lst_p3_media',
      dateCairo: '2027-02-05',
      requestedNotesAr: 'اختبار بوابة القرار التجاري',
    });
    expect(gatedQuote.status).toBe(403);
    expect(gatedQuote.data.error).toBe('PRODUCT_DECISION_NOT_APPROVED');
  });

  it('9. Enforces Contact Visibility Governance (masked pre-CONFIRMED, revealed post-CONFIRMED) AND Post-Completion Review Gate (COMPLETED only)', async () => {
    const ev = await api('POST', '/api/v1/events', 'tok-cust1', {
      titleAr: 'اختبار التواصل والتقييم',
      eventType: 'WEDDING',
      eventDateCairo: '2027-02-14',
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 120,
    });

    const bRes = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId: ev.data.event.id,
      listingId: 'lst_p3_media',
      packageId: 'pkg_p3_media',
      resourceId: 'res_p3_media_crew',
      dateCairo: '2027-02-14',
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_contact_review_1',
    });
    expect(bRes.status).toBe(201);
    const bookingId = bRes.data.booking.id;

    // Pre-CONFIRMED: contact is masked
    const maskedContact = await api('GET', `/api/v1/bookings/${bookingId}/contact`, 'tok-cust1');
    expect(maskedContact.status).toBe(200);
    expect(maskedContact.data.revealed).toBe(false);
    expect(maskedContact.data.vendorPhoneMasked).toContain('••••');

    // Confirm booking -> contact revealed
    await api('PATCH', `/api/v1/bookings/${bookingId}/status`, 'tok-vendor-media', {
      status: 'CONFIRMED',
      reasonAr: 'تأكيد التغطية الإعلامية',
    });
    const revealedContact = await api('GET', `/api/v1/bookings/${bookingId}/contact`, 'tok-cust1');
    expect(revealedContact.status).toBe(200);
    expect(revealedContact.data.revealed).toBe(true);
    expect(revealedContact.data.vendorPhonePublic).toBe('01099990000');

    // Review while CONFIRMED (not COMPLETED) -> 409 REVIEW_REQUIRES_COMPLETED_BOOKING
    const earlyReview = await api('POST', `/api/v1/bookings/${bookingId}/reviews`, 'tok-cust1', {
      rating: 5,
      commentAr: 'محاولة تقييم قبل إتمام الخدمة فعلياً',
    });
    expect(earlyReview.status).toBe(409);
    expect(earlyReview.data.error).toBe('REVIEW_REQUIRES_COMPLETED_BOOKING');

    // Transition CONFIRMED -> COMPLETED -> Review succeeds (201)
    await api('PATCH', `/api/v1/bookings/${bookingId}/status`, 'tok-vendor-media', {
      status: 'COMPLETED',
      reasonAr: 'تم تسليم التغطية بنجاح',
    });

    // Different customer cannot review someone else's booking -> 403
    const otherCustReview = await api('POST', `/api/v1/bookings/${bookingId}/reviews`, 'tok-cust2', {
      rating: 1,
      commentAr: 'تقييم من عميل لا يملك هذا الحجز',
    });
    expect(otherCustReview.status).toBe(403);

    const okReview = await api('POST', `/api/v1/bookings/${bookingId}/reviews`, 'tok-cust1', {
      rating: 5,
      commentAr: 'تغطية إعلامية رائعة والتزام كامل بالموعد في الزقازيق',
    });
    expect(okReview.status).toBe(201);
    expect(okReview.data.review.rating).toBe(5);

    const listingReviews = await api('GET', '/api/v1/listings/lst_p3_media/reviews');
    expect(listingReviews.status).toBe(200);
    expect(listingReviews.data.reviews).toHaveLength(1);
  });
});
