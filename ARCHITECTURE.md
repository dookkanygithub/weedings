# المعمارية التقنية (ARCHITECTURE.md)

## 1. فصل الطبقات (Modular Separation)
تُفصل المنصة إلى ثلاث طبقات مستقلة لمنع تسرب منطق الأعمال أو أسرار الخادم إلى المتصفح:

1. **طبقة النطاق المشترك (`src/domain/`)**:
   - تعريفات الأنواع للكيانات الـ 26 (`entities.ts`).
   - ثوابت العملة `EGP` والمنطقة الزمنية `Africa/Cairo` والنطاق الجغرافي (`constants.ts`).
   - مصفوفة الأدوار والصلاحيات (`rbac.ts`) ودورات الحالات (`stateMachines.ts`).
   - محرك التوافر (`availability.ts`) ومحرك سياسات الإلغاء المجمدة (`cancellationPolicy.ts`).
   - قواعد التحقق الصارمة (`validation.ts`) باستخدام Zod `.strict()`.

2. **طبقة الخادم (`src/server/` + `server.ts`)**:
   - خادم Express يعمل على المنفذ `3000` (ويستضيف Vite Middleware في التطوير و`dist/` في الإنتاج).
   - **بوابة التحقق الخماسية (`rbacFivePoint.ts`)**: تمر جميع المسارات الحساسة عبر 5 فحوصات متتالية قبل تنفيذ أي عملية على البيانات.
   - **الموجّهات المعيارية (`src/server/routes/`)**: تشمل `apiRouter.ts`، `catalogRouter.ts`، `bookingAndLifecycleRouter.ts`، و`financeAndCompletionRouter.ts`.
   - **خدمات الخادم (`src/server/services/`)**: تشمل `mediaStorage.ts`، `notificationAndGovernance.ts`، و`paymentAdapter.ts` (`SandboxPaymentAdapter`، توقيع/تحقق HMAC-SHA256، وحساب `BookingFinancialSummary`).
   - **طبقة المستودعات (`IDataRepository`)**: تفصل منطق المسارات عن التخزين الفعلي (`FirestoreAdminRepository` و`InMemoryDataRepository`) مع دعم المعاملات الذرية (`withResourceLock`، `withFinanceLock`، `runTransaction`).

3. **طبقة الواجهة الأمامية (`src/client/`)**:
   - نظام تصميم عربي RTL يعتمد توزيع 60-30-10 (`#FAF9F7`، `#F3F1ED`، `#0F4C3A`).
   - تكامل Firebase Client SDK (`Auth`، `Firestore` مع `firestoreDatabaseId` المحدد في `firebase-applet-config.json`، و`Storage`).
   - مبدّل عضوية الأعمال (`activeBusinessId`) لدعم تعدد الأنشطة التجارية للحساب الواحد.
   - لوحات العمل الخمس: البحث، مساحة الموردين، لوحة زفافي، المالية والتسويات، وحوكمة المنصة.

## 2. القابلية للتوسع الجغرافي
تعتمد جميع الكيانات الجغرافية (`USER`، `BUSINESS`، `BRANCH`، `LISTING`، `EVENT`، `PRODUCT_DECISIONS`) على حقلي `governorateId` و`cityId` كمفاتيح معيارية مفهرسة. إضافة محافظة جديدة لا يتطلب تعديل المخطط أو قواعد الأمان، بل إضافة سجل إعداد في `PRODUCT_DECISIONS`.

## 3. ملاحظة تكامل Firebase Admin SDK وبيئة التشغيل
- التحقق من هوية المستخدم عبر `verifyIdToken()` يعمل على أي مشروع Firebase دون الحاجة لصلاحيات IAM إضافية.
- القراءة/الكتابة المباشرة من الخادم عبر `firebase-admin/firestore` تتطلب تفعيل `ADMIN_FIRESTORE_ENABLED=true` مع منح حساب الخدمة دور `roles/datastore.user`.
- سر توقيع Webhooks التجريبية (`SANDBOX_WEBHOOK_SECRET`) يُدار على الخادم فقط ولا يُكشف أبداً في حزمة المتصفح.
