import type { ProductDecisionRecord } from './entities.ts';

/**
 * Separated Lifecycle State Machines (Phase 3)
 * Strict isolation between Booking, Payment, Resource Hold, Refund, Dispute, Settlement, and Product Decisions.
 */

export const BOOKING_STATUSES = [
  'PENDING_VENDOR',
  'AWAITING_DEPOSIT',
  'ADMIN_REVIEW_REQUIRED',
  'CONFIRMED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED_CUSTOMER',
  'CANCELLED_VENDOR',
  'DISPUTED',
] as const;

export type BookingLifecycleStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = ['PENDING', 'CAPTURED', 'FAILED', 'VOIDED'] as const;
export type PaymentLifecycleStatus = (typeof PAYMENT_STATUSES)[number];

export const RESOURCE_HOLD_STATUSES = ['ACTIVE', 'CONVERTED', 'EXPIRED', 'RELEASED'] as const;
export type ResourceHoldLifecycleStatus = (typeof RESOURCE_HOLD_STATUSES)[number];

export const REFUND_STATUSES = ['REQUESTED', 'APPROVED', 'PROCESSED', 'REJECTED'] as const;
export type RefundLifecycleStatus = (typeof REFUND_STATUSES)[number];

export const DISPUTE_STATUSES = [
  'NONE',
  'OPEN',
  'UNDER_INVESTIGATION',
  'RESOLVED_CUSTOMER',
  'RESOLVED_VENDOR',
  'CLOSED',
] as const;
export type DisputeLifecycleStatus = (typeof DISPUTE_STATUSES)[number];

export const SETTLEMENT_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'DISBURSED',
  'FAILED',
] as const;
export type SettlementLifecycleStatus = (typeof SETTLEMENT_STATUSES)[number];

export const PRODUCT_DECISION_STATUSES = [
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
] as const;
export type ProductDecisionStatus = (typeof PRODUCT_DECISION_STATUSES)[number];

export const TERMINAL_BOOKING_STATUSES = new Set<BookingLifecycleStatus>([
  'COMPLETED',
  'CANCELLED_CUSTOMER',
  'CANCELLED_VENDOR',
]);

export const ALLOWED_BOOKING_TRANSITIONS: Record<
  BookingLifecycleStatus,
  BookingLifecycleStatus[]
> = {
  PENDING_VENDOR: [
    'AWAITING_DEPOSIT',
    'CONFIRMED',
    'ADMIN_REVIEW_REQUIRED',
    'CANCELLED_CUSTOMER',
    'CANCELLED_VENDOR',
    'DISPUTED',
  ],
  AWAITING_DEPOSIT: [
    'CONFIRMED',
    'ADMIN_REVIEW_REQUIRED',
    'CANCELLED_CUSTOMER',
    'CANCELLED_VENDOR',
    'DISPUTED',
  ],
  ADMIN_REVIEW_REQUIRED: [
    'CONFIRMED',
    'AWAITING_DEPOSIT',
    'CANCELLED_CUSTOMER',
    'CANCELLED_VENDOR',
    'DISPUTED',
  ],
  CONFIRMED: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED_CUSTOMER', 'CANCELLED_VENDOR', 'DISPUTED'],
  IN_PROGRESS: ['COMPLETED', 'DISPUTED'],
  COMPLETED: [],
  CANCELLED_CUSTOMER: [],
  CANCELLED_VENDOR: [],
  DISPUTED: ['CONFIRMED', 'COMPLETED', 'CANCELLED_CUSTOMER', 'CANCELLED_VENDOR'],
};

export function isBookingTransitionAllowed(
  from: BookingLifecycleStatus,
  to: BookingLifecycleStatus
): boolean {
  if (from === to) return false;
  return ALLOWED_BOOKING_TRANSITIONS[from]?.includes(to) ?? false;
}

export const BOOKING_STATUS_LABELS_AR: Record<BookingLifecycleStatus, string> = {
  PENDING_VENDOR: 'بانتظار موافقة المورد',
  AWAITING_DEPOSIT: 'بانتظار سداد العربون',
  ADMIN_REVIEW_REQUIRED: 'يتطلب مراجعة الإدارة',
  CONFIRMED: 'مؤكد',
  IN_PROGRESS: 'قيد التنفيذ',
  COMPLETED: 'مكتمل',
  CANCELLED_CUSTOMER: 'ملغي من العميل',
  CANCELLED_VENDOR: 'ملغي من المورد / النظام',
  DISPUTED: 'قيد النزاع',
};

export const RESOURCE_HOLD_STATUS_LABELS_AR: Record<ResourceHoldLifecycleStatus, string> = {
  ACTIVE: 'قفل نشط مؤقت',
  CONVERTED: 'تم التحويل لحجز',
  EXPIRED: 'منتهي الصلاحية',
  RELEASED: 'تم التحرير',
};

export const PRODUCT_DECISION_STATUS_LABELS_AR: Record<ProductDecisionStatus, string> = {
  PENDING: 'قيد الانتظار',
  UNDER_REVIEW: 'قيد المراجعة',
  APPROVED: 'معتمد',
  REJECTED: 'مرفوض',
};

