# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path is unconditionally denied (`read, write: if false`).
2. **Verified Identity**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Admin Authority**: Only the bootstrapped admin (`radenmuksit79@guru.smk.belajar.id`) or UIDs present in `/admins/{uid}` can create, update, or delete `/shareSettings/default`, `/admins/{userId}`, or `/sharedInvites/{inviteId}` membership fields.
4. **PII Isolation**: `/sharedInvites` stores teacher email addresses (`recipientEmail`). Non-admin verified users may only `get` or `list` invite documents where `resource.data.recipientEmail == request.auth.token.email.lower()`.
5. **Immutable Audit & Server Timestamps**: `createdAt` and `updatedAt` must match `request.time`. `invitedByUid`, `invitedByEmail`, `createdAt`, and `id` cannot be altered after creation.
6. **Bounded Fields & Regex**: All document IDs, slugs (`^[a-z0-9-]+$`), URLs (`^https?://.+`), emails, and strings enforce explicit `size()` limits.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Fail with PERMISSION_DENIED)
1. **Unauthenticated read** of `/sharedInvites` or `/shareSettings/default`.
2. **Email spoofing**: Verified token `email_verified: false` claiming `email: "radenmuksit79@guru.smk.belajar.id"` attempting to write `/shareSettings/default`.
3. **Non-admin privilege escalation**: Non-admin user attempting to `create` `/admins/{selfUid}`.
4. **PII blanket list**: Non-admin user running `list` on `/sharedInvites` without filtering to their own verified email (`recipientEmail == email`).
5. **Cross-user invite read**: Non-admin Teacher A attempting `get` on Teacher B's `/sharedInvites/{inviteId}`.
6. **Shadow / Ghost field injection**: Admin or user sending `{ ...validInvite, isSuperAdmin: true }` on `create` or `update`.
7. **Status hijacking by recipient**: Revoked teacher (`status: "revoked"`) attempting to update `status` back to `"active"` or `acceptedAt`.
8. **Timestamp forgery**: Client sending `createdAt` or `updatedAt` in the past instead of `request.time`.
9. **ID poisoning**: Creating `/sharedInvites/` with an invalid or oversized (>128 chars or containing spaces/slashes) document ID.
10. **XSS / JavaScript URL injection**: Admin or caller submitting `customLink: "javascript:alert(1)"` or `customBaseUrl: "data:text/html,..."`.
11. **Immutability breach**: Modifying `invitedByUid` or `createdAt` on an existing `/sharedInvites/{inviteId}` update.
12. **Arbitrary `shareSettings` document**: Creating `/shareSettings/other` instead of `/shareSettings/default`.
