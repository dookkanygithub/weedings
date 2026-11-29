# استراتيجية الاختبارات وضمان الجودة — زفاف الشرقية (TESTING.md)

تغطي منظومة الاختبارات في المنصة جميع المراحل من التأسيس (Phase 1) إلى المراجعة الأمنية والأداء والتدقيق النهائي (Phase 5)، وتعمل بدون اختبارات شكلية عبر خادم Express فعلي ومستودع `InMemoryDataRepository` مع التحقق الساكن لقواعد Firestore.

---

## 1. أوامر الاختبار والفحص المعتمدة
```bash
npm test             # تشغيل كافة ملفات الاختبار في Vitest (34 اختباراً عبر 7 ملفات)
npm run lint         # فحص أنواع TypeScript (tsc --noEmit) بدون أخطاء
npm run lint:rules   # تدقيق DRAFT_firestore.rules وfirestore.rules عبر ESLint Security Rules
npm run build        # التحقق من بناء الواجهة الإنتاجي عبر Vite
```

---

## 2. مصفوفة تغطية السيناريوهات الـ 26+ في الاختبارات الآلية

| # | السيناريو المطلوب | ملف الاختبار المغطي | التحقق الفعلي |
| :-: | :--- | :--- | :--- |
| 1 | المصادقة ورفض التوكن المزور والبريد غير المفعّل | `tests/rbacFivePoint.test.ts` | `401 UNAUTHORIZED` + `403 EMAIL_NOT_VERIFIED` |
| 2 | الأدوار الخمسة وتعدد الأنشطة ومنع التصعيد الذاتي | `tests/rbacFivePoint.test.ts` + `phase5FullQaAndSecurity.test.ts` | حجب `ADMIN_MODERATE`/`FINANCE_APPROVE_SETTLEMENT` عن الأعضاء + حظر ترقية الموظف لمالك (`403`) |
| 3 | عزل بيانات العملاء والموردين ونطاق الفروع | `tests/rbacFivePoint.test.ts` | نقطة 3 و4 من `rbacFivePoint.ts` (`403 Forbidden`) |
| 4 | إنشاء الكيان التجاري، الفرع، العرض، الخدمة (مع التمييز `PHOTOGRAPHER` vs `MEDIA_COVERAGE`) والباقة | `tests/phase2CatalogAndAvailability.test.ts` | إنشاء `v1` وتأكيد تمييز الفئات في البحث |
| 5 | تعديل إصدار باقة (`v2`) دون تغيير الحجوزات السابقة | `tests/phase2CatalogAndAvailability.test.ts` + `phase3BookingLifecycle.test.ts` | تجميد `packageVersionId` والأسعار في الحجز القديم |
| 6 | الإضافات وسلسلة مسؤولية القاعة (`Venue-Managed Add-ons`) | `tests/phase2CatalogAndAvailability.test.ts` | إجبار `liablePartyToCustomer === 'VENUE'` عندما `isVenueManaged === true` |
| 7 | عرض السعر المخصص (`QUOTATION`) ثم القبول والتحويل الذري | `tests/phase3BookingLifecycle.test.ts` | تحويل `SENT -> ACCEPTED -> BOOKING (QUOTATION)` مع فحص التوافر |
| 8 | الحجز المباشر من باقة معتمدة دون عروض أسعار وهمية | `tests/phase3BookingLifecycle.test.ts` | إنشاء حجز `DIRECT_PACKAGE` دون أي مستند `QUOTATION` |
| 9 | منع التعارض ومسابقة طلبين متزامنين (`Promise.all`) | `tests/phase3BookingLifecycle.test.ts` | فوز طلب واحد (`201`) ورفض المنافس (`409`) |
| 10 | انتهاء صلاحية `RESOURCE_HOLD` والتحرير اليدوي والآلي | `tests/phase3BookingLifecycle.test.ts` | تجاهل القفل المنتهي `expiresAt <= now` + `/admin/holds/sweep-expired` |
| 11 | مدفوعات Sandbox ومنع `LIVE` وبيانات البطاقات وعدم كفاية عودة العميل | `tests/phase4FinancialAndCompletion.test.ts` | `403 LIVE_PAYMENTS_NOT_APPROVED` + `400 .strict()` + `confirmed: false` |
| 12 | التحقق من توقيع Webhook (`HMAC-SHA256`) وتكرار الإشعار (`Idempotency`) | `tests/phase4FinancialAndCompletion.test.ts` | `401 INVALID_WEBHOOK_SIGNATURE` + عدم تكرار قيود `FINANCIAL_LEDGER` |
| 13 | فصل المحصّل إلكترونياً عن السداد المباشر خارج المنصة | `tests/phase4FinancialAndCompletion.test.ts` | دقة `BookingFinancialSummary` (`collectedOnlineEgp` vs `paidDirectOffPlatformEgp`) |
| 14 | ثبات `agreementSnapshot` ومنع التعديل المباشر | `tests/phase3BookingLifecycle.test.ts` + `firestore.rules.test.ts` | `403 IMMUTABLE_SNAPSHOT` |
| 15 | منع تعديل أو حذف `FINANCIAL_LEDGER` وحصر `REVERSAL_ENTRY` في `SUPER_ADMIN` | `tests/phase4FinancialAndCompletion.test.ts` + `phase5FullQaAndSecurity.test.ts` | خطأ مستودع + `403` على `PATCH/DELETE` + رفض `ADMIN`/`VENDOR` للعكس |
| 16 | الإلغاء وفق السياسة المجمدة وإعادة الجدولة (`Reschedule`) | `tests/phase4FinancialAndCompletion.test.ts` | 100% / 50% استرداد وفق الفئة والأيام + فحص توافر عند التأجيل |
| 17 | الاسترداد الكلي (100%) والجزئي ومنع تجاوز المحصّل | `tests/phase4FinancialAndCompletion.test.ts` + `phase5FullQaAndSecurity.test.ts` | `409 REFUND_EXCEEDS_CAPTURED` + `COMMISSION_REVERSAL` |
| 18 | تعليق المورد (`SUSPENDED`) وحماية العقود المؤكدة | `tests/phase3BookingLifecycle.test.ts` | إبقاء `CONFIRMED` + تحويل `PENDING_VENDOR` + إلغاء `AWAITING_DEPOSIT` |
| 19 | نافذة إثبات الاكتمال ومنع الإكمال التلقائي عند وجود نزاع مفتوح | `tests/phase4FinancialAndCompletion.test.ts` | حجب الحجز المتنازع عليه في `blockedByDisputeIds` |
| 20 | منع التقييم قبل إثبات الاكتمال أو مع نزاع مفتوح | `tests/phase3BookingLifecycle.test.ts` + `phase4FinancialAndCompletion.test.ts` | `409` قبل `COMPLETED` و`201` بعده |
| 21 | فصل التسوية المالية (`SETTLEMENT`) عن الاكتمال وحظر الصرف `LIVE` | `tests/phase4FinancialAndCompletion.test.ts` | تسوية منفصلة للـ `COMPLETED` غير المتنازع عليها فقط |
| 22 | تعديلات ما بعد الحجز بالموافقة الثنائية (`BOOKING_ADJUSTMENT`) | `tests/phase3BookingLifecycle.test.ts` | التعديل لا يطبَّق إلا بعد موافقة العميل والمورد |
| 23 | المناسبة متعددة الحجوزات (`EVENT`) ولوحة زفافي | `tests/phase3BookingLifecycle.test.ts` | تجميع قاعة + مصور + تغطية إعلامية تحت مناسبة واحدة |
| 24 | عزل تخزين الوسائط ومنع `Path Traversal` | `tests/phase2CatalogAndAvailability.test.ts` + `phase5FullQaAndSecurity.test.ts` | فحص Magic Bytes + حظر ربط عرض منافس + حظر `..` |
| 25 | الأداء والاستجابة المتزامنة (`Performance`) | `tests/phase5FullQaAndSecurity.test.ts` | تنفيذ 20 طلباً متزامناً للبحث والتوافر ولوحة الحدث في `< 1500ms` |
| 26 | التجاوب (`RTL/Mobile`)، خلو الروابط الخاملة والأسرار، واكتمال الوثائق | `tests/phase5FullQaAndSecurity.test.ts` + `firestore.rules.test.ts` | تحقق آلي شامل للواجهات و`index.html` و`firestore.rules` |
| 27 | **اختبار استعادة النسخة الاحتياطية الفعلي (Backup Export & Restore Drill)** | `tests/backupRestoreDrill.test.ts` | تصدير مع بصمة `SHA-256` ← محاكاة فقدان/عبث ← استعادة `FULL_REPLACE` و`IDEMPOTENT_MERGE` ← تطابق `agreementSnapshot` و`FINANCIAL_LEDGER` بلا تكرار |

