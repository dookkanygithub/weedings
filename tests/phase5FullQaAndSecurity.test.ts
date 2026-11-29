import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PLATFORM_DEFAULTS } from '../src/domain/constants.ts';
import type {
  BranchRecord,
  BusinessMemberRecord,
  BusinessRecord,
  ListingRecord,
  PackageRecord,
  PackageVersionRecord,
  ResourceRecord,
  UserPrivatePii,
  UserRecord,
} from '../src/domain/entities.ts';
import { BusinessMemberRole, Permission, UserRole } from '../src/domain/rbac.ts';
import { createServerApp } from '../src/server/app.ts';
import type { TokenVerifier, VerifiedCallerToken } from '../src/server/firebaseAdmin.ts';
import { InMemoryDataRepository } from '../src/server/repositories/dataRepository.ts';

function addDaysIso(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

describe('Phase 5 Full QA, Security Audit, Media Isolation, Performance & UI/Docs Integrity', () => {
  let server: http.Server;
  let baseUrl: string;
  let repo: InMemoryDataRepository;

  const TOKENS: Record<string, VerifiedCallerToken> = {
    'tok-cust': {
      uid: 'cust_p5',
      email: 'cust_p5@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-cust',
    },
    'tok-owner-a': {
      uid: 'owner_p5_a',
      email: 'ownera@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-owner-a',
    },
    'tok-staff-a': {
      uid: 'staff_p5_a',
      email: 'staffa@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-staff-a',
    },
    'tok-owner-b': {
      uid: 'owner_p5_b',
      email: 'ownerb@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-owner-b',
    },
    'tok-admin': {
      uid: 'admin_p5',
      email: 'admin5@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-admin',
    },
    'tok-super': {
      uid: 'super_p5',
      email: 'super5@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-super',
    },
  };

  const mockVerifier: TokenVerifier = async (token) => {
    const found = TOKENS[token];
    if (!found) throw new Error('INVALID_TOKEN');
    return found;
  };

  const VALID_PNG_BASE64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  async function api(
    method: string,
    urlPath: string,
    token?: string,
    body?: unknown,
    extraHeaders?: Record<string, string>
  ): Promise<{ status: number; data: any }> {
    const headers: Record<string, string> = { ...(extraHeaders ?? {}) };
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

    const users: [string, UserRole, string][] = [
      ['cust_p5', UserRole.CUSTOMER, 'عميل الزقازيق'],
      ['owner_p5_a', UserRole.VENDOR_OWNER, 'مالك قاعة أ'],
      ['staff_p5_a', UserRole.VENDOR_STAFF, 'موظف قاعة أ'],
      ['owner_p5_b', UserRole.VENDOR_OWNER, 'مالك قاعة ب المنافسة'],
      ['admin_p5', UserRole.ADMIN, 'مشرف المنصة'],
      ['super_p5', UserRole.SUPER_ADMIN, 'المدير الأعلى'],
    ];
    for (const [id, role, displayName] of users) {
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
        phoneNumber: '01012345678',
        updatedAt: now,
      };
      repo.userPii.set(id, pii);
    }

    const setupBiz = (bizId: string, ownerId: string, lstId: string, pkgId: string, verId: string, resId: string, brId: string) => {
      const biz: BusinessRecord = {
        id: bizId,
        ownerUserId: ownerId,
        legalName: `شركة ${bizId}`,
        tradeNameAr: `قاعة ${bizId} بالزقازيق`,
        category: 'WEDDING_HALL',
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
        verificationStatus: 'VERIFIED',
        status: 'ACTIVE',
        commissionRateBps: 1000,
        createdAt: now,
        updatedAt: now,
      };
      repo.businesses.set(biz.id, biz);
      const ownerMem: BusinessMemberRecord = {
        id: `${bizId}_${ownerId}`,
        businessId: bizId,
        userId: ownerId,
        memberRole: BusinessMemberRole.VENDOR_OWNER,
        permissions: [],
        allowedBranchIds: [],
        status: 'ACTIVE',
        invitedByUserId: ownerId,
        createdAt: now,
        updatedAt: now,
      };
      repo.businessMembers.set(ownerMem.id, ownerMem);

      const br: BranchRecord = {
        id: brId,
        businessId: bizId,
        nameAr: `فرع ${bizId}`,
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
        districtAr: 'القومية',
        addressAr: 'شارع طلبة عويضة - الزقازيق',
        phonePublic: '01012345678',
        isPrimary: true,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      repo.branches.set(br.id, br);

      const lst: ListingRecord = {
        id: lstId,
        businessId: bizId,
        branchId: brId,
        titleAr: `قاعة أفراح ${bizId} الزقازيق`,
        summaryAr: 'خدمة متكاملة بالزقازيق',
        slug: lstId,
        category: 'WEDDING_HALL',
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
        districtAr: 'القومية',
        pricingMode: 'FIXED',
        startingPriceEgp: 30000,
        currency: 'EGP',
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      repo.listings.set(lst.id, lst);

      const pkg: PackageRecord = {
        id: pkgId,
        businessId: bizId,
        listingId: lstId,
        category: 'WEDDING_HALL',
        nameAr: `باقة ${bizId}`,
        currentVersionNumber: 1,
        currentVersionId: verId,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      repo.packages.set(pkg.id, pkg);

      const ver: PackageVersionRecord = {
        id: verId,
        packageId: pkgId,
        businessId: bizId,
        versionNumber: 1,
        pricingMode: 'FIXED',
        priceEgp: 30000,
        depositPercent: 25,
        includedCapacity: 200,
        durationMinutes: 240,
        deliverablesAr: ['تجهيز كامل'],
        includedServiceIds: [],
        termsAr: 'شروط قياسية',
        categorySpecific: {},
        createdByUserId: ownerId,
        createdAt: now,
      };
      repo.packageVersions.set(ver.id, ver);

      const resRec: ResourceRecord = {
        id: resId,
        businessId: bizId,
        branchId: brId,
        listingId: lstId,
        nameAr: `مورد ${bizId}`,
        resourceType: 'MAIN_HALL',
        minCapacity: 20,
        maxCapacity: 300,
        bookingDurationMinutes: 240,
        preparationTimeMinutes: 30,
        bufferTimeMinutes: 30,
        allowMultipleBookingsPerDay: false,
        maxBookingsPerDay: 1,
        workingHours: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          dayOfWeek,
          startTime: '12:00',
          endTime: '23:59',
          isOpen: true,
        })),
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
      repo.resources.set(resRec.id, resRec);
    };

    setupBiz('biz_p5_a', 'owner_p5_a', 'lst_p5_a', 'pkg_p5_a', 'pkgv_p5_a', 'res_p5_a', 'br_p5_a');
    setupBiz('biz_p5_b', 'owner_p5_b', 'lst_p5_b', 'pkg_p5_b', 'pkgv_p5_b', 'res_p5_b', 'br_p5_b');

    repo.businessMembers.set('biz_p5_a_staff_p5_a', {
      id: 'biz_p5_a_staff_p5_a',
      businessId: 'biz_p5_a',
      userId: 'staff_p5_a',
      memberRole: BusinessMemberRole.VENDOR_STAFF,
      permissions: [Permission.MEMBER_MANAGE], // even if granted MEMBER_MANAGE, cannot promote to VENDOR_OWNER!
      allowedBranchIds: ['br_p5_a'],
      status: 'ACTIVE',
      invitedByUserId: 'owner_p5_a',
      createdAt: now,
      updatedAt: now,
    });

    const app = createServerApp({
      repo,
      tokenVerifier: mockVerifier,
      webhookSecret: 'phase5_audit_webhook_secret_2026',
    });
    server = app.listen(0);
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Bind failed');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await fs.promises.rm(path.resolve(process.cwd(), 'uploads', 'biz_p5_a'), {
      recursive: true,
      force: true,
    });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. Blocks Staff/Owner privilege escalation, restricts Reversal Entries strictly to SUPER_ADMIN, and keeps SANDBOX mode locked', async () => {
    // Owner cannot assign platform-admin permissions via BUSINESS_MEMBER -> 400 Zod enum check
    const platformEsc = await api('POST', '/api/v1/businesses/biz_p5_a/members', 'tok-owner-a', {
      userId: 'cust_p5',
      memberRole: BusinessMemberRole.VENDOR_STAFF,
      permissions: [Permission.FINANCE_APPROVE_SETTLEMENT],
      allowedBranchIds: [],
    });
    expect(platformEsc.status).toBe(400);

    // Staff CANNOT promote anyone to VENDOR_OWNER -> 403 FORBIDDEN_OWNER_ESCALATION
    const staffEsc = await api('POST', '/api/v1/businesses/biz_p5_a/members', 'tok-staff-a', {
      userId: 'cust_p5',
      memberRole: BusinessMemberRole.VENDOR_OWNER,
      permissions: [],
      allowedBranchIds: [],
    });
    expect(staffEsc.status).toBe(403);
    expect(staffEsc.data.error).toBe('FORBIDDEN_OWNER_ESCALATION');

    // Verify SANDBOX mode defaults remain locked in Product Decisions
    const decRes = await api('GET', '/api/v1/admin/decisions', 'tok-admin');
    expect(decRes.status).toBe(200);
    const dec02 = decRes.data.decisions.find((d: any) => d.id === 'dec_02_direct_package_booking');
    expect(dec02.valueJson.paymentMode).toBe('SANDBOX_ONLY');
    expect(dec02.valueJson.livePaymentsEnabled).toBe(false);
    expect(dec02.valueJson.realCommissionsEnabled).toBe(false);

    // Full 100% Online Refund + SUPER_ADMIN-only REVERSAL_ENTRY gate
    const ev = await api('POST', '/api/v1/events', 'tok-cust', {
      titleAr: 'فحص أمني ومالي متكامل',
      eventType: 'WEDDING',
      eventDateCairo: addDaysIso(45),
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 180,
    });
    const bRes = await api('POST', '/api/v1/bookings/direct', 'tok-cust', {
      eventId: ev.data.event.id,
      listingId: 'lst_p5_a',
      packageId: 'pkg_p5_a',
      resourceId: 'res_p5_a',
      dateCairo: addDaysIso(45),
      startTimeCairo: '18:00',
      guestCount: 180,
      idempotencyKey: 'idem_p5_bkg_1',
    });
    expect(bRes.status).toBe(201);
    const bookingId = bRes.data.booking.id;

    const intent = await api('POST', `/api/v1/bookings/${bookingId}/payments/sandbox-intent`, 'tok-cust', {
      amountEgp: 7500,
      method: 'INSTAPAY',
      mode: 'SANDBOX',
      idempotencyKey: 'idem_p5_pay_1',
    });
    const payId = intent.data.payment.id;
    await api('POST', `/api/v1/payments/${payId}/sandbox-simulate-webhook`, 'tok-cust', {
      webhookEventId: 'wh_p5_001',
      eventStatus: 'CAPTURED',
    });

    const ledgerEntries = await repo.listFinancialLedgerByBooking(bookingId);
    const payInEntry = ledgerEntries.find((l) => l.entryType === 'PAYMENT_IN')!;

    // ADMIN and VENDOR_OWNER MUST NOT be allowed to reverse ledger entries -> 403
    const adminRev = await api('POST', '/api/v1/businesses/biz_p5_a/finance/ledger/reverse', 'tok-admin', {
      originalEntryId: payInEntry.id,
      reasonAr: 'محاولة عكس من مشرف بدون صلاحية SUPER_ADMIN',
      idempotencyKey: 'idem_admin_rev_deny',
    });
    expect(adminRev.status).toBe(403);

    const ownerRev = await api('POST', '/api/v1/businesses/biz_p5_a/finance/ledger/reverse', 'tok-owner-a', {
      originalEntryId: payInEntry.id,
      reasonAr: 'محاولة عكس من مالك القاعة',
      idempotencyKey: 'idem_owner_rev_deny',
    });
    expect(ownerRev.status).toBe(403);

    // Full 100% online refund succeeds and zeroes remaining receivable
    const fullRefReq = await api('POST', `/api/v1/bookings/${bookingId}/refunds`, 'tok-cust', {
      paymentId: payId,
      amountEgp: 7500,
      reasonAr: 'استرداد كلي بنسبة 100%',
      idempotencyKey: 'idem_p5_full_ref',
    });
    expect(fullRefReq.status).toBe(201);
    expect(fullRefReq.data.refund.refundType).toBe('FULL');

    const fullRefProc = await api(
      'POST',
      `/api/v1/refunds/${fullRefReq.data.refund.id}/process`,
      'tok-owner-a',
      { decision: 'PROCESSED', idempotencyKey: 'idem_p5_full_proc' }
    );
    expect(fullRefProc.status).toBe(200);
    expect(fullRefProc.data.refund.status).toBe('PROCESSED');

    const summaryAfter = await api('GET', `/api/v1/bookings/${bookingId}/finance-summary`, 'tok-cust');
    expect(summaryAfter.data.summary.refundedEgp).toBe(7500);
    expect(summaryAfter.data.summary.commissionEgp).toBe(0);
    expect(summaryAfter.data.summary.vendorNetReceivableEgp).toBe(0);
  });

  it('2. Enforces Media Storage isolation, cross-business target ownership, and path-traversal blocking', async () => {
    // Owner A tries to attach media onto Rival Owner B's listing -> 400 INVALID_MEDIA_TARGET
    const crossTarget = await api('POST', '/api/v1/businesses/biz_p5_a/media', 'tok-owner-a', {
      targetType: 'LISTING',
      targetId: 'lst_p5_b',
      fileName: 'rival_hijack.png',
      mimeType: 'image/png',
      base64Content: VALID_PNG_BASE64,
    });
    expect(crossTarget.status).toBe(400);
    expect(crossTarget.data.error).toBe('INVALID_MEDIA_TARGET');

    // Owner A uploads valid PNG to own listing
    const okUpload = await api('POST', '/api/v1/businesses/biz_p5_a/media', 'tok-owner-a', {
      targetType: 'LISTING',
      targetId: 'lst_p5_a',
      fileName: 'hall_cover.png',
      mimeType: 'image/png',
      base64Content: VALID_PNG_BASE64,
    });
    expect(okUpload.status).toBe(201);
    const mediaId = okUpload.data.asset.id;

    // Rival Owner B tries to delete Owner A's media -> 403
    const crossDelete = await api(
      'DELETE',
      `/api/v1/businesses/biz_p5_a/media/${mediaId}`,
      'tok-owner-b'
    );
    expect(crossDelete.status).toBe(403);

    // Path traversal attempt on media file serving -> rejected (400/404)
    const traversal = await fetch(`${baseUrl}/api/v1/media/files/biz_p5_a/..%2Fpackage.json`);
    expect([400, 404]).toContain(traversal.status);
  });

  it('3. Meets Search, Availability & Event Dashboard performance benchmarks under concurrent load', async () => {
    const ev = await api('POST', '/api/v1/events', 'tok-cust', {
      titleAr: 'اختبار الأداء',
      eventType: 'WEDDING',
      eventDateCairo: addDaysIso(70),
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 200,
    });
    const eventId = ev.data.event.id;
    const futureDate = addDaysIso(70);

    const startMs = performance.now();
    const batch = await Promise.all([
      ...Array.from({ length: 8 }, () =>
        api('GET', `/api/v1/search?governorateId=gov_sharqia&cityId=city_zagazig&dateCairo=${futureDate}`)
      ),
      ...Array.from({ length: 6 }, () =>
        api('GET', `/api/v1/resources/res_p5_a/availability?dateCairo=${futureDate}`)
      ),
      ...Array.from({ length: 6 }, () =>
        api('GET', `/api/v1/events/${eventId}/dashboard`, 'tok-cust')
      ),
    ]);
    const elapsedMs = performance.now() - startMs;

    expect(batch.every((r) => r.status === 200)).toBe(true);
    // 20 concurrent API operations should complete cleanly well under 1500ms in local Node runtime
    expect(elapsedMs).toBeLessThan(1500);
  });

  it('4. Audits UI RTL, Responsive layout, Zero Dead Links, Zero Frontend Secrets, and All 10 Complete Documentation Files', () => {
    const root = process.cwd();
    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf-8');
    expect(indexHtml).toContain('lang="ar"');
    expect(indexHtml).toContain('dir="rtl"');

    // Ensure all 10 required documentation files exist and have real content
    const requiredDocs = [
      'README.md',
      'ARCHITECTURE.md',
      'DATABASE_SCHEMA.md',
      'BUSINESS_RULES.md',
      'API_DOCUMENTATION.md',
      'SECURITY.md',
      'TESTING.md',
      'DEPLOYMENT.md',
      'DECISION_REGISTER.md',
      'IMPLEMENTATION_STATUS.md',
    ];
    for (const docFile of requiredDocs) {
      const fullPath = path.join(root, docFile);
      expect(fs.existsSync(fullPath)).toBe(true);
      const content = fs.readFileSync(fullPath, 'utf-8');
      expect(content.trim().length).toBeGreaterThan(250);
    }

    // Audit every client file for dead links, unsafe HTML/alerts, leaked server secrets, and responsive breakpoints
    const clientDir = path.join(root, 'src', 'client');
    const clientFiles: string[] = [path.join(root, 'src', 'App.tsx')];
    const collectTsx = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) collectTsx(p);
        else if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) clientFiles.push(p);
      }
    };
    collectTsx(clientDir);

    let responsiveGridCount = 0;
    for (const f of clientFiles) {
      const src = fs.readFileSync(f, 'utf-8');
      expect(src).not.toContain('href="#"');
      expect(src).not.toContain('window.alert(');
      expect(src).not.toContain('window.open(');
      expect(src).not.toContain('dangerouslySetInnerHTML');
      expect(src).not.toContain('SANDBOX_WEBHOOK_SECRET');
      expect(src).not.toContain('ADMIN_FIRESTORE_ENABLED');
      if (src.includes('lg:grid-cols-') || src.includes('md:grid-cols-') || src.includes('sm:grid-cols-')) {
        responsiveGridCount += 1;
      }
    }
    expect(responsiveGridCount).toBeGreaterThanOrEqual(6);
  });
});
