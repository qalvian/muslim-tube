// api/lib/http.ts
import { ZodError } from "zod";
var MAX_BODY_BYTES = 256 * 1024;
var COOKIE_MAX_AGE_SEC = 365 * 24 * 60 * 60;
var ApiError = class extends Error {
  status;
  code;
  extra;
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
};

// api/lib/env.ts
var cachedEnv = null;
function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new ApiError(503, "SERVER_CONFIG_MISSING", `Missing required server environment variable: ${name}`);
  }
  return value;
}
var LOCAL_DEV_TOTP_ENC_KEY = "local-dev-only-totp-enc-key-not-for-production-use-01";
function resolveKeyPair() {
  const isProd = process.env.NODE_ENV === "production";
  const enc = process.env.TOTP_ENCRYPTION_KEY?.trim() ?? "";
  const sess = process.env.TOTP_SESSION_SECRET?.trim() ?? "";
  if (isProd) {
    if (enc.length < 32) {
      throw new ApiError(
        503,
        "SERVER_CONFIG_MISSING",
        "TOTP_ENCRYPTION_KEY must be set (>= 32 chars) in production."
      );
    }
    if (sess.length < 32) {
      throw new ApiError(
        503,
        "SERVER_CONFIG_MISSING",
        "TOTP_SESSION_SECRET must be set (>= 32 chars) in production."
      );
    }
    if (enc === sess) {
      throw new ApiError(
        503,
        "SERVER_CONFIG_INVALID",
        "TOTP_ENCRYPTION_KEY and TOTP_SESSION_SECRET must be distinct."
      );
    }
    return { totpEncryptionKey: enc, totpSessionSecret: sess };
  }
  const devEnc = enc.length >= 16 ? enc : LOCAL_DEV_TOTP_ENC_KEY;
  const devSess = sess.length >= 16 && sess !== devEnc ? sess : "local-dev-only-totp-session-hmac-secret-not-for-prod-02";
  return { totpEncryptionKey: devEnc, totpSessionSecret: devSess };
}
function getServerEnv() {
  if (cachedEnv) return cachedEnv;
  const allowedRaw = process.env.ALLOWED_ORIGINS?.trim() ?? "";
  const allowedOrigins = allowedRaw.split(",").map((s) => s.trim()).filter(Boolean);
  const { totpEncryptionKey, totpSessionSecret } = resolveKeyPair();
  cachedEnv = {
    firebaseServiceAccountBase64: requireEnv("FIREBASE_SERVICE_ACCOUNT_BASE64"),
    firebaseDatabaseUrl: requireEnv("FIREBASE_DATABASE_URL"),
    cloudinaryCloudName: requireEnv("CLOUDINARY_CLOUD_NAME"),
    cloudinaryApiKey: requireEnv("CLOUDINARY_API_KEY"),
    cloudinaryApiSecret: requireEnv("CLOUDINARY_API_SECRET"),
    youtubeApiKey: requireEnv("YOUTUBE_API_KEY"),
    superadminEmail: (process.env.SUPERADMIN_EMAIL?.trim() || "officialhaadi81@gmail.com").normalize("NFKC").toLowerCase(),
    publicBaseUrl: requireEnv("PUBLIC_BASE_URL").replace(/\/+$/, ""),
    appDownloadUrl: (process.env.APP_DOWNLOAD_URL?.trim() || requireEnv("PUBLIC_BASE_URL")).replace(
      /\/+$/,
      ""
    ),
    allowedOrigins,
    totpEncryptionKey,
    totpEncryptionKeyPrevious: process.env.TOTP_ENCRYPTION_KEY_PREVIOUS?.trim() ?? "",
    totpSessionSecret,
    upstashRedisRestUrl: process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "") ?? "",
    upstashRedisRestToken: process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? "",
    killSwitchUploads: process.env.KILL_SWITCH_UPLOADS === "true",
    killSwitchYoutube: process.env.KILL_SWITCH_YOUTUBE === "true",
    killSwitchReadOnly: process.env.KILL_SWITCH_READ_ONLY === "true"
  };
  return cachedEnv;
}

