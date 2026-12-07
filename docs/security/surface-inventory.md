# MuslimTube Attack Surface Inventory

_Last updated during security audit & hardening review._

## 1. HTTP API Routes (`/api` — `api/[...route].ts`, `api/share.ts`)

| Method | Path | Auth Required | Role Required | 2FA Required | Inputs | Outputs | Side Effects |
|---|---|---|---|---|---|---|---|
| `GET` | `/api/health` | No | Public | No | None | `{ ok, timestamp }` | None |
| `GET` | `/api/app-config` | No | Public | No | None | `AppPublicConfig` (maintenance, banners, popups, showcases, pins, version) | Warm cache read; 1 Firestore read on miss |
| `GET` | `/api/version` | No | Public | No | None | `{ currentServerVersion, latestVersion, forceUpdate, updateUrl, releaseNotes }` | Warm cache read |
| `POST` | `/api/session` | Yes (`Bearer`) | Any (`user`/`admin`/`superadmin`) | Reports status only (`totpVerified`) | Header `Authorization`, optional `X-Admin-2FA` | `SessionResponse` (role, limits, streak, permissions, 2FA status) | Syncs `users.verifiedName`, `roles`, RTDB `/suspended/{uid}`, post authorRole backfill |
| `POST` | `/api/uploads/sign` | Yes | Any active (non-suspended) | No | None | Cloudinary signed upload params (`cloudName`, `apiKey`, `signature`, `folder`, `publicId`, `transformation`) | Checks rolling quota |
| `POST` | `/api/posts` | Yes | Any active complete profile | No | `{ publicId, caption }` | `{ id, status, createdAt }` | Verifies Cloudinary asset, updates `userLimits`, creates `posts/{id}`, destroys asset on failure |
| `POST` | `/api/posts/text` | Yes | Any active complete profile | No | `{ textBlocks, textDirection }` | `{ id, status, createdAt, post }` | Updates `userLimits.recentText`, creates `posts/{id}` |
| `POST` | `/api/posts/bulk` | Yes | Staff (`canDeletePosts` or `canModeratePosts`) | Yes (`requireAdminWith2FA`) | `{ action, ids[<=50], reason? }` | `{ processed, action }` | Updates/deletes `posts/{id}`, comments, RTDB likes/counts, Cloudinary assets, writes `auditLog` |
| `DELETE` | `/api/posts/:id` | Yes | Author OR Staff (`canDeletePosts`) | Yes if non-author staff | Path `:id` | `{ deleted: true, id }` | Deletes `posts/{id}`, `comments`, RTDB likes/counts, Cloudinary image, optional `auditLog` |
| `POST` | `/api/posts/:id/moderate` | Yes | Staff (`canModeratePosts`) | Yes | Path `:id`, `{ decision, reason? }` | `{ id, status }` | Updates `posts/{id}` status/approval |
| `GET` | `/api/posts/:id/comments` | Yes | Auth (approved post OR author OR staff) | No (staff override checked) | Path `:id` | `{ comments, commentCount }` | Reads `posts/{id}` & subcollection `comments` |
| `POST` | `/api/posts/:id/comments` | Yes | Any active (approved post or author/staff) | No | Path `:id`, `{ text, parentId? }` | `{ comment, commentCount }` | Creates `posts/{id}/comments/{cid}` & increments `commentCount` |
| `DELETE` | `/api/posts/:id/comments/:cid` | Yes | Comment author OR post author OR staff | No (staff path) | Path `:id`, `:cid` | `{ deletedIds, commentCount }` | Deletes comment + child replies, decrements `commentCount` |
| `POST` | `/api/likes/toggle` | Yes | Any active | No | `{ postId }` | `{ liked, count }` | Toggles RTDB `likes/{postId}/{uid}` & updates `likeCounts/{postId}` |
| `GET` | `/api/reels/mine` | Yes | Any auth | No | Query `limit<=10`, `before` | `{ reels, hasMore }` | Queries `reels` where `submittedBy == auth.uid` |
| `POST` | `/api/reels/user-check` | Yes | Any active | No | `{ youtubeIds[<=50] }` | `{ items }` | Calls YouTube Data API v3 (`shortsOnly`), queries duplicate `youtubeId` |
| `POST` | `/api/reels/user-submit` | Yes | Any active complete profile | No | `{ items: [{ youtubeId, caption }][<=25] }` | `{ createdIds, status, skipped }` | Calls YouTube Data API, increments `userLimits.recentReels`, writes `reels/{id}` |
| `POST` | `/api/reels/check` | Yes | Staff (`canUploadReels`) | Yes | `{ youtubeIds[<=50] }` | `{ items }` | Calls YouTube Data API v3, checks duplicates |
| `POST` | `/api/reels` | Yes | Staff (`canUploadReels`) | Yes | `{ youtubeIds[<=50] }` | `{ createdIds, skipped }` | Calls YouTube API, creates approved `reels/{id}` |
| `POST` | `/api/reels/bulk` | Yes | Staff (`canDeleteReels` or `canModerateReels`) | Yes | `{ action, ids[<=50], reason? }` | `{ processed, action }` | Batch updates/deletes `reels/{id}`, writes `auditLog` |
| `POST` | `/api/reels/:id/moderate` | Yes | Staff (`canModerateReels`) | Yes | Path `:id`, `{ decision, reason? }` | `{ id, status, active }` | Updates `reels/{id}` status/active |
| `PATCH` | `/api/reels/:id` | Yes | Staff (`canModerateReels`) | Yes | Path `:id`, `{ active }` | `{ id, active }` | Updates `reels/{id}.active` |
| `DELETE` | `/api/reels/:id` | Yes | Staff (`canDeleteReels`) | Yes | Path `:id` | `{ deleted: true, id }` | Deletes `reels/{id}`, writes `auditLog` |
| `POST` | `/api/reports` | Yes | Any active | No | `{ targetType, targetId, reason }` | `{ id, createdAt }` | Checks target exists + deduplicates open report, creates `reports/{id}` |
| `POST` | `/api/reports/bulk` | Yes | Staff (`canResolveReports`) | Yes | `{ action, ids[<=50] }` | `{ processed, action }` | Updates `reports/{id}`, removes target posts/deactivates reels, writes `auditLog` |
| `POST` | `/api/reports/:id/resolve` | Yes | Staff (`canResolveReports`) | Yes | Path `:id`, `{ action }` | `{ id, status }` | Updates `reports/{id}`, removes target content, writes `auditLog` |
| `POST` | `/api/reels/error` | Yes | Any active | No | `{ reelId }` | `{ id, createdAt }` | Creates `reelErrors/{id}` |
| `GET` | `/api/staff-badges` | Yes | Any auth | No | None | `{ badges: Record<uid, 'admin'\|'superadmin'> }` | Reads `roles` collection (cached 60s server memory) |
| `POST` | `/api/contact` | Yes | Any active | No | `{ legalName, phone, email, message }` | `{ id, createdAt }` | Creates `contactMessages/{id}`, writes `auditLog` |
| `DELETE` | `/api/account` | Yes | Non-superadmin + Recent Auth | No | None | `{ deleted: true }` | Deletes user posts/assets, `users`, `userLimits`, `roles`, RTDB `suspended`, Auth user |
| `POST` | `/api/admin/user-request` | Yes | Non-staff complete profile | No | `{ phone, note? }` | `{ id, status, phone, createdAt }` | Creates `adminRequests/{id}`, writes `auditLog` |
| `POST` | `/api/admin/requests` | Yes | Staff (`canRequestAdmins`) | Yes | `{ targetEmail, note }` | `{ id, status, createdAt }` | Creates `adminRequests/{id}`, writes `auditLog` |
| `POST` | `/api/admin/requests/:id/decision` | Yes | Superadmin + Recent Auth | Yes | Path `:id`, `{ decision }` | `{ id, status }` | Appoints/invites target, updates `adminRequests`, writes `adminHistory` & `auditLog` |
| `GET` | `/api/admin/invites` | Yes | Superadmin | Yes | None | `{ invites }` | Reads `adminInvites` |
| `POST` | `/api/admin/appoint` | Yes | Superadmin + Recent Auth | Yes | `{ email }` | `{ status, email, uid? }` | Sets claims, writes `roles` or `adminInvites`, backfills posts/comments, logs history/audit |
| `POST` | `/api/admin/revoke` | Yes | Superadmin + Recent Auth | Yes | `{ uid }` | `{ revoked: true, uid }` | Clears claims, revokes refresh tokens, deletes `roles` & `staffSecrets`, stamps `adminRequests`, backfills user role, logs audit |
| `POST` | `/api/admin/permissions` | Yes | Superadmin + Recent Auth | Yes | `{ uid, permissions }` | `{ uid, permissions }` | Updates `roles/{uid}.permissions`, logs `adminHistory` |
| `GET` | `/api/admin/history` | Yes | Superadmin | Yes | Query `limit`, `before` | `{ history, hasMore }` | Reads `adminHistory` (+ `auditLog` fallback) |
| `GET` | `/api/admin/users` | Yes | Staff (`canViewUsers`) | Yes | Query `limit`, `before` | `{ users, hasMore }` | Reads paginated `users` |
| `POST` | `/api/admin/users/:uid/suspend` | Yes | Superadmin + Recent Auth | Yes | Path `:uid`, `{ suspended }` | `{ uid, suspended }` | Updates `users/{uid}.suspended`, RTDB `suspended/{uid}`, revokes tokens, logs audit |
| `GET` | `/api/admin/contacts` | Yes | Superadmin | Yes | None | `{ contacts }` | Reads `contactMessages` |
| `POST` | `/api/admin/2fa/setup` | Yes | Staff + Recent Auth | No (enrollment init) | None | `{ otpauthUrl, secret }` (+ backup codes once added) | Writes pending encrypted TOTP secret to `staffSecrets/{uid}` |
| `POST` | `/api/admin/2fa/enable` | Yes | Staff + Recent Auth | Verifies code | `{ code }` | `{ enabled: true, token }` | Activates TOTP secret, issues 2FA session proof, logs audit |
| `POST` | `/api/admin/2fa/verify` | Yes | Staff | Verifies code | `{ code }` | `{ verified: true, token }` | Checks single-use step, updates `lastUsedStep`, issues 2FA session proof |
| `POST` | `/api/admin/2fa/disable` | Yes | Staff + Recent Auth | Verifies code | `{ code }` | `{ enabled: false }` | Deletes `staffSecrets/{uid}`, logs audit |
| `PUT` | `/api/admin/app-config` | Yes | Staff (`canManagePopups`) | Yes | `AppPublicConfig` payload | `AppPublicConfig` | Writes `appConfig/public` in Firestore + RTDB, logs audit |
| `PATCH` | `/api/admin/app-config` | Yes | Staff (`canManagePopups`) | Yes | Discriminated section patch | `AppPublicConfig` | Updates section in Firestore + RTDB |
| `POST` | `/api/admin/pin` | Yes | Staff (`canManagePopups`) | Yes | `{ targetType, targetId, action }` | `AppPublicConfig` | Updates `pinnedPostIds` / `pinnedReelIds` in Firestore + RTDB |
| `GET` | `/api/share` (`/p/:id`) | No | Public (approved posts only) | No | Query `id` | Rendered HTML w/ OG metadata + `intent://` link | Reads `posts/{id}` via Admin SDK |