export const ADJUSTMENT_STATUS_LABELS_AR: Record<
  'PENDING_CUSTOMER' | 'PENDING_VENDOR' | 'APPROVED' | 'REJECTED',
  string
> = {
  PENDING_CUSTOMER: 'بانتظار موافقة العميل',
  PENDING_VENDOR: 'بانتظار موافقة المورد',
  APPROVED: 'معتمد ومطبّق',
  REJECTED: 'مرفوض',
};

export const QUOTATION_STATUS_LABELS_AR: Record<
  'REQUESTED' | 'DRAFT' | 'SENT' | 'ACCEPTED' | 'EXPIRED' | 'REJECTED',
  string
> = {
  REQUESTED: 'طلب مرسل للمورد',
  DRAFT: 'مسودة',
  SENT: 'تم إرسال التسعير',
  ACCEPTED: 'مقبول ومحوّل لحجز',
  EXPIRED: 'منتهي الصلاحية',
  REJECTED: 'مرفوض',
};

export const PAYMENT_STATUS_LABELS_AR: Record<PaymentLifecycleStatus, string> = {
  PENDING: 'بانتظار تأكيد البوابة (Webhook)',
  CAPTURED: 'محصّل ومؤكد',
  FAILED: 'فشل السداد',
  VOIDED: 'ملغي',
};

export const REFUND_STATUS_LABELS_AR: Record<RefundLifecycleStatus, string> = {
  REQUESTED: 'طلب استرداد',
  APPROVED: 'معتمد للاسترداد',
  PROCESSED: 'تم الاسترداد والقيد بالدفتر',
  REJECTED: 'مرفوض',
};

export const SETTLEMENT_STATUS_LABELS_AR: Record<SettlementLifecycleStatus, string> = {
  PENDING_APPROVAL: 'بانتظار اعتماد التسوية',
  APPROVED: 'تسوية معتمدة',
  DISBURSED: 'تم الصرف للمورد',
  FAILED: 'فشل الصرف',
};

export const DISPUTE_STATUS_LABELS_AR: Record<DisputeLifecycleStatus, string> = {
  NONE: 'لا يوجد نزاع',
  OPEN: 'شكوى / نزاع مفتوح',
  UNDER_INVESTIGATION: 'قيد التحقيق الإداري',
  RESOLVED_CUSTOMER: 'محلول لصالح العميل',
  RESOLVED_VENDOR: 'محلول لصالح المورد',
  CLOSED: 'مغلق',
};

/**
 * Canonical 10-Decision Governance Register for the Zagazig/Sharqia Wedding Marketplace.
 */
