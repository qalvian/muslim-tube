# MuslimTube Engineering Documentation Index

Complete architecture, security, cost-optimization, performance, and operational documentation for the MuslimTube monorepo (`api`, `apps/mobile`, `apps/admin`, `packages/shared`, Firebase rules, Vercel edge config, and Android native apps).

---

## Executive Summary

- **Compulsory Staff Security & Zero Bypass**: All Superadmin and Admin staff accounts must enroll Google Authenticator 2FA (`TotpEnrollmentScreen` 4-step wizard + 8 single-use hashed backup recovery codes) and verify `X-Admin-2FA` before invoking any moderation, user-read, or broadcast config endpoint. All direct Firestore client-SDK staff bypasses (`isStaff()`) were removed in `firestore.rules`.
- **Server-Side Cryptographic & Input Hardening**: Split `TOTP_ENCRYPTION_KEY` and `TOTP_SESSION_SECRET`, bound encrypted secrets with UID Additional Authenticated Data (`uid:<uid>`), added persistent Firestore brute-force lockouts (`securityLimits`), enforced `ROUTE_POLICIES` fail-closed routing across all 57 endpoints, stripped BiDi/control bytes (`sanitizeUntrustedText`), rejected prototype pollution keys, and replaced `script-src 'unsafe-inline'` with SHA-256 CSP hashes.
- **Android Hardening**: Disabled cloud/ADB backups (`allowBackup="false"`), enforced cleartext traffic block + system CA network security config, restricted WebView file access and navigation hosts, gated debugging on `FLAG_DEBUGGABLE`, and enabled `FLAG_SECURE` + `shrinkResources true` on `com.muslimtube.admin`.
- **Firebase Cost Optimization**: Switched live broadcasts (`appConfig/public`) from dual Firestore + RTDB listeners to RTDB primary push + lazy fallback, added deduplicated `db.getAll()` batch enrichment, 60s server memory caches with ETag headers, and IndexedDB SWR caches — reducing measured emulator mobile startup Firestore reads by **70.4%** (`27 -> 8` reads) and admin queue enrichment reads by **38.5%** (`26 -> 16` reads).
- **Device-Adaptive Performance & UX**: Synchronous pre-paint `<script>` + native `DevicePerfPlugin` Java bridge + 600ms startup frame probe drive `data-perf="high|mid|low"`, CSS variable blur/shadow tiers, responsive Cloudinary widths (`800/640/480`), active-only low-end Reel mounting, SW caching (`sw.js`), and the Profile **Appearance performance** (`Auto` / `Smooth` / `Fancy`) control.

---

## Document Directory

- **Security**
  - [Attack Surface Inventory](file:///e:/webdevelopment/MuslimTube/docs/security/surface-inventory.md)
  - [Authorization Matrix](file:///e:/webdevelopment/MuslimTube/docs/security/AUTHORIZATION-MATRIX.md)
  - [Security Findings & Remediations](file:///e:/webdevelopment/MuslimTube/docs/security/FINDINGS.md)
  - [Production Hardening Checklist](file:///e:/webdevelopment/MuslimTube/docs/security/HARDENING-CHECKLIST.md)
- **Architecture, API & Data**
  - [System Architecture](file:///e:/webdevelopment/MuslimTube/docs/ARCHITECTURE.md)
  - [REST API Reference](file:///e:/webdevelopment/MuslimTube/docs/API.md)
  - [Data Model (Firestore & RTDB)](file:///e:/webdevelopment/MuslimTube/docs/DATA-MODEL.md)
  - [Firebase Cost Benchmarks & Projections](file:///e:/webdevelopment/MuslimTube/docs/firebase-costs/README.md)
  - [Caching Strategy](file:///e:/webdevelopment/MuslimTube/docs/CACHING.md)
- **Operations & Guides**
  - [Admin Console Guide](file:///e:/webdevelopment/MuslimTube/docs/ADMIN-GUIDE.md)
  - [User & Moderator Flows](file:///e:/webdevelopment/MuslimTube/docs/USER-FLOWS.md)
  - [Incident & Operations Runbook](file:///e:/webdevelopment/MuslimTube/docs/RUNBOOK.md)
  - [QA & Verification Report](file:///e:/webdevelopment/MuslimTube/docs/QA-REPORT.md)
