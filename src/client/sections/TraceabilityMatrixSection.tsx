import React from 'react';
import { DataTable, type TableColumn } from '../design-system/components';

interface TraceRow {
  req: string;
  implementation: string;
  database: string;
  api: string;
  ui: string;
  test: string;
  status: string;
}

const PHASE_1_MATRIX: TraceRow[] = [
  {
    req: 'هيكل معياري ونظام تصميم RTL',
    implementation: 'src/domain/* + src/client/design-system/*',
    database: '—',
    api: '/api/v1/health',
    ui: 'DesignSystemShowcase',
    test: 'tsc + vite build',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'مخطط Firestore (24 كيان + فهارس)',
    implementation: 'src/domain/entities.ts + firebase-blueprint.json',
    database: 'firestore.indexes.json (24 collections)',
    api: 'IDataRepository',
    ui: 'SchemaExplorerSection',
    test: 'ESLint Rules + Blueprint',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'المصادقة وتعدد الأنشطة (BUSINESS_MEMBER)',
    implementation: 'AuthContext.tsx + rbac.ts',
    database: '/users + /users/private + /business_members',
    api: 'POST /auth/sync · GET /auth/me',
    ui: 'AuthAndRbacPortal',
    test: 'tests/rbacFivePoint.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'التحقق الخماسي على الخادم (403)',
    implementation: 'rbacFivePoint.ts (5 Gates)',
    database: '/audit_logs (Immutable)',
    api: '/bookings · /businesses · /admin/decisions',
    ui: 'فاحص المسارات الحي',
    test: 'tests/rbacFivePoint.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'قواعد أمان Firestore + Rate Limit + Zod',
    implementation: 'firestore.rules + rateLimit.ts + validateInput.ts',
    database: 'Deployed Rules via DeployRules',
    api: 'All /api/v1/* routes',
    ui: 'ErrorBoundary + Alerts',
    test: 'eslint + vitest',
    status: 'مكتمل ومنشور',
  },
  {
    req: 'الكيان التجاري والخدمات (Photographer vs Media Coverage)',
    implementation: 'catalogRouter.ts + constants.ts',
    database: '/businesses + /branches + /listings + /services',
    api: 'POST/PATCH /branches · /listings · /services',
    ui: 'VendorCatalogWorkspace',
    test: 'tests/phase2CatalogAndAvailability.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'الباقات والإصدارات التاريخية غير القابلة للتعديل',
    implementation: 'catalogRouter.ts + dataRepository.ts',
    database: '/packages + /package_versions (Immutable)',
    api: 'POST/PATCH /packages · GET /versions',
    ui: 'VendorCatalogWorkspace',
    test: 'tests/phase2CatalogAndAvailability.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'الإضافات وسلسلة مسؤولية القاعة (Venue-Managed Add-ons)',
    implementation: 'validation.ts + catalogRouter.ts',
    database: '/add_ons + /package_add_ons',
    api: 'POST /add-ons · POST /packages/:id/add-ons',
    ui: 'MarketplaceSearchSection + VendorCatalogWorkspace',
    test: 'tests/phase2CatalogAndAvailability.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'الموارد المستقلة ومحرك التوافر بتوقيت القاهرة',
    implementation: 'src/domain/availability.ts',
    database: '/resources + /resource_holds',
    api: 'POST/PATCH /resources · GET /resources/:id/availability',
    ui: 'MarketplaceSearchSection + VendorCatalogWorkspace',
    test: 'tests/phase2CatalogAndAvailability.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'رفع الوسائط والبحث المنظم المصفّى',
    implementation: 'mediaStorage.ts + catalogRouter.ts',
    database: '/media_assets + firestore.indexes.json',
    api: 'POST/DELETE /media · GET /search',
    ui: 'MarketplaceSearchSection + VendorCatalogWorkspace',
    test: 'tests/phase2CatalogAndAvailability.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'القفل المؤقت الذري (RESOURCE_HOLD) وتحرير المنتهي',
    implementation: 'dataRepository.ts (mutex/tx) + stateMachines.ts',
    database: '/resource_holds (idempotencyKey + EXPIRED)',
    api: 'POST /holds · /release · /admin/holds/sweep-expired',
    ui: 'WeddingDashboardSection + AdminGovernanceSection',
    test: 'tests/phase3BookingLifecycle.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'مسارا الحجز (مباشر + عرض سعر) وفصل دورات الحالات',
    implementation: 'bookingAndLifecycleRouter.ts + stateMachines.ts',
    database: '/bookings + /quotations + /audit_logs',
    api: 'POST /bookings/direct · /quotations · /accept · PATCH /status',
    ui: 'WeddingDashboardSection',
    test: 'tests/phase3BookingLifecycle.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'النسخة المجمدة (Snapshot) + التعديلات بموافقة الطرفين',
    implementation: 'bookingAndLifecycleRouter.ts + dataRepository.ts',
    database: '/bookings (agreementSnapshot) + /booking_adjustments',
    api: 'PATCH /snapshot (403) · POST /adjustments · /respond',
    ui: 'WeddingDashboardSection',
    test: 'tests/phase3BookingLifecycle.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'مشروع الزفاف (EVENT) متعدد الحجوزات ولوحة الميزانية',
    implementation: 'bookingAndLifecycleRouter.ts',
    database: '/events + /bookings (eventId)',
    api: 'POST /events · GET /events · GET /events/:id/dashboard',
    ui: 'WeddingDashboardSection',
    test: 'tests/phase3BookingLifecycle.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'تعليق النشاط + سجل القرارات الـ 10 + التواصل والتقييمات',
    implementation: 'notificationAndGovernance.ts + bookingAndLifecycleRouter.ts',
    database: '/businesses + /product_decisions + /notifications + /reviews',
    api: 'POST /suspend · PATCH /decisions/:id/status · GET /contact · POST /reviews',
    ui: 'AdminGovernanceSection + WeddingDashboardSection',
    test: 'tests/phase3BookingLifecycle.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'الدفتر المالي Append-Only وفصل الإلكتروني عن المباشر',
    implementation: 'dataRepository.ts + paymentAdapter.ts',
    database: '/financial_ledger + /payments + /commissions',
    api: 'GET /finance-summary · POST /payments/direct-record · /ledger/reverse · PATCH/DELETE (403)',
    ui: 'FinancialAndCompletionSection',
    test: 'tests/phase4FinancialAndCompletion.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'محول الدفع (Sandbox Mode) + Webhook موقع + Idempotency',
    implementation: 'paymentAdapter.ts + financeAndCompletionRouter.ts',
    database: '/payments + /financial_ledger (idempotencyKey)',
    api: 'POST /sandbox-intent · /client-return · /webhooks/payments/sandbox',
    ui: 'FinancialAndCompletionSection',
    test: 'tests/phase4FinancialAndCompletion.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'سياسات الإلغاء المجمدة، إعادة الجدولة، والاسترداد الكلي/الجزئي',
    implementation: 'cancellationPolicy.ts + financeAndCompletionRouter.ts',
    database: '/bookings (cancellationPolicy) + /refunds',
    api: 'POST /cancel · /reschedule · /refunds · /refunds/:id/process',
    ui: 'FinancialAndCompletionSection',
    test: 'tests/phase4FinancialAndCompletion.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'نافذة إثبات الإتمام، منع التلقائي عند النزاع، وفصل التسوية',
    implementation: 'financeAndCompletionRouter.ts + AdminGovernanceSection',
    database: '/bookings (completionProof) + /settlements + /reviews',
    api: 'POST /completion/vendor-submit · /customer-confirm · /disputes · /sweep-completion-window · /admin/settlements',
    ui: 'FinancialAndCompletionSection + AdminGovernanceSection',
    test: 'tests/phase4FinancialAndCompletion.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'المراجعة الأمنية وعزل الموظفين والأداء والتجاوب (Phase 5)',
    implementation: 'rbacFivePoint.ts + rbac.ts + App.tsx + mediaStorage.ts',
    database: '/business_members + /media_assets + /audit_logs',
    api: 'جميع مسارات /api/v1/*',
    ui: 'Zero dead links · RTL · EGP · Cairo',
    test: 'tests/phase5FullQaAndSecurity.test.ts',
    status: 'مكتمل ومختبر',
  },
  {
    req: 'استراتيجية النسخ الاحتياطي وتكامل التوثيق العشرة',
    implementation: 'README + ARCHITECTURE + DATABASE_SCHEMA + BUSINESS_RULES + API_DOCUMENTATION + SECURITY + TESTING + DEPLOYMENT + DECISION_REGISTER + IMPLEMENTATION_STATUS',
    database: 'Firestore Export/PITR + Restore Verification Plan',
    api: '—',
    ui: 'TraceabilityMatrixSection',
    test: 'tests/phase5FullQaAndSecurity.test.ts + eslint + build',
    status: 'مكتمل وموثق',
  },
];

