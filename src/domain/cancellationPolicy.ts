import type { ServiceCategoryId } from './constants.ts';
import type {
  BookingStatus,
  CancellationPolicySnapshot,
  CancellationPolicyTier,
} from './entities.ts';

export const DEFAULT_CANCELLATION_POLICIES_BY_CATEGORY: Record<
  ServiceCategoryId,
  CancellationPolicyTier
> = {
  WEDDING_HALL: {
    freeCancelDaysBefore: 30,
    partialRefundDaysBefore: 14,
    partialRefundPercent: 50,
    lateCancelRefundPercent: 0,
    vendorFaultRefundPercent: 100,
    allowReschedule: true,
    rescheduleMinDaysBefore: 14,
    rescheduleFeePercent: 0,
  },
  PHOTOGRAPHER: {
    freeCancelDaysBefore: 14,
    partialRefundDaysBefore: 7,
    partialRefundPercent: 50,
    lateCancelRefundPercent: 25,
    vendorFaultRefundPercent: 100,
    allowReschedule: true,
    rescheduleMinDaysBefore: 7,
    rescheduleFeePercent: 0,
  },
  MEDIA_COVERAGE: {
    freeCancelDaysBefore: 14,
    partialRefundDaysBefore: 7,
    partialRefundPercent: 50,
    lateCancelRefundPercent: 20,
    vendorFaultRefundPercent: 100,
    allowReschedule: true,
    rescheduleMinDaysBefore: 7,
    rescheduleFeePercent: 5,
  },
  BEAUTY_MAKEUP: {
    freeCancelDaysBefore: 10,
    partialRefundDaysBefore: 4,
    partialRefundPercent: 50,
    lateCancelRefundPercent: 0,
    vendorFaultRefundPercent: 100,
    allowReschedule: true,
    rescheduleMinDaysBefore: 5,
    rescheduleFeePercent: 0,
  },
  FLORAL_DECOR: {
    freeCancelDaysBefore: 14,
    partialRefundDaysBefore: 5,
    partialRefundPercent: 40,
    lateCancelRefundPercent: 0,
    vendorFaultRefundPercent: 100,
    allowReschedule: true,
    rescheduleMinDaysBefore: 7,
    rescheduleFeePercent: 5,
  },
  CATERING: {
    freeCancelDaysBefore: 14,
    partialRefundDaysBefore: 5,
    partialRefundPercent: 50,
    lateCancelRefundPercent: 0,
    vendorFaultRefundPercent: 100,
    allowReschedule: true,
    rescheduleMinDaysBefore: 7,
    rescheduleFeePercent: 10,
  },
  ZAFAA_SOUND: {
    freeCancelDaysBefore: 10,
    partialRefundDaysBefore: 3,
    partialRefundPercent: 50,
    lateCancelRefundPercent: 0,
    vendorFaultRefundPercent: 100,
    allowReschedule: true,
    rescheduleMinDaysBefore: 5,
    rescheduleFeePercent: 0,
  },
};

export function buildFrozenCancellationPolicy(
  category: ServiceCategoryId,
  capturedAt: string,
  override?: Partial<CancellationPolicyTier>
): CancellationPolicySnapshot {
  const base = DEFAULT_CANCELLATION_POLICIES_BY_CATEGORY[category];
  const merged: CancellationPolicyTier = {
    freeCancelDaysBefore: override?.freeCancelDaysBefore ?? base.freeCancelDaysBefore,
    partialRefundDaysBefore: override?.partialRefundDaysBefore ?? base.partialRefundDaysBefore,
    partialRefundPercent: override?.partialRefundPercent ?? base.partialRefundPercent,
    lateCancelRefundPercent: override?.lateCancelRefundPercent ?? base.lateCancelRefundPercent,
    vendorFaultRefundPercent: override?.vendorFaultRefundPercent ?? base.vendorFaultRefundPercent,
    allowReschedule: override?.allowReschedule ?? base.allowReschedule,
    rescheduleMinDaysBefore: override?.rescheduleMinDaysBefore ?? base.rescheduleMinDaysBefore,
    rescheduleFeePercent: override?.rescheduleFeePercent ?? base.rescheduleFeePercent,
  };

  const summaryAr = `إلغاء مجاني (100%) قبل الموعد بـ ${merged.freeCancelDaysBefore} يوماً، واسترداد ${merged.partialRefundPercent}% حتى ${merged.partialRefundDaysBefore} يوماً، واسترداد ${merged.lateCancelRefundPercent}% بعد ذلك؛ واسترداد ${merged.vendorFaultRefundPercent}% عند تعذر المورد.`;

  return {
    ...merged,
    category,
    policyVersion: 'v1.0-cairo',
    summaryAr,
    capturedAt,
  };
}

export function diffDaysCairo(eventDateIso: string, nowIso: string): number {
  const eventDay = new Date(`${eventDateIso.slice(0, 10)}T00:00:00+02:00`).getTime();
  const nowDay = new Date(`${nowIso.slice(0, 10)}T00:00:00+02:00`).getTime();
  return Math.floor((eventDay - nowDay) / (24 * 60 * 60 * 1000));
}

