# MuslimTube Admin Console Guide

## 1. First-Time Login & Mandatory 2FA Setup
1. Open the MuslimTube Admin web app (`apps/admin`) or Admin APK (`com.muslimtube.admin`).
2. Tap **Continue with Google** using your invited/appointed staff Google account.
3. All Superadmin and Admin accounts **must** complete the 4-step **Set up Google Authenticator** wizard before accessing any moderation or dashboard view:
   - **Step 1 (Install app)**: Install Google Authenticator on Android or iPhone, or tap *I already have Google Authenticator*.
   - **Step 2 (Scan QR)**: Scan the QR code inside Google Authenticator or tap **Copy key** to enter it manually.
   - **Step 3 (Verify code)**: Enter the current 6-digit code in the segmented OTP input box (auto-submits on the 6th digit).
   - **Step 4 (Save backup codes)**: Copy or download all **8 single-use backup recovery codes**, store them offline, check the confirmation box, and tap **Continue to Admin Dashboard**.

## 2. Daily Verification & Lost-Device Recovery
- When entering on a new session or after the 4-hour 2FA proof window expires, enter the 6-digit code from Google Authenticator.
- If your phone is temporarily unavailable, tap **Use a backup recovery code** and enter one of your saved `XXXX-XXXX` codes (each works once).
- If all codes are exhausted, ask the Superadmin to verify your identity out-of-band and run **Team → Reset 2FA** for your account. Repeated invalid attempts trigger an automatic temporary security lockout.

## 3. Moderation & App Controls
- **Overview**: Displays cached (30s) counts for Pending Posts, Pending Reels, Open Reports, and Active Reels.
- **Reels**: Batch-check YouTube Shorts URLs, publish directly, approve/reject pending user submissions, toggle active status, pin top Reels, or bulk delete.
- **Posts**: Filter by Pending/Approved/Rejected tabs, approve/reject individually or via bulk selection (up to 50 items), or upload Official Posts.
- **Reports**: Review open content reports and playback failure telemetry, dismiss false reports, or bulk-remove reported content.
- **Team** *(Superadmin & permitted admins)*:
  - *Appoint/Invite*: Enter a user's Google email to grant Admin access (or create a pre-approved invite).
  - *Powers*: Customize granular boolean permissions (`canModeratePosts`, `canDeletePosts`, `canUploadReels`, etc.).
  - *Reset 2FA*: Clear a locked-out admin's authenticator key after identity verification.
  - *Revoke*: Immediately remove admin claims, secrets, sessions, and verified badges across all historical posts and comments.
- **Settings**: Configure live Top Banners, Popup Dialogs, Promo Carousels, Full-Screen Showcases, Maintenance Mode (pushed instantly via RTDB), Ordered Pins, Version updates, or rotate your own 2FA key.
