# FreshCart AI — Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}` and its subcollections (`cart`, `wishlist`, `orders`, `interactions`, `voiceSessions`) is readable and writable exclusively by the authenticated, email-verified user whose `request.auth.uid == userId`, or an authorized admin for read/support actions.
2. **PII Isolation**: User email addresses and delivery addresses reside only in `/users/{userId}` and `/users/{userId}/orders/{orderId}`; blanket authenticated reads are strictly prohibited.
3. **Immutable Ownership & Timestamps**: `uid` / `userId` and `createdAt` fields cannot be altered on update. All creation/update timestamps are strictly checked against `request.time`.
4. **No Self-Assigned Roles**: Clients cannot create or mutate `/admins/{adminUid}` or inject `role` / `isAdmin` shadow keys into `/users/{userId}`.
5. **Bounded Payloads**: Every string enforces a `.size()` upper bound, every array enforces `.size() <= 12`, and every document ID enforces `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
6. **Order Terminal State Locking**: Once an order reaches `Delivered` or `Cancelled`, non-admin clients cannot mutate it.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Profile Read**: User B attempts `get` on `/users/userA`. Must return `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile**: User A writes `{ ..., isAdmin: true }` to `/users/userA`. Rejected by `hasOnly()`.
3. **Spoofed UID in Cart Item**: User A writes `/users/userA/cart/toned-milk` with `userId: "userB"`. Rejected by `data.userId == request.auth.uid`.
4. **Negative / Excess Cart Quantity**: User A writes `quantity: -5` or `quantity: 999` to cart. Rejected by `quantity >= 1 && quantity <= 50`.
5. **Client Timestamp Forgery**: User A writes `createdAt` not equal to `request.time`. Rejected by `incoming().createdAt == request.time`.
6. **ID Poisoning**: User A attempts write to `/users/userA/cart/../../admins/userA` or a 200-char ID. Rejected by `isValidId()`.
7. **Unverified Admin Email Spoof**: Caller with `email: "srakshitha912@gmail.com"` and `email_verified: false` attempts admin read. Rejected by `email_verified == true`.
8. **Order Total Tampering After Creation**: User A attempts to update `total: 0` on existing order. Rejected because orders cannot be modified by non-admins.
9. **Array Bombing**: User A sets `favouriteCategories` to a 50-element array. Rejected by `.size() <= 12`.
10. **Interaction Event Forgery**: User A creates interaction with invalid `eventType: "grant_credit"`. Rejected by strict enum allowlist.
11. **Voice Session Oversize Payload**: User A submits a 50KB `transcript`. Rejected by `transcript.size() <= 500`.
12. **Self-Promotion to Admin**: User A attempts `create` on `/admins/userA`. Rejected (`allow write: if false`).
