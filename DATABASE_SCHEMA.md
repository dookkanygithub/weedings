# مخطط قاعدة البيانات (DATABASE_SCHEMA.md)

تم تصميم المخطط في `firebase-blueprint.json` وتوثيق الفهارس المركبة في `firestore.indexes.json` ليشمل الـ 26 كياناً مع فصل تام للبيانات الشخصية الحساسة (Split PII)، وفصل تام بين السجلات التشغيلية والمالية والدفتر المركزي غير القابل للتعديل.

## 1. مجموعة الهوية والأنشطة التجارية
| الكيان | المسار في Firestore | الغرض والملاحظات الأمنية |
| :--- | :--- | :--- |
| `USER` | `/users/{userId}` | الملف العام والدور الأساسي (`primaryRole`) بدون بريد أو هاتف. يُمنع التصعيد الذاتي عند الإنشاء (`CUSTOMER` فقط). |
| `USER_PRIVATE_PII` | `/users/{userId}/private/pii` | معزول لبيانات `email` و`phoneNumber` و`addressLine`. مقروء للمالك والأدمن فقط. |
| `BUSINESS` | `/businesses/{businessId}` | الكيان التجاري لمقدم الخدمة (`category` يميّز `PHOTOGRAPHER` عن `MEDIA_COVERAGE`, `status`: `ACTIVE`/`SUSPENDED`/`ARCHIVED`, `commissionRateBps`). |
| `BUSINESS_MEMBER` | `/business_members/{businessId}_{userId}` | ربط الحساب الواحد بأكثر من نشاط تجاري، مع `memberRole`، `permissions[]`، و`allowedBranchIds[]`. |
| `BRANCH` | `/branches/{branchId}` | الفروع الجغرافية (`governorateId`, `cityId`, `districtAr`). |

## 2. الكتالوج والموارد القابلة للحجز والوسائط
- `LISTING`, `SERVICE`, `PACKAGE`, `PACKAGE_VERSION` (Immutable), `ADD_ON`, `PACKAGE_ADD_ON` (سلسلة مسؤولية القاعات `sellerParty`/`executorParty`/`liablePartyToCustomer`), `RESOURCE`, `RESOURCE_HOLD` (`ACTIVE`/`CONVERTED`/`EXPIRED`/`RELEASED`), و`MEDIA_ASSET`.

## 3. المناسبات والحجوزات والتسعير المخصص والتقييمات
- `EVENT` (`/events/{eventId}`): مناسبة العميل التي تجمع عدة حجوزات مستقلة في لوحة زفافي.
- `BOOKING` (`/bookings/{bookingId}`):
  - دورات حالات مفصولة: `status`, `paymentStatus`, `refundStatus`, `disputeStatus`, `settlementStatus`.
  - حقل `agreementSnapshot` مجمد يشمل أيضاً `cancellationPolicy` (نسخة سياسة الإلغاء وقت الحجز).
  - حقل `completionProof` لتتبع نافذة إثبات الاكتمال (`PENDING_CUSTOMER_CONFIRMATION`, `CONFIRMED_BY_CUSTOMER`, `AUTO_COMPLETED`, `DISPUTED_HOLD`, `windowClosesAt`).
  - حقل `cancellationMeta` لتوثيق سبب الإلغاء، الطرف المبادر، والنسبة المطبقة.
  - حقل `financialSummary` ملخص محاسبي متسق (`collectedOnlineEgp`, `paidDirectOffPlatformEgp`, `refundedEgp`, `commissionEgp`, `gatewayFeeEgp`, `vendorNetReceivableEgp`, `settledToVendorEgp`, `remainingCustomerBalanceEgp`) دون المساس بأصل القيود.
- `BOOKING_ADJUSTMENT`, `QUOTATION`, و`REVIEW` (محظور حتى تصبح الحالة `COMPLETED` مع خلو الحجز من أي نزاع مفتوح أو نافذة تأكيد معلقة).

## 4. البنية المالية والدفتر المركزي (Phase 4)
- `PAYMENT` (`/payments/{paymentId}`): مدفوعات العملاء بعملة `EGP` مع فصل صريح بين قناة التحصيل الإلكتروني عبر المنصة (`PLATFORM_ELECTRONIC`) وقناة السداد المباشر للمورد خارج المنصة (`DIRECT_OFF_PLATFORM`)، ودعم وضع `SANDBOX` و`providerRef` و`webhookEventId` و`idempotencyKey`. خالٍ تماماً من بيانات البطاقات الحساسة.
- `REFUND` (`/refunds/{refundId}`): طلبات وعمليات الاسترداد الكلي أو الجزئي (`FULL` / `PARTIAL`) مع تتبع `initiatedBy`, `approvedByUserId`, `idempotencyKey`, و`status` (`REQUESTED`, `APPROVED`, `PROCESSED`, `REJECTED`).
- `COMMISSION` (`/commissions/{commissionId}`): عمولة المنصة (`rateBps`, `commissionAmountEgp`)، رسوم بوابة الدفع (`gatewayFeeEgp`)، وصافي المورد (`netVendorEgp`) المرتبط بالتسويات.
- `SETTLEMENT` (`/settlements/{settlementId}`): دفعات تسوية منفصلة تماماً عن لحظة إكمال الحجز (`PENDING_APPROVAL`, `APPROVED`, `DISBURSED`, `FAILED`)، تشمل `bookingIds[]` و`commissionIds[]` و`mode`.
- `FINANCIAL_LEDGER` (`/financial_ledger/{ledgerId}`): **دفتر أستاذ تاريخي Append-only غير قابل للحذف أو التعديل المباشر** في الكود وقواعد Firestore (`allow update, delete: if false`). أنواع القيود: `PAYMENT_IN`, `OFF_PLATFORM_DIRECT_RECORD`, `GATEWAY_FEE`, `COMMISSION_FEE`, `REFUND_OUT`, `COMMISSION_REVERSAL`, `SETTLEMENT_PAYOUT`, و`REVERSAL_ENTRY` (يرتبط بـ `reversesEntryId`).

## 5. الحوكمة والإشعارات والتدقيق
- `PRODUCT_DECISIONS`, `NOTIFICATIONS`, و`AUDIT_LOG` (غير قابل للتعديل أو الحذف).

## 6. الفهارس المركبة (`firestore.indexes.json`)
تشمل فهارس المراحل 1–4 بما فيها فهارس:
- `financial_ledger`: `(businessId + createdAt)` و`(bookingId + createdAt)` و`(settlementId + createdAt)`
- `refunds`: `(bookingId + createdAt)` و`(businessId + status + createdAt)`
- `commissions`: `(businessId + status + createdAt)`
- `bookings`: `(completionProof.status + status)` لدعم مسح نوافذ الإتمام (`sweep-completion-window`).