---

## 2. Firestore Collections & Document Paths (`firestore.rules`)

| Path | Pre-Audit Client Access | Purpose | Sensitivity |
|---|---|---|---|
| `/users/{uid}` | Read: own or `isStaff()` (no 2FA!). Create/update: own (missing strict key whitelist on update). Delete: false | User profiles (`name`, `verifiedName`, `email`, `age`, `country`, `suspended`) | **High PII** (`email`, `age`, `verifiedName`, `suspended`) |
| `/posts/{id}` | Read: signedIn (`approved`, own, or `isStaff()` without 2FA). Write: false | Image & rich text community posts | Medium (`pending`/`rejected` private to author/staff) |
| `/posts/{id}/comments/{cid}` | Implicit default deny (server-only via API) | Post comments & 2-level replies | Low/Medium |
| `/reels/{id}` | Read: ANY `signedIn()` (even `pending`/`rejected` + `submittedByEmail`!). Write: false | Curated & user-submitted YouTube Shorts | **High** (`submittedByEmail`, `submittedByVerifiedName`, unapproved queue) |
| `/roles/{uid}` | Read: own or `isSuper()` (no 2FA!). Write: false | Staff role & permission grants | High |
| `/adminInvites/{emailLower}` | Denied (`false`) | Pre-approved staff emails | High |
| `/userLimits/{uid}` | Denied (`false`) | Rolling 24h post/text/reel timestamps | Internal anti-abuse |
| `/adminRequests/{id}` | Read: requester or `isSuper()` (no 2FA!). Write: false | Staff & user admin requests (`phone`, `email`) | **High PII** (`phone`, `email`) |
| `/reports/{id}` | Create: false. Read/update/delete: `isStaff()` (**bypasses 2FA & permission checks!**) | User moderation reports | High |
| `/reelErrors/{id}` | Create/update: false. Read/delete: `isStaff()` (**bypasses 2FA!**) | Playback error telemetry | Medium |
| `/appConfig/{docId}` | Read: `true`. Write: false | Public broadcast config & pinned IDs | Public |
| `/adminHistory/{id}` | Read: `isSuper()` (no 2FA!). Write: false | Admin appointment/revocation timeline | High |
| `/auditLog/{id}` | Read: `isSuper()` (no 2FA!). Write: false | Security audit trail | High |
| `/staffSecrets/{uid}` | Implicit default deny (server-only) | AES-256-GCM encrypted TOTP secrets | **Critical Secret** |
| `/contactMessages/{id}` | Implicit default deny (server-only) | Urgent user inquiries (`legalName`, `phone`, `email`) | **High PII** |