// api/lib/firebase.ts
import { cert, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { getFirestore } from "firebase-admin/firestore";
var cachedApp = null;
var cachedProjectId = null;
function isEmulatorMode() {
  return Boolean(
    process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIREBASE_DATABASE_EMULATOR_HOST
  );
}
function getAdminApp() {
  if (cachedApp) return cachedApp;
  if (getApps().length > 0) {
    cachedApp = getApp();
    return cachedApp;
  }
  const env = getServerEnv();
  if (isEmulatorMode()) {
    const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || "muslimtube-test";
    cachedProjectId = projectId;
    cachedApp = initializeApp({
      projectId,
      databaseURL: env.firebaseDatabaseUrl
    });
    return cachedApp;
  }
  const decodedJson = Buffer.from(env.firebaseServiceAccountBase64, "base64").toString("utf8");
  const serviceAccount = JSON.parse(decodedJson);
  cachedProjectId = serviceAccount.project_id ?? process.env.FIREBASE_PROJECT_ID ?? null;
  cachedApp = initializeApp({
    credential: cert({
      projectId: serviceAccount.project_id,
      clientEmail: serviceAccount.client_email,
      privateKey: serviceAccount.private_key
    }),
    databaseURL: env.firebaseDatabaseUrl
  });
  return cachedApp;
}
function getAdminAuth() {
  return getAuth(getAdminApp());
}
function getAdminDb() {
  return getFirestore(getAdminApp());
}

// api/lib/roles.ts
var ASCII_EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
function normalizeStrictEmail(raw) {
  if (!raw || typeof raw !== "string") return "";
  const nfkc = raw.normalize("NFKC").trim().toLowerCase();
  if (!ASCII_EMAIL_REGEX.test(nfkc)) return "";
  return nfkc;
}
function isSuperadminEmail(email) {
  const clean = normalizeStrictEmail(email);
  if (!clean) return false;
  const target = normalizeStrictEmail(getServerEnv().superadminEmail);
  if (!target) return false;
  return clean === target;
}
async function resolveAndSyncUserRole(params) {
  const { uid, email, emailVerified, provider, currentRole, displayName } = params;
  const auth = getAdminAuth();
  const db = getAdminDb();
  if (!emailVerified || provider !== "google.com" || !email) {
    return { role: currentRole, roleUpdated: false };
  }
  const emailLower = normalizeStrictEmail(email);
  if (!emailLower) {
    return { role: currentRole, roleUpdated: false };
  }
  if (isSuperadminEmail(emailLower)) {
    let roleUpdated = false;
    if (currentRole !== "superadmin") {
      await auth.setCustomUserClaims(uid, { role: "superadmin" });
      roleUpdated = true;
    }
    const roleDocRef = db.collection("roles").doc(uid);
    const existingRoleDoc = await roleDocRef.get();
    if (!existingRoleDoc.exists || existingRoleDoc.data()?.role !== "superadmin") {
      await roleDocRef.set(
        {
          role: "superadmin",
          email: emailLower,
          name: displayName || "Superadmin",
          appointedBy: "system",
          createdAt: existingRoleDoc.exists ? existingRoleDoc.data()?.createdAt ?? Date.now() : Date.now()
        },
        { merge: true }
      );
    }
    return { role: "superadmin", roleUpdated };
  }
  if (currentRole === "user") {
    const existingRoleSnap = await db.collection("roles").doc(uid).get();
    const docRole = existingRoleSnap.exists ? existingRoleSnap.data()?.role : null;
    if (docRole === "admin") {
      await auth.setCustomUserClaims(uid, { role: "admin" });
      return { role: "admin", roleUpdated: true };
    }
    const inviteRef = db.collection("adminInvites").doc(emailLower);
    const inviteSnap = await inviteRef.get();
    if (inviteSnap.exists) {
      const invitedBy = String(inviteSnap.data()?.invitedBy ?? "superadmin");
      await auth.setCustomUserClaims(uid, { role: "admin" });
      await db.collection("roles").doc(uid).set({
        role: "admin",
        email: emailLower,
        name: displayName || emailLower.split("@")[0],
        appointedBy: invitedBy,
        createdAt: Date.now()
      });
      await inviteRef.delete();
      return { role: "admin", roleUpdated: true };
    }
  }
  return { role: currentRole, roleUpdated: false };
}
export {
  isSuperadminEmail,
  normalizeStrictEmail,
  resolveAndSyncUserRole
};
