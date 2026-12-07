# MuslimTube System Architecture

## 1. Monorepo Overview

```
MuslimTube/
├── api/                    # Vercel Serverless API router (Node.js TypeScript)
│   ├── [...route].ts       # Fail-closed REST router (57 policy-mapped endpoints)
│   ├── share.ts            # Server-rendered OpenGraph /p/:id Deep-Link page
│   └── lib/                # Auth, Roles, TOTP Crypto, Rate Limiting, Route Policy
├── packages/shared/        # Shared Zod schemas, sanitizers, Cloudinary/YouTube utils, CSS tokens
├── apps/mobile/            # End-user PWA + Capacitor Android app (com.muslimtube.app)
├── apps/admin/             # Staff moderation PWA + Capacitor Android app (com.muslimtube.admin)
├── firestore.rules         # Zero-bypass Cloud Firestore security rules
├── database.rules.json     # Realtime Database rules (paired likes + appConfig/public push)
├── firestore.indexes.json  # 6 composite indexes powering paginated feeds & queues
└── tests/                  # Unit suites & Firebase Emulator authorization/cost integration tests
```

---

## 2. Authentication & Security Boundaries

1. **Identity Layer**: Firebase Authentication (`google.com` provider, verified emails only).
2. **Server Authorization Gate**: Every API request passes through `applyCors` -> `matchRoutePolicy(method, segments)` -> distributed rate limiting -> token verification (`requireAuth` / `requireStaff` / `requireAdminWith2FA`) -> suspension checks -> Zod `.strict()` schema parsing with text sanitization (`sanitizeUntrustedText`) and recursive prototype-pollution rejection.
3. **Compulsory 2FA Architecture**:
   - No staff (`superadmin` or `admin`) can invoke any moderation, config, team, or user-read endpoint until TOTP 2FA is enrolled and verified via `X-Admin-2FA`.
   - `staffSecrets/{uid}` stores AES-256-GCM encrypted secrets (bound with UID Additional Authenticated Data `uid:<uid>`), scrypt-hashed single-use backup recovery codes, `lastUsedStep` replay guard, and `sessionVersion`.
   - `X-Admin-2FA` tokens are HMAC-SHA256 signed by a separate secret (`TOTP_SESSION_SECRET`) and bound to `{ uid, authTime, role, sessionVersion, clientHash }` with a 4-hour lifetime.
4. **Zero Client-SDK Staff Bypasses**: `firestore.rules` permits direct client reads ONLY for a user's own `users/{uid}` doc, public `approved` posts, `active` reels, own `roles/{uid}`, own `adminRequests`, and `appConfig/public`. All staff moderation queues, reports, error telemetry, audit logs, and user directories load exclusively from 2FA-verified `/api/admin/*` endpoints.

---

## 3. Real-Time & Storage Data Flow

- **Public Feed (`Posts` & `Reels`)**: Clients read paginated pages (8–10 items) from Firestore using composite indexes with persistent client cache (`getDocsFromCache` SWR).
- **Real-Time Broadcasts (`appConfig/public`)**: Saved simultaneously to Firestore and RTDB by `/api/admin/app-config`. Clients listen primarily to RTDB `onValue` (bandwidth-billed, near-zero doc-read cost) and only fall back lazily to Firestore if RTDB errors.
- **Likes (`likes/{postId}/{uid}` + `likeCounts/{postId}`)**: Written atomically in a single RTDB multi-path `update()` validated by `database.rules.json` (enforcing `±1` delta, non-suspended account, and `count >= 0`).
- **Media Delivery**: Images upload directly to signed Cloudinary user folders (`muslimtube/posts/{uid}/*`) after server quota reservation, verified by `verifyCloudinaryAsset`, and delivered at device-adaptive widths (`800` high / `640` mid / `480` low / `24` blur LQIP).
- **Short Video Reels**: YouTube Data API v3 (`snippet`, `status`, `contentDetails`) validates embeddability and duration (`<= 180s`), rendered inside a hardened `embed.html` bridge with strict `event.source` and video-ID checks.

---

## 4. Device-Adaptive Performance Pipeline (Part D)

1. **Pre-Paint Synchronous Inline Script (`index.html`)**: Evaluates `performanceMode` user preference (`auto | smooth | fancy`), `prefers-reduced-motion`, `navigator.connection` (`saveData`, `effectiveType`), `deviceMemory`, and `hardwareConcurrency` synchronously before CSS layout — setting `data-perf="high|mid|low"`, `data-motion`, and `data-blur` on `<html>`.
2. **Native Android Bridge (`DevicePerfPlugin.java`)**: Exposes `ActivityManager.isLowRamDevice()`, `getMemoryClass()`, `PowerManager.isPowerSaveMode()`, `Build.VERSION.SDK_INT`, and system WebView version to `performance.ts`.
3. **600ms Non-Blocking Frame Probe**: Observes startup frame pacing via `requestAnimationFrame` and downgrades at most once (`high -> mid` or `mid -> low`) if sustained slow frames (`>40ms`) occur.
4. **Adaptive Subsystems**: CSS token overrides remove `backdrop-filter` blur layers and simplify elevation on `low`/`mid`; `PostCard` selects `800 / 640 / 480` px Cloudinary widths; `ReelsFeed` restricts mounted YouTube iframes from `±1` to active slot only (`0`) on `low` devices.
