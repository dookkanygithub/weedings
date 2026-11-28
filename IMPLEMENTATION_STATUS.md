# حالة التنفيذ ومصفوفة التتبع — المرحلتان 1 و 2 (IMPLEMENTATION_STATUS.md)

**حالة المرحلة 1:** مكتملة ومختبرة ومحفوظة على الوسم `v0.1-phase1`.
**حالة المرحلة 2:** مكتملة ومختبرة وجاهزة للمراجعة قبل الانتقال إلى المرحلة 3.

## مصفوفة التتبع الشاملة (Traceability Matrix)

| Requirement (المتطلب) | Implementation (التنفيذ البرمجي) | Database (قاعدة البيانات) | API (نقاط النهاية) | UI (واجهة المستخدم) | Test (الاختبارات) | Acceptance Status (حالة القبول) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. هيكل المشروع المعياري وفصل الواجهة عن الخادم** | `src/domain/*`، `src/server/*`، `src/client/*`، `server.ts` | — | `GET /api/v1/health` | `src/App.tsx` | `npm run lint` + `npm run build` | مقبول ومكتمل |
| **2. نظام التصميم العربي RTL (ألوان، خطوط، نماذج، جداول، حالات)** | `src/index.css`، `src/client/design-system/components.tsx` | — | — | `DesignSystemShowcase.tsx` | `npm run build` + تحقق بصري | مقبول ومكتمل |
| **3. مخطط Cloud Firestore (25 كياناً + 19 فهرساً مركباً)** | `src/domain/entities.ts`، `firebase-blueprint.json` | `firestore.indexes.json` (25 كيان + 19 فهرس) | `IDataRepository` | `SchemaExplorerSection.tsx` | `firestore.rules.test.ts` + ESLint | مقبول ومكتمل |
| **4. المصادقة (Email/Password + Google + جاهزية الهاتف)** | `src/client/firebase/AuthContext.tsx`، `firebaseAdmin.ts` | `/users/{uid}` + `/users/{uid}/private/pii` | `POST /api/v1/auth/sync` | `AuthAndRbacPortal.tsx` | `tests/rbacFivePoint.test.ts` | مقبول ومكتمل |
| **5. الأدوار الخمسة وتعدد الأنشطة (`BUSINESS_MEMBER`)** | `src/domain/rbac.ts` | `/business_members/{biz_uid}` | `GET /api/v1/auth/me`، `/businesses/:id/members` | مبدّل النشاط في `AuthAndRbacPortal.tsx` | `tests/rbacFivePoint.test.ts` | مقبول ومكتمل |
| **6. التحقق الخماسي على الخادم (401 / 403 Forbidden)** | `src/server/middleware/rbacFivePoint.ts` | `/audit_logs/{logId}` | جميع المسارات المحمية تحت `/api/v1/*` | فاحص المسارات الحي | `tests/rbacFivePoint.test.ts` + `phase2` | مقبول ومكتمل |
| **7. Firestore Security Rules + Rate Limit + Input Validation** | `firestore.rules`، `rateLimit.ts`، `validateInput.ts` | منشور عبر `DeployRules` | `validateBody` + `rateLimit` | `ErrorBoundary.tsx` | `npx eslint firestore.rules` + `vitest` | مقبول ومكتمل |
| **8. إدارة الكيان التجاري والخدمات (Photographer vs Media Coverage)** | `src/domain/constants.ts`، `catalogRouter.ts` | `/businesses` + `/branches` + `/listings` + `/services` | `POST/PATCH /branches · /listings · /services` | `VendorCatalogWorkspace.tsx` | `tests/phase2CatalogAndAvailability.test.ts` | مقبول ومكتمل |
| **9. الباقات والإصدارات التاريخية غير القابلة للتعديل** | `catalogRouter.ts`، `dataRepository.ts` | `/packages` + `/package_versions` (Immutable) | `POST/PATCH /packages` · `GET /versions` | `VendorCatalogWorkspace.tsx` | `tests/phase2CatalogAndAvailability.test.ts` | مقبول ومكتمل |
| **10. الإضافات وسلسلة مسؤولية القاعات (`Venue-Managed Add-ons`)** | `src/domain/validation.ts`، `catalogRouter.ts` | `/add_ons` + `/package_add_ons` | `POST /add-ons` · `POST /packages/:id/add-ons` | `MarketplaceSearchSection` + `VendorCatalogWorkspace` | `tests/phase2CatalogAndAvailability.test.ts` | مقبول ومكتمل |
| **11. الموارد المستقلة ومحرك التوافر (`Africa/Cairo`)** | `src/domain/availability.ts`، `catalogRouter.ts` | `/resources` + `/resource_holds` | `POST/PATCH /resources` · `GET /resources/:id/availability` | `MarketplaceSearchSection` + `VendorCatalogWorkspace` | `tests/phase2CatalogAndAvailability.test.ts` | مقبول ومكتمل |
| **12. تخزين الوسائط والبحث المنظم وتوثيق الـ API** | `mediaStorage.ts`، `catalogRouter.ts`، `API_DOCUMENTATION.md` | `/media_assets` + `firestore.indexes.json` | `POST/DELETE /media` · `GET /search` | `MarketplaceSearchSection` + `VendorCatalogWorkspace` | `tests/phase2CatalogAndAvailability.test.ts` | مقبول ومكتمل |
