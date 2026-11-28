# مخطط قاعدة البيانات (DATABASE_SCHEMA.md)

تم تصميم المخطط في `firebase-blueprint.json` وتوثيق الفهارس المركبة في `firestore.indexes.json` ليشمل الـ 26 كياناً (24 كياناً تأسيسياً + `MEDIA_ASSET` للوسائط في المرحلة 2 + `REVIEW` للتقييمات الموثقة في المرحلة 3) مع فصل تام للبيانات الشخصية الحساسة (Split PII).

## 1. مجموعة الهوية والأنشطة التجارية
| الكيان | المسار في Firestore | الغرض والملاحظات الأمنية |
| :--- | :--- | :--- |
| `USER` | `/users/{userId}` | الملف العام والدور الأساسي (`primaryRole`) بدون بريد أو هاتف. يُمنع التصعيد الذاتي عند الإنشاء (`CUSTOMER` فقط). |
| `USER_PRIVATE_PII` | `/users/{userId}/private/pii` | معزول لبيانات `email` و`phoneNumber` و`addressLine`. مقروء للمالك والأدمن فقط. |
| `BUSINESS` | `/businesses/{businessId}` | الكيان التجاري لمقدم الخدمة (`category` يميّز `PHOTOGRAPHER` عن `MEDIA_COVERAGE`, `status`: `ACTIVE`/`SUSPENDED`/`ARCHIVED`, `suspendedAt`, `suspensionReason`, `verificationStatus`, `commissionRateBps`). |
| `BUSINESS_MEMBER` | `/business_members/{businessId}_{userId}` | ربط الحساب الواحد بأكثر من نشاط تجاري، مع `memberRole`، `permissions[]`، و`allowedBranchIds[]`. |
| `BRANCH` | `/branches/{branchId}` | الفروع الجغرافية (`governorateId`, `cityId`, `districtAr`). |

## 2. الكتالوج والموارد القابلة للحجز والوسائط
- `LISTING` (`/listings/{listingId}`): العرض المنشور في السوق بعملة `EGP` مع نمط التسعير (`FIXED`, `STARTING_FROM`, `RANGE`, `ON_REQUEST`).
- `SERVICE` (`/services/{serviceId}`): الخدمات الفردية المرتبطة بالعرض مع التمييز الصريح للفئة (`PHOTOGRAPHER` مقابل `MEDIA_COVERAGE`).
- `PACKAGE` (`/packages/{packageId}`): الباقة وتشير إلى `currentVersionNumber` و`currentVersionId`.
- `PACKAGE_VERSION` (`/package_versions/{versionId}`): لقطة سعرية وشروط غير قابلة للتعديل (Immutable) تحتوي على الحقول المشتركة وحقول كل فئة (`categorySpecific`).
- `ADD_ON` (`/add_ons/{addOnId}`) و`PACKAGE_ADD_ON` (`/package_add_ons/{mappingId}`): الإضافات الاختيارية مع توثيق صريح لثلاثية المسؤولية (`sellerParty`, `executorParty`, `liablePartyToCustomer`, `isVenueManaged`).
- `RESOURCE` (`/resources/{resourceId}`): المورد الفعلي المستقل (`MAIN_HALL`, `SUB_HALL`, `PHOTOGRAPHER`, `TEAM`, `CAR`, `EQUIPMENT`) متضمناً `workingHours`, `blockedDates`, `bookingDurationMinutes`, `preparationTimeMinutes`, `bufferTimeMinutes`, `allowMultipleBookingsPerDay`, `maxBookingsPerDay`, `minCapacity`/`maxCapacity`.
- `RESOURCE_HOLD` (`/resource_holds/{holdId}`): قفل مؤقت ذري (`ACTIVE`, `CONVERTED`, `EXPIRED`, `RELEASED`) يحمل `resourceId`, `bookingId`, `startAtCairo`, `endAtCairo`, `expiresAt`, `idempotencyKey`, `createdAt`, `updatedAt`. لا يُعد أي قفل فعالاً إذا كان `expiresAt <= current_server_time`.
- `MEDIA_ASSET` (`/media_assets/{mediaId}`): أصول الصور والفيديو المرتبطة بالعروض والخدمات والباقات والموارد بعد التحقق من MIME وMagic Bytes والحجم والصلاحيات.