export interface CancellationEvaluationInput {
  policy: CancellationPolicyTier;
  eventDateCairo: string;
  nowIso: string;
  bookingStatus: BookingStatus;
  initiatorRole: 'CUSTOMER' | 'VENDOR' | 'ADMIN';
  reasonCategory: 'CUSTOMER_CHANGE_MIND' | 'VENDOR_UNAVAILABLE' | 'FORCE_MAJEURE' | 'POLICY_BREACH';
  capturedOnlineEgp: number;
}

export interface CancellationEvaluationOutput {
  allowed: boolean;
  errorCode?: string;
  targetBookingStatus: 'CANCELLED_CUSTOMER' | 'CANCELLED_VENDOR';
  daysUntilEvent: number;
  refundPercent: number;
  calculatedRefundEgp: number;
  retainedPlatformAndVendorEgp: number;
  reverseCommission: boolean;
  policyRuleAppliedAr: string;
}

export function evaluateCancellationOutcome(
  input: CancellationEvaluationInput
): CancellationEvaluationOutput {
  const daysUntilEvent = diffDaysCairo(input.eventDateCairo, input.nowIso);

  if (
    input.bookingStatus === 'COMPLETED' ||
    input.bookingStatus === 'CANCELLED_CUSTOMER' ||
    input.bookingStatus === 'CANCELLED_VENDOR'
  ) {
    return {
      allowed: false,
      errorCode: 'TERMINAL_BOOKING_STATE',
      targetBookingStatus: 'CANCELLED_CUSTOMER',
      daysUntilEvent,
      refundPercent: 0,
      calculatedRefundEgp: 0,
      retainedPlatformAndVendorEgp: input.capturedOnlineEgp,
      reverseCommission: false,
      policyRuleAppliedAr: 'لا يمكن إلغاء حجز في حالة نهائية.',
    };
  }

  // Pending / Awaiting deposit bookings always refund 100% of any online capture
  if (
    input.bookingStatus === 'PENDING_VENDOR' ||
    input.bookingStatus === 'AWAITING_DEPOSIT'
  ) {
    return {
      allowed: true,
      targetBookingStatus:
        input.initiatorRole === 'CUSTOMER' ? 'CANCELLED_CUSTOMER' : 'CANCELLED_VENDOR',
      daysUntilEvent,
      refundPercent: 100,
      calculatedRefundEgp: input.capturedOnlineEgp,
      retainedPlatformAndVendorEgp: 0,
      reverseCommission: true,
      policyRuleAppliedAr: 'إلغاء قبل التأكيد النهائي: استرداد كامل 100% من المدفوع إلكترونياً.',
    };
  }

  // Vendor cancellation, vendor unavailability, policy breach, or force majeure -> 100% customer refund
  if (
    input.initiatorRole === 'VENDOR' ||
    input.reasonCategory === 'VENDOR_UNAVAILABLE' ||
    input.reasonCategory === 'FORCE_MAJEURE' ||
    input.reasonCategory === 'POLICY_BREACH'
  ) {
    const pct = input.policy.vendorFaultRefundPercent;
    const refundEgp = Math.round((input.capturedOnlineEgp * pct) / 100);
    return {
      allowed: true,
      targetBookingStatus:
        input.initiatorRole === 'CUSTOMER' ? 'CANCELLED_CUSTOMER' : 'CANCELLED_VENDOR',
      daysUntilEvent,
      refundPercent: pct,
      calculatedRefundEgp: refundEgp,
      retainedPlatformAndVendorEgp: Math.max(0, input.capturedOnlineEgp - refundEgp),
      reverseCommission: refundEgp > 0,
      policyRuleAppliedAr: `إلغاء بمسؤولية المورد/القوة القاهرة (${input.reasonCategory}): استرداد ${pct}% للعميل.`,
    };
  }

  // Customer-initiated cancellation on CONFIRMED / IN_PROGRESS booking -> check timing tiers
  let refundPercent = input.policy.lateCancelRefundPercent;
  let ruleAr = `إلغاء متأخر من العميل (متبقي ${daysUntilEvent} يوم): نسبة استرداد ${refundPercent}%.`;

  if (daysUntilEvent >= input.policy.freeCancelDaysBefore) {
    refundPercent = 100;
    ruleAr = `إلغاء مجاني مبكر من العميل (>= ${input.policy.freeCancelDaysBefore} يوماً): استرداد كامل 100%.`;
  } else if (daysUntilEvent >= input.policy.partialRefundDaysBefore) {
    refundPercent = input.policy.partialRefundPercent;
    ruleAr = `إلغاء في نافذة الاسترداد الجزئي (>= ${input.policy.partialRefundDaysBefore} يوماً): استرداد ${refundPercent}%.`;
  }

  const calculatedRefundEgp = Math.round((input.capturedOnlineEgp * refundPercent) / 100);
  return {
    allowed: true,
    targetBookingStatus: 'CANCELLED_CUSTOMER',
    daysUntilEvent,
    refundPercent,
    calculatedRefundEgp,
    retainedPlatformAndVendorEgp: Math.max(0, input.capturedOnlineEgp - calculatedRefundEgp),
    reverseCommission: calculatedRefundEgp > 0,
    policyRuleAppliedAr: ruleAr,
  };
}