---

## 3. Firebase Realtime Database (`database.rules.json`)

| Path | Current Rule | Purpose | Notes |
|---|---|---|---|
| `/suspended/{uid}` | `.read: false`, `.write: false` | Server-synced suspension flag evaluated by `.write` rules on `likes` & `likeCounts` | Admin SDK only |
| `/appConfig/public` | `.read: true`, `.write: false` | Real-time broadcast push channel for mobile clients | Public config mirror |
| `/likes/{postId}/{uid}` | Read: `auth != null && auth.uid == $uid`. Write: `uid` owns, not suspended, paired atomic update with `likeCounts/{postId}` | Per-user post like boolean | Paired multi-path transaction verified in rules |
| `/likeCounts/{postId}` | Read: `auth != null`. Write: `auth != null`, not suspended, non-negative monotonic increment/decrement matched to `/likes/{postId}/{uid}` | Like counter per post | Non-negative integer invariant |

---

## 4. Cloudinary Operations (`api/lib/cloudinary.ts`)

- **Signed Direct Upload** (`/api/uploads/sign`): Signs `allowed_formats=jpg,png,webp`, `folder=muslimtube/posts/${uid}`, `public_id=<16-hex>`, `timestamp`, `transformation=c_limit,w_1080,h_1350` using SHA-1 + `CLOUDINARY_API_SECRET`. Client cannot override signed params.
- **Server Asset Verification** (`verifyCloudinaryAsset`): Queries Cloudinary Admin API `resources/image/upload/{publicId}` (with `420/429` HEAD fallback on `res.cloudinary.com`), enforces `format ∈ {jpg,jpeg,png,webp}` and `0 < bytes <= 204800`, and destroys invalid assets.
- **Asset Deletion** (`destroyCloudinaryAsset`): Signed `image/destroy` with `invalidate=true` when deleting posts, accounts, or rejecting oversized assets.
- **Delivery URLs**: Constructed from `cloudinaryCloudName` + strict regex-validated `publicId`.

