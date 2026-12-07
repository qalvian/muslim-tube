# MuslimTube Incident & Operations Runbook

## 1. Emergency Kill Switches (`api/lib/env.ts`)
Set these in Vercel Environment Variables and redeploy or restart edge configuration for immediate mitigation:
- **`KILL_SWITCH_UPLOADS=true`**: Blocks `POST /api/uploads/sign`, `/api/posts`, `/api/posts/text` (`503 SERVICE_PAUSED`) to stop abuse or storage spikes.
- **`KILL_SWITCH_YOUTUBE=true`**: Pauses YouTube Data API v3 calls (`POST /api/reels/check`, `/api/reels/user-check`, `/api/reels/user-submit`) to protect YouTube quota.
- **`KILL_SWITCH_READ_ONLY=true`**: Places all authenticated mutating routes (`POST`/`PUT`/`PATCH`/`DELETE`) into emergency maintenance (`503 READ_ONLY_MODE`), exempting `/api/session` and `/api/admin/app-config` / `/api/admin/2fa/*` so staff can broadcast notices.

---

## 2. App Maintenance Mode & Broadcasts (Instant RTDB Push)
1. Sign into **MuslimTube Admin** with Google + Google Authenticator 2FA.
2. Open **Settings → Screens, Pop-ups & Pins**.
3. Toggle **Maintenance Mode** ON, pick a template design, enter user-friendly notice text, and click **Push Live**.
4. Mobile apps connected via `rtdb:/appConfig/public` lock immediately without waiting for app restart.

---

## 3. Compromised or Lost Admin Authenticator Device
- **If compromised / rogue admin**:
  1. Superadmin opens **Team → Staff members → Revoke** (requires recent Google re-auth + 2FA).
  2. Server removes `/roles/{uid}`, deletes `/staffSecrets/{uid}`, downgrades Auth custom claims to `user`, revokes refresh tokens, and removes verified staff badges across posts and comments.
- **If admin lost phone & exhausted all 8 backup codes**:
  1. Verify the admin's identity out-of-band (voice/video confirmation).
  2. Superadmin clicks **Team → Reset 2FA** (`POST /api/admin/2fa/reset`).
  3. Target admin's old secret and refresh tokens are cleared; their next login automatically forces the 4-step `TotpEnrollmentScreen` to pair a new phone and issue 8 fresh backup codes.

---

## 4. Rotating Server TOTP Secrets
If `TOTP_SESSION_SECRET` is rotated:
- Set a new >=32-char value in Vercel env (`TOTP_SESSION_SECRET !== TOTP_ENCRYPTION_KEY`) and deploy.
- Active 4-hour `X-Admin-2FA` tokens automatically fail HMAC verification cleanly, prompting staff to re-enter their current 6-digit code without resetting enrolled TOTP seeds.
- Never rotate `TOTP_ENCRYPTION_KEY` without re-encrypting or resetting `staffSecrets` (since existing AES-256-GCM secrets cannot be decrypted under a different key).
