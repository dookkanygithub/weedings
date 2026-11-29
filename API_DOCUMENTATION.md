# توثيق واجهات البرمجة (API_DOCUMENTATION.md)

جميع مسارات الخادم تقع تحت البادئة `/api/v1` وتلتزم بثوابت المنصة: العملة `EGP` (أرقام صحيحة)، المنطقة الزمنية `Africa/Cairo`، والتحقق الصارم عبر `Zod .strict()`.

---

## 1. نقاط النهاية العامة (Public Discovery & Availability)
- `GET /api/v1/health` — حالة الخادم، نطاق الإطلاق الإقليمي، وإعدادات المصادقة.
- `GET /api/v1/search` — بحث السوق مع فلترة المدينة/الفئة/السعر وفحص التوافر الحقيقي عبر `checkResourceAvailability`.
- `GET /api/v1/listings/:listingId/details` — تفاصيل العرض، الباقات بالإصدار الحالي، الإضافات بسلسلة المسؤولية، الموارد، والوسائط.
- `GET /api/v1/resources/:resourceId/availability` — فحص توافر مورد معين في تاريخ ووقت محددين بتوقيت القاهرة.
- `GET /api/v1/listings/:listingId/reviews` — عرض التقييمات الموثقة بعد إتمام الحجز.
- `GET /api/v1/media/files/:businessId/:fileName` — خدمة ملفات الوسائط مع عزل المسار.

---

## 2. المصادقة والعضويات والكتالوج (Phases 1–2)
- `POST /api/v1/auth/sync`، `GET /api/v1/auth/me`، `GET/POST /api/v1/businesses*`، `GET/POST /api/v1/businesses/:id/members`
- إدارة الفروع، العروض، الخدمات (`PHOTOGRAPHER` vs `MEDIA_COVERAGE`)، الباقات وإصداراتها التاريخية (`PATCH /packages/:id` ينشئ إصداراً جديداً)، الإضافات وسلسلة مسؤولية القاعات، الموارد المستقلة، والوسائط.

---

## 3. القفل المؤقت الذري، الحجوزات، عروض الأسعار، والمناسبات (Phase 3)
- `POST /api/v1/holds`، `POST /api/v1/holds/:id/release`، `POST /api/v1/admin/holds/sweep-expired`
- `GET/POST /api/v1/events`، `GET /api/v1/events/:id/dashboard` (لوحة زفافي)
- `POST /api/v1/bookings/direct`، `GET/POST/PATCH/POST /api/v1/quotations*`
- `PATCH /api/v1/bookings/:id/status`، `PATCH /api/v1/bookings/:id/snapshot` (`403`)
- `GET/POST /api/v1/bookings/:id/adjustments`، `POST /api/v1/bookings/:id/adjustments/:adjId/respond`
- `GET /api/v1/bookings/:id/contact`، `POST /api/v1/bookings/:id/reviews`

---

## 4. المدفوعات التجريبية، الدفتر المالي، الإلغاء، الاسترداد، الاكتمال والتسويات (Phase 4)

