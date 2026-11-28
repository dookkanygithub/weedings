import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PLATFORM_DEFAULTS } from '../src/domain/constants.ts';
import type {
  BookingRecord,
  BusinessMemberRecord,
  BusinessRecord,
  UserRecord,
} from '../src/domain/entities.ts';
import { BusinessMemberRole, UserRole } from '../src/domain/rbac.ts';
import { createServerApp } from '../src/server/app.ts';
import type { TokenVerifier, VerifiedCallerToken } from '../src/server/firebaseAdmin.ts';
import { InMemoryDataRepository } from '../src/server/repositories/dataRepository.ts';

describe('Phase 2 Catalog, Versioned Packages, Add-on Accountability, Independent Resources, Media & Search', () => {
  let server: http.Server;
  let baseUrl: string;
  let repo: InMemoryDataRepository;

  const TOKENS: Record<string, VerifiedCallerToken> = {
    'tok-owner-venue': {
      uid: 'owner_venue',
      email: 'venue@example.com',
      emailVerified: true,
      rawToken: 'tok-owner-venue',
    },
    'tok-staff-readonly': {
      uid: 'staff_readonly',
      email: 'staff_ro@example.com',
      emailVerified: true,
      rawToken: 'tok-staff-readonly',
    },
    'tok-rival-owner': {
      uid: 'owner_rival',
      email: 'rival@example.com',
      emailVerified: true,
      rawToken: 'tok-rival-owner',
    },
    'tok-customer': {
      uid: 'cust_phase2',
      email: 'cust2@example.com',
      emailVerified: true,
      rawToken: 'tok-customer',
    },
    'tok-super': {
      uid: 'super_admin_2',
      email: 'Aboyousof33@gmail.com',
      emailVerified: true,
      rawToken: 'tok-super',
    },
  };

  const mockVerifier: TokenVerifier = async (token) => {
    const found = TOKENS[token];
    if (!found) throw new Error('INVALID_TOKEN');
    return found;
  };

  // Valid 1x1 PNG bytes (with real PNG header + IHDR + IDAT + IEND)
  const VALID_PNG_BASE64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  let venueBusinessId = '';
  let branchId = '';
  let hallListingId = '';
  let photoListingId = '';
  let mediaListingId = '';
  let packageId = '';
  let packageV1Id = '';
  let addOnId = '';
  let hallAResourceId = '';
  let hallBResourceId = '';
  let teamMultiResourceId = '';
  let uploadedMediaId = '';
  let uploadedMediaUrl = '';

  beforeAll(async () => {
    repo = new InMemoryDataRepository();
    const now = new Date().toISOString();

    const users: [string, UserRole][] = [
      ['owner_venue', UserRole.VENDOR_OWNER],
      ['staff_readonly', UserRole.VENDOR_STAFF],
      ['owner_rival', UserRole.VENDOR_OWNER],
      ['cust_phase2', UserRole.CUSTOMER],
      ['super_admin_2', UserRole.SUPER_ADMIN],
    ];

    for (const [id, role] of users) {
      const user: UserRecord = {
        id,
        displayName: `User ${id}`,
        primaryRole: role,
        status: 'ACTIVE',
        governorateId: PLATFORM_DEFAULTS.defaultGovernorateId,
        cityId: PLATFORM_DEFAULTS.defaultCityId,
        preferredLanguage: 'ar',
        authProviders: ['password'],
        createdAt: now,
        updatedAt: now,
      };
      repo.users.set(id, user);
    }

    // Seed rival business
    const rivalBiz: BusinessRecord = {
      id: 'biz_rival_phase2',
      ownerUserId: 'owner_rival',
      legalName: 'شركة المنافس',
      tradeNameAr: 'قاعة المنافس بالزقازيق',
      category: 'WEDDING_HALL',
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      verificationStatus: 'VERIFIED',
      status: 'ACTIVE',
      commissionRateBps: 1000,
      createdAt: now,
      updatedAt: now,
    };
    repo.businesses.set(rivalBiz.id, rivalBiz);

    const rivalMember: BusinessMemberRecord = {
      id: `${rivalBiz.id}_owner_rival`,
      businessId: rivalBiz.id,
      userId: 'owner_rival',
      memberRole: BusinessMemberRole.VENDOR_OWNER,
      permissions: [],
      allowedBranchIds: [],
      status: 'ACTIVE',
      invitedByUserId: 'owner_rival',
      createdAt: now,
      updatedAt: now,
    };
    repo.businessMembers.set(rivalMember.id, rivalMember);

    const app = createServerApp({
      repo,
      tokenVerifier: mockVerifier,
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
    if (venueBusinessId) {
      await fs.rm(path.resolve(process.cwd(), 'uploads', venueBusinessId), {
        recursive: true,
        force: true,
      });
    }
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('1. Manages Business, Branch, Listings & Services with explicit PHOTOGRAPHER vs MEDIA_COVERAGE distinction', async () => {
    // Create venue business
    const bizRes = await fetch(`${baseUrl}/api/v1/businesses`, {
      method: 'PATCH', // check non-existent fails first? Wait: POST /businesses creates it
    });
    expect(bizRes.status).toBe(404);

    const createBiz = await fetch(`${baseUrl}/api/v1/businesses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        legalName: 'شركة اللوتس للاحتفالات',
        tradeNameAr: 'مجمع قاعات اللوتس - الزقازيق',
        category: 'WEDDING_HALL',
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
      }),
    });
    expect(createBiz.status).toBe(201);
    venueBusinessId = (await createBiz.json()).business.id;

    // Attach read-only staff to venueBusinessId
    await repo.upsertBusinessMember({
      id: `${venueBusinessId}_staff_readonly`,
      businessId: venueBusinessId,
      userId: 'staff_readonly',
      memberRole: BusinessMemberRole.VENDOR_STAFF,
      permissions: [],
      allowedBranchIds: [],
      status: 'ACTIVE',
      invitedByUserId: 'owner_venue',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Update business description
    const patchBiz = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        descriptionAr: 'مجمع احتفالات متكامل بحي القومية بالزقازيق',
      }),
    });
    expect(patchBiz.status).toBe(200);

    // Create branch in Zagazig
    const createBr = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/branches`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        nameAr: 'فرع القومية الرئيسي',
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
        districtAr: 'القومية',
        addressAr: 'شارع طلبة عويضة - الزقازيق',
        phonePublic: '01012345678',
        isPrimary: true,
      }),
    });
    expect(createBr.status).toBe(201);
    branchId = (await createBr.json()).branch.id;

    // Create WEDDING_HALL listing
    const lstHall = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/listings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        branchId,
        titleAr: 'قاعات اللوتس الملكية للأفراح',
        summaryAr: 'قاعة رئيسية وقاعة فرعية مستقلة بالزقازيق',
        category: 'WEDDING_HALL',
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
        districtAr: 'القومية',
        pricingMode: 'STARTING_FROM',
        startingPriceEgp: 30000,
      }),
    });
    expect(lstHall.status).toBe(201);
    hallListingId = (await lstHall.json()).listing.id;

    // Create PHOTOGRAPHER listing
    const lstPhoto = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/listings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        branchId,
        titleAr: 'مصور فوتوغرافي خاص للعروسين',
        category: 'PHOTOGRAPHER',
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
        districtAr: 'فلل الجامعة',
        pricingMode: 'FIXED',
        startingPriceEgp: 6000,
      }),
    });
    expect(lstPhoto.status).toBe(201);
    photoListingId = (await lstPhoto.json()).listing.id;

    // Create MEDIA_COVERAGE listing
    const lstMedia = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/listings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        branchId,
        titleAr: 'فريق تغطية إعلامية وبث مباشر',
        category: 'MEDIA_COVERAGE',
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
        districtAr: 'القومية',
        pricingMode: 'RANGE',
        startingPriceEgp: 12000,
        maxPriceEgp: 20000,
      }),
    });
    expect(lstMedia.status).toBe(201);
    mediaListingId = (await lstMedia.json()).listing.id;

    // Create atomic service under MEDIA_COVERAGE listing
    const srvRes = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/services`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        listingId: mediaListingId,
        category: 'MEDIA_COVERAGE',
        nameAr: 'تصوير متعدد الكاميرات مع ريلز نفس اليوم',
        descriptionAr: 'فريق من 3 مصورين ومونتاج فوري',
        pricingMode: 'FIXED',
        basePriceEgp: 12000,
        unitType: 'PER_EVENT',
        durationMinutes: 300,
      }),
    });
    expect(srvRes.status).toBe(201);
  });

  it('2. Creates Package v1 and editing creates immutable Package v2 without modifying v1', async () => {
    const createPkg = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/packages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        listingId: hallListingId,
        category: 'WEDDING_HALL',
        nameAr: 'الباقة الذهبية الشاملة',
        pricingMode: 'FIXED',
        priceEgp: 35000,
        depositPercent: 25,
        includedCapacity: 250,
        durationMinutes: 240,
        deliverablesAr: ['الكوشة الملكية', 'الإضاءة والليزر', 'مشروبات الترحيب'],
        includedServiceIds: [],
        termsAr: 'سداد 25% عربون عند الحجز بتوقيت القاهرة.',
        categorySpecific: {
          bridalSuiteIncluded: true,
          dinnerIncluded: true,
          valetParking: true,
        },
      }),
    });
    expect(createPkg.status).toBe(201);
    const createdJson = await createPkg.json();
    packageId = createdJson.package.id;
    packageV1Id = createdJson.version.id;
    expect(createdJson.package.currentVersionNumber).toBe(1);
    expect(createdJson.version.priceEgp).toBe(35000);

    // Edit package price -> MUST issue v2 while preserving v1 intact
    const editPkg = await fetch(
      `${baseUrl}/api/v1/businesses/${venueBusinessId}/packages/${packageId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-owner-venue',
        },
        body: JSON.stringify({
          nameAr: 'الباقة الذهبية الشاملة',
          pricingMode: 'RANGE',
          priceEgp: 40000,
          priceMaxEgp: 48000,
          depositPercent: 30,
          includedCapacity: 300,
          durationMinutes: 300,
          deliverablesAr: ['الكوشة الملكية', 'الإضاءة والليزر', 'بوفيه عشاء فاخر'],
          includedServiceIds: [],
          termsAr: 'الإصدار المحدث لموسم الشتاء.',
          categorySpecific: {
            bridalSuiteIncluded: true,
            dinnerIncluded: true,
            valetParking: true,
          },
        }),
      }
    );
    expect(editPkg.status).toBe(200);
    const editedJson = await editPkg.json();
    expect(editedJson.package.currentVersionNumber).toBe(2);
    expect(editedJson.version.id).not.toBe(packageV1Id);

    // Verify historical versions list contains BOTH v2 and unchanged v1 (35000 EGP)
    const versionsRes = await fetch(
      `${baseUrl}/api/v1/businesses/${venueBusinessId}/packages/${packageId}/versions`,
      { headers: { Authorization: 'Bearer tok-owner-venue' } }
    );
    expect(versionsRes.status).toBe(200);
    const { versions } = (await versionsRes.json()) as {
      versions: { id: string; versionNumber: number; priceEgp: number }[];
    };
    expect(versions).toHaveLength(2);
    const v1 = versions.find((v) => v.id === packageV1Id);
    const v2 = versions.find((v) => v.versionNumber === 2);
    expect(v1?.priceEgp).toBe(35000);
    expect(v2?.priceEgp).toBe(40000);
  });

  it('3. Enforces Add-on accountability (seller, external executor, customer liability) and attaches to Package', async () => {
    // Reject Venue-Managed Add-on if liablePartyToCustomer != 'VENUE'
    const invalidVenueManaged = await fetch(
      `${baseUrl}/api/v1/businesses/${venueBusinessId}/add-ons`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-owner-venue',
        },
        body: JSON.stringify({
          nameAr: 'فرقة زفة خارجية',
          pricingMode: 'FIXED',
          priceEgp: 4000,
          isVenueManaged: true,
          sellerParty: 'VENUE',
          sellerNameAr: 'قاعة اللوتس',
          executorParty: 'EXTERNAL_PARTNER',
          executorNameAr: 'فرقة الشرقية للفنون',
          liablePartyToCustomer: 'VENDOR',
          liablePartyNameAr: 'فرقة الشرقية',
        }),
      }
    );
    expect(invalidVenueManaged.status).toBe(400);

    // Valid Venue-Managed Add-on executed by external partner while VENUE remains liable to customer
    const validAddOn = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/add-ons`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        nameAr: 'فرقة زفة ومزمار بلدي',
        pricingMode: 'FIXED',
        priceEgp: 4000,
        isQuantitative: false,
        isVenueManaged: true,
        sellerParty: 'VENUE',
        sellerNameAr: 'إدارة قاعات اللوتس',
        executorParty: 'EXTERNAL_PARTNER',
        executorNameAr: 'فرقة نجوم الزقازيق للاستعراض',
        liablePartyToCustomer: 'VENUE',
        liablePartyNameAr: 'إدارة قاعات اللوتس',
      }),
    });
    expect(validAddOn.status).toBe(201);
    const createdAddOn = (await validAddOn.json()).addOn;
    addOnId = createdAddOn.id;
    expect(createdAddOn.executorParty).toBe('EXTERNAL_PARTNER');
    expect(createdAddOn.liablePartyToCustomer).toBe('VENUE');

    // Attach Add-on to Package
    const attachRes = await fetch(
      `${baseUrl}/api/v1/businesses/${venueBusinessId}/packages/${packageId}/add-ons`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-owner-venue',
        },
        body: JSON.stringify({
          addOnId,
          overridePriceEgp: 3800,
          isIncludedByDefault: false,
        }),
      }
    );
    expect(attachRes.status).toBe(201);
  });

  it('4. Proves independent Resource availability: booking Hall A does NOT block Hall B in same venue, plus prep/buffer/blockedDates', async () => {
    // Hall A (single booking per day)
    const createHallA = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/resources`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        branchId,
        listingId: hallListingId,
        nameAr: 'قاعة اللوتس أ (الرئيسية)',
        resourceType: 'MAIN_HALL',
        minCapacity: 100,
        maxCapacity: 350,
        bookingDurationMinutes: 240,
        preparationTimeMinutes: 60,
        bufferTimeMinutes: 30,
        allowMultipleBookingsPerDay: false,
        maxBookingsPerDay: 1,
        blockedDates: ['2026-12-25'],
      }),
    });
    expect(createHallA.status).toBe(201);
    hallAResourceId = (await createHallA.json()).resource.id;

    // Hall B in the SAME business, branch, and listing
    const createHallB = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/resources`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        branchId,
        listingId: hallListingId,
        nameAr: 'قاعة اللوتس ب (الفرعية)',
        resourceType: 'SUB_HALL',
        minCapacity: 50,
        maxCapacity: 180,
        bookingDurationMinutes: 240,
        preparationTimeMinutes: 60,
        bufferTimeMinutes: 30,
        allowMultipleBookingsPerDay: false,
        maxBookingsPerDay: 1,
        blockedDates: [],
      }),
    });
    expect(createHallB.status).toBe(201);
    hallBResourceId = (await createHallB.json()).resource.id;

    // Multi-booking team resource (2 bookings/day with 30m prep & 30m buffer)
    const createTeam = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/resources`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        branchId,
        listingId: mediaListingId,
        nameAr: 'فريق التغطية الإعلامية 1',
        resourceType: 'TEAM',
        minCapacity: 1,
        maxCapacity: 1000,
        bookingDurationMinutes: 120,
        preparationTimeMinutes: 30,
        bufferTimeMinutes: 30,
        allowMultipleBookingsPerDay: true,
        maxBookingsPerDay: 2,
        workingHours: [
          { dayOfWeek: 0, isOpen: true, startTime: '10:00', endTime: '23:30' },
        ],
        blockedDates: [],
      }),
    });
    expect(createTeam.status).toBe(201);
    teamMultiResourceId = (await createTeam.json()).resource.id;

    // Seed confirmed booking on Hall A for 2026-12-20
    const bookingHallA: BookingRecord = {
      id: 'bkg_hall_a_dec20',
      eventId: 'evt_p2_1',
      customerId: 'cust_phase2',
      businessId: venueBusinessId,
      branchId,
      listingId: hallListingId,
      resourceId: hallAResourceId,
      eventDateCairo: '2026-12-20T18:00:00+02:00',
      startAtCairo: '2026-12-20T18:00:00+02:00',
      endAtCairo: '2026-12-20T22:00:00+02:00',
      subtotalEgp: 40000,
      discountEgp: 0,
      totalEgp: 40000,
      depositRequiredEgp: 10000,
      paidAmountEgp: 0,
      currency: 'EGP',
      status: 'CONFIRMED',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await repo.createBooking(bookingHallA);

    // Check Hall A on 2026-12-20 -> MUST be unavailable
    const availA = await fetch(
      `${baseUrl}/api/v1/resources/${hallAResourceId}/availability?dateCairo=2026-12-20&guestCount=150`
    );
    expect(availA.status).toBe(200);
    const jsonA = await availA.json();
    expect(jsonA.available).toBe(false);
    expect(jsonA.reasonCode).toBe('MULTIPLE_BOOKINGS_NOT_ALLOWED');

    // Check Hall B on 2026-12-20 -> MUST remain AVAILABLE!
    const availB = await fetch(
      `${baseUrl}/api/v1/resources/${hallBResourceId}/availability?dateCairo=2026-12-20&guestCount=150`
    );
    expect(availB.status).toBe(200);
    const jsonB = await availB.json();
    expect(jsonB.available).toBe(true);

    // Check Hall A blocked date 2026-12-25 -> DATE_BLOCKED
    const blockedCheck = await fetch(
      `${baseUrl}/api/v1/resources/${hallAResourceId}/availability?dateCairo=2026-12-25`
    );
    expect((await blockedCheck.json()).reasonCode).toBe('DATE_BLOCKED');

    // Check Hall B capacity exceeded (250 > maxCapacity 180) -> CAPACITY_EXCEEDED
    const capCheck = await fetch(
      `${baseUrl}/api/v1/resources/${hallBResourceId}/availability?dateCairo=2026-12-21&guestCount=250`
    );
    expect((await capCheck.json()).reasonCode).toBe('CAPACITY_EXCEEDED');

    // Seed morning booking 14:00-16:00 on multi-booking team (Sunday 2026-12-20)
    await repo.createBooking({
      id: 'bkg_team_morning',
      eventId: 'evt_p2_2',
      customerId: 'cust_phase2',
      businessId: venueBusinessId,
      branchId,
      listingId: mediaListingId,
      resourceId: teamMultiResourceId,
      eventDateCairo: '2026-12-20T14:00:00+02:00',
      startAtCairo: '2026-12-20T14:00:00+02:00',
      endAtCairo: '2026-12-20T16:00:00+02:00',
      subtotalEgp: 12000,
      discountEgp: 0,
      totalEgp: 12000,
      depositRequiredEgp: 3000,
      paidAmountEgp: 0,
      currency: 'EGP',
      status: 'CONFIRMED',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // 16:15 overlaps because existing end (16:00) + buffer (30m) = 16:30 AND new start (16:15) - prep (30m) = 15:45
    const conflictTeam = await fetch(
      `${baseUrl}/api/v1/resources/${teamMultiResourceId}/availability?dateCairo=2026-12-20&startTime=16:15&endTime=18:15`
    );
    expect((await conflictTeam.json()).reasonCode).toBe('TIME_SLOT_CONFLICT');

    // 17:30 has 17:30 - 30m prep = 17:00 > 16:30 -> AVAILABLE!
    const freeTeam = await fetch(
      `${baseUrl}/api/v1/resources/${teamMultiResourceId}/availability?dateCairo=2026-12-20&startTime=17:30&endTime=19:30`
    );
    expect((await freeTeam.json()).available).toBe(true);
  });

  it('5. Validates Media Upload (PNG magic bytes, rejects spoofed MIME/traversal, serves & deletes cleanly)', async () => {
    // Reject spoofed magic bytes (text claimed as image/png)
    const spoofedRes = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/media`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        targetType: 'LISTING',
        targetId: hallListingId,
        fileName: 'fake.png',
        mimeType: 'image/png',
        base64Content: Buffer.from('not-a-real-png-payload').toString('base64'),
      }),
    });
    expect(spoofedRes.status).toBe(400);
    expect((await spoofedRes.json()).error).toBe('MAGIC_BYTES_MISMATCH');

    // Reject path traversal filename
    const traversalRes = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/media`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        targetType: 'LISTING',
        targetId: hallListingId,
        fileName: '../../etc/passwd.png',
        mimeType: 'image/png',
        base64Content: VALID_PNG_BASE64,
      }),
    });
    expect(traversalRes.status).toBe(400);

    // Valid PNG upload succeeds
    const validUpload = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/media`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-owner-venue',
      },
      body: JSON.stringify({
        targetType: 'LISTING',
        targetId: hallListingId,
        fileName: 'hall_main_stage.png',
        mimeType: 'image/png',
        base64Content: VALID_PNG_BASE64,
        captionAr: 'صورة القاعة الرئيسية',
      }),
    });
    expect(validUpload.status).toBe(201);
    const assetJson = (await validUpload.json()).asset;
    uploadedMediaId = assetJson.id;
    uploadedMediaUrl = assetJson.publicUrl;
    expect(uploadedMediaUrl).toContain(`/api/v1/media/files/${venueBusinessId}/`);

    // Serve uploaded image securely
    const fileFetch = await fetch(`${baseUrl}${uploadedMediaUrl}`);
    expect(fileFetch.status).toBe(200);
    expect(fileFetch.headers.get('content-type')).toBe('image/png');
  });

  it('6. Executes organized search by category, district, price range, and date availability + listing details', async () => {
    // Filter strictly by PHOTOGRAPHER vs MEDIA_COVERAGE
    const photoSearch = await fetch(
      `${baseUrl}/api/v1/search?category=PHOTOGRAPHER&cityId=city_zagazig`
    );
    expect(photoSearch.status).toBe(200);
    const photoItems = (await photoSearch.json()).items;
    expect(photoItems).toHaveLength(1);
    expect(photoItems[0].listing.id).toBe(photoListingId);

    const mediaSearch = await fetch(
      `${baseUrl}/api/v1/search?category=MEDIA_COVERAGE&cityId=city_zagazig`
    );
    expect(mediaSearch.status).toBe(200);
    const mediaItems = (await mediaSearch.json()).items;
    expect(mediaItems).toHaveLength(1);
    expect(mediaItems[0].listing.id).toBe(mediaListingId);

    // Date + GuestCount search on 2026-12-20 with 150 guests:
    // Hall A is booked, Hall B (maxCapacity 180) is available -> listing still appears!
    const availSearch = await fetch(
      `${baseUrl}/api/v1/search?category=WEDDING_HALL&dateCairo=2026-12-20&guestCount=150`
    );
    expect(availSearch.status).toBe(200);
    expect((await availSearch.json()).items).toHaveLength(1);

    // Date + GuestCount search on 2026-12-20 with 300 guests:
    // Hall A (max 350) is BOOKED, Hall B (max 180) is too small -> 0 results!
    const bigGuestSearch = await fetch(
      `${baseUrl}/api/v1/search?category=WEDDING_HALL&dateCairo=2026-12-20&guestCount=300`
    );
    expect(bigGuestSearch.status).toBe(200);
    expect((await bigGuestSearch.json()).items).toHaveLength(0);

    // Fetch full listing details including package v2, venue-managed add-on accountability, resources, and media
    const detailsRes = await fetch(`${baseUrl}/api/v1/listings/${hallListingId}/details`);
    expect(detailsRes.status).toBe(200);
    const detailsJson = await detailsRes.json();
    expect(detailsJson.packages[0].currentVersion.versionNumber).toBe(2);
    expect(detailsJson.packages[0].addOns[0].addOn.liablePartyToCustomer).toBe('VENUE');
    expect(detailsJson.resources).toHaveLength(2);
    expect(detailsJson.media).toHaveLength(1);

    // Delete/Archive media asset cleanly
    const delRes = await fetch(
      `${baseUrl}/api/v1/businesses/${venueBusinessId}/media/${uploadedMediaId}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer tok-owner-venue' },
      }
    );
    expect(delRes.status).toBe(200);
    expect((await delRes.json()).asset.status).toBe('ARCHIVED');
  });

  it('7. Enforces 5-Point RBAC across Phase 2 endpoints (401 unauth, 403 rival vendor, 403 readonly staff, AUDIT_LOG)', async () => {
    // 401 Unauthenticated
    const unauth = await fetch(`${baseUrl}/api/v1/businesses/${venueBusinessId}/packages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(unauth.status).toBe(401);

    // 403 Rival owner trying to create resource in venueBusinessId
    const rivalAttempt = await fetch(
      `${baseUrl}/api/v1/businesses/${venueBusinessId}/resources`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-rival-owner',
        },
        body: JSON.stringify({
          branchId,
          listingId: hallListingId,
          nameAr: 'قاعة متسللة',
          resourceType: 'SUB_HALL',
          maxCapacity: 100,
        }),
      }
    );
    expect(rivalAttempt.status).toBe(403);
    expect((await rivalAttempt.json()).pointFailed).toBe(3);

    // 403 Read-only staff trying to create a new package version (lacks LISTING_WRITE)
    const staffAttempt = await fetch(
      `${baseUrl}/api/v1/businesses/${venueBusinessId}/packages/${packageId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-staff-readonly',
        },
        body: JSON.stringify({
          pricingMode: 'FIXED',
          priceEgp: 1000,
          depositPercent: 10,
          includedCapacity: 100,
          durationMinutes: 120,
          deliverablesAr: ['تجربة'],
          termsAr: 'تجربة غير مصرح بها',
        }),
      }
    );
    expect(staffAttempt.status).toBe(403);
    expect((await staffAttempt.json()).pointFailed).toBe(5);

    // Confirm DENIED_403 recorded in AUDIT_LOG
    const logs = await repo.listAuditLogs(venueBusinessId);
    expect(logs.some((l) => l.outcome === 'DENIED_403')).toBe(true);
  });
});
