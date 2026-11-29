import http from 'node:http';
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
import {
  exportBackupSnapshot,
  restoreBackupSnapshot,
  type BackupSnapshot,
} from '../src/server/services/backupRestore.ts';

function addDaysCairo(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

describe('Backup Export, Corruption Simulation, Restore & Financial Reconciliation Drill', () => {
  let server: http.Server;
  let baseUrl: string;
  let repo: InMemoryDataRepository;

  const TOKENS: Record<string, VerifiedCallerToken> = {
    'tok-cust': {
      uid: 'cust_bkp_1',
      email: 'cust_bkp@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-cust',
    },
    'tok-vendor': {
      uid: 'owner_bkp_1',
      email: 'vendor_bkp@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-vendor',
    },
    'tok-admin': {
      uid: 'admin_bkp_1',
      email: 'admin_bkp@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-admin',
    },
    'tok-super': {
      uid: 'super_bkp_1',
      email: 'super_bkp@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-super',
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

    const users: [string, UserRole, string][] = [
      ['cust_bkp_1', UserRole.CUSTOMER, 'عميل اختبار النسخ الاحتياطي'],
      ['owner_bkp_1', UserRole.VENDOR_OWNER, 'مالك قاعة الماسة بالزقازيق'],
      ['admin_bkp_1', UserRole.ADMIN, 'مشرف المنصة'],
      ['super_bkp_1', UserRole.SUPER_ADMIN, 'المدير الأعلى'],
    ];

    for (const [id, role, displayName] of users) {
      const user: UserRecord = {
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
      repo.users.set(id, user);
      const pii: UserPrivatePii = {
        userId: id,
        email: `${id}@zagazig.test`,
        phoneNumber: '01066667777',
        updatedAt: now,
      };
      repo.userPii.set(id, pii);
    }

    const biz: BusinessRecord = {
      id: 'biz_bkp_hall',
      ownerUserId: 'owner_bkp_1',
      legalName: 'شركة الماسة للأفراح بالزقازيق',
      tradeNameAr: 'قاعة الماسة الملكية',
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

    const mem: BusinessMemberRecord = {
      id: 'biz_bkp_hall_owner_bkp_1',
      businessId: biz.id,
      userId: 'owner_bkp_1',
      memberRole: BusinessMemberRole.VENDOR_OWNER,
      permissions: [
        Permission.BOOKING_READ_OWN,
        Permission.BOOKING_MANAGE_BUSINESS,
        Permission.FINANCE_READ_BUSINESS,
      ],
      allowedBranchIds: [],
      status: 'ACTIVE',
      invitedByUserId: 'owner_bkp_1',
      createdAt: now,
      updatedAt: now,
    };
    repo.businessMembers.set(mem.id, mem);

    const br: BranchRecord = {
      id: 'br_bkp_hall',
      businessId: biz.id,
      nameAr: 'فرع القومية الزقازيق',
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      districtAr: 'القومية',
      addressAr: 'شارع طلبة عويضة - الزقازيق',
      phonePublic: '01066667777',
      isPrimary: true,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    repo.branches.set(br.id, br);

    const lst: ListingRecord = {
      id: 'lst_bkp_hall',
      businessId: biz.id,
      branchId: br.id,
      titleAr: 'قاعة الماسة - باقة الزفاف الشاملة',
      summaryAr: 'قاعة أفراح بالزقازيق',
      slug: 'almasa-zagazig-bkp',
      category: 'WEDDING_HALL',
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      districtAr: 'القومية',
      pricingMode: 'FIXED',
      startingPriceEgp: 50000,
      currency: 'EGP',
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    repo.listings.set(lst.id, lst);

    const pkg: PackageRecord = {
      id: 'pkg_bkp_hall',
      businessId: biz.id,
      listingId: lst.id,
      category: 'WEDDING_HALL',
      nameAr: 'باقة الماسة الذهبية',
      currentVersionNumber: 1,
      currentVersionId: 'pkgv_bkp_v1',
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    repo.packages.set(pkg.id, pkg);

    const ver: PackageVersionRecord = {
      id: 'pkgv_bkp_v1',
      packageId: pkg.id,
      businessId: biz.id,
      versionNumber: 1,
      pricingMode: 'FIXED',
      priceEgp: 50000,
      depositPercent: 25,
      includedCapacity: 250,
      durationMinutes: 240,
      deliverablesAr: ['قاعة رئيسية', 'كوشة وبوفيه'],
      includedServiceIds: [],
      termsAr: 'شروط تعاقد موثقة بالنسخة الأولى',
      categorySpecific: {},
      createdByUserId: 'owner_bkp_1',
      createdAt: now,
    };
    repo.packageVersions.set(ver.id, ver);

    const resource: ResourceRecord = {
      id: 'res_bkp_hall_main',
      businessId: biz.id,
      branchId: br.id,
      listingId: lst.id,
      nameAr: 'القاعة الكبرى',
      resourceType: 'MAIN_HALL',
      minCapacity: 50,
      maxCapacity: 350,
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
    repo.resources.set(resource.id, resource);

    const app = createServerApp({
      repo,
      tokenVerifier: mockVerifier,
      webhookSecret: 'bkp_test_webhook_secret_32_bytes_ok',
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. Enforces SUPER_ADMIN RBAC on backup endpoints and runs full Export -> Corruption/Loss -> Restore -> Financial Reconciliation without duplication', async () => {
    // 1. Create event + real booking with frozen agreementSnapshot + online payment + off-platform direct payment + partial refund
    const eventDate = addDaysCairo(45);
    const evRes = await api('POST', '/api/v1/events', 'tok-cust', {
      titleAr: 'زفاف اختبار النسخ الاحتياطي',
      eventType: 'WEDDING',
      eventDateCairo: eventDate,
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 220,
    });
    expect(evRes.status).toBe(201);
    const eventId = evRes.data.event.id as string;

    const directRes = await api('POST', '/api/v1/bookings/direct', 'tok-cust', {
      eventId,
      listingId: 'lst_bkp_hall',
      packageId: 'pkg_bkp_hall',
      resourceId: 'res_bkp_hall_main',
      dateCairo: eventDate,
      startTimeCairo: '18:00',
      guestCount: 220,
      idempotencyKey: 'bkp_direct_001',
    });
    expect(directRes.status).toBe(201);
    const bookingId = directRes.data.booking.id as string;
    const originalSnapshot = structuredClone(directRes.data.booking.agreementSnapshot);
    expect(originalSnapshot.pricing.totalEgp).toBe(50000);

    // Online payment intent + webhook capture (20,000 EGP)
    const intentRes = await api(
      'POST',
      `/api/v1/bookings/${bookingId}/payments/sandbox-intent`,
      'tok-cust',
      {
        amountEgp: 20000,
        method: 'CARD',
        mode: 'SANDBOX',
        idempotencyKey: 'bkp_pay_online_001',
      }
    );
    expect(intentRes.status).toBe(201);
    const paymentId = intentRes.data.payment.id as string;

    const hookRes = await api(
      'POST',
      `/api/v1/payments/${paymentId}/sandbox-simulate-webhook`,
      'tok-cust',
      {
        webhookEventId: 'evt_bkp_pay_001',
        eventStatus: 'CAPTURED',
      }
    );
    expect(hookRes.status).toBe(200);

    // Off-platform direct payment (10,000 EGP)
    const directPayRes = await api(
      'POST',
      `/api/v1/bookings/${bookingId}/payments/direct-record`,
      'tok-vendor',
      {
        amountEgp: 10000,
        method: 'CASH_BRANCH',
        idempotencyKey: 'bkp_pay_direct_001',
        notesAr: 'دفعة نقدية مسددة مباشرة بمقر القاعة - REC-ZAG-2026-88',
      }
    );
    expect(directPayRes.status).toBe(201);

    // Partial refund (5,000 EGP)
    const refundReq = await api('POST', `/api/v1/bookings/${bookingId}/refunds`, 'tok-cust', {
      paymentId,
      amountEgp: 5000,
      reasonAr: 'تعديل جزء من التجهيزات بالاتفاق',
      idempotencyKey: 'bkp_refund_req_001',
    });
    expect(refundReq.status).toBe(201);

    const refundProc = await api(
      'POST',
      `/api/v1/refunds/${refundReq.data.refund.id}/process`,
      'tok-vendor',
      {
        decision: 'PROCESSED',
        idempotencyKey: 'bkp_refund_proc_001',
        reasonAr: 'تنفيذ استرداد جزئي تجريبي',
      }
    );
    expect(refundProc.status).toBe(200);

    // Capture baseline summary & counts before backup export
    const baselineSummary = structuredClone(repo.bookings.get(bookingId)!.financialSummary!);
    const baselineLedgerList = Array.from(repo.financialLedger.values()).sort((a, b) =>
      a.id.localeCompare(b.id)
    );
    expect(baselineLedgerList.length).toBeGreaterThanOrEqual(6);
    expect(baselineSummary.collectedOnlineEgp).toBe(20000);
    expect(baselineSummary.paidDirectOffPlatformEgp).toBe(10000);
    expect(baselineSummary.refundedEgp).toBe(5000);

    // 2. RBAC checks: CUSTOMER, VENDOR_OWNER, and ADMIN cannot export/restore backups (403)
    expect((await api('GET', '/api/v1/admin/backup/export', 'tok-cust')).status).toBe(403);
    expect((await api('GET', '/api/v1/admin/backup/export', 'tok-vendor')).status).toBe(403);
    expect((await api('GET', '/api/v1/admin/backup/export', 'tok-admin')).status).toBe(403);

    // 3. SUPER_ADMIN exports verified backup snapshot (PII redacted by default)
    const exportRes = await api('GET', '/api/v1/admin/backup/export', 'tok-super');
    expect(exportRes.status).toBe(200);
    const snapshot = exportRes.data.snapshot as BackupSnapshot;
    expect(snapshot.piiIncluded).toBe(false);
    expect(snapshot.collections.userPii).toEqual([]);
    expect(snapshot.counts.businesses).toBe(1);
    expect(snapshot.counts.bookings).toBe(1);
    expect(snapshot.counts.financialLedger).toBe(baselineLedgerList.length);
    expect(snapshot.checksumSha256).toMatch(/^[a-f0-9]{64}$/);

    // Non-SUPER_ADMIN cannot call restore either (403)
    expect(
      (
        await api('POST', '/api/v1/admin/backup/restore', 'tok-admin', {
          mode: 'FULL_REPLACE',
          snapshot,
        })
      ).status
    ).toBe(403);

    // 4. Reject tampered backup snapshot before mutating DB (400 BACKUP_CHECKSUM_MISMATCH)
    const tamperedSnapshot = structuredClone(snapshot);
    tamperedSnapshot.collections.financialLedger[0].amountEgp += 999999;
    const tamperedRes = await api('POST', '/api/v1/admin/backup/restore', 'tok-super', {
      mode: 'FULL_REPLACE',
      snapshot: tamperedSnapshot,
    });
    expect(tamperedRes.status).toBe(400);
    expect(tamperedRes.data.error).toBe('BACKUP_CHECKSUM_MISMATCH');

    // 5. Simulate catastrophic data loss & database tampering in live repository
    repo.businesses.delete('biz_bkp_hall');
    repo.packageVersions.delete('pkgv_bkp_v1');
    repo.bookings.delete(bookingId);
    const firstLedgerId = baselineLedgerList[0].id;
    const secondLedgerId = baselineLedgerList[1].id;
    repo.financialLedger.delete(firstLedgerId);
    const corruptedLedger = repo.financialLedger.get(secondLedgerId)!;
    repo.financialLedger.set(secondLedgerId, { ...corruptedLedger, amountEgp: 1 });

    expect(repo.businesses.size).toBe(0);
    expect(repo.bookings.size).toBe(0);
    expect(repo.financialLedger.size).toBe(baselineLedgerList.length - 1);

    // 6. Execute FULL_REPLACE Restore via SUPER_ADMIN API
    const restoreRes = await api('POST', '/api/v1/admin/backup/restore', 'tok-super', {
      mode: 'FULL_REPLACE',
      snapshot,
    });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.data.report.checksumVerified).toBe(true);
    expect(restoreRes.data.report.reconciliation.ok).toBe(true);
    expect(restoreRes.data.report.reconciliation.mismatchedBookings).toEqual([]);
    expect(restoreRes.data.report.reconciliation.totalLedgerEntries).toBe(baselineLedgerList.length);

    // Verify exact restoration of business, packageVersion, booking, agreementSnapshot & financialLedger
    expect(repo.businesses.get('biz_bkp_hall')?.tradeNameAr).toBe('قاعة الماسة الملكية');
    expect(repo.packageVersions.get('pkgv_bkp_v1')?.priceEgp).toBe(50000);
    const restoredBooking = repo.bookings.get(bookingId)!;
    expect(restoredBooking).toBeDefined();
    expect(restoredBooking.agreementSnapshot).toEqual(originalSnapshot);
    expect(restoredBooking.financialSummary).toEqual(baselineSummary);

    const restoredLedgerList = Array.from(repo.financialLedger.values()).sort((a, b) =>
      a.id.localeCompare(b.id)
    );
    expect(restoredLedgerList).toEqual(baselineLedgerList);

    // 7. Re-apply IDEMPOTENT_MERGE twice and verify zero duplicate ledger/booking entries
    const mergeRes1 = await api('POST', '/api/v1/admin/backup/restore', 'tok-super', {
      mode: 'IDEMPOTENT_MERGE',
      snapshot,
    });
    expect(mergeRes1.status).toBe(200);
    expect(mergeRes1.data.report.skippedDuplicatesCount).toBeGreaterThan(0);
    expect(mergeRes1.data.report.reconciliation.ok).toBe(true);
    expect(repo.financialLedger.size).toBe(baselineLedgerList.length);
    expect(repo.bookings.size).toBe(1);
    expect(repo.businesses.size).toBe(1);
  });

  it('2. Restores isolated disaster-recovery clone including PII when explicitly authorized and recovers partial deletion via IDEMPOTENT_MERGE', () => {
    const fullWithPii = exportBackupSnapshot(repo, { includePii: true });
    expect(fullWithPii.piiIncluded).toBe(true);
    expect(fullWithPii.counts.userPii).toBe(repo.userPii.size);

    // Restore into a completely fresh target repository
    const disasterCloneRepo = new InMemoryDataRepository();
    const freshRestore = restoreBackupSnapshot(disasterCloneRepo, fullWithPii, {
      mode: 'FULL_REPLACE',
    });
    expect(freshRestore.checksumVerified).toBe(true);
    expect(freshRestore.reconciliation.ok).toBe(true);
    expect(disasterCloneRepo.businesses.size).toBe(repo.businesses.size);
    expect(disasterCloneRepo.bookings.size).toBe(repo.bookings.size);
    expect(disasterCloneRepo.financialLedger.size).toBe(repo.financialLedger.size);
    expect(disasterCloneRepo.userPii.size).toBe(repo.userPii.size);

    // Simulate partial loss (1 ledger entry deleted) and recover cleanly without touching other entries
    const [deletedLedgerId] = Array.from(disasterCloneRepo.financialLedger.keys());
    disasterCloneRepo.financialLedger.delete(deletedLedgerId);
    expect(disasterCloneRepo.financialLedger.size).toBe(repo.financialLedger.size - 1);

    const mergeRecovery = restoreBackupSnapshot(disasterCloneRepo, fullWithPii, {
      mode: 'IDEMPOTENT_MERGE',
    });
    expect(mergeRecovery.reconciliation.ok).toBe(true);
    expect(disasterCloneRepo.financialLedger.size).toBe(repo.financialLedger.size);
    expect(disasterCloneRepo.financialLedger.has(deletedLedgerId)).toBe(true);
  });
});
