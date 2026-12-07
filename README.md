# MuslimTube

A fast, light-themed, Reels-style community mobile app and web platform built as a monorepo with **Vite + React 18 + TypeScript**, wrapped for Android (`com.muslimtube.app`, minSdk 24, portrait-only) with **Capacitor**, paired with a **standalone Admin Console**, **Vercel Serverless API**, **Firebase Spark** (Auth, Firestore, Realtime Database), and **signed Cloudinary uploads**.

---

## Monorepo Architecture

- `apps/mobile/` — Capacitor Android app & public mobile web build (`Home` feed, `Reels` vertical snap feed, `Upload` sheet, `Profile`, deep links). Contains **zero admin code**.
- `apps/admin/` — Separate Admin Console website (`Overview`, `Reels` verification & management, `Posts` moderation queue with keyboard shortcuts, `Reports`, `Team` appointments/requests, `Users & Audit`).
- `api/` — Shared Vercel Hobby backend:
  - `api/[...route].ts` — Single catch-all router for all authenticated JSON endpoints (`firebase-admin`, `zod`, CORS, rate limiting, audit log).
  - `api/share.ts` — Server-rendered Open Graph link preview + branded landing page (`GET /p/:id`).
- `packages/shared/` — Shared light design tokens (`tokens.css`, `glass.css`), TypeScript types, `zod` validation schemas, and utilities.
- `firestore.rules`, `firestore.indexes.json`, `database.rules.json`, `firebase.json` — Spark-safe security rules and composite indexes.

> **Security notice**: Never commit `.env`, `.env.server`, `apps/mobile/android/app/google-services.json`, any service-account JSON, or any `.keystore` file. **Google 2-Step Verification is strongly recommended for all staff accounts.**

---

## 1. Environment Variables

### Client Apps
Copy `.env.example` to `.env` at the repository root (both `apps/mobile` and `apps/admin` read it in local dev via `envDir`):
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN` (`muslimm-tube.firebaseapp.com`)
- `VITE_FIREBASE_PROJECT_ID` (`muslimm-tube`)
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_CLOUDINARY_CLOUD_NAME`
- `VITE_API_BASE_URL` (your Vercel main project URL, e.g. `https://muslimtube.vercel.app`)
- `VITE_PUBLIC_BASE_URL` (your Vercel main project URL used for `/p/:id` share links)

*(Optional local dev only: `VITE_DEV_PREVIEW=true` lets you browse both apps with mock data without backend keys; it is ignored in production builds.)*

### Vercel Server (`/api`)
See `.env.server.example`. Set these in Vercel Project Settings (**Project 1** — never in client env):
- `FIREBASE_SERVICE_ACCOUNT_BASE64` — Base64-encoded Firebase service account JSON
- `FIREBASE_DATABASE_URL`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET` *(server only)*
- `YOUTUBE_API_KEY` *(server only)*
- `SUPERADMIN_EMAIL` (`officialhaadi81@gmail.com`)
- `PUBLIC_BASE_URL`
- `APP_DOWNLOAD_URL`
- `ALLOWED_ORIGINS` (comma-separated: `https://localhost,capacitor://localhost,https://<mobile-domain>,https://<admin-domain>,http://localhost:5173,http://localhost:5174`)

---

## 2. Firebase Setup (Spark Free Plan)

1. In Firebase Console (`muslimm-tube`):
   - Enable **Authentication → Google** sign-in.
   - Add your Vercel mobile domain and Vercel admin domain under **Authentication → Settings → Authorized domains**.
   - Enable **Cloud Firestore** and **Realtime Database**. (Do **not** enable Storage or Cloud Functions.)
   - Register the Android app `com.muslimtube.app`, add your debug SHA-1 fingerprint (see Android commands below), and place `google-services.json` at `apps/mobile/android/app/google-services.json`.
2. Deploy Firestore & Realtime Database rules and indexes:
   ```powershell
   firebase deploy --only firestore,database
   ```

---

## 3. Signed Cloudinary 200 KB Guarantee

Cloudinary cannot enforce an exact target byte size during upload by itself. MuslimTube enforces the **200 KB (204,800 bytes)** limit through three layers:
1. **On-device compression loop** (`compressImage.ts`): resizes longest edge to 1080 px, encodes WebP from quality `0.82` down to `0.45` (0.06 steps), then steps down longest edge (`1080 → 900 → 720 → 600`) until `<= 204,800` bytes (JPEG fallback).
2. **Signed upload parameters** (`POST /api/uploads/sign`): restricts upload to `muslimtube/posts/{uid}` with `allowed_formats=jpg,png,webp` and incoming transformation `c_limit,w_1080,h_1350,q_auto`.
3. **Server verification** (`POST /api/posts`): inspects the uploaded asset via Cloudinary Admin API (with `HEAD` fallback if rate-limited); if `bytes > 204,800` or invalid format, the server immediately deletes the Cloudinary asset and rejects the post.

---

## 4. Reels & Error 153 Handling

- `VideoSurface` attempts the official YouTube IFrame API directly in the Capacitor WebView (`server.androidScheme: "https"`, `origin`, `widget_referrer`, `referrerpolicy="strict-origin-when-cross-origin"`).
- If Capacitor WebView hits YouTube embed Error `153` / `101` / `150`, `ReelsFeed` automatically switches to the **Vercel-hosted `/embed.html` fallback** (`apps/mobile/public/embed.html`) communicating via `postMessage`.
- At most **3 YouTube players** are mounted at any time (`active - 1`, `active`, `active + 1`).

---

## 5. Deep Links & Share Landing Pages

