# MuslimTube Data Model (Firestore & RTDB)

## 1. Cloud Firestore Collections

### `/users/{uid}`
- `name`, `email`, `country`, `age` (18–120), `photoURL`, `role` (`'user' | 'admin' | 'superadmin'`), `verifiedName`, `profileCompleted` (`boolean`), `suspended` (`boolean`), `createdAt` (`number`).
- **Client Rules**: Read owner only; create/update restricted to safe profile fields (`name`, `country`, `age`, `photoURL`, `agreedToTermsAt`); immutable keys (`role`, `suspended`, `verifiedName`, `approved`, `uid`).

### `/posts/{postId}`
- `postType` (`'image' | 'text'`), `authorId`, `authorName`, `authorPhoto`, `authorRole`, `caption`, `textContent`, `textBlocks`, `textDirection`, `imageUrl`, `publicId`, `width`, `height`, `bytes`, `status` (`'pending' | 'approved' | 'rejected'`), `rejectReason`, `commentCount`, `createdAt`, `approvedAt`, `approvedBy`.
- **Subcollection `/posts/{postId}/comments/{commentId}`**: `postId`, `authorId`, `authorName`, `authorPhoto`, `authorRole`, `text`, `replyToId`, `replyToAuthor`, `createdAt`. Denied on client SDK (`allow read, write: if false`).

### `/reels/{reelId}`
- `youtubeId`, `title`, `channelTitle`, `thumbnailUrl`, `durationSec`, `embeddable`, `active` (`boolean`), `status` (`'pending' | 'approved' | 'rejected'`), `submittedBy`, `submittedByName`, `submittedByRole`, `createdAt`, `approvedAt`, `approvedBy`.
- **Security Note**: Email/phone PII is NEVER stored on public `/reels` docs; admin queues enrich dynamically via `GET /api/admin/reels`.

### Staff & Security Collections (Client SDK Read/Write Denied `if false` unless noted)
- `/roles/{uid}` (owner read only): `role`, `email`, `name`, `permissions` (`AdminPermissions`), `appointedBy`, `createdAt`.
- `/staffSecrets/{uid}`: `enabled`, `encryptedSecret` (AES-256-GCM with `uid:<uid>` AAD), `pendingEncryptedSecret`, `backupCodes` (`[{ salt, hash, used }]`), `lastUsedStep`, `sessionVersion`, `createdAt`, `updatedAt`.
- `/securityLimits/{key}`: Persistent 2FA brute-force failure counts & `lockedUntil` timestamps.
- `/rateLimits/{key}`: Distributed API rate-limit windows (when Upstash Redis is unconfigured).
- `/userLimits/{uid}`: Rolling daily timestamps (`recent`, `recentText`, `recentReels`).
- `/adminInvites/{email}`, `/adminRequests/{id}`, `/adminHistory/{id}`, `/auditLog/{id}`, `/reports/{id}`, `/reelErrors/{id}`, `/contactMessages/{id}`.

### `/appConfig/public` (Public read)
- Singleton config document storing `maintenance`, `topBanner`, `popupModal`, `promoSlidesEnabled`, `promoSlides`, `fullScreenShowcase`, `pinnedPostIds`, `pinnedReelIds`, `latestVersion`, `updateUrl`, `releaseNotes`, `updatedAt`.

---

## 2. Composite Indexes (`firestore.indexes.json` — 6 indexes)
1. `posts`: `(status ASC, createdAt DESC)` — Public Home feed + Admin approved/rejected queues.
2. `posts`: `(status ASC, createdAt ASC)` — Admin oldest-first pending queue.
3. `posts`: `(authorId ASC, createdAt DESC)` — Profile uploads tab.
4. `reels`: `(active ASC, createdAt DESC)` — Public Shorts feed.
5. `reels`: `(status ASC, createdAt DESC)` — Admin Reels queues.
6. `reels`: `(submittedBy ASC, createdAt DESC)` — User's submitted Shorts status page (`/api/reels/mine`).

---

## 3. Realtime Database Paths (`database.rules.json`)
- `/likes/{postId}/{uid}` (`boolean`) + `/likeCounts/{postId}` (`integer >= 0`): Paired multi-path atomic writes only; suspended UIDs denied.
- `/suspended/{uid}` (`boolean`): Server-written suspension flag checked in RTDB like rules.
- `/appConfig/public`: Mirror of Firestore `appConfig/public` for zero-doc-read real-time mobile listener.
- `/$other`: Root catch-all explicitly denied (`false`).
