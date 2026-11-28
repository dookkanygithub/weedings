import React, { useState } from 'react';
import { Card } from '../design-system/components';

interface EntityDoc {
  name: string;
  collection: string;
  domain: 'IDENTITY' | 'CATALOG' | 'BOOKING' | 'FINANCE' | 'GOVERNANCE';
  domainAr: string;
  purposeAr: string;
  keyFields: string[];
  isolationRuleAr: string;
}

const ALL_24_ENTITIES: EntityDoc[] = [
  { name: 'USER', collection: '/users/{userId}', domain: 'IDENTITY', domainAr: 'الهوية والوصول', purposeAr: 'الملف العام والدور الأساسي بدون PII.', keyFields: ['id', 'displayName', 'primaryRole', 'governorateId', 'cityId'], isolationRuleAr: 'إنشاء ذاتي بدور CUSTOMER فقط + فصل PII' },
  { name: 'BUSINESS', collection: '/businesses/{businessId}', domain: 'IDENTITY', domainAr: 'الهوية والوصول', purposeAr: 'بيانات النشاط التجاري ومعدل العمولة.', keyFields: ['id', 'ownerUserId', 'tradeNameAr', 'verificationStatus', 'commissionRateBps'], isolationRuleAr: 'التحقق الإداري وتعديل العمولة للأدمن فقط' },
  { name: 'BUSINESS_MEMBER', collection: '/business_members/{biz_uid}', domain: 'IDENTITY', domainAr: 'الهوية والوصول', purposeAr: 'ربط حساب واحد بعدة أنشطة تجارية بصلاحيات وفروع محددة.', keyFields: ['businessId', 'userId', 'memberRole', 'permissions', 'allowedBranchIds'], isolationRuleAr: 'يتحقق الخادم والقواعد من status == ACTIVE' },
  { name: 'BRANCH', collection: '/branches/{branchId}', domain: 'IDENTITY', domainAr: 'الهوية والوصول', purposeAr: 'فروع النشاط داخل الزقازيق والشرقية والتوسع المستقبلي.', keyFields: ['id', 'businessId', 'governorateId', 'cityId', 'districtAr'], isolationRuleAr: 'مقيد بمالك النشاط أو الأدمن' },
  { name: 'LISTING', collection: '/listings/{listingId}', domain: 'CATALOG', domainAr: 'الكتالوج والموارد', purposeAr: 'العرض المنشور للعملاء بسعر ابتدائي EGP.', keyFields: ['id', 'businessId', 'branchId', 'category', 'startingPriceEgp'], isolationRuleAr: 'قراءة عامة للعروض ACTIVE فقط' },
  { name: 'SERVICE', collection: '/services/{serviceId}', domain: 'CATALOG', domainAr: 'الكتالوج والموارد', purposeAr: 'الخدمات الفردية المكونة للعرض.', keyFields: ['id', 'businessId', 'listingId', 'basePriceEgp', 'unitType'], isolationRuleAr: 'إدارة حصرية لمالك النشاط' },
  { name: 'PACKAGE', collection: '/packages/{packageId}', domain: 'CATALOG', domainAr: 'الكتالوج والموارد', purposeAr: 'باقة أفراح تشير لأحدث نسخة سعرية.', keyFields: ['id', 'businessId', 'listingId', 'currentVersionId'], isolationRuleAr: 'إدارة حصرية لمالك النشاط' },
  { name: 'PACKAGE_VERSION', collection: '/package_versions/{versionId}', domain: 'CATALOG', domainAr: 'الكتالوج والموارد', purposeAr: 'لقطة سعرية وشروط غير قابلة للتعديل بعد الإنشاء.', keyFields: ['id', 'packageId', 'versionNumber', 'priceEgp', 'depositPercent'], isolationRuleAr: 'غير قابل للتعديل أو الحذف (Immutable)' },
  { name: 'ADD_ON', collection: '/add_ons/{addOnId}', domain: 'CATALOG', domainAr: 'الكتالوج والموارد', purposeAr: 'إضافات اختيارية للباقة (كوشة، زفة، إضاءة).', keyFields: ['id', 'businessId', 'nameAr', 'priceEgp'], isolationRuleAr: 'إدارة حصرية لمالك النشاط' },
  { name: 'PACKAGE_ADD_ON', collection: '/package_add_ons/{mappingId}', domain: 'CATALOG', domainAr: 'الكتالوج والموارد', purposeAr: 'ربط الباقة بالإضافات المتاحة لها.', keyFields: ['id', 'packageId', 'addOnId', 'businessId'], isolationRuleAr: 'إدارة حصرية لمالك النشاط' },
  { name: 'RESOURCE', collection: '/resources/{resourceId}', domain: 'CATALOG', domainAr: 'الكتالوج والموارد', purposeAr: 'المورد القابل للحجز (قاعة، طاقم تصوير، معدات).', keyFields: ['id', 'businessId', 'branchId', 'resourceType', 'maxCapacity'], isolationRuleAr: 'تُربط الحجوزات بالمورد لمنع التضارب' },
  { name: 'RESOURCE_HOLD', collection: '/resource_holds/{holdId}', domain: 'BOOKING', domainAr: 'المناسبات والحجوزات', purposeAr: 'تجميد مؤقت للموعد بتوقيت Africa/Cairo.', keyFields: ['id', 'resourceId', 'startAtCairo', 'endAtCairo', 'expiresAt'], isolationRuleAr: 'محصور بحامل القفل أو أعضاء النشاط' },
  { name: 'EVENT', collection: '/events/{eventId}', domain: 'BOOKING', domainAr: 'المناسبات والحجوزات', purposeAr: 'مناسبة العميل (فرح، خطوبة، كتب كتاب).', keyFields: ['id', 'customerId', 'eventType', 'eventDateCairo', 'estimatedGuests'], isolationRuleAr: 'قراءة وتعديل لصاحب المناسبة والأدمن فقط' },
  { name: 'BOOKING', collection: '/bookings/{bookingId}', domain: 'BOOKING', domainAr: 'المناسبات والحجوزات', purposeAr: 'عقد الحجز بين العميل والنشاط التجاري.', keyFields: ['id', 'eventId', 'customerId', 'businessId', 'totalEgp', 'status'], isolationRuleAr: 'قفل الحالات النهائية COMPLETED/CANCELLED' },
  { name: 'BOOKING_ADJUSTMENT', collection: '/booking_adjustments/{id}', domain: 'BOOKING', domainAr: 'المناسبات والحجوزات', purposeAr: 'تعديلات ما بعد الحجز (زيادة معازيم، خصم).', keyFields: ['id', 'bookingId', 'businessId', 'amountDeltaEgp', 'status'], isolationRuleAr: 'مقيد بعضوية النشاط والموافقة' },
  { name: 'QUOTATION', collection: '/quotations/{quotationId}', domain: 'BOOKING', domainAr: 'المناسبات والحجوزات', purposeAr: 'عرض سعر مخصص مرسل للعميل.', keyFields: ['id', 'customerId', 'businessId', 'quotedTotalEgp', 'validUntilCairo'], isolationRuleAr: 'معزول بين العميل والنشاط المعني فقط' },
  { name: 'PAYMENT', collection: '/payments/{paymentId}', domain: 'FINANCE', domainAr: 'المالية والدفتر', purposeAr: 'مدفوعات العربون والرصيد بالجنيه المصري EGP.', keyFields: ['id', 'bookingId', 'customerId', 'businessId', 'amountEgp', 'method'], isolationRuleAr: 'كتابة الخادم والأدمن فقط' },
  { name: 'REFUND', collection: '/refunds/{refundId}', domain: 'FINANCE', domainAr: 'المالية والدفتر', purposeAr: 'طلبات واستحقاقات الاسترداد.', keyFields: ['id', 'paymentId', 'bookingId', 'amountEgp', 'status'], isolationRuleAr: 'الطلب للعميل والاعتماد للأدمن فقط' },
  { name: 'COMMISSION', collection: '/commissions/{commissionId}', domain: 'FINANCE', domainAr: 'المالية والدفتر', purposeAr: 'عمولة المنصة المحسوبة على كل حجز.', keyFields: ['id', 'bookingId', 'businessId', 'commissionAmountEgp', 'netVendorEgp'], isolationRuleAr: 'قراءة لمالك النشاط والأدمن فقط' },
  { name: 'SETTLEMENT', collection: '/settlements/{settlementId}', domain: 'FINANCE', domainAr: 'المالية والدفتر', purposeAr: 'دفعات التسوية الدورية لمستحقات المورد.', keyFields: ['id', 'businessId', 'totalNetEgp', 'status'], isolationRuleAr: 'اعتماد الصرف للأدمن فقط' },
  { name: 'FINANCIAL_LEDGER', collection: '/financial_ledger/{ledgerId}', domain: 'FINANCE', domainAr: 'المالية والدفتر', purposeAr: 'دفتر أستاذ مالي مزدوج غير قابل للتعديل.', keyFields: ['id', 'businessId', 'entryType', 'direction', 'amountEgp', 'idempotencyKey'], isolationRuleAr: 'Append-Only: يمنع التحديث والحذف تماماً' },
  { name: 'PRODUCT_DECISIONS', collection: '/product_decisions/{id}', domain: 'GOVERNANCE', domainAr: 'الحوكمة والتدقيق', purposeAr: 'إعدادات المنتج وتوسع المدن والمحافظات.', keyFields: ['id', 'key', 'scope', 'scopeId', 'valueJson'], isolationRuleAr: 'التعديل لمدير النظام الأعلى SUPER_ADMIN' },
  { name: 'NOTIFICATIONS', collection: '/notifications/{id}', domain: 'GOVERNANCE', domainAr: 'الحوكمة والتدقيق', purposeAr: 'إشعارات داخل التطبيق والبريد أو البديل المحلي.', keyFields: ['id', 'recipientId', 'channel', 'isRead'], isolationRuleAr: 'يحدّث المستلم حقل isRead فقط' },
  { name: 'AUDIT_LOG', collection: '/audit_logs/{logId}', domain: 'GOVERNANCE', domainAr: 'الحوكمة والتدقيق', purposeAr: 'سجل التدقيق الأمني لعمليات السماح والرفض (403) وانتقالات الحالات.', keyFields: ['id', 'actorUserId', 'action', 'previousState', 'newState', 'outcome'], isolationRuleAr: 'غير قابل للتعديل أو الحذف (Immutable)' },
  { name: 'MEDIA_ASSET', collection: '/media_assets/{mediaId}', domain: 'CATALOG', domainAr: 'الكتالوج والموارد', purposeAr: 'وسائط الصور والفيديو المخزنة والمفحوصة على الخادم.', keyFields: ['id', 'businessId', 'targetType', 'targetId', 'mimeType', 'storagePath'], isolationRuleAr: 'تحقق Magic Bytes + قيود الحجم + صلاحية النشاط' },
  { name: 'REVIEW', collection: '/reviews/{reviewId}', domain: 'BOOKING', domainAr: 'المناسبات والحجوزات', purposeAr: 'تقييمات موثقة محصورة حصرياً بالحجوزات المكتملة (COMPLETED).', keyFields: ['id', 'bookingId', 'listingId', 'customerId', 'rating', 'createdAt'], isolationRuleAr: 'مقيد بحالة COMPLETED وصاحب الحجز فقط' },
];

