# MuslimTube Caching Architecture

## 1. Cache Matrix by Layer

| Asset / Data | Layer | TTL / Policy | Invalidation / Safety Rule |
| :--- | :--- | :--- | :--- |
| Vite hashed bundles (`/assets/*.js`, CSS, fonts) | HTTP CDN + Service Worker (`mt-shell-v1`, `mt-admin-shell-v1`) | `Cache-Control: public, max-age=31536000, immutable` | Filename content hashes change on every build |
| Service Worker (`sw.js`) | HTTP | `Cache-Control: no-cache, max-age=0, must-revalidate` | Browser checks for updated SW on every navigation |
| Cloudinary & YouTube thumbs (`res.cloudinary.com`, `i.ytimg.com`) | Mobile SW (`mt-media-v1`) | Stale-while-revalidate, bounded FIFO max 80 entries | Automatic FIFO eviction prevents quota bloat |
| Public `GET /api/app-config` & `GET /api/version` | API memory + CDN/HTTP ETag | 60s server memory cache; `s-maxage=30` | Immediate update via RTDB push + invalidation on `PUT`/`PATCH` |
| Public share preview `GET /p/:id` | HTTP / CDN | `s-maxage=300, stale-while-revalidate=86400` (404/error `no-store`) | Returns only approved posts |
| `GET /api/staff-badges` | API memory + client memory + ETag | 60s server / 90s client + `private, max-age=30` | Invalidated immediately on `appoint`/`revoke` & cleared on sign-out |
| `GET /api/admin/overview` | API memory | 30s TTL | Invalidated on every post/reel/report mutation; cleared on logout |
| Client Section Cache (`adminCache.ts`) | Admin memory | 60s per section tab | Explicitly purged on sign-out, idle timeout, and 2FA reset |
| Approved Feed & Reels (`HomeFeed`, `ReelsFeed`) | Firestore IndexedDB Persistence | SWR (`getDocsFromCache` first, paginated network fetch) | Cleared via `clearIndexedDbPersistence` on sign-out |
| Auth / Session / Admin APIs (`/api/session`, `/api/admin/*`, `googleapis.com`) | Network-only | `Cache-Control: no-store`; **SW explicit bypass** | Never written to CacheStorage |

---

## 2. Sign-Out & Revocation Cache Purge
1. **Mobile (`AuthProvider.tsx` & `authService.ts`)**: Calls `invalidateStaffBadgesCache()`, `clearCommentsCache()`, clears `sessionStorage`, removes UID-scoped `mt_profile_cache_v1_`, `mt_ux_quota_v1_`, and legacy keys from `localStorage`, signs out native Google Auth & Firebase JS Auth, and calls `clearIndexedDbPersistence()`.
2. **Admin (`AdminAuthProvider.tsx`)**: Calls `clearAdmin2faToken()`, `invalidateAdminCache()`, clears `sessionStorage`, signs out Firebase Auth, and clears IndexedDB persistence both on explicit sign-out and on the 30-minute inactivity timer.
