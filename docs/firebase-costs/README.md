# Firebase Cost Documentation, Measurements & Optimization Guide

## 1. Operation Usage Map by Screen & Flow

| Surface / Action | Firestore Ops | RTDB Ops | Notes / Optimization |
| :--- | :--- | :--- | :--- |
| **App Startup & Live Broadcast Config (`appConfig.ts`)** | `0` reads (RTDB primary; lazy Firestore fallback on error only) | `1` listener on `appConfig/public` | Eliminated simultaneous duplicate Firestore + RTDB listeners + redundant focus/mount HTTP polling |
| **Mobile Home Feed Initial Load (`HomeFeed.tsx`)** | `8` reads/page (`limit(8)`, `status=='approved'` order `createdAt DESC`) | `0` until PostCard mounts | Persistent IndexedDB cache (`getDocsFromCache`) serves cached posts immediately |
| **Post Likes (`PostCard` + `rtdb.ts`)** | `0` | `2` listeners (`likes/{id}/{uid}`, `likeCounts/{id}`), atomic `update` on tap | Keeps high-frequency social counters completely off Firestore write quotas |
| **Comments Sheet (`CommentsSheet.tsx`)** | Server read/write via `/api/posts/:id/comments` (25 max/page) | `0` | 30s client memory cache (`commentsCache`) prevents re-fetching repeated sheet opens |
| **Reels Stage (`ReelsFeed.tsx`)** | `10` reads/page (`limit(10)`, `active==true` order `createdAt DESC`) | `0` | `getDocsFromCache` SWR; `low` perf tier mounts `1` YouTube player (`slotIdx === activeSlot`) instead of `3` |
| **Staff Badges (`staffBadges.ts`)** | `0` on cache hit (60s server memory + 90s client memory + ETag) | `0` | Replaces N per-author `users/{uid}` lookups with 1 cached map |
| **Admin Overview (`OverviewSection.tsx`)** | `4` aggregation `.count()` queries every `30s` (server-cached `overviewCache`) | `0` | Event-driven invalidation on moderations/deletes/reports; avoids fetching full collections |
| **Admin Moderation Queues (`Posts`/`Reels`/`Reports`/`Requests`/`Audit`)** | `8` reads/page + `db.getAll(...)` deduplicated author batching | `0` | Strictly cursor-paginated (`limit=8`); 60s section cache (`adminCache.ts`) |

---

## 2. Measured Local Emulator Cost Benchmark

Executed against Firebase Firestore & RTDB Emulators (`tests/cost-benchmark.mjs` via `npm run test:security`, seeding 24 posts, 12 reels, 10 users, and `appConfig/public`):

| Workflow | Legacy Pattern | Optimized Pattern | Measured Reduction |
| :--- | :---: | :---: | :---: |
| **Mobile App Startup (Feed + Public Config)** | **27** Firestore reads (`limit(50)` + Firestore config read) | **8** Firestore reads (`limit(8)` + RTDB config push, `27` bytes payload) | **-70.4%** (`-19` reads/open) |
| **Admin Reels Queue & Submitter Enrichment** | **26** Firestore reads (`limit(50)` + N per-doc `users/{uid}.get()`) | **16** Firestore reads (`limit(8)` + deduplicated `db.getAll()` batch) | **-38.5%** (`-10` reads/page) |

---

## 3. Scale Projections (Explicit Model Assumptions)

Assumptions per active user day (modelled): `1.5` app opens/day, `2` feed pages scrolled (`16` post docs read), `1` Reels page (`10` docs), `0.5` comments opened (`10` comment reads), `1` API session sync (`1` read + occasional quota write), and `0.15` moderation actions. Firestore pricing tier assumptions: Spark free tier = `50,000` reads / `20,000` writes per day; Blaze beyond free tier = `\$0.06` per `100,000` reads, `\$0.18` per `100,000` writes.

| Daily Active Users (DAU) | Legacy Model Est. Reads / Day | Optimized Model Est. Reads / Day | Optimized Est. Writes / Day | Spark Free-Tier Fits? | Est. Monthly Firestore Read Cost (Blaze overage) |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **100 DAU** | ~6,200 | ~2,900 | ~250 | Yes (~5.8% read quota) | \$0.00 |
| **1,000 DAU** | ~62,000 *(exceeds Spark)* | ~29,000 | ~2,500 | Yes (~58% read quota) | \$0.00 |
| **10,000 DAU** | ~620,000 | ~290,000 | ~25,000 | Blaze required | ~\$4.32 / month |
| **50,000 DAU** | ~3,100,000 | ~1,450,000 | ~125,000 | Blaze required | ~\$25.20 / month |

*Note*: RTDB likes & `appConfig/public` traffic uses bandwidth (`~27 B` config push, `~120 B` per like toggle), staying well inside Spark `10 GB/month` at <= 10,000 DAU.

---

## 4. Client & Server Cost Guardrails Already Active
1. **IndexedDB Persistence + `getDocsFromCache` SWR** in `HomeFeed` and `ReelsFeed` eliminates redundant cold-start reads on tab switches.
2. **Server-side In-Memory Caches + ETags** on `/api/app-config` (`60s`), `/api/version` (`60s`), `/api/staff-badges` (`60s`), and `/api/admin/overview` (`30s`).
3. **Hard Pagination Caps**: `PAGE_SIZE = 8` (Home/Admin), `PAGE_SIZE = 10` (Reels/Mine), max API `limit = 25`, bulk mutations capped at `50`.
4. **Dev-Only Runtime Counter (`apps/mobile/src/lib/perfCostTracker.ts`)**: Exposes live session read/write/listener counters on `window.__MT_COST_STATS__` during `vite dev` without runtime cost in production builds.
