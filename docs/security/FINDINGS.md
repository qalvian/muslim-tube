# MuslimTube Security Review — Findings & Remediation Register

Audit Scope: Full monorepo (`/api`, `/packages/shared`, `/apps/mobile`, `/apps/admin`, `firestore.rules`, `database.rules.json`, `vercel.json`, `apps/admin/vercel.json`, and Android projects `com.muslimtube.app` & `com.muslimtube.admin`).  
Environment Constraints: Local repository, Firebase Emulators (`auth`, `firestore`, `database`), and test harnesses only. Production credentials and live data were never accessed.

---

## Executive Summary of Severity Counts

| Severity | Found | Fixed & Verified |
| :--- | :---: | :---: |
| Critical | 3 | 3 |
| High | 6 | 6 |
| Medium | 6 | 6 |
| Low | 4 | 4 |

---

## Detailed Findings & Remediations

### Critical Severity

1. **SEC-CRIT-01 — Optional 2FA & Direct Firestore 2FA Bypass (`isStaff()` rules)**
   - **Location**: `firestore.rules` (legacy `isStaff()` reads on `users`, `posts`, `reels`, `reports`, `reelErrors`, `adminHistory`, `auditLog`, `roles`, `adminRequests`), `api/[...route].ts` (`requireAdminWith2FA`), `apps/admin/src/features/sections/*`, `apps/admin/src/app/App.tsx`.
   - **Risk**: Staff accounts without 2FA were allowed full admin access, and staff with 2FA enabled could bypass `X-Admin-2FA` verification altogether by calling the Firebase Firestore SDK directly for sensitive collections (`users`, `reports`, `auditLog`, pending/rejected queues).
   - **Fix**: Enforced compulsory 2FA inside `requireAdminWith2FA` (`TOTP_ENROLLMENT_REQUIRED` / `TOTP_REQUIRED`); removed all `isStaff()` direct client read bypasses in `firestore.rules`; created 8 2FA-enforced API read routes (`/api/admin/{overview,posts,reels,reports,reel-errors,roles,requests,audit-log}`); switched all Admin UI sections off direct Firestore queries; added mandatory 4-step `TotpEnrollmentScreen` + 8 hashed single-use backup codes + Superadmin-assisted `/api/admin/2fa/reset`.
   - **Verification**: Verified via compiled `firestore.rules` and `api/[...route].ts` assertions in `tests/security-matrix.test.mjs` under Firebase Emulators.

2. **SEC-CRIT-02 — Single Key Reuse for AES Secret Encryption & HMAC Session Signing**
   - **Location**: `api/lib/totp.ts`, `api/lib/env.ts`.
   - **Risk**: Previously a single fallback derived key handled both encrypting stored TOTP seeds and signing 2FA session proof tokens, without production length checks or secret separation, and `staffSecrets` lacked AES-GCM Additional Authenticated Data (`AAD`) binding ciphertexts to UIDs or session-version invalidation.
   - **Fix**: Split into distinct required secrets `TOTP_ENCRYPTION_KEY` (>=32 chars) and `TOTP_SESSION_SECRET` (>=32 chars, distinct) enforced in `NODE_ENV=production`; added AES-256-GCM AAD (`uid:<uid>`); bound `X-Admin-2FA` tokens to `uid`, `authTime`, `role`, `sessionVersion`, and client fingerprint (`clientHash`) with a 4-hour expiry.
   - **Verification**: Unit tested in `tests/rules-and-schemas.test.mjs` (`encryptTotpSecret`/`decryptTotpSecret`, `verifyAdmin2faToken`, and production env validation).

3. **SEC-CRIT-03 — Duplicate Unhardened `/posts/bulk` Branch & Weak Route Fail-Closed Guarantees**
   - **Location**: `api/[...route].ts`, `api/lib/routePolicy.ts`.
   - **Risk**: A duplicate route handler branch and non-centralized dispatch risked drift between documented policy and execution.
   - **Fix**: Removed duplicate branch and added declarative `ROUTE_POLICIES` registry + early `matchRoutePolicy(method, segments)` gate that fails closed on undeclared routes and applies per-route `KillSwitch` / IP rate-limiting controls.
   - **Verification**: Automated static scan in `tests/security-matrix.test.mjs` asserts 100% route-policy coverage.

---

### High Severity

