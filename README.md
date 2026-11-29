# زفاف الشرقية — منصة حجز خدمات الأفراح والمناسبات (المراحل 1 إلى 5)

منصة Marketplace رقمية متكاملة لحجز قاعات الأفراح وخدمات المناسبات، بنطاق إطلاق أول في **مدينة الزقازيق ومحافظة الشرقية (مصر)** مع قابلية التوسع الجغرافي لبقية المدن والمحافظات دون تعديل بنية قاعدة البيانات.

## الثوابت التقنية والتشغيلية
- **اللغة والاتجاه:** العربية (`ar`) واتجاه RTL بالكامل (`dir="rtl"`).
- **العملة:** الجنيه المصري (`EGP`) بأعداد صحيحة في قاعدة البيانات وأرقام جدولية في الواجهة.
- **المنطقة الزمنية:** `Africa/Cairo`.
- **المكدس التقني:** React + TypeScript + Tailwind CSS (Frontend)، Node.js + Express + TypeScript (Backend)، Firebase Authentication، Cloud Firestore، وCloud Storage (مع محول دفع Sandbox موثق بـ HMAC-SHA256).

## هيكل المشروع المعياري
- `src/domain/`: الكيانات الـ 26 (`entities.ts`)، ثوابت الإطلاق (`constants.ts`)، نموذج الصلاحيات (`rbac.ts`)، دورات الحالات (`stateMachines.ts`)، محرك التوافر (`availability.ts`)، سياسات الإلغاء المجمدة (`cancellationPolicy.ts`)، ومخططات التحقق الصارمة (`validation.ts`).
- `src/server/`: طبقة الخادم — التهيئة (`firebaseAdmin.ts`)، المستودعات والعمليات الذرية (`repositories/dataRepository.ts`)، وسطاء الحماية (`middleware/rbacFivePoint.ts`، `rateLimit.ts`، `validateInput.ts`)، خدمات الوسائط والإشعارات والدفع والنسخ الاحتياطي (`services/*`)، والموجّهات المعيارية (`routes/*`).
- `src/client/`: واجهة React العربية RTL، تكامل عميل Firebase (`firebase/*`)، نظام التصميم (`design-system/components.tsx`)، وشاشات البحث، لوحة زفافي، مساحة الموردين، المالية والتسويات، والحوكمة.
- `tests/`: 7 ملفات اختبار (34 اختباراً شاملاً) تغطي المراحل 1 إلى 5، قواعد أمان Firestore، ودورة استعادة النسخ الاحتياطية.

## فهرس التوثيق الكامل (10 ملفات)
1. `README.md` — نظرة عامة وأوامر التشغيل السريع
2. `ARCHITECTURE.md` — المعمارية وفصل الطبقات
3. `DATABASE_SCHEMA.md` — الكيانات الـ 26 والفهارس المركبة
4. `BUSINESS_RULES.md` — قواعد العمل، الكتالوج، الأقفال، الدفتر المالي، الإلغاء، والاكتمال
5. `API_DOCUMENTATION.md` — مرجع واجهات `/api/v1/*`
6. `SECURITY.md` — التحقق الخماسي، قواعد Firestore، عزل PII، وحماية Sandbox والدفتر المالي
7. `TESTING.md` — استراتيجية الاختبارات ومصفوفة السيناريوهات الـ 26+
8. `DEPLOYMENT.md` — استراتيجية النسخ الاحتياطي والاستعادة (PITR/Export/Restore Drill)، قيود AI Studio، وقائمة النشر
9. `DECISION_REGISTER.md` — سجل القرارات العشرة وبوابات التفعيل
10. `IMPLEMENTATION_STATUS.md` — مصفوفة التتبع النهائية من المتطلب حتى حالة القبول
11. `CHANGE_CONTROL.md` — نظام إدارة التغييرات وسجل الأثر (`CR-01`..`CR-10`)

## أوامر التشغيل والاختبار
```bash
npm install
npm run dev          # تشغيل خادم Express + Vite على المنفذ 3000
npm test             # تشغيل كافة اختبارات Vitest (34 اختباراً عبر 7 ملفات)
npm run lint         # فحص أنواع TypeScript (tsc --noEmit)
npm run lint:rules   # فحص قواعد firestore.rules عبر @firebase/eslint-plugin-security-rules
npm run build        # بناء الواجهة للإنتاج عبر Vite
```
