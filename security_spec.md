# Sherlock: The Lost & Found Detective — Security Specification

## 1. Access Control Matrix

| Collection Path | Read (Get/List) | Create | Update | Delete |
| :--- | :--- | :--- | :--- | :--- |
| `/users/{uid}` | Owner (`uid == auth.uid`) or Admin | Owner (`role == 'user'`, `uid == auth.uid`) or Admin | Owner (immutable `uid`, immutable `role`, immutable `createdAt`) or Admin | Admin only |
| `/users/{uid}/reports/{reportId}` | Owner (`uid == auth.uid`) or Admin | Owner (`ownerUid == auth.uid`, schema validated) | Owner (`ownerUid` immutable, schema validated) | Owner or Admin |
| `/users/{uid}/cases/{caseId}` | Owner (`uid == auth.uid`) or Admin | Owner (`ownerUid == auth.uid`, schema validated) | Owner (`ownerUid` immutable, schema validated) | Owner or Admin |
| `/users/{uid}/notifications/{notificationId}` | Owner (`uid == auth.uid`) or Admin | Owner (`ownerUid == auth.uid`, schema validated) | Owner (`ownerUid` immutable, schema validated) | Owner or Admin |
| `/users/{uid}/timeline/{eventId}` | Owner (`uid == auth.uid`) or Admin | Owner (`ownerUid == auth.uid`, schema validated) | Denied (append-only audit log) | Owner or Admin |
| `/publicFoundItems/{itemId}` | Authenticated users only (zero PII, zero hidden clues) | Authenticated owner (`authorUid == auth.uid`, no forbidden PII/hidden fields) | Author (`authorUid` immutable) or Admin | Author or Admin |
| `/{document=**}` | Denied | Denied | Denied | Denied |

## 2. Privacy & Security Guarantees
- **Zero PII in shared collections**: `/publicFoundItems/{itemId}` strictly forbids `contact`, `email`, `phone`, and `hidden_details` keys via `keys().hasOnly(...)` whitelisting.
- **Role escalation protection**: Non-admin users can only create `/users/{uid}` with `role == 'user'` and cannot modify `role` on update.
- **Document size & length enforcement**: Text fields (`title`, `description`, `photoUrl`, `reasoning`) have strict character caps in Firestore rules to prevent abuse or document bloat.
- **Default Deny**: All unmatched paths are explicitly denied.
