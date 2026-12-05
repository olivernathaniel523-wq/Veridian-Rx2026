# Pharmacy Management System Security Specification

## Data Invariants
1. A `UserProfile` at `/users/{uid}` cannot self-assign `role: 'admin'` on creation unless the caller is the bootstrapped administrator (`olivernathaniel523@gmail.com` with `email_verified == true`).
2. A non-admin user cannot mutate `role` or `status` on `/users/{uid}` and cannot read other users' PII profiles.
3. Only verified administrators (`isAdmin()`) may create, edit catalog specs, or delete documents in `/medications/{medId}`, or manage `/admins/{uid}` and `/suppliers/{supplierId}`.
4. Active pharmacy staff (`isActiveStaff()`) may update `/medications/{medId}` ONLY by decrementing `quantity` (`dispense`) while setting `updatedBy == request.auth.uid` and `updatedAt == request.time`.
5. Every `/stockMovements/{movementId}` document must reference an existing `/medications/{medicationId}`, is strictly immutable after creation, and staff may only create `type: 'dispense'` entries for themselves.
6. Every `/restockRequests/{requestId}` created by staff must start with `status: 'pending'`, `requestedByUid == request.auth.uid`, and reference an existing medication; only admins can approve, fulfill, or decline requests.

## The "Dirty Dozen" Adversarial Payloads

1. **Privilege Escalation on Signup**: Staff user sends `{ uid: "u1", role: "admin", status: "active", ... }` to `/users/u1` -> `PERMISSION_DENIED`.
2. **Self-Promotion via Profile Update**: Staff user updates `/users/u1` with `{ role: "admin" }` -> `PERMISSION_DENIED`.
3. **Unverified Email Spoof**: User with `email: "olivernathaniel523@gmail.com"` and `email_verified: false` attempts admin write -> `PERMISSION_DENIED`.
4. **PII Cross-User Read**: Staff user `u1` attempts `get` on `/users/u2` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Admin or Staff sends extra ghost field `{ isVerified: true }` on `/medications/m1` -> `PERMISSION_DENIED`.
6. **Staff Catalog Creation**: Staff user attempts `create` on `/medications/m1` -> `PERMISSION_DENIED`.
7. **Staff Illegal Stock Inflation**: Staff user updates `/medications/m1` increasing `quantity` from 20 to 500 -> `PERMISSION_DENIED`.
8. **Staff Catalog Price Tampering**: Staff user updates `unitCost` on `/medications/m1` -> `PERMISSION_DENIED`.
9. **Orphaned Stock Movement**: User creates `/stockMovements/mv1` referencing non-existent `medicationId: "missing_med"` -> `PERMISSION_DENIED`.
10. **Audit Log Tampering**: Staff or Admin attempts `update` or `delete` on `/stockMovements/mv1` -> `PERMISSION_DENIED`.
11. **ID Poisoning**: User attempts `create` at `/medications/invalid$id!123` -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: User sends backdated `createdAt` or `updatedAt != request.time` -> `PERMISSION_DENIED`.
