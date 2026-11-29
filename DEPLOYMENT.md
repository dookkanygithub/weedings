# استراتيجية النشر والنسخ الاحتياطي والاستعادة — زفاف الشرقية (DEPLOYMENT.md)

---

## 1. استراتيجية النسخ الاحتياطي والاستعادة (Backup, Recovery & PII Protection)

### أ. التصدير والنسخ الاحتياطي التلقائي (Scheduled Firestore Export + PITR)
1. **تفعيل Point-in-Time Recovery (PITR) على Cloud Firestore** في بيئة الإنتاج لتوفير استرجاع فوري بدقة الدقيقة خلال نافذة 7 أيام لحماية العقود (`bookings`) والدفتر المالي (`financial_ledger`).
2. **تصدير مجدول يومي (`gcloud firestore export`)** إلى دلو Cloud Storage مخصص ومشفر بمفاتيح Google-managed / CMEK (`gs://<project>-firestore-backups/daily/YYYY-MM-DD`) مع تفعيل `Object Versioning` و`Bucket Lock` لحماية نسخ الدفتر المالي من العبث.
3. **نسخ احتياطي لملفات الوسائط (`Cloud Storage`)**: تفعيل النسخ عبر المناطق (`Dual/Multi-Region` أو نسخة احتياطية يومية) على دلو وسائط الأنشطة التجارية.

### ب. سياسة الاحتفاظ بالبيانات (Retention Schedule)
| نوع النسخة / السجل | مدة الاحتفاظ | النطاق المشمول |
| :--- | :--- | :--- |
| **PITR (استعادة لحظية)** | 7 أيام متصلة | قاعدة البيانات التشغيلية بالكامل |
| **النسخ اليومية التلقائية** | 30 يوماً | جميع المجموعات المرجعية والتشغيلية |
| **النسخ الشهرية المؤرشفة (مالي وتدقيق)** | 365 يوماً فأكثر حسب الالتزام القانوني | `financial_ledger`, `payments`, `refunds`, `commissions`, `settlements`, `audit_logs`, `bookings.agreementSnapshot` |

### ج. إجراء الاستعادة والاختبار الدوري (Restore Procedure & Verification Drill)
1. **اختبار استعادة ربع سنوي (Quarterly Restore Drill):**
   - يُنشأ مشروع/بيئة Staging معزولة، ويُنفَّذ استيراد لآخر نسخة احتياطية عبر `gcloud firestore import gs://<bucket>/daily/<date>`.
   - يُقاس هدف زمن الاستعادة (**RTO <= 2 ساعة**) ونقطة الاستعادة (**RPO <= 24 ساعة للتصدير / <= 5 دقائق مع PITR**).
   - **فحص التطابق المحاسبي بعد الاستعادة:** التأكد من تطابق مجاميع `FINANCIAL_LEDGER` (`PAYMENT_IN - REFUND_OUT - COMMISSION_FEE - GATEWAY_FEE - SETTLEMENT_PAYOUT`) مع `booking.financialSummary.vendorNetReceivableEgp`، وسلامة `package_versions` و`agreementSnapshot` (مختبر آلياً في `src/server/services/backupRestore.ts` و`tests/backupRestoreDrill.test.ts`).
2. **استعادة جزئية انتقائية:** في حال حادث تشغيلي على مجموعة غير مالية (مثل `listings`)، يتم الاستيراد باستخدام `--collection-ids` (أو وضع `IDEMPOTENT_MERGE` في بيئة الاختبار) لتجنب الكتابة فوق القيود المالية الحديثة في `financial_ledger`.

### د. حماية البيانات الحساسة أثناء النسخ الاحتياطي
- **فصل PII:** تبقى بيانات الهوية والهواتف والبريد معزولة في المسار الفرعي `/users/{uid}/private/pii`؛ وعند التصدير لبيئات التطوير أو الاختبار، يُحظر تصدير مجموعة `private` أو يتم تنقيحها (Pseudonymization) قبل الاستخدام غير الإنتاجي.
- **عدم وجود بيانات بطاقات:** لا يحتوي النظام أصلاً على أرقام بطاقات (`PAN`/`CVV`)؛ لذا تبقى النسخ الاحتياطية خالية تماماً من بيانات البطاقات الحساسة.
- **حماية المفاتيح:** سر توقيع Webhooks (`SANDBOX_WEBHOOK_SECRET`) وبيانات مزود الدفع الحقيقي مستقبلاً تُحفظ في **Secret Manager** فقط ولا تدخل ضمن نسخ Firestore أو Git.