export function SchemaExplorerSection() {
  const [domainFilter, setDomainFilter] = useState<'ALL' | EntityDoc['domain']>('ALL');

  const filtered =
    domainFilter === 'ALL'
      ? ALL_24_ENTITIES
      : ALL_24_ENTITIES.filter((e) => e.domain === domainFilter);

  return (
    <section id="schema" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E0D8] pb-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#9A7B3E]">
            02. مخطط قاعدة البيانات (Cloud Firestore)
          </p>
          <h2 className="font-display text-3xl font-bold text-[#1C1917]">
            الكيانات الـ 26 والفصل بين الهوية والكتالوج والحجوزات والمالية والتقييمات
          </h2>
          <p className="text-sm text-[#57534E] max-w-2xl leading-relaxed">
            تصميم معياري يفصل البيانات الشخصية الحساسة (Split PII subcollection) ويدعم
            العملة <span className="font-mono">EGP</span> والتوقيت{' '}
            <span className="font-mono">Africa/Cairo</span> والتوسع الجغرافي عبر{' '}
            <span className="font-mono">governorateId / cityId</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3F1ED] border border-[#E5E0D8] rounded-lg">
          {(
            [
              { id: 'ALL', label: 'الكل (26)' },
              { id: 'IDENTITY', label: 'الهوية والأعمال' },
              { id: 'CATALOG', label: 'الكتالوج والوسائط' },
              { id: 'BOOKING', label: 'الحجوزات والتقييمات' },
              { id: 'FINANCE', label: 'المالية' },
              { id: 'GOVERNANCE', label: 'الحوكمة' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDomainFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                domainFilter === tab.id
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((entity) => (
          <Card key={entity.name} className="flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-[#57534E]">
                <span>{entity.domainAr}</span>
                <span className="font-mono text-[11px] dir-ltr">{entity.collection}</span>
              </div>
              <h3 className="font-mono text-base font-bold text-[#1C1917]">{entity.name}</h3>
              <p className="text-sm text-[#57534E] leading-relaxed">{entity.purposeAr}</p>
            </div>

            <div className="pt-3 border-t border-[#E5E0D8] space-y-2">
              <div className="text-xs font-mono text-[#1C1917] break-words">
                {entity.keyFields.join(' · ')}
              </div>
              <div className="text-xs font-semibold text-[#0F4C3A]">{entity.isolationRuleAr}</div>
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}
