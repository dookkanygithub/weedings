# مخطط قاعدة البيانات (DATABASE_SCHEMA.md)

تم تصميم المخطط في `firebase-blueprint.json` وتوثيق الفهارس المركبة في `firestore.indexes.json` ليشمل الـ 25 كياناً (24 كياناً تأسيسياً + `MEDIA_ASSET` للوسائط في المرحلة 2) مع فصل تام للبيانات الشخصية الحساسة (Split PII).

## 1. مجموعة الهوية والأنشطة التجارية
| الكيان | المسار في Firestore | الغرض والملاحظات الأمنية |
| :--- | :--- | :--- |
| `USER` | `/users/{userId}` | الملف العام والدور الأساسي (`primaryRole`) بدون بريد أو هاتف. يُمنع التصعيد الذاتي عند الإنشاء (`CUSTOMER` فقط). |
| `USER_PRIVATE_PII` | `/users/{userId}/private/pii` | معزول لبيانات `email` و`phoneNumber` و`addressLine`. مقروء للمالك والأدمن فقط. |
| `BUSINESS` | `/businesses/{businessId}` | الكيان التجاري لمقدم الخدمة (`category` يميّز `PHOTOGRAPHER` عن `MEDIA_COVERAGE`, `verificationStatus`, `commissionRateBps`). |
| `BUSINESS_MEMBER` | `/business_members/{businessId}_{userId}` | ربط الحساب الواحد بأكثر من نشاط تجاري، مع `memberRole`، `permissions[]`، و`allowedBranchIds[]`. |
| `BRANCH` | `/branches/{branchId}` | الفروع الجغرافية (`governorateId`, `cityId`, `districtAr`). |

## 2. الكتالوج والموارد القابلة للحجز والوسائط
- `LISTING` (`/listings/{listingId}`): العرض المنشور في السوق بعملة `EGP` مع نمط التسعير (`FIXED`, `STARTING_FROM`, `RANGE`, `ON_REQUEST`).
- `SERVICE` (`/services/{serviceId}`): الخدمات الفردية المرتبطة بالعرض مع التمييز الصريح للفئة (`PHOTOGRAPHER` مقابل `MEDIA_COVERAGE`).
- `PACKAGE` (`/packages/{packageId}`): الباقة وتشير إلى `currentVersionNumber` و`currentVersionId`.
- `PACKAGE_VERSION` (`/package_versions/{versionId}`): لقطة سعرية وشروط غير قابلة للتعديل (Immutable) تحتوي على الحقول المشتركة وحقول كل فئة (`categorySpecific`).
- `ADD_ON` (`/add_ons/{addOnId}`) و`PACKAGE_ADD_ON` (`/package_add_ons/{mappingId}`): الإضافات الاختيارية مع توثيق صريح لثلاثية المسؤولية (`sellerParty`, `executorParty`, `liablePartyToCustomer`, `isVenueManaged`).
- `RESOURCE` (`/resources/{resourceId}`): المورد الفعلي المستقل (`MAIN_HALL`, `SUB_HALL`, `PHOTOGRAPHER`, `TEAM`, `CAR`, `EQUIPMENT`) متضمناً `workingHours`, `blockedDates`, `bookingDurationMinutes`, `preparationTimeMinutes`, `bufferTimeMinutes`, `allowMultipleBookingsPerDay`, `maxBookingsPerDay`, `minCapacity`/`maxCapacity`.
- `RESOURCE_HOLD` (`/resource_holds/{holdId}`): حجز زمني مؤقت أو مؤكد بتوقيت `Africa/Cairo` لمنع التضارب.
- `MEDIA_ASSET` (`/media_assets/{mediaId}`): أصول الصور والفيديو المرتبطة بالعروض والخدمات والباقات والموارد بعد التحقق من MIME وMagic Bytes والحجم والصلاحيات.

## 3. المناسبات والحجوزات والتسعير المخصص
- `EVENT` (`/events/{eventId}`): مناسبة العميل (`customerId`, `eventDateCairo`, `estimatedGuests`).
- `BOOKING` (`/bookings/{bookingId}`): عقد الحجز بعملة `EGP` مع `startAtCairo`/`endAtCairo` وقفل الحالات النهائية (`COMPLETED`, `CANCELLED_*`).
- `BOOKING_ADJUSTMENT` (`/booking_adjustments/{adjustmentId}`): تعديلات ما بعد الحجز.
- `QUOTATION` (`/quotations/{quotationId}`): عروض الأسعار المخصصة بين المورد والعميل.

## 4. المالية والدفتر الأستاذ المحاسبي
- `PAYMENT` (`/payments/{paymentId}`): مدفوعات العملاء بالجنيه المصري.
- `REFUND` (`/refunds/{refundId}`): طلبات الاسترداد (ينشئها العميل بحالة `REQUESTED` ويعتمدها الأدمن).
- `COMMISSION` (`/commissions/{commissionId}`): عمولة المنصة وصافي المورد لكل حجز.
- `SETTLEMENT` (`/settlements/{settlementId}`): دفعات تسوية مستحقات الموردين.
- `FINANCIAL_LEDGER` (`/financial_ledger/{ledgerId}`): دفتر أستاذ مزدوج **غير قابل للتعديل أو الحذف** (`idempotencyKey`, `CREDIT/DEBIT`).

## 5. الحوكمة والإشعارات والتدقيق
- `PRODUCT_DECISIONS` (`/product_decisions/{decisionId}`): قرارات المنتج وإعدادات إطلاق المدن والمحافظات.
- `NOTIFICATIONS` (`/notifications/{notificationId}`): الإشعارات (`IN_APP`, `EMAIL`, `PHONE_FALLBACK`).
- `AUDIT_LOG` (`/audit_logs/{logId}`): سجل تدقيق غير قابل للتعديل لتوثيق عمليات السماح والرفض (`ALLOWED`, `DENIED_401`, `DENIED_403`).

## 6. الفهارس المركبة (Composite Indexes)
تم تعريف 19 فهرساً مركباً في `firestore.indexes.json` لتغطية استعلامات:
1. عضويات المستخدم النشطة (`business_members`: `userId + status + createdAt`).
2. بحث السوق بالمدينة والفئة والسعر (`listings`: `governorateId/category + cityId + status + startingPriceEgp`).
3. الخدمات والباقات والإصدارات التاريخية والموارد والوسائط (`services`, `packages`, `package_versions`, `resources`, `media_assets`).
4. تضارب المواعيد (`resource_holds`: `resourceId + status + startAtCairo`).
5. حجوزات العميل والنشاط والفرع (`bookings`: `customerId/businessId/branchId + status + eventDateCairo`).
6. الدفتر المالي والتسويات وسجل التدقيق والإشعارات.
