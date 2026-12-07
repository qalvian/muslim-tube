// api/lib/rateLimit.ts
import crypto from "node:crypto";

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
function getAdminDb() {
  return getFirestore(getAdminApp());
}

// api/lib/rateLimit.ts
var buckets = /* @__PURE__ */ new Map();
function clearMemoryRateLimits() {
  buckets.clear();
}
function checkMemoryBucket(key, maxRequests, windowMs, now = Date.now()) {
  const existing = buckets.get(key);
  if (!existing || now >= existing.resetAt) {
    if (buckets.size > 5e3) {
      for (const [k, v] of buckets.entries()) {
        if (now >= v.resetAt) buckets.delete(k);
      }
    }
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (existing.count >= maxRequests) {
    const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1e3));
    throw new ApiError(
      429,
      "RATE_LIMITED",
      `Too many requests. Please wait ${retrySec} seconds and try again.`
    );
  }
  existing.count += 1;
}
function enforceRateLimit(subject, action, maxRequests, windowMs) {
  checkMemoryBucket(`${subject}:${action}`, maxRequests, windowMs);
}
async function tryUpstashIncrement(key, maxRequests, windowMs) {
  const { upstashRedisRestUrl, upstashRedisRestToken } = getServerEnv();
  if (!upstashRedisRestUrl || !upstashRedisRestToken) return false;
  const hashedKey = `mt:rl:${crypto.createHash("sha256").update(key).digest("hex").slice(0, 32)}`;
  const pipelineUrl = `${upstashRedisRestUrl}/pipeline`;
  const res = await fetch(pipelineUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${upstashRedisRestToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify([
      ["INCR", hashedKey],
      ["PEXPIRE", hashedKey, String(windowMs), "NX"]
    ]),
    signal: AbortSignal.timeout(3e3)
  });
  if (!res.ok) return false;
  const parsed = await res.json();
  const count = Number(parsed?.[0]?.result ?? 0);
  if (count > maxRequests) {
    const retrySec = Math.max(1, Math.ceil(windowMs / 1e3));
    throw new ApiError(
      429,
      "RATE_LIMITED",
      `Too many requests. Please wait ${retrySec} seconds and try again.`
    );
  }
  return true;
}
async function enforceDistributedRateLimit(subject, action, maxRequests, windowMs) {
  const key = `${action}:${subject}`;
  checkMemoryBucket(`dist:${key}`, maxRequests, windowMs);
  try {
    const handledByRedis = await tryUpstashIncrement(key, maxRequests, windowMs);
    if (handledByRedis) return;
  } catch (err) {
    if (err instanceof ApiError) throw err;
  }
  const db = getAdminDb();
  const docId = crypto.createHash("sha256").update(key).digest("hex").slice(0, 32);
  const docRef = db.collection("rateLimits").doc(docId);
  const now = Date.now();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists ? snap.data() : null;
    if (!data || typeof data.resetAt !== "number" || now >= data.resetAt) {
      tx.set(docRef, { action, count: 1, resetAt: now + windowMs, updatedAt: now });
      return;
    }
    const nextCount = Number(data.count || 0) + 1;
    if (nextCount > maxRequests) {
      const retrySec = Math.max(1, Math.ceil((data.resetAt - now) / 1e3));
      throw new ApiError(
        429,
        "RATE_LIMITED",
        `Too many requests. Please wait ${retrySec} seconds and try again.`
      );
    }
    tx.update(docRef, { count: nextCount, updatedAt: now });
  });
}
function securityLimitDocId(scope, id) {
  return crypto.createHash("sha256").update(`2fa:${scope}:${id}`).digest("hex").slice(0, 32);
}
async function assert2faNotLocked(uid, ip) {
  const db = getAdminDb();
  const now = Date.now();
  const [acctSnap, ipSnap] = await Promise.all([
    db.collection("securityLimits").doc(securityLimitDocId("acct", uid)).get(),
    db.collection("securityLimits").doc(securityLimitDocId("ip", ip)).get()
  ]);
  const acctLock = acctSnap.exists ? Number(acctSnap.data()?.lockedUntil ?? 0) : 0;
  const ipLock = ipSnap.exists ? Number(ipSnap.data()?.lockedUntil ?? 0) : 0;
  const lockedUntil = Math.max(acctLock, ipLock);
  if (lockedUntil > now) {
    const waitSec = Math.max(1, Math.ceil((lockedUntil - now) / 1e3));
    throw new ApiError(
      429,
      "TWO_FA_LOCKED",
      `Too many verification attempts. Wait ${waitSec}s, use a saved backup code, or contact your superadmin for assistance.`,
      { retryAfterSec: waitSec }
    );
  }
}
async function record2faFailure(uid, ip) {
  const db = getAdminDb();
  const now = Date.now();
  const refs = [
    db.collection("securityLimits").doc(securityLimitDocId("acct", uid)),
    db.collection("securityLimits").doc(securityLimitDocId("ip", ip))
  ];
  await Promise.all(
    refs.map(
      (docRef, idx) => db.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        const threshold = idx === 0 ? 5 : 10;
        const prevFails = snap.exists && Number(snap.data()?.windowResetAt ?? 0) > now ? Number(snap.data()?.failures ?? 0) : 0;
        const failures = prevFails + 1;
        let lockDurationMs = 0;
        if (failures >= threshold) {
          const step = Math.min(4, failures - threshold);
          lockDurationMs = 6e4 * Math.pow(3, step);
        }
        tx.set(docRef, {
          failures,
          windowResetAt: now + 30 * 6e4,
          lockedUntil: lockDurationMs > 0 ? now + lockDurationMs : 0,
          updatedAt: now
        });
      })
    )
  );
}
async function clear2faFailures(uid, ip) {
  const db = getAdminDb();
  await Promise.all([
    db.collection("securityLimits").doc(securityLimitDocId("acct", uid)).delete().catch(() => {
    }),
    db.collection("securityLimits").doc(securityLimitDocId("ip", ip)).delete().catch(() => {
    })
  ]);
}
export {
  assert2faNotLocked,
  clear2faFailures,
  clearMemoryRateLimits,
  enforceDistributedRateLimit,
  enforceRateLimit,
  record2faFailure
};