---

## 5. Environment Variables Inventory

| Variable | Scope | Classification | Notes |
|---|---|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_DATABASE_URL` | Client (`mobile` & `admin`) | Public Firebase web config | Embedded in JS bundle by design; security relies on Firebase Rules & Auth |
| `VITE_CLOUDINARY_CLOUD_NAME` | Client (`mobile`) | Public | Used to construct public CDN delivery URLs |
| `VITE_API_BASE_URL`, `VITE_PUBLIC_BASE_URL` | Client | Public URL | Must point to HTTPS API & web origins |
| `VITE_DEV_PREVIEW` | Client (`DEV` only) | Local dev flag | Gated behind `import.meta.env.DEV` (stripped in prod) |
| `FIREBASE_SERVICE_ACCOUNT_BASE64` | Server (`/api`) | **CRITICAL SECRET** | Firebase Admin private key + project credentials |
| `FIREBASE_DATABASE_URL` | Server (`/api`) | Server config | RTDB endpoint |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Server (`/api`) | **HIGH SECRET (`API_SECRET`)** | Upload signing & Admin API destroy/verify |
| `YOUTUBE_API_KEY` | Server (`/api`) | **SECRET** | Server-side YouTube Data API v3 lookup |
| `SUPERADMIN_EMAIL` | Server (`/api`) | **Protected Identity** | Should only exist server-side; defaults safely configurable in env |
| `TOTP_ENCRYPTION_KEY` | Server (`/api`) | **CRITICAL SECRET** | Currently optional with dangerous fallback; must be required in production & separate from `TOTP_SESSION_SECRET` |
| `TOTP_SESSION_SECRET` (new) | Server (`/api`) | **CRITICAL SECRET** | Dedicated HMAC signing key for short-lived 2FA session proofs |
| `PUBLIC_BASE_URL`, `APP_DOWNLOAD_URL`, `ALLOWED_ORIGINS` | Server (`/api`) | Server CORS/URL config | Strict allow-list origins |

---

## 6. Web Routes & Static Hosting (`vercel.json`, `apps/admin/vercel.json`)

- **Mobile Web (`vercel.json`)**:
  - `GET /p/:id` -> rewrites to `/api/share?id=:id`
  - `GET /embed.html` -> YouTube iframe host wrapper with CSP `frame-ancestors 'self' https://localhost capacitor://localhost http://localhost:*`
  - `GET /*` -> SPA fallback `/index.html` with CSP & security headers
