# توثيق واجهات البرمجة (API_DOCUMENTATION.md)

جميع مسارات الخادم تقع تحت البادئة `/api/v1` وتلتزم بثوابت المنصة: العملة `EGP` (أرقام صحيحة)، المنطقة الزمنية `Africa/Cairo`، والتحقق الصارم عبر `Zod .strict()`.

---

## 1. نقاط النهاية العامة (Public Discovery & Availability)

### `GET /api/v1/health`
- **الوصف:** حالة الخادم، نطاق الإطلاق الإقليمي (`gov_sharqia`, `city_zagazig`)، وإعدادات المصادقة المتاحة.

### `GET /api/v1/search`
- **الوصف:** البحث المنظم في العروض المنشورة (`status === 'ACTIVE'`).
- **معاملات الاستعلام (Query Parameters):**
  - `category`: `WEDDING_HALL` | `PHOTOGRAPHER` | `MEDIA_COVERAGE` | `BEAUTY_MAKEUP` | `FLORAL_DECOR` | `CATERING` | `ZAFAA_SOUND`
  - `governorateId`, `cityId`, `districtAr`
  - `minPriceEgp`, `maxPriceEgp` (أرقام صحيحة بالجنيه المصري)
  - `q`: بحث نصي في العنوان والوصف والحي
  - `dateCairo` (`YYYY-MM-DD`), `startTime` (`HH:mm`), `endTime` (`HH:mm`), `guestCount`
- **السلوك:** عند تمرير `dateCairo` أو `guestCount`، يتحقق الخادم من الموارد المستقلة (`RESOURCE`) المرتبطة بكل عرض باستخدام `checkResourceAvailability`، ويعيد فقط العروض التي تحتوي على مورد واحد متاح على الأقل.

### `GET /api/v1/listings/:listingId/details`
- **الوصف:** جلب التفاصيل الكاملة لعرض نشط شاملة: النشاط التجاري، الفرع، الخدمات الفردية، الباقات مع الإصدار الحالي (`PackageVersionRecord`)، الإضافات المرتبطة مع سلسلة المسؤولية (`sellerParty`, `executorParty`, `liablePartyToCustomer`)، الموارد المستقلة، ومعرض الوسائط.

### `GET /api/v1/resources/:resourceId/availability`
- **معاملات الاستعلام:** `dateCairo` (إلزامي `YYYY-MM-DD`)، `startTime`, `endTime`, `guestCount`.
- **الاستجابة:** حالة التوافر (`available`, `reasonCode`, `reasonAr`, `existingBookingsOnDate`, `remainingDailySlots`) مع احتساب `preparationTimeMinutes`، `bufferTimeMinutes`، `blockedDates`، `workingHours`، و`allowMultipleBookingsPerDay`.

### `GET /api/v1/media/files/:businessId/:fileName`
- **الوصف:** تقديم آمن لملفات الوسائط المخزنة مع عزل كامل للمسار (`path.resolve` + `path.sep` داخل `uploads/<businessId>`) ورأس `X-Content-Type-Options: nosniff`.

---

## 2. المصادقة والعضويات (Auth & Multi-Business RBAC)

كل مسار محمي أدناه يمر عبر بوابات التحقق الخماسية (`rbacFivePoint.ts`):
1. هوية المستخدم (`Authorization: Bearer <Firebase ID Token>`)
2. الدور الأساسي من قاعدة البيانات (`USER.primaryRole`)
3. العضوية النشطة في النشاط المستهدف (`BUSINESS_MEMBER`)
4. ملكية المورد أو الحجز ونطاق الفروع (`allowedBranchIds`)
5. الصلاحية التنفيذية (`Permission`)

- `POST /api/v1/auth/sync` — مزامنة ملف المستخدم وتهيئة الدور الأولي (يُمنع التصعيد الذاتي).
- `GET /api/v1/auth/me` — قراءة الملف الشخصي وعضويات الأنشطة المتعددة.
- `GET /api/v1/businesses/mine` — قائمة الأنشطة المرتبطة بحساب المستخدم.
- `POST /api/v1/businesses` — إنشاء نشاط تجاري وتعيين المنشئ كـ `VENDOR_OWNER`.
- `GET / POST /api/v1/businesses/:businessId/members` — إدارة أعضاء النشاط وصلاحياتهم وفروعهم.

---