| المسار | الطريقة | الصلاحية / المصادقة | الوصف والضوابط |
| :--- | :--- | :--- | :--- |
| `/bookings/:bookingId/payments/sandbox-intent` | `POST` | صاحب الحجز + بريد مفعّل | إنشاء نية دفع `SANDBOX` (`403` لوضع `LIVE` قبل اعتماد `dec_02`؛ يرفض أي حقول بطاقات) |
| `/bookings/:bookingId/payments/direct-record` | `POST` | `BOOKING_MANAGE_BUSINESS` | توثيق سداد مباشر للمورد خارج المنصة (`DIRECT_OFF_PLATFORM` + قيد `OFF_PLATFORM_DIRECT_RECORD`) |
| `/bookings/:bookingId/payments` و`/finance-summary` | `GET` | `BOOKING_READ_OWN` | عرض المدفوعات، الاستردادات، العمولة، قيود الدفتر، والملخص المالي المفصول القنوات |
| `/payments/:paymentId/client-return` | `POST` | `BOOKING_READ_OWN` | تسجيل عودة العميل من صفحة الدفع للمتابعة فقط (`confirmed: false`؛ لا يغير حالة الدفع أبداً) |
| `/webhooks/payments/sandbox` | `POST` | توقيع `x-webhook-signature` | التحقق من `HMAC-SHA256` + تطابق المرجع والمبلغ + Idempotency ذري + إنشاء قيود `PAYMENT_IN`/`GATEWAY_FEE`/`COMMISSION_FEE` |
| `/payments/:paymentId/sandbox-simulate-webhook` | `POST` | `BOOKING_READ_OWN` | محاكاة Webhook موقّع على الخادم لاختبار وضع Sandbox |
| `/businesses/:businessId/finance/ledger` | `GET` | `FINANCE_READ_BUSINESS` | استعراض الدفتر المالي والعمولات والتسويات والمدفوعات للنشاط |
| `/businesses/:businessId/finance/ledger/reverse` | `POST` | `SUPER_ADMIN` (`FINANCE_APPROVE_SETTLEMENT`) | إنشاء قيد عكسي (`REVERSAL_ENTRY`) مرتبط بـ `reversesEntryId` لتصحيح قيد سابق |
| `/finance/ledger/:ledgerId` | `PATCH / DELETE` | محظور دائماً (`403`) | حماية `FINANCIAL_LEDGER` Append-only وتسجيل المحاولة في `AUDIT_LOG` |
| `/bookings/:bookingId/cancel` | `POST` | `BOOKING_READ_OWN` + بريد مفعّل | تطبيق سياسة الإلغاء المجمدة في `agreementSnapshot.cancellationPolicy` وتنفيذ الاسترداد الآلي وفق النسبة |
| `/bookings/:bookingId/reschedule` | `POST` | `BOOKING_READ_OWN` + بريد مفعّل | التأجيل مع التحقق من مهلة السياسة وإعادة فحص توافر المورد دون المساس بـ `agreementSnapshot` |
| `/bookings/:bookingId/refunds` | `POST` | `BOOKING_READ_OWN` + بريد مفعّل | طلب استرداد كلي أو جزئي للدفعات الإلكترونية المحصلة مع منع تجاوز المبلغ المحصل (`409`) |
| `/refunds/:refundId/process` | `POST` | `BOOKING_MANAGE_BUSINESS` | معالجة أو رفض طلب الاسترداد وتوليد قيود `REFUND_OUT` و`COMMISSION_REVERSAL` ذرياً |
| `/bookings/:bookingId/completion/vendor-submit` | `POST` | `BOOKING_MANAGE_BUSINESS` | رفع إثبات إتمام الخدمة وفتح `COMPLETION_CONFIRMATION_WINDOW` |
| `/bookings/:bookingId/completion/customer-confirm` | `POST` | العميل صاحب الحجز | تأكيد العميل لاكتمال الخدمة وانتقال الحجز إلى `COMPLETED` |
| `/bookings/:bookingId/disputes` | `POST` | `BOOKING_READ_OWN` | فتح نزاع يحوّل الحجز إلى `DISPUTED` ويمنع الإكمال التلقائي والتقييم والتسوية |
| `/admin/disputes/:bookingId/resolve` | `POST` | `ADMIN` / `SUPER_ADMIN` | فصل النزاع إدارياً (`RESOLVED_CUSTOMER`, `RESOLVED_VENDOR`, `RESOLVED_SPLIT`) |
| `/admin/bookings/sweep-completion-window` | `POST` | `ADMIN` / `SUPER_ADMIN` | إغلاق النوافذ المنتهية غير المتنازع عليها إلى `COMPLETED` مع حجب الحجوزات المتنازع عليها (`blockedByDisputeIds`) |
| `/businesses/:businessId/settlements` | `GET` | `FINANCE_READ_BUSINESS` | استعراض دفعات تسوية النشاط |
| `/admin/settlements` | `POST` | `SUPER_ADMIN` (`FINANCE_APPROVE_SETTLEMENT`) | تجميع المستحقات الصافية للحجوزات `COMPLETED` غير المتنازع عليها في دفعة `SETTLEMENT` |
| `/admin/settlements/:settlementId/disburse` | `POST` | `SUPER_ADMIN` (`FINANCE_APPROVE_SETTLEMENT`) | صرف الدفعة في وضع `SANDBOX` (`403` لـ `LIVE` قبل اعتماد `dec_02`) وتسجيل قيد `SETTLEMENT_PAYOUT` |

---

## 5. الحوكمة، التعليق، القرارات العشر، الإشعارات والتدقيق
- `POST /api/v1/admin/businesses/:businessId/suspend`
- `GET /api/v1/admin/decisions`، `PATCH /api/v1/admin/decisions/:decisionId/status`، `PUT /api/v1/admin/decisions/:decisionId`
- `GET /api/v1/notifications`، `PATCH /api/v1/notifications/:id/read`، `GET /api/v1/audit-logs`