export function TraceabilityMatrixSection() {
  const columns: TableColumn<TraceRow>[] = [
    { key: 'req', header: 'المتطلب (Requirement)', render: (r) => <span className="font-semibold">{r.req}</span> },
    { key: 'impl', header: 'التنفيذ', render: (r) => <span className="font-mono text-xs dir-ltr inline-block">{r.implementation}</span> },
    { key: 'db', header: 'قاعدة البيانات', render: (r) => <span className="font-mono text-xs dir-ltr inline-block">{r.database}</span> },
    { key: 'api', header: 'API', render: (r) => <span className="font-mono text-xs dir-ltr inline-block">{r.api}</span> },
    { key: 'test', header: 'الاختبار', render: (r) => <span className="font-mono text-xs dir-ltr inline-block">{r.test}</span> },
    { key: 'status', header: 'الحالة', render: (r) => <span className="text-xs font-bold text-[#0F4C3A]">{r.status}</span> },
  ];

  return (
    <section id="traceability" className="space-y-6">
      <div className="space-y-2 border-b border-[#E5E0D8] pb-6">
        <p className="text-xs font-semibold text-[#9A7B3E]">
          05. مصفوفة التتبع والقبول (IMPLEMENTATION_STATUS.md)
        </p>
        <h2 className="font-display text-3xl font-bold text-[#1C1917]">
          توثيق مخرجات المراحل 1 إلى 5 والاعتماد النهائي
        </h2>
      </div>

      <DataTable
        columns={columns}
        rows={PHASE_1_MATRIX}
        keyExtractor={(r) => r.req}
      />
    </section>
  );
}
