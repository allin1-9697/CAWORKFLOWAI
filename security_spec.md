# CA360 AI — Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every business document inside `/firms/{firmId}/...` must carry `firmId` matching the path `{firmId}` and `firmOwnerId` matching the parent firm's `ownerId`. Cross-tenant reads or writes are unconditionally denied.
2. **Identity Integrity**: Users cannot forge `uid`, `ownerId`, `firmOwnerId`, or `executedByUid` during creation, nor escalate `role` to `super_admin` on `/users/{userId}`.
3. **Temporal Integrity**: `createdAt` and `updatedAt` timestamps on Firestore writes are strictly validated against `request.time`.
4. **Terminal State Locking**: Once a `GstRecord` or `TaxReturn` reaches `Filed`, or an `AuditEngagement` reaches `Signed`, non-admin edits are rejected to preserve statutory audit trails.
5. **PII Isolation**: `/users/{userId}` and `/demoLeads/{leadId}` cannot be listed or read by arbitrary signed-in users.
6. **Zero Query-Cost Amplification**: All `allow list` rules evaluate `resource.data` fields directly (`firmOwnerId == request.auth.uid`, `assignedToUid == request.auth.uid`, `clientUid == request.auth.uid`) with zero `get()`/`exists()` calls inside `list` rules.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Role Escalation on Profile Create**: `{ uid: attackerUid, email: "x@y.com", displayName: "X", role: "super_admin", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }` -> MUST return `PERMISSION_DENIED`.
2. **Shadow Ghost Field Injection**: Creating a Client with `{ ..., isVerified: true, adminBypass: true }` -> MUST return `PERMISSION_DENIED` via `keys().hasOnly(...)`.
3. **Cross-Tenant Firm Write**: Authenticated user B attempting `create` under `/firms/{firmA}/clients/{c1}` -> MUST return `PERMISSION_DENIED`.
4. **Client UID Spoofing in AI Log**: Creating `/firms/{firmA}/aiLogs/{l1}` with `executedByUid: "victim_uid"` -> MUST return `PERMISSION_DENIED`.
5. **Path Variable ID Poisoning**: Writing to `/firms/bad$id!with/spaces/clients/c1` -> MUST return `PERMISSION_DENIED` via `isValidId()`.
6. **Denial-of-Wallet Oversized String**: Creating a Client with `name` of 10,000 characters -> MUST return `PERMISSION_DENIED` via `.size()` enforcement.
7. **Client Timestamp Forgery**: Creating a Firm with `createdAt: new Date("2020-01-01")` instead of `serverTimestamp()` -> MUST return `PERMISSION_DENIED`.
8. **Immutable Owner Tampering**: Updating a Firm to change `ownerId` from owner A to attacker B -> MUST return `PERMISSION_DENIED`.
9. **Terminal State Violation**: Updating a `TaxReturn` whose existing status is `'Filed'` back to `'Draft'` as non-admin -> MUST return `PERMISSION_DENIED`.
10. **Blanket User List Scraping**: Non-admin user calling `getDocs(collection(db, 'users'))` -> MUST return `PERMISSION_DENIED`.
11. **Unverified Email Bypass**: User token with `email_verified: false` attempting a firm write -> MUST return `PERMISSION_DENIED`.
12. **Demo Lead Read Harvesting**: Arbitrary signed-in CA user attempting to read `/demoLeads/{leadId}` -> MUST return `PERMISSION_DENIED` (only super admin can read leads).
