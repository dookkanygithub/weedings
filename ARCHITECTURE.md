# المعمارية التقنية (ARCHITECTURE.md)

## 1. فصل الطبقات (Modular Separation)
تُفصل المنصة إلى ثلاث طبقات مستقلة لمنع تسرب منطق الأعمال أو أسرار الخادم إلى المتصفح:

1. **طبقة النطاق المشترك (`src/domain/`)**:
   - تعريفات الأنواع للكيانات الـ 24 (`entities.ts`).
   - ثوابت العملة `EGP` والمنطقة الزمنية `Africa/Cairo` والنطاق الجغرافي (`constants.ts`).
   - مصفوفة الأدوار والصلاحيات (`rbac.ts`).
   - قواعد التحقق الصارمة (`validation.ts`) باستخدام Zod `.strict()`.

2. **طبقة الخادم (`src/server/` + `server.ts`)**:
   - خادم Express يعمل على المنفذ `3000` (ويستضيف Vite Middleware في التطوير و`dist/` في الإنتاج).
   - **بوابة التحقق الخماسية (`rbacFivePoint.ts`)**: تمر جميع المسارات الحساسة عبر 5 فحوصات متتالية قبل تنفيذ أي عملية على البيانات.
   - **طبقة المستودعات (`IDataRepository`)**: تفصل منطق المسارات عن آلية التخزين الفعلية (`FirestoreAdminRepository` في بيئات IAM المفعّلة، و`InMemoryDataRepository` للاختبارات الحتمية في Vitest).

3. **طبقة الواجهة الأمامية (`src/client/`)**:
   - نظام تصميم عربي RTL يعتمد توزيع 60-30-10 (`#FAF9F7`، `#F3F1ED`، `#0F4C3A`).
   - تكامل Firebase Client SDK (`Auth`، `Firestore` مع `firestoreDatabaseId` المحدد في `firebase-applet-config.json`، و`Storage`).
   - مبدّل عضوية الأعمال (`activeBusinessId`) لدعم تعدد الأنشطة التجارية للحساب الواحد.

## 2. القابلية للتوسع الجغرافي
تعتمد جميع الكيانات الجغرافية (`USER`، `BUSINESS`، `BRANCH`، `LISTING`، `EVENT`، `PRODUCT_DECISIONS`) على حقلي `governorateId` و`cityId` كمفاتيح معيارية مفهرسة. إضافة محافظة جديدة مثل الدقهلية أو القاهرة لا يتطلب أي تعديل في المخطط أو قواعد الأمان، بل إضافة سجل إعداد في `PRODUCT_DECISIONS`.

## 3. ملاحظة تكامل Firebase Admin SDK
- التحقق من هوية المستخدم عبر `verifyIdToken()` يعمل على أي مشروع Firebase دون الحاجة لصلاحيات IAM إضافية.
- القراءة/الكتابة المباشرة من الخادم عبر `firebase-admin/firestore` تتطلب تفعيل `ADMIN_FIRESTORE_ENABLED=true` على مشروع يملكه العميل مع منح حساب الخدمة دور `roles/datastore.user`؛ أما في مشاريع Starter Tier فتتولى قواعد `firestore.rules` حماية وصول عميل Firebase مباشرة.
