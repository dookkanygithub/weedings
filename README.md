# زفاف الشرقية — منصة حجز خدمات الأفراح والمناسبات (المرحلة 1)

منصة Marketplace رقمية لحجز قاعات الأفراح وخدمات المناسبات، بنطاق إطلاق أول في **مدينة الزقازيق ومحافظة الشرقية (مصر)** مع قابلية التوسع الجغرافي لبقية المدن والمحافظات دون تعديل بنية قاعدة البيانات.

## الثوابت التقنية والتشغيلية
- **اللغة والاتجاه:** العربية (`ar`) واتجاه RTL بالكامل (`dir="rtl"`).
- **العملة:** الجنيه المصري (`EGP`) بأعداد صحيحة في قاعدة البيانات وأرقام جدولية في الواجهة.
- **المنطقة الزمنية:** `Africa/Cairo`.
- **المكدس التقني:** React + TypeScript + Tailwind CSS (Frontend)، Node.js + Express + TypeScript (Backend)، Firebase Authentication، Cloud Firestore، وCloud Storage.

## هيكل المشروع المعياري
- `src/domain/`: الكيانات الـ 24 (`entities.ts`)، ثوابت الإطلاق (`constants.ts`)، نموذج الصلاحيات (`rbac.ts`)، ومخططات التحقق (`validation.ts`).
- `src/server/`: طبقة الخادم المفصولة عن الواجهة — تهيئة Firebase Admin (`firebaseAdmin.ts`)، طبقة المستودعات (`repositories/dataRepository.ts`)، وسطاء الحماية (`middleware/rbacFivePoint.ts`، `rateLimit.ts`، `validateInput.ts`)، ومسارات API (`routes/apiRouter.ts`).
- `src/client/`: واجهة React، عميل Firebase (`firebase/clientApp.ts`, `AuthContext.tsx`, `firestoreErrors.ts`)، ومكتبة نظام التصميم (`design-system/components.tsx`).
- `tests/`: اختبارات المصادقة، تعدد الأنشطة التجارية، عزل بيانات العملاء والموردين، والتحقق الخماسي على الخادم (`403 Forbidden`).

## أوامر التشغيل والاختبار
```bash
npm install
npm run dev          # تشغيل خادم Express + Vite على المنفذ 3000
npm test             # تشغيل اختبارات Vitest الأمنية والوظيفية
npm run lint         # فحص الأنواع TypeScript
npm run lint:rules   # فحص قواعد firestore.rules عبر @firebase/eslint-plugin-security-rules
npm run build        # بناء الواجهة للإنتاج
```
