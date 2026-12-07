# MuslimTube Authorization Matrix

Last verified: 2026-12-07 against `api/lib/routePolicy.ts`, `api/[...route].ts`, `firestore.rules`, and `database.rules.json`.

> **Enforcement Principle**: Every role check, suspension check, quota check, permission check, recent-auth check, and compulsory Google Authenticator 2FA proof (`X-Admin-2FA`) is enforced strictly on the server (REST API) and inside Firebase security rules. Client UI checks exist strictly for presentation and cannot unlock data or mutations.

## 1. Actor Definitions

| Actor Code | Description |
| :--- | :--- |
| `ANON` | Unauthenticated client (no valid Firebase ID token) |
| `PENDING` | Authenticated Google user (`emailVerified: true`) whose `users/{uid}.profileCompleted !== true` |
| `SUSP` | Authenticated user with `users/{uid}.suspended === true` (and `rtdb:/suspended/{uid} === true`) |
| `USER` | Active standard member (`role: 'user'`, `profileCompleted: true`, `suspended: false`) |
| `ADMIN_NO2FA` | Staff admin whose `totpEnabled === false` or missing/invalid/stale `X-Admin-2FA` |
| `ADMIN_2FA_NO_PERM` | Staff admin with valid `X-Admin-2FA`, but missing the specific endpoint `AdminPermissions` flag |
| `ADMIN_2FA_PERM` | Staff admin with valid `X-Admin-2FA` AND required `AdminPermissions` boolean |
| `REVOKED` | Former admin removed from `/roles` and custom claim downgraded to `'user'` |
| `SUPER_NO2FA` | `officialhaadi81@gmail.com` missing enrolled/verified `X-Admin-2FA` |
| `SUPER_2FA` | `officialhaadi81@gmail.com` with valid `X-Admin-2FA` (plus recent auth where required) |

---

## 2. REST API Authorization Matrix (`/api/*`)

Legend: `✅ Allow` · `🚫 401/403 Deny` · `⚠️ Conditional` (ownership/resource check)

| Endpoint | `ANON` | `PENDING` | `SUSP` | `USER` | `ADMIN_NO2FA` | `ADMIN_2FA_NO_PERM` | `ADMIN_2FA_PERM` | `SUPER_NO2FA` | `SUPER_2FA` | Notes |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `GET /api/health` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Liveness probe |
| `GET /api/app-config` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | 60s cached public config |
| `GET /api/version` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Cached update check |
| `GET /p/:id` | ✅ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | Public ONLY if `status=='approved'` |
| `POST /api/session` | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Syncs server role/2FA status/quotas |
| `POST /api/uploads/sign` | 🚫 | 🚫 | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Needs completed profile & quota |
| `POST /api/posts`, `/posts/text` | 🚫 | 🚫 | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Auto-approved for staff, pending for users |
| `DELETE /api/posts/:id` | 🚫 | ⚠️ | 🚫 | ⚠️ | ⚠️ | ⚠️ | ✅ | ⚠️ | ✅ | Own post (`authorId==uid`), or staff 2FA + `canDeletePosts` |
| `GET/POST /api/posts/:id/comments` | 🚫 | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | Approved posts or own post; staff on unapproved needs 2FA |
| `DELETE /api/posts/:id/comments/:cid` | 🚫 | ⚠️ | 🚫 | ⚠️ | ⚠️ | ⚠️ | ✅ | ⚠️ | ✅ | Own/post-owner or staff 2FA (`canModeratePosts`/`canDeletePosts`) |
| `POST /api/posts/:id/moderate` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | `canModeratePosts` + 2FA |
| `POST /api/posts/bulk` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | `canModeratePosts` or `canDeletePosts` + 2FA |
| `POST /api/likes/toggle` | 🚫 | ✅ | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Approved posts only; `assertNotSuspended` |
| `GET /api/reels/mine` | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Own submissions (`submittedBy==uid`) |
| `POST /api/reels/user-check`, `/user-submit` | 🚫 | 🚫 | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Quota + server YouTube API check |
| `POST /api/reels/check`, `POST /api/reels` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | `canUploadReels` + 2FA |
| `POST /api/reels/bulk`, `/:id/moderate`, `PATCH/DELETE /api/reels/:id` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | `canModerateReels`/`canDeleteReels` + 2FA |
| `POST /api/reports`, `POST /api/reels/error` | 🚫 | ✅ | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Distributed rate limit + dedup |
| `POST /api/reports/bulk`, `/:id/resolve` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | `canResolveReports` + 2FA |
| `GET /api/staff-badges` | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Safe `{ uid: 'admin' \| 'superadmin' }` only |
| `POST /api/contact` | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Writes `contactMessages` |
| `DELETE /api/account` | 🚫 | ✅ | 🚫 | ✅ | ✅ | ✅ | ✅ | 🚫 | 🚫 | Suspended blocked; Superadmin blocked; recent auth |
| `POST /api/admin/user-request` | 🚫 | ✅ | 🚫 | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | Non-staff users requesting admin role |
| `POST /api/admin/requests` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | `canRequestAdmins` + 2FA |
| `POST /api/admin/requests/:id/decision` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | Superadmin + 2FA + recent auth |
| `GET /api/admin/overview` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | ✅ | 🚫 | ✅ | Staff 2FA enforced |
| `GET /api/admin/posts`, `GET /api/admin/reels` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | Staff 2FA + matching role permission |
| `GET /api/admin/reports`, `GET /api/admin/reel-errors` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | Staff 2FA + `canResolveReports`/`canModerateReels` |
| `GET /api/admin/users` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | `canViewUsers` + 2FA |
| `GET /api/admin/invites`, `/history`, `/roles`, `/audit-log`, `/contacts` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | Superadmin + 2FA |
| `GET /api/admin/requests` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | Own requests for admin (`canRequestAdmins`), all for Superadmin |
| `POST /api/admin/appoint`, `/revoke`, `/permissions`, `/users/:uid/suspend` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | Superadmin + 2FA + recent auth |
| `PUT/PATCH /api/admin/app-config`, `POST /api/admin/pin` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | 🚫 | ✅ | `canManagePopups` + 2FA |
| `POST /api/admin/2fa/setup`, `/enable`, `/verify` | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | ✅ | ✅ | ✅ | ✅ | `setup`/`enable` require recent auth; persistent lockout on failures |
| `POST /api/admin/2fa/disable` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | ✅ | 🚫 | ✅ | Rotates key & drops back to mandatory enrollment |
| `POST /api/admin/2fa/reset` | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ | Superadmin-assisted locked-out admin recovery |

