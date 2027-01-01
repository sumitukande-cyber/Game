# Kashmir Rally — Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Every document in `/users/{userId}` and `/saves/{userId}` is strictly owned by `request.auth.uid == userId`. No user can read, list, create, update, or delete another user's profile or cloud save.
2. **Zero Collection Listing**: Neither `/users` nor `/saves` permits `list` operations, preventing account or email enumeration.
3. **Immutable Identity & Creation Timestamps**: `uid` / `ownerId` and `createdAt` cannot change after creation; `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
4. **Strict Key Allowlists**: Both `create` and `update` reject undeclared shadow fields via `hasOnly(...)` and `affectedKeys().hasOnly(...)`.
5. **Bounded Types & Sizes**: All strings, numbers, arrays, and maps enforce strict type checks and hard upper bounds (e.g., `displayName <= 80`, `email <= 160`, `photoURL <= 512` HTTPS-only, `wallet` integer `0..100000000`, `odometerKm` number `0..10000000`, `ownedVehicles.size() <= 4` subset of known vehicles, `claimedMissions.size() <= 60`, `levelProgress.size() <= 30`).
6. **Provider Compatibility**: Supports both Google (`google.com`) and Facebook (`facebook.com`) authenticated accounts (Facebook users may omit `email` or have `email_verified == false`), while always requiring `request.auth != null && request.auth.uid == userId`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated read of `/users/alice`: rejected by `isSignedIn()`.
2. Cross-user read of `/users/bob` while signed in as `alice`: rejected by `isOwner(userId)`.
3. Collection list query on `/users` (email harvesting): rejected by `allow list: if false`.
4. Collection list query on `/saves`: rejected by `allow list: if false`.
5. Identity spoofing — `alice` creating `/saves/alice` with `{ ownerId: "bob" }`: rejected by `data.ownerId == request.auth.uid`.
6. Ghost/shadow field injection — creating `/users/alice` with extra `{ isAdmin: true }`: rejected by `data.keys().hasOnly(...)`.
7. Client-forged `createdAt` timestamp on `/users/alice`: rejected by `incoming().createdAt == request.time`.
8. Modifying immutable `uid` or `createdAt` on update of `/users/alice`: rejected by `affectedKeys().hasOnly(...)` and equality check.
9. `javascript:` URI in `photoURL` on `/users/alice`: rejected by regex `^(https://.*)?$`.
10. Invalid `activeVehicleId: "tank"` or negative `wallet: -500` on `/saves/alice`: rejected by enum and range bounds.
11. Poisoned document ID (`/saves/a..b` or 1.5KB string): rejected by `isValidId(userId)`.
12. Unbounded array/map poisoning (`ownedVehicles` with 100 items or `levelProgress` with 500 keys): rejected by `.size()` bounds.

## 3. Verification Note
Use `DRAFT_firestore.rules` -> ESLint (`@firebase/eslint-plugin-security-rules`) -> final `firestore.rules` -> `DeployRules` RPC.
