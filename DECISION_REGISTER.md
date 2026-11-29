# سجل القرارات العشرة للمنتج — زفاف الشرقية (DECISION_REGISTER.md)

يُحفظ هذا السجل في مجموعة `product_decisions` وتُفرض بواباته برمجياً على الخادم في مسارات الحجز، عروض الأسعار، الإضافات، التعديلات، التواصل، المدفوعات، والتسويات.

| # | المعرف (`id`) | العنوان والمجال | الحالة الافتراضية | الإعدادات الافتراضية (`valueJson`) والضوابط |
| :-: | :--- | :--- | :---: | :--- |
| 1 | `dec_01_city_scope_zagazig` | نطاق الإطلاق الأول: الزقازيق والشرقية | `APPROVED` | `defaultCityId: 'city_zagazig'`, `defaultGovernorateId: 'gov_sharqia'`, `currency: 'EGP'`, `timezone: 'Africa/Cairo'` |
| 2 | `dec_02_direct_package_booking` | الحجز المباشر للباقات وبوابة المدفوعات/العمولات | `APPROVED` | `requireHoldForDirectBooking: false`, `paymentMode: 'SANDBOX_ONLY'`, `livePaymentsEnabled: false`, `realCommissionsEnabled: false` (**يحظر `LIVE` بـ `403` حتى اعتماد الإنتاج**) |
| 3 | `dec_03_custom_quotation_flow` | مسار طلب وعرض السعر المخصص (`QUOTATION`) | `APPROVED` | `allowConvertToBooking: true`, `defaultValidityDays: 7` |
| 4 | `dec_04_resource_hold_ttl` | مدة القفل المؤقت الذري للمورد (`RESOURCE_HOLD`) | `APPROVED` | `holdTtlMinutes: 15`, `enforceExpirySweep: true` |
| 5 | `dec_05_contact_visibility_policy` | سياسة كشف بيانات التواصل للعميل والمورد | `APPROVED` | `revealOnlyAfterStatus: 'CONFIRMED'`, `maskPhonePreConfirmation: true` |
| 6 | `dec_06_venue_managed_addons_liability` | مسؤولية الإضافات المُدارة من القاعة (`Venue-Managed`) | `APPROVED` | `forceLiablePartyToVenue: true` |
| 7 | `dec_07_booking_adjustment_dual_consent` | تعديل الحجوزات بالموافقة الثنائية | `APPROVED` | `requireCustomerAndVendorConsent: true`, `recheckAvailability: true` |
| 8 | `dec_08_tenth_ramadan_expansion` | توسيع النطاق الجغرافي إلى مدينة العاشر من رمضان | `PENDING` | `cityId: 'city_10th_ramadan'`, `enabled: false` (**يُرفض الحجز بـ `403` ما لم يتحول إلى `APPROVED`**) |
| 9 | `dec_09_review_after_completion_only` | حصر التقييم بعد الإتمام ونافذة التأكيد | `APPROVED` | `requiredBookingStatus: 'COMPLETED'`, `completionConfirmationWindowHours: 48` |
| 10 | `dec_10_vendor_suspension_protection` | حماية الحجوزات المؤكدة عند تعليق نشاط المورد | `APPROVED` | `preserveConfirmed: true`, `pendingToAdminReview: true`, `cancelAwaitingDeposit: true`, `releaseActiveHolds: true` |

## ضوابط الحوكمة على سجل القرارات
1. **قراءة السجل:** متاحة للمشرفين (`ADMIN` و`SUPER_ADMIN`) عبر `GET /api/v1/admin/decisions`.
2. **تحديث حالة التفعيل (`status`):** عبر `PATCH /api/v1/admin/decisions/:decisionId/status` (`ADMIN`/`SUPER_ADMIN`) مع تسجيل في `AUDIT_LOG`.
3. **تعديل الهيكلة والقيم السيادية (`PUT`):** محصور على `SUPER_ADMIN` (`Permission.SYSTEM_MANAGE_DECISIONS`) وموثق في `AUDIT_LOG`.
4. **بوابة التفعيل التجاري الحقيقي:** يُمنع تفعيل المدفوعات الحقيقية (`livePaymentsEnabled`) أو صرف العمولات الفعلية (`realCommissionsEnabled`) في الواجهة أو الخادم إلا بعد موافقة صريحة من مالك المنصة (`SUPER_ADMIN`) وربط بوابة الدفع الرسمية في الإنتاج.
