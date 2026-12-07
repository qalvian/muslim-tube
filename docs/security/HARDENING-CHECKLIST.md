# MuslimTube Security Hardening & Release Checklist

Use this checklist before cutting any production deployment (`api`, `@muslimtube/mobile`, `@muslimtube/admin`, Firebase Rules, Android APKs).

## 1. Environment & Secrets (`api`)
- [ ] `TOTP_ENCRYPTION_KEY` is at least 32 high-entropy characters (`openssl rand -hex 32`).
- [ ] `TOTP_SESSION_SECRET` is at least 32 high-entropy characters and distinct from `TOTP_ENCRYPTION_KEY`.
- [ ] `FIREBASE_SERVICE_ACCOUNT_BASE64`, `FIREBASE_DATABASE_URL`, `CLOUDINARY_*`, `YOUTUBE_API_KEY` set in Vercel environment variables only (never `.env` committed).
- [ ] `ALLOWED_ORIGINS` lists exact production Web + Admin origins (no wildcard `*`).
- [ ] `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` set for distributed L2 rate limits (otherwise Firestore `rateLimits` fallback is active).
- [ ] Emergency kill switches checked (`KILL_SWITCH_UPLOADS=false`, `KILL_SWITCH_YOUTUBE=false`, `KILL_SWITCH_READ_ONLY=false`).

## 2. Firebase Rules & Indexes
- [ ] Deploy rules and indexes together: `firebase deploy --only firestore:rules,firestore:indexes,database`.
- [ ] Confirm `firestore.rules` contains **zero** direct client read bypasses (`isStaff()` removed) on `users`, `posts` (unapproved), `reels` (inactive), `reports`, `auditLog`, `roles`, `adminRequests`, and `staffSecrets`.
- [ ] Confirm `database.rules.json` enforces `"$other": { ".read": false, ".write": false }`, `suspended` blocks, and paired multi-path `likes`/`likeCounts` writes.

## 3. Staff & 2FA Access Control
- [ ] Superadmin email (`SUPERADMIN_EMAIL`) uses canonical lowercase ASCII matching (`normalizeStrictEmail`).
- [ ] All staff accounts (`superadmin` + every `admin`) complete mandatory 4-step Google Authenticator setup (`TotpEnrollmentScreen`) and save their 8 backup recovery codes offline.
- [ ] Confirm Superadmin **Team → Reset 2FA** works in case an admin loses their authenticator device.

## 4. Web Edge & Service Worker Headers
- [ ] Recompute and update SHA-256 CSP hashes in `vercel.json` / `apps/admin/vercel.json` whenever inline pre-paint scripts in `index.html` or `embed.html` change.
- [ ] Verify `/api/*` and `/p/*` return strict `Cache-Control: no-store` (or short SWR only for approved public `/p/:id` shares) and `/assets/*` uses `immutable`.
- [ ] Confirm Service Workers (`sw.js`) bypass `/api/*`, `googleapis.com`, `firebaseio.com`, and requests with `Authorization` or `X-Admin-2FA` headers.

## 5. Android Releases (Mobile & Admin)
- [ ] Build Android bundles with `minifyEnabled true`, `shrinkResources true`, and R8 obfuscation (`assembleRelease` / Play App Bundle).
- [ ] Verify `AndroidManifest.xml` keeps `allowBackup="false"`, `usesCleartextTraffic="false"`, and `networkSecurityConfig="@xml/network_security_config"` (system CAs only).
- [ ] Verify Admin `MainActivity.java` enforces `WindowManager.LayoutParams.FLAG_SECURE` and release APKs disable `WebView.setWebContentsDebuggingEnabled`.
- [ ] Update `.well-known/assetlinks.json` SHA-256 certificate fingerprints to match the Play Store App Signing certificate before shipping App Links.
