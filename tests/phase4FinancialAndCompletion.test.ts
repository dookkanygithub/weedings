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
import { signWebhookPayload } from '../src/server/services/paymentAdapter.ts';

function addDaysIso(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  // Format as YYYY-MM-DD in Africa/Cairo
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

describe('Phase 4 Financial Ledger, Sandbox Payments, Cancellations, Refunds, Completion Window & Settlements', () => {
  let server: http.Server;
  let baseUrl: string;
  let repo: InMemoryDataRepository;
  const WEBHOOK_SECRET = 'test_phase4_secret_key_2026';

  const TOKENS: Record<string, VerifiedCallerToken> = {
    'tok-cust1': {
      uid: 'cust_p4_1',
      email: 'cust1@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-cust1',
    },
    'tok-cust2': {
      uid: 'cust_p4_2',
      email: 'cust2@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-cust2',
    },
    'tok-vendor-hall': {
      uid: 'owner_hall_p4',
      email: 'hall4@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-vendor-hall',
    },
    'tok-vendor-photo': {
      uid: 'owner_photo_p4',
      email: 'photo4@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-vendor-photo',
    },
    'tok-admin': {
      uid: 'admin_p4',
      email: 'admin4@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-admin',
    },
    'tok-superadmin': {
      uid: 'superadmin_p4',
      email: 'superadmin4@zagazig.test',
      emailVerified: true,
      rawToken: 'tok-superadmin',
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

    const users: [string, UserRole, string, string][] = [
      ['cust_p4_1', UserRole.CUSTOMER, 'أميرة محمد - الزقازيق', '01012340001'],
      ['cust_p4_2', UserRole.CUSTOMER, 'كريم حسن - الشرقية', '01012340002'],
      ['owner_hall_p4', UserRole.VENDOR_OWNER, 'إدارة قاعة الماسة الملكية', '01012340003'],
      ['owner_photo_p4', UserRole.VENDOR_OWNER, 'استوديو نبض العدسة', '01012340004'],
      ['admin_p4', UserRole.ADMIN, 'مشرف العمليات', '01012340005'],
      ['superadmin_p4', UserRole.SUPER_ADMIN, 'المدير التنفيذي المالي', '01012340006'],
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
      branchId: string;
      listingId: string;
      pkgId: string;
      pkgVerId: string;
      resId: string;
      priceEgp: number;
      phone: string;
    }[] = [
      {
        bizId: 'biz_p4_hall',
        ownerId: 'owner_hall_p4',
        nameAr: 'قاعة الماسة الملكية بالزقازيق',
        cat: 'WEDDING_HALL',
        branchId: 'br_p4_hall',
        listingId: 'lst_p4_hall',
        pkgId: 'pkg_p4_hall',
        pkgVerId: 'pkgv_p4_hall_v1',
        resId: 'res_p4_hall_main',
        priceEgp: 40000,
        phone: '01012340003',
      },
      {
        bizId: 'biz_p4_photo',
        ownerId: 'owner_photo_p4',
        nameAr: 'استوديو نبض العدسة بالزقازيق',
        cat: 'PHOTOGRAPHER',
        branchId: 'br_p4_photo',
        listingId: 'lst_p4_photo',
        pkgId: 'pkg_p4_photo',
        pkgVerId: 'pkgv_p4_photo_v1',
        resId: 'res_p4_photo_crew',
        priceEgp: 10000,
        phone: '01012340004',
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
        cityId: 'city_zagazig',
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
          Permission.FINANCE_READ_BUSINESS,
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
        cityId: 'city_zagazig',
        districtAr: 'القومية',
        addressAr: 'شارع طلبة عويضة، الزقازيق',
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
        summaryAr: 'خدمة أفراح الزقازيق',
        slug: item.listingId,
        category: item.cat,
        governorateId: 'gov_sharqia',
        cityId: 'city_zagazig',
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
        nameAr: `الباقة الذهبية - ${item.nameAr}`,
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
        includedCapacity: 250,
        durationMinutes: 240,
        deliverablesAr: ['تجهيز كامل', 'فريق عمل متخصص'],
        includedServiceIds: [],
        termsAr: 'تخضع لسياسة الإلغاء المجمدة وقت الحجز.',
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
      repo.resources.set(resource.id, resource);
    }

    const app = createServerApp({
      repo,
      tokenVerifier: mockVerifier,
      webhookSecret: WEBHOOK_SECRET,
    });
    server = app.listen(0);
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind server');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. Enforces Sandbox-only Payment Mode until dec_02 approves livePaymentsEnabled, rejects client-return as confirmation, verifies HMAC webhook & replay idempotency', async () => {
    const eventDateCairo = addDaysIso(60);
    const ev = await api('POST', '/api/v1/events', 'tok-cust1', {
      titleAr: 'فرح أميرة بالزقازيق',
      eventType: 'WEDDING',
      eventDateCairo,
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 200,
    });
    expect(ev.status).toBe(201);

    const direct = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId: ev.data.event.id,
      listingId: 'lst_p4_hall',
      packageId: 'pkg_p4_hall',
      resourceId: 'res_p4_hall_main',
      dateCairo: eventDateCairo,
      startTimeCairo: '18:00',
      guestCount: 200,
      idempotencyKey: 'idem_p4_book_1',
    });
    expect(direct.status).toBe(201);
    const bookingId = direct.data.booking.id;
    expect(direct.data.booking.agreementSnapshot.cancellationPolicy.category).toBe('WEDDING_HALL');

    // Move booking to AWAITING_DEPOSIT
    const awaitRes = await api('PATCH', `/api/v1/bookings/${bookingId}/status`, 'tok-vendor-hall', {
      status: 'AWAITING_DEPOSIT',
      reasonAr: 'مطلوب سداد العربون 25%',
    });
    expect(awaitRes.status).toBe(200);

    // LIVE mode must be rejected (403) before dec_02 enables livePaymentsEnabled
    const liveDenied = await api('POST', `/api/v1/bookings/${bookingId}/payments/sandbox-intent`, 'tok-cust1', {
      amountEgp: 10000,
      method: 'CARD',
      mode: 'LIVE',
      idempotencyKey: 'idem_live_denied_1',
    });
    expect(liveDenied.status).toBe(403);
    expect(liveDenied.data.error).toBe('LIVE_PAYMENTS_NOT_APPROVED');

    // Rejects any sensitive card fields (.strict() schema validation -> 400)
    const cardFieldsRejected = await api('POST', `/api/v1/bookings/${bookingId}/payments/sandbox-intent`, 'tok-cust1', {
      amountEgp: 10000,
      method: 'CARD',
      mode: 'SANDBOX',
      idempotencyKey: 'idem_pan_rejected',
      cardNumber: '4111111111111111',
    });
    expect(cardFieldsRejected.status).toBe(400);

    // Valid SANDBOX payment intent
    const intentRes = await api('POST', `/api/v1/bookings/${bookingId}/payments/sandbox-intent`, 'tok-cust1', {
      amountEgp: 10000,
      method: 'CARD',
      mode: 'SANDBOX',
      idempotencyKey: 'idem_sbx_pay_1',
      notesAr: 'عربون قاعة الماسة 25%',
    });
    expect(intentRes.status).toBe(201);
    const payment = intentRes.data.payment;
    expect(payment.status).toBe('PENDING');
    expect(payment.mode).toBe('SANDBOX');

    // Client return redirect MUST NOT confirm payment
    const clientReturnRes = await api('POST', `/api/v1/payments/${payment.id}/client-return`, 'tok-cust1');
    expect(clientReturnRes.status).toBe(200);
    expect(clientReturnRes.data.confirmed).toBe(false);
    expect(clientReturnRes.data.payment.status).toBe('PENDING');
    expect(repo.bookings.get(bookingId)?.status).toBe('AWAITING_DEPOSIT');

    // Webhook without signature or invalid signature -> 401 INVALID_WEBHOOK_SIGNATURE
    const whPayload = {
      webhookEventId: 'wh_evt_p4_001',
      paymentId: payment.id,
      providerRef: payment.providerRef,
      eventStatus: 'CAPTURED' as const,
      amountEgp: payment.amountEgp,
      currency: 'EGP' as const,
      gatewayFeeEgp: payment.gatewayFeeEgp,
      timestamp: new Date().toISOString(),
    };
    const badWh = await api('POST', '/api/v1/webhooks/payments/sandbox', undefined, whPayload, {
      'x-webhook-signature': '0'.repeat(64),
    });
    expect(badWh.status).toBe(401);
    expect(badWh.data.error).toBe('INVALID_WEBHOOK_SIGNATURE');

    // Valid HMAC-SHA256 signed webhook confirms payment + transitions booking to CONFIRMED + creates ledger entries
    const signature = signWebhookPayload(whPayload, WEBHOOK_SECRET);
    const okWh = await api('POST', '/api/v1/webhooks/payments/sandbox', undefined, whPayload, {
      'x-webhook-signature': signature,
    });
    expect(okWh.status).toBe(200);
    expect(okWh.data.idempotentReplay).toBe(false);
    expect(okWh.data.payment.status).toBe('CAPTURED');
    expect(okWh.data.booking.status).toBe('CONFIRMED');
    // Expect PAYMENT_IN (10000), GATEWAY_FEE (150), COMMISSION_FEE (1000)
    expect(okWh.data.ledgerEntries.length).toBe(3);

    // Replay exact same webhook -> idempotentReplay: true and NO duplicate ledger entries
    const replayWh = await api('POST', '/api/v1/webhooks/payments/sandbox', undefined, whPayload, {
      'x-webhook-signature': signature,
    });
    expect(replayWh.status).toBe(200);
    expect(replayWh.data.idempotentReplay).toBe(true);
    const ledgerAfterReplay = await repo.listFinancialLedgerByBooking(bookingId);
    expect(ledgerAfterReplay).toHaveLength(3);
  });

  it('2. Separates Platform-Electronic vs Direct Off-Platform vendor payments & enforces Append-Only FINANCIAL_LEDGER with Reversal Entries only', async () => {
    const bookings = Array.from(repo.bookings.values());
    const booking = bookings[0];
    expect(booking).toBeTruthy();

    // Record direct off-platform cash payment directly to vendor (15,000 EGP)
    const directRes = await api(
      'POST',
      `/api/v1/bookings/${booking.id}/payments/direct-record`,
      'tok-vendor-hall',
      {
        amountEgp: 15000,
        method: 'CASH_BRANCH',
        idempotencyKey: 'idem_off_plat_1',
        notesAr: 'دفعة نقدية مباشرة في فرع القاعة بالزقازيق',
      },
      { 'x-business-id': 'biz_p4_hall' }
    );
    expect(directRes.status).toBe(201);
    expect(directRes.data.payment.settlementChannel).toBe('DIRECT_OFF_PLATFORM');
    expect(directRes.data.ledgerEntry.entryType).toBe('OFF_PLATFORM_DIRECT_RECORD');

    // Verify financial summary cleanly separates channels and computes remaining balance & vendor net receivable
    const sumRes = await api('GET', `/api/v1/bookings/${booking.id}/finance-summary`, 'tok-cust1');
    expect(sumRes.status).toBe(200);
    expect(sumRes.data.summary.agreedTotalEgp).toBe(40000);
    expect(sumRes.data.summary.collectedOnlineEgp).toBe(10000);
    expect(sumRes.data.summary.paidDirectOffPlatformEgp).toBe(15000);
    expect(sumRes.data.summary.commissionEgp).toBe(1000);
    expect(sumRes.data.summary.gatewayFeeEgp).toBe(150);
    // Vendor net receivable via platform = 10000 - 1000 - 150 = 8850 (off-platform 15000 is NOT owed by platform!)
    expect(sumRes.data.summary.vendorNetReceivableEgp).toBe(8850);
    // Remaining customer balance = 40000 - (10000 + 15000) = 15000
    expect(sumRes.data.summary.remainingCustomerBalanceEgp).toBe(15000);

    // Direct repository update/delete on FINANCIAL_LEDGER MUST throw IMMUTABLE_FINANCIAL_LEDGER
    const ledgerList = await repo.listFinancialLedgerByBooking(booking.id);
    const targetEntry = ledgerList.find((l) => l.entryType === 'GATEWAY_FEE')!;
    await expect(repo.updateFinancialLedgerEntry()).rejects.toThrow(/IMMUTABLE_FINANCIAL_LEDGER/);
    await expect(repo.deleteFinancialLedgerEntry()).rejects.toThrow(/IMMUTABLE_FINANCIAL_LEDGER/);

    // HTTP PATCH & DELETE on /finance/ledger/:id MUST return 403 and log DENIED_403
    const patchDenied = await api('PATCH', `/api/v1/finance/ledger/${targetEntry.id}`, 'tok-superadmin', {
      amountEgp: 1,
    });
    expect(patchDenied.status).toBe(403);
    expect(patchDenied.data.error).toBe('IMMUTABLE_FINANCIAL_LEDGER');

    const deleteDenied = await api('DELETE', `/api/v1/finance/ledger/${targetEntry.id}`, 'tok-superadmin');
    expect(deleteDenied.status).toBe(403);
    expect(deleteDenied.data.error).toBe('IMMUTABLE_FINANCIAL_LEDGER');
    expect(
      repo.auditLogs.some(
        (a) => a.action === 'ATTEMPT_DELETE_IMMUTABLE_LEDGER' && a.outcome === 'DENIED_403'
      )
    ).toBe(true);

    // Financial adjustment MUST be done via Reversal Entry (by SUPER_ADMIN)
    const revRes = await api(
      'POST',
      `/api/v1/businesses/biz_p4_hall/finance/ledger/reverse`,
      'tok-superadmin',
      {
        originalEntryId: targetEntry.id,
        reasonAr: 'عكس قيد رسوم بوابة تجريبي لتسوية فروق المراجعة',
        idempotencyKey: 'idem_rev_gw_1',
      }
    );
    expect(revRes.status).toBe(201);
    expect(revRes.data.entry.entryType).toBe('REVERSAL_ENTRY');
    expect(revRes.data.entry.reversesEntryId).toBe(targetEntry.id);
    expect(revRes.data.entry.direction).toBe('CREDIT');
  });

  it('3. Supports Frozen Category Cancellation Policies (Timing, Status, Fault Party), Rescheduling Availability Check & Partial/Over-Refund Guard', async () => {
    const ev = await api('POST', '/api/v1/events', 'tok-cust2', {
      titleAr: 'فرح كريم بالزقازيق',
      eventType: 'WEDDING',
      eventDateCairo: addDaysIso(20),
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 150,
    });
    const eventId = ev.data.event.id;

    // Booking A: Photographer 20 days out (>= 14 free cancel days)
    const bPhotoFree = await api('POST', '/api/v1/bookings/direct', 'tok-cust2', {
      eventId,
      listingId: 'lst_p4_photo',
      packageId: 'pkg_p4_photo',
      resourceId: 'res_p4_photo_crew',
      dateCairo: addDaysIso(20),
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_p4_photo_free',
    });
    expect(bPhotoFree.status).toBe(201);
    const idA = bPhotoFree.data.booking.id;

    // Capture 4,000 EGP online payment for Booking A
    const intA = await api('POST', `/api/v1/bookings/${idA}/payments/sandbox-intent`, 'tok-cust2', {
      amountEgp: 4000,
      method: 'CARD',
      mode: 'SANDBOX',
      idempotencyKey: 'idem_pay_photo_a',
    });
    expect(intA.status).toBe(201);
    const payA = intA.data.payment;
    await api('POST', `/api/v1/payments/${payA.id}/sandbox-simulate-webhook`, 'tok-cust2', {
      webhookEventId: 'wh_sim_photo_a',
      eventStatus: 'CAPTURED',
    });

    // Request partial refund of 1,000 EGP first
    const refReq = await api('POST', `/api/v1/bookings/${idA}/refunds`, 'tok-cust2', {
      paymentId: payA.id,
      amountEgp: 1000,
      reasonAr: 'تخفيض قيمة الدفعة الزائدة بالاتفاق',
      idempotencyKey: 'idem_ref_partial_1',
    });
    expect(refReq.status).toBe(201);

    // Over-refund exceeding remaining captured (4000 - 1000 = 3000; try 3500 -> 409)
    const procFirst = await api(
      'POST',
      `/api/v1/refunds/${refReq.data.refund.id}/process`,
      'tok-vendor-photo',
      {
        decision: 'PROCESSED',
        idempotencyKey: 'idem_proc_partial_1',
      }
    );
    expect(procFirst.status).toBe(200);
    expect(procFirst.data.refund.status).toBe('PROCESSED');

    const overRefund = await api('POST', `/api/v1/bookings/${idA}/refunds`, 'tok-cust2', {
      paymentId: payA.id,
      amountEgp: 3500,
      reasonAr: 'محاولة استرداد تتجاوز المتبقي المحصل',
      idempotencyKey: 'idem_over_ref',
    });
    expect(overRefund.status).toBe(409);
    expect(overRefund.data.error).toBe('REFUND_EXCEEDS_CAPTURED');

    // Reschedule Booking A to +25 days (free slot -> allowed) and block collision on +60 days if occupied
    const reschedOk = await api('POST', `/api/v1/bookings/${idA}/reschedule`, 'tok-cust2', {
      newDateCairo: addDaysIso(25),
      newStartTimeCairo: '18:00',
      reasonAr: 'تقديم موعد الفرح 5 أيام',
    });
    expect(reschedOk.status).toBe(200);
    expect(reschedOk.data.booking.rescheduleCount).toBe(1);
    // Frozen cancellation policy snapshot MUST stay intact
    expect(reschedOk.data.booking.agreementSnapshot.cancellationPolicy.category).toBe('PHOTOGRAPHER');

    // Cancel Booking A by customer (25 days out >= 14 days -> 100% of remaining 3000 EGP refunded)
    const cancelA = await api('POST', `/api/v1/bookings/${idA}/cancel`, 'tok-cust2', {
      reasonCategory: 'CUSTOMER_CHANGE_MIND',
      reasonAr: 'تأجيل المناسبة لظروف السفر',
      idempotencyKey: 'idem_cancel_a',
    });
    expect(cancelA.status).toBe(200);
    expect(cancelA.data.booking.status).toBe('CANCELLED_CUSTOMER');
    expect(cancelA.data.cancellationEvaluation.refundPercent).toBe(100);
    expect(cancelA.data.cancellationEvaluation.calculatedRefundEgp).toBe(3000);

    // Booking B: Wedding Hall 20 days out (< 30 free days, >= 14 partial days -> 50% partial refund)
    const bHallPartial = await api('POST', '/api/v1/bookings/direct', 'tok-cust2', {
      eventId,
      listingId: 'lst_p4_hall',
      packageId: 'pkg_p4_hall',
      resourceId: 'res_p4_hall_main',
      dateCairo: addDaysIso(20),
      startTimeCairo: '18:00',
      guestCount: 150,
      idempotencyKey: 'idem_p4_hall_partial',
    });
    expect(bHallPartial.status).toBe(201);
    const idB = bHallPartial.data.booking.id;

    const intB = await api('POST', `/api/v1/bookings/${idB}/payments/sandbox-intent`, 'tok-cust2', {
      amountEgp: 10000,
      method: 'INSTAPAY',
      mode: 'SANDBOX',
      idempotencyKey: 'idem_pay_hall_b',
    });
    await api('POST', `/api/v1/payments/${intB.data.payment.id}/sandbox-simulate-webhook`, 'tok-cust2', {
      webhookEventId: 'wh_sim_hall_b',
      eventStatus: 'CAPTURED',
    });

    const cancelB = await api('POST', `/api/v1/bookings/${idB}/cancel`, 'tok-cust2', {
      reasonCategory: 'CUSTOMER_CHANGE_MIND',
      reasonAr: 'إلغاء في نافذة الاسترداد الجزئي',
      idempotencyKey: 'idem_cancel_b',
    });
    expect(cancelB.status).toBe(200);
    expect(cancelB.data.cancellationEvaluation.refundPercent).toBe(50);
    expect(cancelB.data.cancellationEvaluation.calculatedRefundEgp).toBe(5000);
  });

  it('4. Enforces COMPLETION_CONFIRMATION_WINDOW, Dispute blocking Auto-Completion & Reviews, Dispute Resolution, and Separate Settlement Batch Disbursement', async () => {
    const ev = await api('POST', '/api/v1/events', 'tok-cust1', {
      titleAr: 'حفل إتمام وتسوية بالزقازيق',
      eventType: 'ENGAGEMENT',
      eventDateCairo: addDaysIso(40),
      governorateId: 'gov_sharqia',
      cityId: 'city_zagazig',
      estimatedGuests: 100,
    });
    const eventId = ev.data.event.id;

    // Booking 1: Will go through dispute -> block sweep -> resolve -> customer confirm -> COMPLETED -> review -> settlement
    const b1Res = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId,
      listingId: 'lst_p4_photo',
      packageId: 'pkg_p4_photo',
      resourceId: 'res_p4_photo_crew',
      dateCairo: addDaysIso(40),
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_p4_comp_1',
    });
    const b1Id = b1Res.data.booking.id;
    const pay1 = await api('POST', `/api/v1/bookings/${b1Id}/payments/sandbox-intent`, 'tok-cust1', {
      amountEgp: 5000,
      method: 'CARD',
      mode: 'SANDBOX',
      idempotencyKey: 'idem_pay_comp_1',
    });
    await api('POST', `/api/v1/payments/${pay1.data.payment.id}/sandbox-simulate-webhook`, 'tok-cust1', {
      webhookEventId: 'wh_comp_1',
      eventStatus: 'CAPTURED',
    });

    // Booking 2: Undisputed expired completion window -> auto-completes via sweep
    const b2Res = await api('POST', '/api/v1/bookings/direct', 'tok-cust1', {
      eventId,
      listingId: 'lst_p4_photo',
      packageId: 'pkg_p4_photo',
      resourceId: 'res_p4_photo_crew',
      dateCairo: addDaysIso(41),
      startTimeCairo: '18:00',
      idempotencyKey: 'idem_p4_comp_2',
    });
    const b2Id = b2Res.data.booking.id;
    await api('PATCH', `/api/v1/bookings/${b2Id}/status`, 'tok-vendor-photo', {
      status: 'CONFIRMED',
      reasonAr: 'تأكيد الحجز الثاني',
    });

    // Vendor submits completion proof on both
    const proof1 = await api(
      'POST',
      `/api/v1/bookings/${b1Id}/completion/vendor-submit`,
      'tok-vendor-photo',
      { proofNotesAr: 'تم تسليم الصور والرابط السحابي', windowHoursOverride: 48 },
      { 'x-business-id': 'biz_p4_photo' }
    );
    expect(proof1.status).toBe(200);
    expect(proof1.data.booking.status).toBe('IN_PROGRESS');
    expect(proof1.data.booking.completionProof.status).toBe('PENDING_CUSTOMER_CONFIRMATION');

    const proof2 = await api(
      'POST',
      `/api/v1/bookings/${b2Id}/completion/vendor-submit`,
      'tok-vendor-photo',
      { proofNotesAr: 'تم تسليم الألبوم الكامل', windowHoursOverride: 48 },
      { 'x-business-id': 'biz_p4_photo' }
    );
    expect(proof2.status).toBe(200);

    // Review MUST be blocked while PENDING_CUSTOMER_CONFIRMATION
    const blockedReviewPending = await api('POST', `/api/v1/bookings/${b1Id}/reviews`, 'tok-cust1', {
      rating: 5,
      commentAr: 'تقييم مبكر قبل إغلاق نافذة التأكيد',
    });
    expect(blockedReviewPending.status).toBe(409);

    // Force both windowClosesAt into the past to test sweep behavior
    const pastIso = new Date(Date.now() - 3600_000).toISOString();
    const b1Current = repo.bookings.get(b1Id)!;
    repo.bookings.set(b1Id, {
      ...b1Current,
      completionProof: { ...b1Current.completionProof!, windowClosesAt: pastIso },
    });
    const b2Current = repo.bookings.get(b2Id)!;
    repo.bookings.set(b2Id, {
      ...b2Current,
      completionProof: { ...b2Current.completionProof!, windowClosesAt: pastIso },
    });

    // Customer opens dispute on b1 -> MUST strictly block auto-completion!
    const dispRes = await api('POST', `/api/v1/bookings/${b1Id}/disputes`, 'tok-cust1', {
      reasonAr: 'نقص بعض الصور المتفق عليها في العقد',
    });
    expect(dispRes.status).toBe(201);
    expect(dispRes.data.booking.status).toBe('DISPUTED');
    expect(dispRes.data.booking.disputeStatus).toBe('OPEN');

    // Settlement before any COMPLETED booking -> 409 NO_ELIGIBLE_COMPLETED_BOOKINGS_FOR_SETTLEMENT
    const earlySettle = await api('POST', '/api/v1/admin/settlements', 'tok-superadmin', {
      businessId: 'biz_p4_photo',
      periodStartCairo: '2026-01-01',
      periodEndCairo: '2027-12-31',
      idempotencyKey: 'idem_stl_early',
    });
    expect(earlySettle.status).toBe(409);

    // Sweep completion window -> b2 auto-completes, b1 MUST remain blocked by dispute!
    const sweepRes = await api('POST', '/api/v1/admin/bookings/sweep-completion-window', 'tok-admin');
    expect(sweepRes.status).toBe(200);
    expect(sweepRes.data.blockedByDisputeIds).toContain(b1Id);
    expect(repo.bookings.get(b1Id)?.status).toBe('DISPUTED');
    expect(repo.bookings.get(b2Id)?.status).toBe('COMPLETED');
    expect(repo.bookings.get(b2Id)?.completionProof?.status).toBe('AUTO_COMPLETED');

    // Review on disputed b1 MUST remain blocked (409)
    const blockedReviewDispute = await api('POST', `/api/v1/bookings/${b1Id}/reviews`, 'tok-cust1', {
      rating: 1,
      commentAr: 'محاولة تقييم أثناء النزاع المفتوح',
    });
    expect(blockedReviewDispute.status).toBe(409);

    // Admin resolves dispute in vendor's favor -> customer confirms completion -> COMPLETED -> Review succeeds
    const resolveRes = await api('POST', `/api/v1/admin/disputes/${b1Id}/resolve`, 'tok-admin', {
      resolution: 'RESOLVED_VENDOR',
      notesAr: 'تم استكمال تسليم الصور المتبقية ومراجعتها',
    });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.data.booking.disputeStatus).toBe('RESOLVED_VENDOR');

    const confirmRes = await api(
      'POST',
      `/api/v1/bookings/${b1Id}/completion/customer-confirm`,
      'tok-cust1',
      { notesAr: 'تم استلام جميع الصور بنجاح' }
    );
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.data.booking.status).toBe('COMPLETED');

    const okReview = await api('POST', `/api/v1/bookings/${b1Id}/reviews`, 'tok-cust1', {
      rating: 5,
      commentAr: 'تصوير ممتاز وتعاون احترافي بعد تسليم كل الصور',
    });
    expect(okReview.status).toBe(201);

    // Separate SETTLEMENT batch creation & disbursement (SANDBOX allowed, LIVE blocked 403)
    const stlCreate = await api('POST', '/api/v1/admin/settlements', 'tok-superadmin', {
      businessId: 'biz_p4_photo',
      periodStartCairo: '2026-01-01',
      periodEndCairo: '2027-12-31',
      idempotencyKey: 'idem_stl_photo_1',
      notesAr: 'تسوية دفعة تصوير الزقازيق',
    });
    expect(stlCreate.status).toBe(201);
    const settlement = stlCreate.data.settlement;
    expect(settlement.status).toBe('APPROVED');
    // 5000 online - 500 commission (10%) - 75 gateway fee (1.5%) = 4425 EGP
    expect(settlement.totalNetEgp).toBe(4425);

    const liveDisburseDenied = await api(
      'POST',
      `/api/v1/admin/settlements/${settlement.id}/disburse`,
      'tok-superadmin',
      { mode: 'LIVE', idempotencyKey: 'idem_disb_live_blocked' }
    );
    expect(liveDisburseDenied.status).toBe(403);
    expect(liveDisburseDenied.data.error).toBe('REAL_COMMISSIONS_AND_PAYOUTS_NOT_APPROVED');

    const sandboxDisburse = await api(
      'POST',
      `/api/v1/admin/settlements/${settlement.id}/disburse`,
      'tok-superadmin',
      { mode: 'SANDBOX', idempotencyKey: 'idem_disb_sbx_1' }
    );
    expect(sandboxDisburse.status).toBe(200);
    expect(sandboxDisburse.data.settlement.status).toBe('DISBURSED');
    expect(sandboxDisburse.data.ledgerEntries.some((l: any) => l.entryType === 'SETTLEMENT_PAYOUT')).toBe(
      true
    );

    const postSettleSummary = await api('GET', `/api/v1/bookings/${b1Id}/finance-summary`, 'tok-cust1');
    expect(postSettleSummary.status).toBe(200);
    expect(postSettleSummary.data.summary.settledToVendorEgp).toBe(4425);
    expect(postSettleSummary.data.summary.vendorNetReceivableEgp).toBe(0);
  });
});
