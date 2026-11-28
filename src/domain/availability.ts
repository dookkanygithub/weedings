import type { BookingRecord, ResourceHoldRecord, ResourceRecord } from './entities.ts';

export interface AvailabilityCheckInput {
  resource: ResourceRecord;
  dateCairo: string; // YYYY-MM-DD in Africa/Cairo
  startTimeCairo?: string; // HH:mm (optional, defaults to resource working hours or 18:00)
  endTimeCairo?: string; // HH:mm (optional)
  guestCount?: number;
  existingBookings: BookingRecord[];
  existingHolds: ResourceHoldRecord[];
  excludeBookingId?: string;
  excludeHoldId?: string;
  nowIso?: string;
}

export interface AvailabilityCheckResult {
  available: boolean;
  reasonCode:
    | 'AVAILABLE'
    | 'RESOURCE_INACTIVE'
    | 'DATE_BLOCKED'
    | 'OUTSIDE_WORKING_HOURS'
    | 'CAPACITY_EXCEEDED'
    | 'MULTIPLE_BOOKINGS_NOT_ALLOWED'
    | 'TIME_SLOT_CONFLICT';
  reasonAr: string;
  existingBookingsOnDate: number;
  remainingDailySlots: number;
}

const ACTIVE_BOOKING_STATUSES = new Set([
  'PENDING_VENDOR',
  'AWAITING_DEPOSIT',
  'ADMIN_REVIEW_REQUIRED',
  'CONFIRMED',
  'IN_PROGRESS',
]);

