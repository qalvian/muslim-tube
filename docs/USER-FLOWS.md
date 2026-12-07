# MuslimTube User & Moderator Flows

## 1. End-User Flows (`com.muslimtube.app`)
1. **Onboarding**: Sign in with Google -> complete Display Name, Country, Age (`>= 18`), and Terms agreement (`POST /api/session` + profile update).
2. **Home Feed**: Browse approved image & rich-text posts (8 per page), tap/double-tap Likes (atomic RTDB multi-path toggle), open Comments sheet (`GET/POST /api/posts/:id/comments`), share `/p/:id` OpenGraph links, or view high-res images (`1440px`).
3. **Reels (YouTube Shorts)**: Vertical snap player mounting active & adjacent players on High/Mid devices (and active-only on Low tier for smooth low-RAM playback); save Reels locally (`contentPrefs.ts`), copy link, or report unplayable videos (`/api/reels/error`).
4. **Publishing**: Upload compressed JPEG/WebP photos directly to signed Cloudinary user folders (`muslimtube/posts/{uid}/*`) or formatted RTL/LTR text posts within rolling daily quotas; user posts enter `pending` moderation while staff posts publish `approved` immediately.
5. **Profile & Settings**:
   - Customize **Double-tap photo to like**, **Show captions in feed**, **Haptic feedback**, and **Appearance performance** (`Auto` / `Smooth` / `Fancy`).
   - Request admin access (Indian `+91` phone verification), contact support (`/api/contact`), check for updates (`/api/version`), or permanently delete account (`/api/account`).

## 2. Badge Identity Rules
- **Superadmin (`MuslimTube` + Gold Tick)**: Official dark-blue pill with gold badge displayed across all Superadmin posts, comments, and Reels.
- **Appointed Admins (Blue Tick)**: Visible while actively holding `/roles/{uid}`; automatically cleared across historical posts & comments if revoked.
- **Standard Users**: Name only.
