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

## 4. الحجوزات والحوكمة والتدقيق (Phase 1 Core)

- `GET / POST /api/v1/bookings` — إنشاء وقراءة الحجوزات معزولة بالعميل أو النشاط والفرع.
- `GET /api/v1/bookings/:bookingId` & `PATCH /api/v1/bookings/:bookingId/status` — قراءة وتحديث حالة الحجز مع قفل الحالات النهائية.
- `GET /api/v1/admin/decisions` & `PUT /api/v1/admin/decisions/:decisionId` — إدارة قرارات المنصة (`ADMIN` / `SUPER_ADMIN`).
- `GET /api/v1/audit-logs` — عرض سجل التدقيق الأمني.