4. **SEC-HIGH-01 — In-Memory-Only 2FA Brute-Force Protection & Rate Limiting**
   - **Location**: `api/lib/rateLimit.ts`, `api/[...route].ts`.
   - **Risk**: Serverless cold starts cleared in-memory brute-force attempt counters for `/admin/2fa/verify` and `/admin/2fa/disable`.
   - **Fix**: Implemented `enforceDistributedRateLimit` (Upstash Redis primary with Firestore `rateLimits` fallback) and persistent Firestore-backed `securityLimits` lockout (`assert2faNotLocked`, `record2faFailure`, `clear2faFailures`) enforcing progressive lockout (`429 RATE_LIMITED`) across serverless instances, plus atomic TOTP `lastUsedStep` anti-replay.

5. **SEC-HIGH-02 — Unvalidated Deep/External URLs & Inline JS CSP Exposure (`api/share.ts`, `vercel.json`)**
   - **Location**: `api/share.ts`, `apps/mobile/src/app/AppAnnouncementOverlays.tsx`, `apps/mobile/src/features/profile/SettingsSheet.tsx`, `vercel.json`, `apps/admin/vercel.json`.
   - **Risk**: `'unsafe-inline'` in `script-src`, unvalidated `actionUrl` / `ctaUrl` / `updateUrl` href/`window.open` sinks permitting `javascript:`/`data:` injection, and inline `onclick` in `/api/share`.
   - **Fix**: Guarded all external links/windows with `isSafeHttpUrl()`, removed inline `onclick` in `api/share.ts`, replaced `'unsafe-inline'` in `script-src` with exact SHA-256 script hashes across `vercel.json`, `apps/admin/vercel.json`, and `api/share.ts`, and added `object-src 'none'`, `base-uri 'self'`, `Permissions-Policy`, and `HSTS`.

6. **SEC-HIGH-03 — Public Post Comments Read Bypass on Unapproved Posts (`posts/:id/comments`)**
   - **Location**: `firestore.rules`, `api/[...route].ts`.
   - **Risk**: Comments subcollections and staff moderation comment reads lacked strict 2FA gating on unapproved posts.
   - **Fix**: Denied client SDK access to `/posts/{id}/comments/{cid}` in `firestore.rules`; enforced approved-only or `authorId == uid` in API, requiring verified 2FA (`requireAdminWith2FA`) for staff access to unapproved post comments.

7. **SEC-HIGH-04 — Android Backup Extraction & Unprotected Admin Screen Captures**
   - **Location**: `apps/*/android/app/src/main/AndroidManifest.xml`, `MainActivity.java`, `capacitor.config.ts`, `apps/admin/android/app/build.gradle`.
   - **Risk**: `android:allowBackup="true"` permitted ADB/cloud extraction of WebView storage/auth tokens; admin console allowed screen capture & recents screenshots; WebView permitted local file URL access & unrestricted navigation.
   - **Fix**: Set `allowBackup="false"`, added `network_security_config.xml` (cleartext false, system CAs only), `data_extraction_rules.xml`, `backup_rules.xml`, `FLAG_SECURE` on Admin `MainActivity`, restricted `WebSettings` (`setAllowFileAccess(false)`, `MIXED_CONTENT_NEVER_ALLOW`), gated `WebContentsDebuggingEnabled` on `ApplicationInfo.FLAG_DEBUGGABLE`, added `allowNavigation` in `capacitor.config.ts`, and enabled `shrinkResources true` in Admin release builds.

8. **SEC-HIGH-05 — Missing `event.source` / `videoId` Strict Validation in `embed.html`**
   - **Location**: `apps/mobile/public/embed.html`.
   - **Risk**: `postMessage` listener trusted messages without verifying `event.source === window.parent`, origin allowlist, or strict 11-char YouTube ID format, and broadcast `*` on replies.
   - **Fix**: Validated `event.source === window.parent`, origin allowlist, strict `/^[A-Za-z0-9_-]{11}$/` video ID check, and restricted `targetOrigin`.

9. **SEC-HIGH-06 — PII Exposure (`email`, `verifiedName`) in Public `reels` Collection**
   - **Location**: `api/[...route].ts` (`POST /reels/user-submit`, `POST /reels`, `GET /admin/reels`).
   - **Risk**: Public `reels` documents stored submitter emails (`submittedByEmail`) readable by signed-in mobile users.
   - **Fix**: Stopped storing submitter PII on `reels` documents; enriched staff table dynamically behind `GET /api/admin/reels` (2FA-enforced) using deduplicated `db.getAll()`.