---

## 3. Direct Client SDK Rules (`firestore.rules` & `database.rules.json`)

| Resource Path | Read (`ANON`) | Read (`USER`) | Read (`STAFF` without API 2FA) | Write (Direct Client SDK) |
| :--- | :---: | :---: | :---: | :--- |
| `firestore:/users/{uid}` | 🚫 | ✅ own only | ✅ own only (`isStaff()` bypass removed) | Safe onboarding/profile fields on own non-suspended doc only; `role`/`suspended`/`verifiedName`/`approved` immutable |
| `firestore:/posts/{id}` | 🚫 | Approved or `authorId==uid` | Approved or `authorId==uid` (no unapproved browse without API 2FA) | 🚫 Server-only via `/api/posts` |
| `firestore:/posts/{id}/comments/{cid}` | 🚫 | 🚫 | 🚫 | 🚫 Server-only via `/api/posts/:id/comments` |
| `firestore:/reels/{id}` | 🚫 | `active==true` or `submittedBy==uid` | `active==true` or `submittedBy==uid` | 🚫 Server-only via `/api/reels*` |
| `firestore:/roles/{uid}` | 🚫 | ✅ own only | ✅ own only (full roster via `/api/admin/roles` + 2FA) | 🚫 Server-only |
| `firestore:/adminRequests/{id}` | 🚫 | ✅ own `requestedBy==uid` | ✅ own `requestedBy==uid` | 🚫 Server-only |
| `firestore:/staffSecrets`, `adminInvites`, `userLimits`, `reports`, `reelErrors`, `adminHistory`, `auditLog`, `contactMessages`, `rateLimits`, `securityLimits` | 🚫 | 🚫 | 🚫 (must use `/api/admin/*` with 2FA) | 🚫 Server-only |
| `firestore:/appConfig/public` | ✅ | ✅ | ✅ | 🚫 Server-only |
| `rtdb:/appConfig/public` | ✅ | ✅ | ✅ | 🚫 Server-only |
| `rtdb:/likes/{postId}/{uid}` & `likeCounts/{postId}` | 🚫 | ✅ auth read | ✅ auth read | ✅ Active user atomic paired delta (±1) on own `$uid` only; `suspended/{uid}` blocked |
| `rtdb:/suspended/{uid}` | 🚫 | ✅ own only | ✅ own only | 🚫 Server-only |
| `rtdb:/$other` | 🚫 | 🚫 | 🚫 | 🚫 Denied fail-closed |
