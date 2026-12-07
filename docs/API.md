# MuslimTube REST API Reference

Base URL: `/api/*` (routed to `api/[...route].ts`) and `/p/:id` (`api/share.ts`).

---

## Standard Conventions
- **Authentication**: `Authorization: Bearer <Firebase ID Token>` (max 8192 bytes, verified audience).
- **2FA Proof Header**: `X-Admin-2FA: <hmac_token>` for all `staff_2fa` and `superadmin_2fa` routes (bound to `uid`, `authTime`, `role`, `sessionVersion`, `clientHash`, 4h TTL).
- **Content-Type**: `application/json`, max body size `256 KB`. Prototype-pollution keys (`__proto__`, `constructor`, `prototype`) are rejected (`400`).
- **Error Shape**:
  ```json
  { "error": { "code": "ERROR_CODE", "message": "Human readable message", "nextAvailableAt": 1733500000000 } }
  ```

---

## Public & Discovery Routes
| Method | Route | Description | Cache / ETag |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Liveness & kill-switch status | `no-store` |
| `GET` | `/api/app-config` | Popups, maintenance mode, banners, showcases, pinned IDs | 60s server memory cache + ETag (`s-maxage=30`) |
| `GET` | `/api/version` | Latest mobile version, update URL, release notes | Cached + ETag |
| `GET` | `/p/:id` | Server-rendered HTML share card & OpenGraph metadata (approved posts only) | `s-maxage=300, stale-while-revalidate=86400` |

## Member & Content Routes (`Authorization: Bearer` required)
| Method | Route | Access | Summary |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/session` | Auth | Sync verified role, `totpEnabled`, `totpVerified`, permissions & daily quotas |
| `POST` | `/api/uploads/sign` | Active Member | Returns signed Cloudinary params scoped to `muslimtube/posts/{uid}/` |
| `POST` | `/api/posts` | Active Member | Verifies Cloudinary asset & creates post (`pending` for user, `approved` for staff) |
| `POST` | `/api/posts/text` | Active Member | Validates rich-text blocks & creates text post |
| `DELETE` | `/api/posts/:id` | Owner or Staff 2FA | Deletes post, comments, RTDB likes/counts, and Cloudinary image |
| `GET` | `/api/posts/:id/comments` | Member (or Staff 2FA if unapproved) | Lists comments for approved/own post (paginated) |
| `POST` | `/api/posts/:id/comments` | Member (or Staff 2FA if unapproved) | Adds comment (up to max length, sanitized) |
| `DELETE` | `/api/posts/:id/comments/:cid` | Owner/PostAuthor/Staff 2FA | Removes comment & decrements `commentCount` |
| `POST` | `/api/likes/toggle` | Active Member | Server transaction fallback for RTDB likes |
| `GET` | `/api/reels/mine` | Auth | Lists user's submitted Shorts (`limit=10`) |
| `POST` | `/api/reels/user-check` | Active Member | Validates YouTube Short URL/IDs via YouTube Data API v3 |
| `POST` | `/api/reels/user-submit` | Active Member | Submits Short within daily quota |
| `POST` | `/api/reports` | Active Member | Creates deduplicated content report (`409` if already open) |
| `POST` | `/api/reels/error` | Active Member | Logs YouTube iframe playback error |
| `GET` | `/api/staff-badges` | Auth | Returns cached `{ badges: Record<uid, 'admin' | 'superadmin'> }` + ETag |
| `POST` | `/api/contact` | Auth | Submits urgent support message |
| `POST` | `/api/admin/user-request` | Non-staff Auth | Requests admin role with validated Indian phone number |
| `DELETE` | `/api/account` | Active non-Superadmin + Recent Auth | Anonymizes profile, purges sessions & user doc |

## Staff 2FA Onboarding & Session Routes
| Method | Route | Access | Summary |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/admin/2fa/setup` | Staff + Recent Auth | Generates encrypted pending TOTP secret + `otpauth://` URI |
| `POST` | `/api/admin/2fa/enable` | Staff + Recent Auth | Verifies initial 6-digit OTP, enables 2FA, issues 2FA token & 8 backup codes |
| `POST` | `/api/admin/2fa/verify` | Staff | Verifies 6-digit TOTP code OR single-use backup code; enforces Firestore lockout |
| `POST` | `/api/admin/2fa/disable` | Staff + 2FA + Recent Auth | Verifies current OTP, removes secret & bumps back to mandatory re-enrollment |
| `POST` | `/api/admin/2fa/reset` | Superadmin + 2FA + Recent Auth | Resets lost 2FA & revokes refresh tokens for `{ uid }` |