- Shared links use `{VITE_PUBLIC_BASE_URL}/p/{postId}`, handled by `api/share.ts` via `vercel.json` rewrite `/p/:id -> /api/share?id=:id`.
- Approved posts render Open Graph tags (`og:image` transformed to `1200×630` via Cloudinary) and an **Open in MuslimTube** (`intent://` + `muslimtube://p/{id}`) card; unapproved or missing posts return a neutral 404 card.
- For verified Android App Links (`autoVerify="true"`):
  1. Update `android:host` in `apps/mobile/android/app/src/main/AndroidManifest.xml` to match your Vercel domain.
  2. Replace `REPLACE_WITH_YOUR_RELEASE_SIGNING_KEY_SHA256` in `apps/mobile/public/.well-known/assetlinks.json` with your release keystore SHA-256 fingerprint. (Debug builds fall back cleanly via the `intent://` button.)

---

## 6. Deploying to Vercel (2 Hobby Projects from 1 Repo)

1. **Project 1 (Mobile Web + Shared `/api` + `/p/:id` Share Pages)**:
   - Root Directory: `.` (repository root)
   - Build Command: `npm run build:mobile`
   - Output Directory: `apps/mobile/dist`
   - Node.js Version: `20.x`
   - Add all `VITE_*` client vars AND all server env vars from `.env.server.example`.
2. **Project 2 (Admin Console)**:
   - Root Directory: `apps/admin`
   - Build Command: `npm run build`
   - Output Directory: `apps/admin/dist`
   - Add `VITE_FIREBASE_*` and `VITE_API_BASE_URL` (pointing to Project 1).
3. **Local full-stack testing**:
   ```powershell
   npx vercel dev
   ```

---

## 7. Windows Development & Android APK Commands

```powershell
# Install workspace dependencies
npm install

# Run mobile app or admin site in browser
npm run dev:mobile
npm run dev:admin

# Run typecheck, lint, unit tests, and production builds
npm run typecheck
npm run lint
node --test tests/rules-and-schemas.test.mjs
npm run build

# Replace logo and regenerate Android icons/splash
# Put PNGs in apps/mobile/assets/ and SVG in apps/mobile/src/assets/logo.svg
cd apps\mobile
npx capacitor-assets generate --android

# Sync web assets to Android
npm run cap:sync

# Open Android Studio
npm run android:open

# Build shareable Debug APK
cd apps\mobile\android
.\gradlew.bat assembleDebug
# Output: apps\mobile\android\app\build\outputs\apk\debug\app-debug.apk

# Install on USB/emulator device
adb install -r apps\mobile\android\app\build\outputs\apk\debug\app-debug.apk

# Get Debug SHA-1 for Firebase Console -> Project Settings -> Android App
cd apps\mobile\android
.\gradlew.bat signingReport
```

### Signed Release APK (for future Play Store / distribution)
1. Generate a release keystore (back this file and password up securely — if lost, you cannot update the app):
   ```powershell
   keytool -genkey -v -keystore muslimtube-release.keystore -alias muslimtube -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Configure `signingConfigs.release` in `apps/mobile/android/app/build.gradle` (via `local.properties` or env vars, never committed) and run `.\gradlew.bat assembleRelease`.

---

## 8. Spark Quota & Performance Checklist

### Estimated Firestore Reads per Typical Session
- Profile fetch on auth: `1` read (`users/{uid}`)
- Home feed initial page (`limit 10`, stale-while-revalidate cache): `0–10` reads
- Reels initial page (`limit 10`): `0–10` reads
- Likes (`RTDB`): `0` Firestore reads; `onValue` listeners stay scoped to visible viewport cards only and detach on scroll-out / background (staying well under Spark's 100-connection limit)
- Typical session total: **~12–25 Firestore reads/session** (supports ~2,000+ active sessions/day within Spark's 50,000 reads/day free quota).

### Performance Checklist
- [x] Entry JS under 200 KB gzipped (measured below)
- [x] Self-hosted Manrope Variable (`latin` subset only, `font-display: swap`)
- [x] `LazyMotion` + `domAnimation` + `<m.*>` transform/opacity animations only
- [x] `firebase/database` code-split into a separate lazy chunk loaded only when feed cards mount
- [x] `ReelsFeed`, `UploadSheet`, `ProfileScreen`, `OnboardingScreen`, `ImageViewer` all lazy-loaded
- [x] Zero admin code bundled into `apps/mobile`
- [x] Firestore `persistentLocalCache` + `persistentSingleTabManager`
- [x] Cloudinary blur-up (`w_24,e_blur:1000`) + `w_800`/`w_1440` delivery + aspect-ratio space reservation (zero CLS)
- [x] `content-visibility: auto` and `contain: layout paint` on feed cards
- [x] Strict 3-player Reels windowing
- [x] Low-end hardware & frame-drop detection (`.low-end` reduces glass blur / disables gradients)
- [x] `prefers-reduced-motion` honored

### Measured Build & QA Metrics
*(Observed on the verified production builds, headless Chrome 4x CPU throttling, and Android Gradle debug build)*
- **Mobile entry JS**: `76.68 kB` gzipped (`250.56 kB` raw); `vendor-motion`: `38.92 kB` gzipped; `vendor-firebase-rtdb` (lazy): `42.81 kB` gzipped
- **Admin entry JS**: `56.01 kB` gzipped (`172.59 kB` raw)
- **Mobile web perf (390×844, 4x CPU throttling)**: `domInteractive` **161 ms**, `FCP` **684 ms**, `CLS` **0**
- **Admin web perf (1440×900, 4x CPU throttling)**: `domInteractive` **46 ms**, `FCP` **320 ms**, `CLS` **0**
- **Android Debug APK (`app-debug.apk`)**: **10.6 MB**
- **Visual QA screenshots**: captured in `docs/screenshots/` at `320×568`, `360×800`, `390×844`, `412×915`, `600×900`, and `1440×900` with `0` console errors and `0` horizontal overflow.