- **Admin Web (`apps/admin/vercel.json`)**:
  - `GET /*` -> SPA fallback `/index.html` with `X-Robots-Tag: noindex, nofollow`, CSP, `frame-ancestors 'none'`

---

## 7. Android Components (`apps/mobile/android` & `apps/admin/android`)

| App | Package ID | Components & Exported Flags | Deep Links / Intents | Permissions | Manifest / Gradle Posture |
|---|---|---|---|---|---|
| Mobile App | `com.muslimtube.app` | `MainActivity` (`exported=true`, `singleTask`, portrait); `FileProvider` (`exported=false`, `grantUriPermissions=true`) | Custom scheme `muslimtube://p/*`; App Link `https://muslimtube.vercel.app/p/*` (`autoVerify=true`) | `INTERNET` | **GAP:** `android:allowBackup="true"`, no `networkSecurityConfig`, ProGuard release minify enabled + shrinkResources enabled |
| Admin App | `com.muslimtube.admin` | `MainActivity` (`exported=true`, `singleTask`); `FileProvider` (`exported=false`) | Standard `MAIN` / `LAUNCHER` only | `INTERNET` | **GAP:** `android:allowBackup="true"`, `usesCleartextTraffic` not explicitly `"false"`, missing `FLAG_SECURE` for TOTP/admin screens, `shrinkResources` not enabled in release |

---

## 8. Third-Party Integrations & User-Supplied Content Sinks

- **Third-Party Integrations**: Google Identity (`signInWithPopup` / `@capacitor-firebase/authentication`), Firebase Auth, Cloud Firestore, Firebase Realtime Database, Cloudinary Direct Upload & Admin REST API, YouTube Data API v3 & YouTube Iframe Player API, Vercel Serverless Hosting, Google Fonts CSS2.
- **User-Supplied Data Storage & Rendering Sinks**:
  1. `posts`: `caption`, `authorName`, `textContent`, `textBlocks` rendered in React JSX (`PostCard.tsx`, `ImageViewer.tsx`, `CommentsSheet.tsx`, `PostsSection.tsx`, `ProfileScreen.tsx`) AND interpolated with `escapeHtml()` in `api/share.ts` (`/p/:id` HTML, OG meta tags, Twitter cards, `<title>`). **Risk check:** Unicode bidi/control chars, `authorPhoto` / `ctaUrl` / `updateUrl` scheme validation (`javascript:` URL check on `<a href>` and `window.open`).
  2. `comments`: `text`, `authorName`, `replyToName`, `authorPhoto` rendered in `CommentsSheet.tsx`.
  3. `reels`: `title`, `channelTitle`, `thumbnailUrl`, `caption`, `submittedByName`, `submittedByEmail`, `submittedByVerifiedName`, `rejectReason`.
  4. `adminRequests` & `contactMessages`: `note`, `phone`, `legalName`, `email`, `message`, `targetVerifiedName`.
  5. `appConfig/public`: `ctaUrl`, `actionUrl`, `updateUrl` rendered in `AppAnnouncementOverlays.tsx` & `SettingsSheet.tsx` (`<a href>` and `window.open`).
  6. Deep links (`muslimtube://p/{postId}`, `https://.../p/{postId}`) in `Shell.tsx` and `embed.html` (`postMessage` target/origin checks!).