function extractCairoDate(isoOrDate: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const d = new Date(isoOrDate);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

function getCairoDayOfWeek(dateCairo: string): number {
  const [y, m, d] = dateCairo.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function extractCairoTimeMinutes(isoDate: string): number {
  const d = new Date(isoDate);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return h * 60 + m;
}

/**
 * Evaluates independent availability for a specific Resource (e.g., Hall A vs Hall B)
 * respecting status, blocked dates, working hours, capacity, prep/buffer times,
 * and allowMultipleBookingsPerDay.
 */
export function checkResourceAvailability(
  input: AvailabilityCheckInput
): AvailabilityCheckResult {
  const { resource, dateCairo, guestCount, existingBookings, existingHolds } = input;
  const nowMs = input.nowIso ? new Date(input.nowIso).getTime() : Date.now();

  if (resource.status !== 'ACTIVE') {
    return {
      available: false,
      reasonCode: 'RESOURCE_INACTIVE',
      reasonAr: 'المورد غير متاح للحجز حالياً (موقوف أو تحت الصيانة).',
      existingBookingsOnDate: 0,
      remainingDailySlots: 0,
    };
  }

  if (resource.blockedDates.includes(dateCairo)) {
    return {
      available: false,
      reasonCode: 'DATE_BLOCKED',
      reasonAr: 'التاريخ المطلوب محجوب من قبل إدارة المنشأة.',
      existingBookingsOnDate: 0,
      remainingDailySlots: 0,
    };
  }

  if (typeof guestCount === 'number' && guestCount > resource.maxCapacity) {
    return {
      available: false,
      reasonCode: 'CAPACITY_EXCEEDED',
      reasonAr: `عدد الضيوف (${guestCount}) يتجاوز السعة القصوى للمورد (${resource.maxCapacity}).`,
      existingBookingsOnDate: 0,
      remainingDailySlots: 0,
    };
  }

  // Check working hours for day of week if rules are configured
  const dow = getCairoDayOfWeek(dateCairo);
  const dayRule = resource.workingHours.find((w) => w.dayOfWeek === dow);
  if (dayRule && !dayRule.isOpen) {
    return {
      available: false,
      reasonCode: 'OUTSIDE_WORKING_HOURS',
      reasonAr: 'المورد مغلق في هذا اليوم حسب جدول ساعات العمل.',
      existingBookingsOnDate: 0,
      remainingDailySlots: 0,
    };
  }

  const reqStartMin = input.startTimeCairo
    ? timeToMinutes(input.startTimeCairo)
    : dayRule
      ? timeToMinutes(dayRule.startTime)
      : 18 * 60;
  const reqEndMin = input.endTimeCairo
    ? timeToMinutes(input.endTimeCairo)
    : reqStartMin + resource.bookingDurationMinutes;

  if (dayRule) {
    const openMin = timeToMinutes(dayRule.startTime);
    const closeMin = timeToMinutes(dayRule.endTime);
    // Only check strict bounds when closeMin > openMin (same-day window)
    if (closeMin > openMin && (reqStartMin < openMin || reqEndMin > closeMin)) {
      return {
        available: false,
        reasonCode: 'OUTSIDE_WORKING_HOURS',
        reasonAr: `الوقت المطلوب خارج ساعات عمل المورد (${dayRule.startTime} - ${dayRule.endTime}).`,
        existingBookingsOnDate: 0,
        remainingDailySlots: 0,
      };
    }
  }

  // Filter bookings strictly for THIS resourceId on this Cairo date (excluding self during adjustments)
  const bookingsOnDate = existingBookings.filter(
    (b) =>
      b.id !== input.excludeBookingId &&
      b.resourceId === resource.id &&
      ACTIVE_BOOKING_STATUSES.has(b.status) &&
      extractCairoDate(b.eventDateCairo) === dateCairo
  );

  // Filter active non-expired holds strictly for THIS resourceId on this Cairo date
  // Mandatory Rule (a): Any hold with expiresAt <= current_server_time is NEVER considered active
  const holdsOnDate = existingHolds.filter(
    (h) =>
      h.id !== input.excludeHoldId &&
      h.resourceId === resource.id &&
      h.status === 'ACTIVE' &&
      new Date(h.expiresAt).getTime() > nowMs &&
      extractCairoDate(h.startAtCairo) === dateCairo
  );

  const occupiedCount = bookingsOnDate.length + holdsOnDate.length;

  if (!resource.allowMultipleBookingsPerDay && occupiedCount > 0) {
    return {
      available: false,
      reasonCode: 'MULTIPLE_BOOKINGS_NOT_ALLOWED',
      reasonAr: 'هذا المورد محجوز بالفعل في هذا اليوم ولا يسمح بتعدد الحجوزات اليومية.',
      existingBookingsOnDate: occupiedCount,
      remainingDailySlots: 0,
    };
  }

  if (resource.allowMultipleBookingsPerDay && occupiedCount >= resource.maxBookingsPerDay) {
    return {
      available: false,
      reasonCode: 'MULTIPLE_BOOKINGS_NOT_ALLOWED',
      reasonAr: `تم استيفاء الحد الأقصى للحجوزات اليومية (${resource.maxBookingsPerDay}) لهذا المورد.`,
      existingBookingsOnDate: occupiedCount,
      remainingDailySlots: 0,
    };
  }

  // Overlap check including preparationTimeMinutes before and bufferTimeMinutes after
  const paddedReqStart = reqStartMin - resource.preparationTimeMinutes;
  const paddedReqEnd = reqEndMin + resource.bufferTimeMinutes;

  const hasBookingConflict = bookingsOnDate.some((b) => {
    const bStart = b.startAtCairo
      ? extractCairoTimeMinutes(b.startAtCairo)
      : extractCairoTimeMinutes(b.eventDateCairo);
    const bEnd = b.endAtCairo
      ? extractCairoTimeMinutes(b.endAtCairo)
      : bStart + resource.bookingDurationMinutes;
    const paddedBStart = bStart - resource.preparationTimeMinutes;
    const paddedBEnd = bEnd + resource.bufferTimeMinutes;
    return paddedReqStart < paddedBEnd && paddedReqEnd > paddedBStart;
  });

  const hasHoldConflict = holdsOnDate.some((h) => {
    const hStart = extractCairoTimeMinutes(h.startAtCairo);
    const hEnd = extractCairoTimeMinutes(h.endAtCairo);
    const paddedHStart = hStart - resource.preparationTimeMinutes;
    const paddedHEnd = hEnd + resource.bufferTimeMinutes;
    return paddedReqStart < paddedHEnd && paddedReqEnd > paddedHStart;
  });

  if (hasBookingConflict || hasHoldConflict) {
    return {
      available: false,
      reasonCode: 'TIME_SLOT_CONFLICT',
      reasonAr: 'الفترة الزمنية المطلوبة تتعارض مع حجز آخر (شاملة وقت التجهيز والفاصل الزمني).',
      existingBookingsOnDate: occupiedCount,
      remainingDailySlots: Math.max(0, resource.maxBookingsPerDay - occupiedCount),
    };
  }

  const maxSlots = resource.allowMultipleBookingsPerDay ? resource.maxBookingsPerDay : 1;
  return {
    available: true,
    reasonCode: 'AVAILABLE',
    reasonAr: 'المورد متاح للحجز في الموعد المحدد بتوقيت القاهرة.',
    existingBookingsOnDate: occupiedCount,
    remainingDailySlots: Math.max(0, maxSlots - occupiedCount),
  };
}
