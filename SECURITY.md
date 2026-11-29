# السياسة الأمنية والتحكم بالوصول (SECURITY.md)

## 1. مبدأ عدم الثقة في الواجهة (Zero Client Trust)
لا تعتمد المنصة على إخفاء الأزرار في React كوسيلة حماية. تُفرض كل الصلاحيات على مستويين مستقلين:
1. **خادم Node.js (`enforceFivePointRbac`)** قبل أي منطق أعمال أو قاعدة بيانات.
2. **قواعد Cloud Firestore (`firestore.rules`)** المدققة عبر `@firebase/eslint-plugin-security-rules` والمنشورة عبر `DeployRules`.

## 2. التحقق الخماسي الإلزامي على الخادم (5-Point Backend RBAC)
يمر كل طلب محمي عبر الوسيط `src/server/middleware/rbacFivePoint.ts`:
1. **هوية المستخدم (Identity):** التحقق من `Bearer <Firebase ID Token>` عبر `verifyIdToken` (`401`) مع اشتراط `email_verified` للعمليات الحساسة.
2. **الدور الأساسي (Primary Role):** قراءة الدور من قاعدة البيانات وتجاهل أي دور يرسله العميل (`403 Forbidden`).
3. **العضوية في النشاط (`BUSINESS_MEMBER`):** التحقق من عضوية `ACTIVE` للنشاط المستهدف (`403`)، وحصر الصلاحيات المخصصة في `BUSINESS_SCOPED_PERMISSIONS` فقط مع منع الموظف (`VENDOR_STAFF`) من ترقية أي عضو إلى `VENDOR_OWNER` (`403 FORBIDDEN_OWNER_ESCALATION`).
4. **ملكية أو نطاق المورد/الحجز (Ownership & Branch Scope):** حصر العميل في حجوزاته وأحداثه، وحصر عضو النشاط في موارده وفروعه المصرح بها (`allowedBranchIds`).
5. **الصلاحية التنفيذية (`Permission`):** مطابقة الصلاحية المطلوبة مع تسجيل كل محاولات الرفض والقبول في `AUDIT_LOG`.

## 3. حماية المدخلات، الوسائط، المدفوعات التجريبية، والدفتر المالي (Phases 1–5)
- **Strict Validation:** جميع مدخلات الـ API تمر عبر مخططات Zod `.strict()` لرفض أي حقول خفية (بما في ذلك رفض حقول البطاقات أو صلاحيات المشرف داخل `BUSINESS_MEMBER`).
- **Media Storage Confinement:** التحقق من نوع MIME وتوقيع Magic Bytes وحدود الحجم، والتحقق من ملكية النشاط للـ `targetId` المستهدف عند الرفع، وحماية مسارات الملفات عبر `path.resolve` + `path.sep` (`resolveConfinedMediaFilePath`) مع رأس `X-Content-Type-Options: nosniff`.
- **Rate Limiting & HTTP Hardening:** `generalApiRateLimiter` + `sensitiveMutationRateLimiter` + `helmet` + حد `64kb` + CORS مقيد.
- **No Sensitive Card Data & Sandbox Gate:** لا يتم جمع أو تخزين أرقام البطاقات (`PAN`/`CVV`/`expiry`)، ويُرفض وضع `LIVE` بـ `403` ما لم يُعتمد قرار `dec_02` (`livePaymentsEnabled` / `realCommissionsEnabled`).
- **Webhook Integrity & Anti-Spoofing:** التحقق من التوقيع الرقمي `x-webhook-signature` بـ `HMAC-SHA256` و`crypto.timingSafeEqual` مع سر محفوظ على الخادم (`SANDBOX_WEBHOOK_SECRET`)، وعدم اعتبار عودة العميل لصفحة الرجوع تأكيداً للدفع، ومنع تكرار القيود بـ Idempotency.
- **Append-Only Ledger & Snapshot Immutability:** أي محاولة `PATCH`/`DELETE` على `financial_ledger` تُقابل بـ `403 IMMUTABLE_FINANCIAL_LEDGER` في الخادم، خطأ حتمي في المستودع، وحظر في `firestore.rules`. والتعديل المالي الوحيد المسموح هو قيد عكسي (`REVERSAL_ENTRY`) بواسطة `SUPER_ADMIN` حصراً.
- **Dispute Hold & Review Gate:** وجود نزاع مفتوح يمنع المسح الإداري من إغلاق الحجز كـ `COMPLETED`، ويمنع إنشاء التقييمات والتسويات المالية حتى الفصل الإداري.
