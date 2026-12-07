// api/lib/totp.ts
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

// api/lib/totp.ts
var BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
var BACKUP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var TOTP_STEP_SEC = 30;
var TOTP_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1e3;
var TOTP_RENEW_AFTER_MS = 24 * 60 * 60 * 1e3;
function deriveKeyFromRaw(rawKey, versionTag) {
  if (versionTag === "legacy") {
    return crypto.createHash("sha256").update(`muslimtube:totp-enc:${rawKey}`).digest();
  }
  return crypto.createHash("sha256").update(`muslimtube:totp-enc:${versionTag}:${rawKey}`).digest();
}
function deriveEncryptionKey() {
  const { totpEncryptionKey } = getServerEnv();
  return deriveKeyFromRaw(totpEncryptionKey, "v2");
}
function listDecryptionKeys() {
  const { totpEncryptionKey, totpEncryptionKeyPrevious } = getServerEnv();
  const candidates = [totpEncryptionKey];
  if (totpEncryptionKeyPrevious && totpEncryptionKeyPrevious !== totpEncryptionKey) {
    candidates.push(totpEncryptionKeyPrevious);
  }
  if (process.env.NODE_ENV !== "production" && !candidates.includes(LOCAL_DEV_TOTP_ENC_KEY)) {
    candidates.push(LOCAL_DEV_TOTP_ENC_KEY);
  }
  const keys = [];
  for (const raw of candidates) {
    keys.push(deriveKeyFromRaw(raw, "v2"));
    keys.push(deriveKeyFromRaw(raw, "v1"));
    keys.push(deriveKeyFromRaw(raw, "legacy"));
  }
  return keys;
}
function deriveSessionHmacKey() {
  const { totpSessionSecret } = getServerEnv();
  return crypto.createHash("sha256").update(`muslimtube:totp-sess:v2:${totpSessionSecret}`).digest();
}
function encodeBase32(buf) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = value << 8 | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[value >>> bits - 5 & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[value << 5 - bits & 31];
  }
  return output;
}
function decodeBase32(input) {
  const clean = input.toUpperCase().replace(/[\s=]/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error("Invalid Base32 TOTP secret");
    value = value << 5 | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push(value >>> bits - 8 & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}
function generateTotpSecret() {
  const raw = crypto.randomBytes(20);
  return { raw, base32: encodeBase32(raw) };
}
function encryptTotpSecret(rawSecret, aadUid) {
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  if (aadUid) {
    cipher.setAAD(Buffer.from(`uid:${aadUid}`, "utf8"));
  }
  const encrypted = Buffer.concat([cipher.update(rawSecret), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `k2:${Buffer.concat([iv, tag, encrypted]).toString("base64")}`;
}
function decryptTotpSecret(encoded, aadUid) {
  const rawEncoded = encoded.startsWith("k2:") ? encoded.slice(3) : encoded;
  const buf = Buffer.from(rawEncoded, "base64");
  if (buf.length < 29) throw new Error("Corrupted encrypted secret");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ciphertext = buf.subarray(28);
  const tryDecryptWith = (key, withAad) => {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    if (withAad && aadUid) {
      decipher.setAAD(Buffer.from(`uid:${aadUid}`, "utf8"));
    }
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  };
  for (const key of listDecryptionKeys()) {
    if (aadUid) {
      try {
        return tryDecryptWith(key, true);
      } catch {
      }
    }
    try {
      return tryDecryptWith(key, false);
    } catch {
    }
  }
  throw new Error("Unable to decrypt 2FA secret with active or previous encryption keys");
}
function generateHotp(secret, counter) {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac("sha1", secret).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const binCode = (hmac[offset] & 127) << 24 | (hmac[offset + 1] & 255) << 16 | (hmac[offset + 2] & 255) << 8 | hmac[offset + 3] & 255;
  return String(binCode % 1e6).padStart(6, "0");
}
function verifyTotpCode(secret, code, nowMs = Date.now(), lastUsedStep) {
  const clean = code.trim();
  if (!/^\d{6}$/.test(clean)) return { ok: false };
  const currentStep = Math.floor(nowMs / 1e3 / TOTP_STEP_SEC);
  const cleanBuf = Buffer.from(clean, "utf8");
  for (const offset of [0, -1, 1]) {
    const candidateStep = currentStep + offset;
    if (typeof lastUsedStep === "number" && candidateStep <= lastUsedStep) {
      continue;
    }
    const expected = Buffer.from(generateHotp(secret, candidateStep), "utf8");
    if (expected.length === cleanBuf.length && crypto.timingSafeEqual(expected, cleanBuf)) {
      return { ok: true, step: candidateStep };
    }
  }
  return { ok: false };
}
function generateBackupCodes(count = 8) {
  const plaintextCodes = [];
  const hashedEntries = [];
  for (let i = 0; i < count; i++) {
    const rnd = crypto.randomBytes(8);
    let raw = "";
    for (let j = 0; j < 8; j++) {
      raw += BACKUP_ALPHABET[rnd[j] % BACKUP_ALPHABET.length];
    }
    const display = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(raw, salt, 32).toString("hex");
    plaintextCodes.push(display);
    hashedEntries.push({ salt, hash, used: false });
  }
  return { plaintextCodes, hashedEntries };
}
function verifyBackupCode(input, entries) {
  const normalized = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z0-9]{8,12}$/.test(normalized)) return { ok: false };
  let matchedIndex = -1;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || entry.used || !entry.salt || !entry.hash) continue;
    const candidateHash = crypto.scryptSync(normalized, entry.salt, 32);
    const expectedHash = Buffer.from(entry.hash, "hex");
    if (candidateHash.length === expectedHash.length && crypto.timingSafeEqual(candidateHash, expectedHash) && matchedIndex === -1) {
      matchedIndex = i;
    }
  }
  return matchedIndex >= 0 ? { ok: true, index: matchedIndex } : { ok: false };
}
function buildTotpUri(email, base32Secret) {
  const issuer = "MuslimTube Admin";
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${base32Secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
function computeClientFingerprint(userAgent, clientHeader) {
  const raw = `${(userAgent ?? "").trim().slice(0, 240)}|${(clientHeader ?? "").trim().slice(0, 80)}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 24);
}
function signAdmin2faToken(params, nowMs = Date.now()) {
  const payload = JSON.stringify({
    uid: params.uid,
    role: params.role,
    sv: params.sessionVersion,
    ch: params.clientHash,
    iat: nowMs,
    exp: nowMs + TOTP_TOKEN_TTL_MS
  });
  const encodedPayload = Buffer.from(payload, "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", deriveSessionHmacKey()).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${sig}`;
}
function verifyAdmin2faTokenWithInfo(token, expected, nowMs = Date.now()) {
  if (!token) return { ok: false, shouldRenew: false };
  const parts = token.trim().split(".");
  if (parts.length !== 2) return { ok: false, shouldRenew: false };
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return { ok: false, shouldRenew: false };
  const expectedSig = crypto.createHmac("sha256", deriveSessionHmacKey()).update(encodedPayload).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, shouldRenew: false };
  }
  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    const valid = parsed.uid === expected.uid && parsed.role === expected.role && parsed.sv === expected.sessionVersion && parsed.ch === expected.clientHash && typeof parsed.exp === "number" && parsed.exp > nowMs;
    if (!valid) return { ok: false, shouldRenew: false };
    const shouldRenew = typeof parsed.iat === "number" && nowMs - parsed.iat > TOTP_RENEW_AFTER_MS;
    return { ok: true, shouldRenew };
  } catch {
    return { ok: false, shouldRenew: false };
  }
}
function verifyAdmin2faToken(token, expected, nowMs = Date.now()) {
  return verifyAdmin2faTokenWithInfo(token, expected, nowMs).ok;
}
export {
  buildTotpUri,
  computeClientFingerprint,
  decodeBase32,
  decryptTotpSecret,
  encodeBase32,
  encryptTotpSecret,
  generateBackupCodes,
  generateTotpSecret,
  signAdmin2faToken,
  verifyAdmin2faToken,
  verifyAdmin2faTokenWithInfo,
  verifyBackupCode,
  verifyTotpCode
};