## Staff Moderation & Administration Routes (`X-Admin-2FA` Required)
| Method | Route | Permission / Role | Summary |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/overview` | Staff 2FA | Cached (30s) pending/active counts |
| `GET` | `/api/admin/posts` | Posts perm + 2FA | Cursor-paginated queue (`?status=pending\|approved\|rejected&limit=8&before=`) |
| `POST` | `/api/posts/:id/moderate` | `canModeratePosts` | Approve or reject post with reason |
| `POST` | `/api/posts/bulk` | `canModeratePosts` / `canDeletePosts` | Bulk approve, reject, or delete up to 50 posts |
| `GET` | `/api/admin/reels` | Reels perm + 2FA | Paginated Reels queue with PII-safe dynamic user enrichment (`db.getAll`) |
| `POST` | `/api/reels/check` | `canUploadReels` | Batch verify YouTube Shorts |
| `POST` | `/api/reels` | `canUploadReels` | Publish verified Shorts live |
| `POST` | `/api/reels/:id/moderate` | `canModerateReels` | Approve or reject Short |
| `PATCH` | `/api/reels/:id` | `canModerateReels` | Toggle `active` state |
| `DELETE` | `/api/reels/:id` | `canDeleteReels` | Permanently delete Short |
| `POST` | `/api/reels/bulk` | `canModerateReels` / `canDeleteReels` | Bulk approve, reject, activate, deactivate, or delete |
| `GET` | `/api/admin/reports` | `canResolveReports` | Paginated open reports |
| `GET` | `/api/admin/reel-errors` | `canResolveReports` / `canModerateReels` | Recent YouTube playback errors |
| `POST` | `/api/reports/:id/resolve` | `canResolveReports` | Dismiss or remove reported target |
| `POST` | `/api/reports/bulk` | `canResolveReports` | Bulk resolve open reports |
| `GET` | `/api/admin/users` | `canViewUsers` | Paginated member directory |
| `POST` | `/api/admin/requests` | `canRequestAdmins` | Staff nomination for new admin |
| `GET` | `/api/admin/requests` | `canRequestAdmins` or Superadmin | Own nominations or all requests |
| `GET` | `/api/admin/roles` | Superadmin | Current staff roster |
| `GET` | `/api/admin/invites` | Superadmin | Pending pre-approved email invites |
| `GET` | `/api/admin/history` | Superadmin | Historical admin appointments & revocations |
| `GET` | `/api/admin/audit-log` | Superadmin | Privileged audit events |
| `GET` | `/api/admin/contacts` | Superadmin | Urgent support messages |
| `POST` | `/api/admin/appoint` | Superadmin + Recent Auth | Appoints existing account or creates invite; backfills badge |
| `POST` | `/api/admin/revoke` | Superadmin + Recent Auth | Revokes claims, deletes `roles`/`staffSecrets`, clears badges |
| `POST` | `/api/admin/permissions` | Superadmin + Recent Auth | Updates granular `AdminPermissions` |
| `POST` | `/api/admin/requests/:id/decision` | Superadmin + Recent Auth | Approves or rejects admin nomination |
| `POST` | `/api/admin/users/:uid/suspend` | Superadmin + Recent Auth | Updates Firestore + RTDB suspension & revokes tokens |
| `PUT` / `PATCH` | `/api/admin/app-config` | `canManagePopups` | Saves maintenance, banners, showcases, pins to Firestore + RTDB |
| `POST` | `/api/admin/pin` | `canManagePopups` | Pins/unpins/reorders posts & Reels |