## 3. المناسبات والحجوزات والتسعير المخصص والتقييمات
- `EVENT` (`/events/{eventId}`): مناسبة العميل (`customerId`, `titleAr`, `eventDateCairo`, `estimatedGuests`, `governorateId`, `cityId`) وتربط عدة حجوزات مستقلة (`bookingIds`) في لوحة زفافي.
- `BOOKING` (`/bookings/{bookingId}`): عقد الحجز المستقل بعملة `EGP` (`bookingSource`: `DIRECT_PACKAGE` أو `QUOTATION_ACCEPTED`)، دورات حالات مفصولة (`status`, `paymentStatus`, `refundStatus`, `disputeStatus`, `settlementStatus`)، وحقل `agreementSnapshot` مجمد غير قابل للتعديل المباشر يوثق الخدمة والمورد وإصدار الباقة والإضافات وسلسلة مسؤوليتها والوقت الأساسي مع أوقات التجهيز والفاصل والأسعار وقواعد الإلغاء.
- `BOOKING_ADJUSTMENT` (`/booking_adjustments/{adjustmentId}`): تعديلات ما بعد الحجز بالموافقة الثنائية (`customerApprovalStatus`, `vendorApprovalStatus`) قبل التطبيق الفعلي على الحجز والمورد.
- `QUOTATION` (`/quotations/{quotationId}`): طلب وعرض السعر المخصص (`REQUESTED`, `SENT`, `ACCEPTED`, `REJECTED`, `EXPIRED`, `CONVERTED`) مع `convertedBookingId`.
- `REVIEW` (`/reviews/{reviewId}`): كيان رقم 26 لتقييمات ما بعد إتمام الحجز فقط (`booking.status === 'COMPLETED'`) بمعدل تقييم من 1 إلى 5 وتعليق، حجز واحد لكل تقييم.

## 4. المالية والدفتر الأستاذ المحاسبي
- `PAYMENT` (`/payments/{paymentId}`): مدفوعات العملاء بالجنيه المصري.
- `REFUND` (`/refunds/{refundId}`): طلبات الاسترداد (ينشئها العميل بحالة `REQUESTED` ويعتمدها الأدمن).
- `COMMISSION` (`/commissions/{commissionId}`): عمولة المنصة وصافي المورد لكل حجز.
- `SETTLEMENT` (`/settlements/{settlementId}`): دفعات تسوية مستحقات الموردين.
- `FINANCIAL_LEDGER` (`/financial_ledger/{ledgerId}`): دفتر أستاذ مزدوج **غير قابل للتعديل أو الحذف** (`idempotencyKey`, `CREDIT/DEBIT`).

## 5. الحوكمة والإشعارات والتدقيق
- `PRODUCT_DECISIONS` (`/product_decisions/{decisionId}`): سجل القرارات الـ 10 للمنتج (`PENDING`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`) التي تحكم الميزات التجارية والتوسع الجغرافي وسياسات التواصل والعمولات.
- `NOTIFICATIONS` (`/notifications/{notificationId}`): الإشعارات (`IN_APP` و`emailReadyPayload` القابل للربط بمزود بريد، مع `eventType` ومستوى قراءة).
- `AUDIT_LOG` (`/audit_logs/{logId}`): سجل تدقيق غير قابل للتعديل لتوثيق عمليات السماح والرفض وانتقالات الحالات (`previousState`, `newState`, `actorId`, `reason`, `timestamp`).

## 6. الفهارس المركبة (Composite Indexes)
تم تعريف الفهارس المركبة في `firestore.indexes.json` لتغطية استعلامات:
1. عضويات المستخدم النشطة (`business_members`: `userId + status + createdAt`).
2. بحث السوق بالمدينة والفئة والسعر (`listings`: `governorateId/category + cityId + status + startingPriceEgp`).
3. الخدمات والباقات والإصدارات التاريخية والموارد والوسائط (`services`, `packages`, `package_versions`, `resources`, `media_assets`).
4. تضارب المواعيد وانتهاء صلاحية الأقفال المؤقتة (`resource_holds`: `resourceId + status + startAtCairo`, و`status + expiresAt`).
5. حجوزات العميل والنشاط والفرع والمناسبة (`bookings`: `customerId/businessId/branchId/eventId + status + eventDateCairo`).
6. عروض الأسعار والتعديلات والتقييمات (`quotations`, `booking_adjustments`, `reviews`).
7. الدفتر المالي والتسويات وسجل التدقيق والإشعارات.
