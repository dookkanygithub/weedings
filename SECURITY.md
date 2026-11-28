# السياسة الأمنية والتحكم بالوصول (SECURITY.md)

## 1. مبدأ عدم الثقة في الواجهة (Zero Client Trust)
لا تعتمد المنصة على إخفاء الأزرار في React كوسيلة حماية. تُفرض كل الصلاحيات على مستويين مستقلين:
1. **خادم Node.js (`enforceFivePointRbac`)** قبل أي منطق أعمال أو قاعدة بيانات.
2. **قواعد Cloud Firestore (`firestore.rules`)** المدققة عبر `@firebase/eslint-plugin-security-rules`.

## 2. التحقق الخماسي الإلزامي على الخادم (5-Point Backend RBAC)
نظراً لأن Firebase Admin SDK يتجاوز Firestore Security Rules، يتحقق الوسيط `src/server/middleware/rbacFivePoint.ts` من النقاط الخمس الآتية في كل عملية حساسة:
1. **هوية المستخدم (Identity):** استخراج Bearer Token والتحقق منه عبر `verifyIdToken` (`401 Unauthorized` عند الفشل) والتحقق من `email_verified` للعمليات الحساسة.
2. **الدور الأساسي (Primary Role):** قراءة سجل `USER` الموثوق من قاعدة البيانات (تجاهل أي دور مرسل من العميل) والتحقق من `status == 'ACTIVE'` والدور المسموح (`403 Forbidden`).
3. **العضوية في النشاط التجاري المستهدف (`BUSINESS_MEMBER`):** عند استهداف نشاط تجاري، التحقق من وجود عضوية `ACTIVE` تربط `userId` بـ `businessId` (`403 Forbidden` عند الغياب أو الإلغاء `REVOKED`).
4. **ملكية أو نطاق المورد/الحجز (Ownership & Branch Scope):**
   - العميل لا يقرأ أو يدير إلا حجوزاته (`booking.customerId === user.id`).
   - عضو النشاط التجاري لا يصل إلا لموارد وحجوزات نشاطه (`resource.businessId === targetBusinessId`) وضمن فروعه المصرح بها (`allowedBranchIds`).
5. **الصلاحية التنفيذية (Operation Permission):** مطابقة الصلاحية المطلوبة (`Permission`) مع الصلاحيات الفعالة للدور أو العضوية، مع تسجيل الرفض في `AUDIT_LOG`.

## 3. حماية المدخلات ومعدل الطلبات والتخزين
- **Input Validation:** جميع أجسام الطلبات تمر عبر مخططات Zod `.strict()` (`validateBody`) التي ترفض أي حقول إضافية خفية (Shadow Fields) أو معرفات تتجاوز regex `^[a-zA-Z0-9_-]{3,128}$`.
- **Rate Limiting:** تطبيق `generalApiRateLimiter` (120 طلب/دقيقة) و`sensitiveMutationRateLimiter` (25 طلب/دقيقة للعمليات الحساسة).
- **HTTP Hardening:** تفعيل `helmet`، تحديد حجم JSON بـ `64kb`، وسياسة CORS مقيدة بنطاقات المشروع.
- **PII Isolation:** فصل البريد والهاتف والعنوان في `/users/{userId}/private/pii` وعدم تخزين أي أسرار أو مفاتيح خدمة في الواجهة الأمامية.
- **Immutability:** منع التعديل أو الحذف من العميل على `financial_ledger`, `audit_logs`, و`package_versions`.