## 3. إدارة الكتالوج والباقات والإضافات والموارد والوسائط (Phase 2)

| المسار | الطريقة | الصلاحية المطلوبة | الوصف والقيود الأمنية |
| :--- | :--- | :--- | :--- |
| `/businesses/:businessId` | `PATCH` | `LISTING_WRITE` + بريد مفعّل | تحديث بيانات النشاط التجاري (دون تعديل العمولة أو التحقق الإداري) |
| `/businesses/:businessId/branches` | `GET / POST` | `LISTING_READ` / `LISTING_WRITE` | إدارة فروع النشاط مع احترام `allowedBranchIds` |
| `/businesses/:businessId/branches/:branchId` | `PATCH` | `LISTING_WRITE` | تحديث بيانات الفرع بعد التحقق من تبعيته للنشاط |
| `/businesses/:businessId/listings` | `GET / POST` | `LISTING_READ` / `LISTING_WRITE` | نشر العروض مع التمييز الصريح بين `PHOTOGRAPHER` و`MEDIA_COVERAGE` |
| `/businesses/:businessId/listings/:listingId` | `PATCH` | `LISTING_WRITE` | تعديل العرض وحالته (`ACTIVE` / `PAUSED` / `ARCHIVED`) |
| `/businesses/:businessId/services` | `GET / POST` | `LISTING_READ` / `LISTING_WRITE` | إضافة الخدمات الفردية وربطها بعرض مملوك للنشاط |
| `/businesses/:businessId/services/:serviceId` | `PATCH` | `LISTING_WRITE` | تحديث الخدمة الفردية |
| `/businesses/:businessId/packages` | `GET / POST` | `LISTING_READ` / `LISTING_WRITE` | إنشاء باقة جديدة مع الإصدار `v1` (`PACKAGE` + `PACKAGE_VERSION`) |
| `/businesses/:businessId/packages/:packageId` | `PATCH` | `LISTING_WRITE` | **إنشاء إصدار جديد غير قابل للتعديل** (`v2`, `v3`...) دون المساس بالإصدارات القديمة |
| `/businesses/:businessId/packages/:packageId/versions` | `GET` | `LISTING_READ` | استعراض سجل الإصدارات التاريخية للباقة |
| `/businesses/:businessId/add-ons` | `GET / POST` | `LISTING_READ` / `LISTING_WRITE` | إنشاء الإضافات وتوثيق البائع، المنفّذ الفعلي، والمسؤول أمام العميل (`isVenueManaged => VENUE`) |
| `/businesses/:businessId/packages/:packageId/add-ons` | `POST` | `LISTING_WRITE` | ربط إضافة مملوكة للنشاط بباقة تابعة لنفس النشاط |
| `/businesses/:businessId/resources` | `GET / POST` | `LISTING_READ` / `LISTING_WRITE` | إنشاء الموارد المستقلة (`MAIN_HALL`, `SUB_HALL`, `PHOTOGRAPHER`, `TEAM`, `CAR`, `EQUIPMENT`) |
| `/businesses/:businessId/resources/:resourceId` | `PATCH` | `LISTING_WRITE` | تحديث التوافر، التواريخ المحجوبة، أوقات التجهيز والفاصل، أو الحالة (`MAINTENANCE`) |
| `/businesses/:businessId/media` | `GET / POST` | `LISTING_READ` / `LISTING_WRITE` | فحص MIME وMagic Bytes وحدود الحجم (5MB صور / 50MB فيديو) وتخزين الملف |
| `/businesses/:businessId/media/:mediaId` | `DELETE` | `LISTING_WRITE` | أرشفة سجل الوسائط وحذف الملف من التخزين |

---

## 4. القفل المؤقت الذري، الحجوزات، عروض الأسعار، المناسبات، والتعديلات (Phase 3)