### هـ. مراقبة أخطاء قاعدة البيانات والالتزام التشغيلي (DB & Error Monitoring)
- مراقبة تنبيهات **Cloud Monitoring / Firestore Metrics**:
  - معدل أخطاء `PERMISSION_DENIED` و`ABORTED` (تضارب المعاملات على الموارد).
  - زمن استجابة الاستعلامات (`Read/Write Latency`) ونسبة استهلاك الحصة اليومية (`Quota exceeded` مع عرض رابط الترقية المخصص في Firestore Enterprise عند الحاجة).
  - مراقبة مؤشرات الخادم: تنبيه عند ارتفاع استجابات `5xx` أو فشل توقيع Webhook (`DENIED_401`) أو فشل مهمة تحرير الأقفال المنتهية (`sweep-expired`).

---

## 2. القيود الصريحة لبيئة Google AI Studio (Environment Constraints)
تم توثيق القيود الفعلية لبيئة AI Studio بدون إخفاء أو بدائل وهمية:
1. **المستودع الخلفي على خادم Node (`ADMIN_FIRESTORE_ENABLED`):** في مشاريع Firebase المجانية المدارة داخل AI Studio (Starter Tier)، لا تُمنح صلاحية IAM `roles/datastore.user` لحساب الخدمة من الخادم تلقائياً؛ لذا يعمل الخادم في هذه البيئة بـ `InMemoryDataRepository` للاختبارات والتجربة الحية، بينما تتولى قواعد `firestore.rules` (المنشورة فعلياً على `ai-studio-833a603e-ab72-4cb7-85ff-7300bf8610b6`) حماية وصول عميل Firebase. عند التفعيل على مشروع يملكه العميل مع دور IAM المناسب، يتم تفعيل `ADMIN_FIRESTORE_ENABLED=true`.
2. **تخزين الوسائط (`ADMIN_STORAGE_ENABLED`):** افتراضياً تُحفظ الوسائط محلياً في مسار مقيد `uploads/<businessId>/` مع فحص Magic Bytes و`X-Content-Type-Options: nosniff`؛ وعند النشر على Cloud Run / مشروع يمتلك Bucket مفعّل وصلاحيات Storage Admin، يُضبط `ADMIN_STORAGE_ENABLED=true` للرفع المباشر إلى Google Cloud Storage.
3. **الدفع التجريبي (`SANDBOX_ONLY`):** يعمل الدفع والتسويات حالياً في وضع `SANDBOX` حصراً؛ تفعيل الدفع الفعلي يتطلب ربط مزود دفع مصري معتمد (مثل Paymob / Fawry) وإيداع أسراره في Secret Manager واعتماد قرار `dec_02` من `SUPER_ADMIN`.
4. **الرفع على GitHub:** يُحفظ المستودع محلياً على فرع `main` مع الوسوم (`v0.1`..`v0.5`, `v1.0-rc1`)، ويتطلب الرفع إلى `https://github.com/dookkanygithub/weeding` تنفيذ `git push -u origin main --tags` من جهاز أو بيئة تمتلك صلاحيات مصادقة GitHub (PAT/SSH).

---

## 3. قائمة تحقق النشر للإنتاج (Production Deployment Checklist)
1. ضبط متغيرات البيئة في Secret Manager / Cloud Run: `NODE_ENV=production`, `ADMIN_FIRESTORE_ENABLED=true`, `ADMIN_STORAGE_ENABLED=true`, `SANDBOX_WEBHOOK_SECRET=<strong-random-secret>`.
2. نشر الفهارس والقواعد: `firebase deploy --only firestore:rules,firestore:indexes`.
3. بناء وتشغيل الخادم: `npm ci && npm run build && npm start` على المنفذ `3000`.
4. التحقق بعد النشر: `GET /api/v1/health`، ثم اختبار تدفق الحجز التجريبي ودورة `sweep-expired` ونسخة PITR.
