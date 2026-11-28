# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Core Data Invariants
1. **Identity & Role Integrity**: A user document in `/users/{userId}` can never self-assign `primaryRole` to `ADMIN`, `SUPER_ADMIN`, or `VENDOR_OWNER` on creation without server/admin verification; users default strictly to `CUSTOMER`.
2. **PII Split Isolation**: Sensitive PII (`email`, `phoneNumber`, `nationalIdLast4`, `addressLine`) lives exclusively in `/users/{userId}/private/pii` and is readable/writable ONLY by `isOwner(userId)` or `isPlatformAdmin()`.
3. **Multi-Business Membership Binding**: Access to business-scoped resources (`/businesses/{businessId}`, `/branches`, `/listings`, `/bookings`, `/financial_ledger`) requires an active `BUSINESS_MEMBER` document (`/business_members/{businessId}_{userId}` with `status == 'ACTIVE'`). Revoking membership immediately revokes access.
4. **Customer & Vendor Isolation**: A `CUSTOMER` can only read/list bookings where `resource.data.customerId == request.auth.uid`. A vendor can only access bookings/resources belonging to businesses where they hold active `BUSINESS_MEMBER` access.
5. **Immutable Financial & Audit Trails**: `financial_ledger`, `audit_logs`, and `package_versions` are append-only/immutable from client SDKs; clients cannot delete or alter ledger entries or audit records.
6. **Temporal & ID Integrity**: All document IDs must match `^[a-zA-Z0-9_-]{3,128}$`. Client writes must use server timestamps (`request.time`) for `createdAt`/`updatedAt`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Role Self-Escalation on Signup**: `POST /users/{uid}` with `{ primaryRole: "SUPER_ADMIN" }` -> MUST return `PERMISSION_DENIED`.
2. **Shadow Field Injection (Ghost Key)**: `POST /users/{uid}` with `{ displayName: "أحمد", isVerified: true, adminOverride: true }` -> MUST return `PERMISSION_DENIED`.
3. **PII Cross-User Read**: Authenticated User B attempting `GET /users/{userA}/private/pii` -> MUST return `PERMISSION_DENIED`.
4. **Unverified Email Spoofing**: Token with `email: "Aboyousof33@gmail.com"` and `email_verified: false` attempting admin write -> MUST return `PERMISSION_DENIED`.
5. **ID Poisoning Attack**: Document write to `/listings/../../etc/passwd` or 500-char ID -> MUST return `PERMISSION_DENIED`.
6. **Cross-Vendor Booking Hijack**: Vendor A attempting `UPDATE /bookings/{bookingOfVendorB}` -> MUST return `PERMISSION_DENIED`.
7. **Cross-Customer Booking Scrape**: Customer A running unfiltered `LIST /bookings` without `customerId == uid` -> MUST return `PERMISSION_DENIED`.
8. **Ledger Tampering**: Vendor Owner attempting `UPDATE /financial_ledger/{entryId}` to inflate payout -> MUST return `PERMISSION_DENIED`.
9. **Audit Log Deletion**: Admin or Vendor attempting `DELETE /audit_logs/{logId}` -> MUST return `PERMISSION_DENIED`.
10. **Terminal Booking State Bypass**: Vendor attempting to revert a `COMPLETED` booking back to `PENDING_VENDOR` -> MUST return `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: Updating a booking with `{ status: 12345 }` or 100KB string in `reasonAr` -> MUST return `PERMISSION_DENIED`.
12. **Client-Spoofed Timestamp**: Creating an event or booking with `createdAt` set to a year in the past instead of `request.time` -> MUST return `PERMISSION_DENIED`.