| المسار | الطريقة | الصلاحية / الجهة | الوصف والآلية |
| :--- | :--- | :--- | :--- |
| `/holds` | `POST` | `CUSTOMER` | حجز قفل مؤقت ذري (`ACTIVE`) على مورد داخل `withResourceLock` / `runTransaction` مع `idempotencyKey` وانتهاء صلاحية (`expiresAt`) |
| `/holds/:holdId/release` | `POST` | صاحب القفل / المورد / الأدمن | تحرير القفل المؤقت يدوياً (`RELEASED`) |
| `/admin/holds/sweep-expired` | `POST` | `ADMIN` / `SUPER_ADMIN` | مسح وتحرير الأقفال المنتهية (`expiresAt <= now` -> `EXPIRED`) بالتوازي مع المؤقت الخلفي |
| `/events` | `GET / POST` | `CUSTOMER` | إنشاء وإدارة مناسبات الزفاف (`EVENT`) التي تجمع عدة حجوزات مستقلة |
| `/events/:eventId/dashboard` | `GET` | `CUSTOMER` (المالك) / `ADMIN` | **لوحة زفافي:** تجميع التكاليف (`EGP`)، الحجوزات المرتبطة، الأقفال النشطة، وعروض الأسعار |
| `/bookings/direct` | `POST` | `CUSTOMER` | حجز مباشر من باقة معتمدة (مع قفل مؤقت اختياري)، ينشئ `agreementSnapshot` مجمداً دون عروض أسعار وهمية |
| `/quotations` | `GET / POST` | `CUSTOMER` / `VENDOR` | طلب عرض سعر مخصص (`REQUESTED`) وعرض عروض الأسعار المصرح بها |
| `/quotations/:quotationId/quote` | `PATCH` | `BOOKING_WRITE` (المورد) | إرسال التسعيرة التفصيلية والباقة المرجعية والإضافات من المورد (`SENT`) |
| `/quotations/:quotationId/accept` | `POST` | `CUSTOMER` (صاحب الطلب) | قبول عرض السعر وتحويله ذرياً إلى `BOOKING` (`CONVERTED`) مع فحص التوافر واللقطة المجمدة |
| `/bookings` & `/bookings/:id/status` | `GET / POST / PATCH` | `BOOKING_READ` / `BOOKING_WRITE` | انتقالات الحالة المحكومة بخريطة السماح على الخادم + سجل `AUDIT_LOG` (`previousState -> newState`) |
| `/bookings/:bookingId/snapshot` | `PATCH` | محظور دائماً (`403`) | حظر تعديل `agreementSnapshot` بعد الإنشاء لحفظ حقوق الطرفين |
| `/bookings/:bookingId/adjustments` | `GET / POST` | العميل / المورد | اقتراح تعديل على الحجز (`BOOKING_ADJUSTMENT`: موعد، مورد، باقة، إضافات، أو سعر) |
| `/bookings/:bookingId/adjustments/:adjustmentId/respond` | `POST` | الطرف المقابل | الموافقة الثنائية أو الرفض؛ لا يطبَّق التعديل إلا بموافقة العميل والمورد مع إعادة فحص التوافر |
| `/bookings/:bookingId/contact` | `GET` | العميل / المورد / الأدمن | إخفاء بيانات التواصل (`masked: true`) قبل `CONFIRMED` أو إذا لم يُعتمد قرار `dec_05_contact_visibility_policy` |
| `/bookings/:bookingId/reviews` | `POST` | `CUSTOMER` (صاحب الحجز) | تقييم ما بعد إتمام الحجز فقط (`COMPLETED` حصراً، تقييم واحد للحجز) |
| `/listings/:listingId/reviews` | `GET` | عام | عرض التقييمات الموثقة للعرض ومتوسط التقييم |

---

## 5. الحوكمة، تعليق الموردين، القرارات العشر، الإشعارات والتدقيق

- `POST /api/v1/admin/businesses/:businessId/suspend` — تعليق النشاط التجاري (`SUSPENDED`) أو إعادة تفعيله (`ACTIVE`) مع معالجة الحجوزات الجارية وإلغاء بانتظار العربون وتحرير أقفالها وإخطار الأطراف.
- `GET /api/v1/admin/decisions` — قراءة سجل قرارات المنتج الـ 10 (`ADMIN` / `SUPER_ADMIN`).
- `PATCH /api/v1/admin/decisions/:decisionId/status` — تحديث حالة القرار (`PENDING`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`) لتفعيل/تعطيل الميزات التجارية المرتبطة به.
- `PUT /api/v1/admin/decisions/:decisionId` — إدارة قرارات التوسع والمدن (`SUPER_ADMIN` حصراً).
- `GET /api/v1/notifications` & `PATCH /api/v1/notifications/:id/read` — صندوق الإشعارات الفوري للمستخدم (`IN_APP` + `emailReadyPayload`).
- `GET /api/v1/audit-logs` — عرض سجل التدقيق الأمني وسجل تغييرات الحالات.