---

### Medium Severity

10. **SEC-MED-01 — Unicode Lookalike & Unnormalized Admin Emails**
    - **Fix**: Enforced strict NFKC ASCII regex normalization (`normalizeStrictEmail`) across role sync, `appointByEmail`, and `/admin/requests` to defeat homograph attacks and plus-addressing confusion.
11. **SEC-MED-02 — Prototype Pollution & Control/BiDi Character Injection**
    - **Fix**: Recursive `__proto__`/`constructor`/`prototype` key rejection + 256 KB body size cap in `api/lib/http.ts`; `.strict()` Zod schemas + `sanitizeUntrustedText` stripping `\0`, C0/C1 controls, and BiDi overrides across shared schemas & `api/share.ts`.
12. **SEC-MED-03 — Suspended User Account Deletion Bypass (`DELETE /api/account`)**
    - **Fix**: Added `await assertNotSuspended(auth.uid)` on `/api/account`.
13. **SEC-MED-04 — Incomplete Cache & Persistence Purge on Sign-Out**
    - **Fix**: Cleared `commentsCache`, `staffBadgesCache`, `adminCache`, `sessionStorage`, user-scoped `localStorage`, and Firebase IndexedDB persistence in both `AuthProvider` and `AdminAuthProvider` on logout/idle timeout/revocation.
14. **SEC-MED-05 — RTDB Missing Root Deny & Key Validation**
    - **Fix**: Added `"$other": { ".read": false, ".write": false }` and strict `$postId` character/length `.validate` guards in `database.rules.json`.
15. **SEC-MED-06 — ID Token Length / Audience Validation & Fetch Timeouts**
    - **Fix**: Enforced `idToken.length <= 8192` and `aud === expectedProjectId` in `api/lib/auth.ts`; added `AbortSignal.timeout` on Cloudinary and YouTube external HTTP calls.

---

### Low Severity

16. **SEC-LOW-01 — Missing `Cache-Control: no-store` on Auth/Admin JSON Responses**: Enforced in `api/lib/http.ts` `applyCors` and Service Worker bypass rules.
17. **SEC-LOW-02 — Hardcoded/Oversized Cloudinary Transform Widths Bypass Risk**: Restricted allowed widths explicitly in `packages/shared/src/utils.ts` and sanitized `publicId` segments against path traversal.
18. **SEC-LOW-03 — `fonts.googleapis.com` Missing in Production CSP**: Added `https://fonts.googleapis.com` (`style-src`) and `https://fonts.gstatic.com` (`font-src`) cleanly without relaxing `script-src`.
19. **SEC-LOW-04 — Service Worker Caching Scope**: Strictly restricted Service Workers (`sw.js`) to static `/assets/` and public CDN images (`res.cloudinary.com`, `i.ytimg.com`), explicitly bypassing `/api/`, auth headers, and Firebase origins.

---

## Coverage & Honest Limitations

- **Verified via Execution**: Compiled `firestore.rules`, `database.rules.json`, API route handlers, 2FA TOTP crypto, lockouts, and permissions executed against local Firebase Auth/Firestore/RTDB Emulators (`npm run test`, `npm run test:security`).
- **Not Verifiable Locally**:
  - **Git history secret scan**: The workspace is not initialized as a Git repository (`git status` unavailable), so full commit-history secret scanning could not run; full current-workspace secret scan ran instead.
  - **Live third-party integration roundtrips**: Cloudinary signature/upload verification, live YouTube Data API v3 calls, and Upstash Redis live network failover were verified via schema/handler boundary checks rather than hitting external production endpoints.
  - **Physical Android device / Google Play Integrity**: Both Android APKs were compiled and inspected locally, but live Android hardware instrumentation and Play Store deployment checks require an attached device or Play Console environment.
  - **`npm audit` transitive advisories**: Root `npm audit` flags transitive vulnerabilities in `firebase-admin` / `@grpc/grpc-js` / `gaxios` / `zod` upstream trees; direct Zod body sizes are mitigated cleanly via 256 KB body limits and schema `.max()` bounds.