export function buildDefaultTenProductDecisions(nowIso: string): ProductDecisionRecord[] {
  return [
    {
      id: 'dec_01_zagazig_launch_scope',
      decisionNumber: 1,
      key: 'zagazig_launch_scope',
      commercialFeatureKey: 'CITY_ZAGAZIG_ACTIVE',
      titleAr: 'اعتماد نطاق الإطلاق الأول: الزقازيق والشرقية',
      descriptionAr: 'تفعيل الحجوزات والباقات داخل مدينة الزقازيق بمحافظة الشرقية بعملة EGP وتوقيت Africa/Cairo.',
      scope: 'CITY',
      scopeId: 'city_zagazig',
      status: 'APPROVED',
      valueJson: { enabled: true, currency: 'EGP', timezone: 'Africa/Cairo' },
      updatedByUserId: 'system_seed',
      updatedAt: nowIso,
    },
    {
      id: 'dec_02_direct_package_booking',
      decisionNumber: 2,
      key: 'direct_package_booking_enabled',
      commercialFeatureKey: 'DIRECT_BOOKING',
      titleAr: 'تفعيل الحجز المباشر للباقات المعتمدة',
      descriptionAr: 'السماح للعميل بالحجز المباشر عبر الباقات المعتمدة مع تجميد ذري للمورد (RESOURCE_HOLD).',
      scope: 'PLATFORM',
      scopeId: 'egypt',
      status: 'APPROVED',
      valueJson: {
        enabled: true,
        allowWithoutQuotation: true,
        paymentMode: 'SANDBOX_ONLY',
        livePaymentsEnabled: false,
        realCommissionsEnabled: false,
      },
      updatedByUserId: 'system_seed',
      updatedAt: nowIso,
    },
    {
      id: 'dec_03_custom_quotation_flow',
      decisionNumber: 3,
      key: 'custom_quotation_flow_enabled',
      commercialFeatureKey: 'QUOTATION_FLOW',
      titleAr: 'تفعيل مسار طلب عروض الأسعار المخصصة',
      descriptionAr: 'تمكين العملاء من طلب عرض سعر مخصص للخدمات غير الثابتة وتحويله لحجز عند القبول.',
      scope: 'PLATFORM',
      scopeId: 'egypt',
      status: 'APPROVED',
      valueJson: { enabled: true, maxValidDays: 14 },
      updatedByUserId: 'system_seed',
      updatedAt: nowIso,
    },
    {
      id: 'dec_04_atomic_hold_ttl',
      decisionNumber: 4,
      key: 'atomic_resource_hold_ttl',
      commercialFeatureKey: 'RESOURCE_HOLD_LOCKING',
      titleAr: 'مدة القفل المؤقت الذري للمورد (15 دقيقة)',
      descriptionAr: 'تحديد المهلة الافتراضية والحد الأقصى لتجميد الموعد أثناء الدفع أو القبول.',
      scope: 'PLATFORM',
      scopeId: 'egypt',
      status: 'APPROVED',
      valueJson: { defaultMinutes: 15, maxMinutes: 60 },
      updatedByUserId: 'system_seed',
      updatedAt: nowIso,
    },
    {
      id: 'dec_05_contact_visibility_policy',
      decisionNumber: 5,
      key: 'contact_visibility_policy',
      commercialFeatureKey: 'CONTACT_VISIBILITY',
      titleAr: 'حوكمة إظهار أرقام التواصل بعد التأكيد',
      descriptionAr: 'إخفاء أرقام الهاتف المباشرة بين العميل والمورد حتى تأكيد الحجز (CONFIRMED) لمنع التسرب خارج المنصة.',
      scope: 'PLATFORM',
      scopeId: 'egypt',
      status: 'APPROVED',
      valueJson: { revealAtStatuses: ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'], maskBeforeConfirm: true },
      updatedByUserId: 'system_seed',
      updatedAt: nowIso,
    },
    {
      id: 'dec_06_booking_adjustment_mutual_consent',
      decisionNumber: 6,
      key: 'booking_adjustment_mutual_consent',
      commercialFeatureKey: 'BOOKING_ADJUSTMENTS',
      titleAr: 'اشتراط الموافقة المتبادلة لتعديلات الحجز',
      descriptionAr: 'لا يُطبّق أي تعديل على الموعد أو المورد أو التكلفة إلا بموافقة الطرفين مع الحفاظ على Snapshot الأصلي.',
      scope: 'PLATFORM',
      scopeId: 'egypt',
      status: 'APPROVED',
      valueJson: { requireMutualApproval: true, preserveOriginalSnapshot: true },
      updatedByUserId: 'system_seed',
      updatedAt: nowIso,
    },
    {
      id: 'dec_07_venue_managed_addons_liability',
      decisionNumber: 7,
      key: 'venue_managed_addons_liability',
      commercialFeatureKey: 'VENUE_MANAGED_ADDONS',
      titleAr: 'مسؤولية القاعة عن الإضافات المُدارة خارجياً',
      descriptionAr: 'إلزام القاعة بالمسؤولية الكاملة أمام العميل عن أي إضافة تبيعها حتى لو نفّذها طرف خارجي.',
      scope: 'PLATFORM',
      scopeId: 'egypt',
      status: 'APPROVED',
      valueJson: { venueMustBeLiable: true },
      updatedByUserId: 'system_seed',
      updatedAt: nowIso,
    },
    {
      id: 'dec_08_tenth_ramadan_expansion',
      decisionNumber: 8,
      key: 'city_expansion_10th_ramadan',
      commercialFeatureKey: 'CITY_10TH_RAMADAN_ACTIVE',
      titleAr: 'توسع مدينة العاشر من رمضان التجاري',
      descriptionAr: 'قرار تفعيل الحجز التجاري المباشر لمدينة العاشر من رمضان (يتطلب اعتماد الإدارة العليا قبل التفعيل).',
      scope: 'CITY',
      scopeId: 'city_10th_ramadan',
      status: 'PENDING',
      valueJson: { enabled: false },
      updatedByUserId: 'system_seed',
      updatedAt: nowIso,
    },
    {
      id: 'dec_09_review_after_completion_only',
      decisionNumber: 9,
      key: 'review_after_completion_only',
      commercialFeatureKey: 'POST_COMPLETION_REVIEWS',
      titleAr: 'منع التقييم إلا بعد إتمام الخدمة فعلياً',
      descriptionAr: 'تقييد إضافة التقييمات للعميل صاحب الحجز فقط وبعد وصول الحجز إلى حالة COMPLETED.',
      scope: 'PLATFORM',
      scopeId: 'egypt',
      status: 'APPROVED',
      valueJson: { requiredStatus: 'COMPLETED', completionConfirmationWindowHours: 48 },
      updatedByUserId: 'system_seed',
      updatedAt: nowIso,
    },
    {
      id: 'dec_10_vendor_suspension_protection',
      decisionNumber: 10,
      key: 'vendor_suspension_booking_protection',
      commercialFeatureKey: 'VENDOR_SUSPENSION_POLICY',
      titleAr: 'سياسة حماية الحجوزات المؤكدة عند تعليق نشاط مورد',
      descriptionAr: 'منع الحجوزات الجديدة فور التعليق مع عدم الإلغاء التلقائي للحجوزات المؤكدة وإحالة المعلقة لمراجعة الإدارة.',
      scope: 'PLATFORM',
      scopeId: 'egypt',
      status: 'APPROVED',
      valueJson: { preserveConfirmed: true, flagPendingForAdminReview: true },
      updatedByUserId: 'system_seed',
      updatedAt: nowIso,
    },
  ];
}
