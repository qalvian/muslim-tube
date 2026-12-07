// api/share.ts
import crypto from "node:crypto";

// packages/shared/src/schemas.ts
import { z } from "zod";

// packages/shared/src/richText.ts
function extractPlainText(paragraphs) {
  return paragraphs.map((p) => p.runs.map((r) => r.text).join("")).join("\n").replace(/\u00a0/g, " ").trim();
}
function resolveParagraphDir(text, fallback = "auto") {
  if (fallback === "ltr" || fallback === "rtl") return fallback;
  const trimmed = text.trim();
  if (!trimmed) return "auto";
  const hasArabicUrdu = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(trimmed);
  const firstStrong = trimmed.match(/[\p{L}]/u)?.[0] ?? "";
  if (firstStrong && /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(firstStrong)) {
    return "rtl";
  }
  if (firstStrong) return "ltr";
  return hasArabicUrdu ? "rtl" : "auto";
}

// packages/shared/src/utils.ts
function formatRelativeTime(timestampMs, nowMs = Date.now()) {
  const diffMs = Math.max(0, nowMs - timestampMs);
  const diffMin = Math.floor(diffMs / 6e4);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 7) return `${diffDays} d ago`;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: new Date(timestampMs).getFullYear() !== new Date(nowMs).getFullYear() ? "numeric" : void 0
  }).format(new Date(timestampMs));
}
function sanitizeUntrustedText(raw) {
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, "");
}
function isSafeHttpUrl(raw) {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
function sanitizeCloudinaryPublicId(publicId) {
  const clean = publicId.trim().replace(/^\/+/, "");
  if (!clean || clean.includes("..") || !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(clean)) {
    throw new Error("Invalid Cloudinary public ID");
  }
  return clean.split("/").map((seg) => encodeURIComponent(seg)).join("/");
}
function buildShareOgImageUrl(cloudName, publicId) {
  const cleanCloud = encodeURIComponent(cloudName.trim());
  const safePublicId = sanitizeCloudinaryPublicId(publicId);
  return `https://res.cloudinary.com/${cleanCloud}/image/upload/c_fill,w_1200,h_630,g_auto,f_jpg,q_auto/${safePublicId}`;
}

// packages/shared/src/schemas.ts
var MAX_ORIGINAL_BYTES = 10 * 1024 * 1024;
var MAX_CAPTION_LENGTH = 120;
var MAX_TEXT_POST_LENGTH = 1e4;
var MAX_COMMENT_LENGTH = 1e3;
var ROLLING_WINDOW_MS = 24 * 60 * 60 * 1e3;
var RECENT_AUTH_WINDOW_SEC = 30 * 60;
function hasHashtag(text) {
  return text.includes("#") || text.includes("\uFF03");
}
var captionSchema = z.string().transform((val) => sanitizeUntrustedText(val).trim()).refine((val) => val.length <= MAX_CAPTION_LENGTH, {
  message: `Caption must be ${MAX_CAPTION_LENGTH} characters or less.`
}).refine((val) => !hasHashtag(val), {
  message: "Hashtags (#) are not allowed in captions."
});
var finalizePostSchema = z.object({
  publicId: z.string().trim().min(5).max(200).regex(/^muslimtube\/posts\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/, "Invalid asset public ID"),
  caption: captionSchema
}).strict();
var moderatePostSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().transform((v) => sanitizeUntrustedText(v).trim()).pipe(z.string().max(120)).optional()
}).strict();
var checkReelsSchema = z.object({
  youtubeIds: z.array(z.string().trim().regex(/^[A-Za-z0-9_-]{11}$/)).min(1).max(50)
}).strict();
var createReelsSchema = z.object({
  youtubeIds: z.array(z.string().trim().regex(/^[A-Za-z0-9_-]{11}$/)).min(1).max(50)
}).strict();
var submitUserReelsSchema = z.object({
  items: z.array(
    z.object({
      youtubeId: z.string().trim().regex(/^[A-Za-z0-9_-]{11}$/),
      caption: captionSchema.optional().default("")
    }).strict()
  ).min(1).max(25)
}).strict();
var moderateReelSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().transform((v) => sanitizeUntrustedText(v).trim()).pipe(z.string().max(120)).optional()
}).strict();
var updateReelSchema = z.object({
  active: z.boolean()
}).strict();
var resolveReportSchema = z.object({
  action: z.enum(["dismiss", "remove_content"])
}).strict();
function normalizeIndianPhone(raw) {
  const digits = raw.replace(/[\s()-]/g, "").replace(/^\+/, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits;
}
function getIndianPhoneError(raw) {
  const digits = normalizeIndianPhone(raw);
  if (!/^\d{10}$/.test(digits)) {
    return "Enter a valid 10-digit Indian mobile number.";
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return "Indian mobile numbers must start with 6, 7, 8, or 9.";
  }
  if (/^(\d)\1{9}$/.test(digits)) {
    return "Please enter a real mobile number (repeated digits are not allowed).";
  }
  if (new Set(digits).size <= 2) {
    return "Please enter a valid personal mobile number, not a placeholder pattern.";
  }
  if (/(\d)\1{4,}/.test(digits)) {
    return "Please enter a valid mobile number (too many repeated consecutive digits).";
  }
  if (/^(\d{5})\1$/.test(digits)) {
    return "Please enter a valid mobile number (repeating digit blocks are not allowed).";
  }
  let ascRun = 1;
  let descRun = 1;
  for (let i = 1; i < digits.length; i++) {
    const prev = Number(digits[i - 1]);
    const curr = Number(digits[i]);
    if (curr === (prev + 1) % 10) {
      ascRun += 1;
    } else {
      ascRun = 1;
    }
    if (curr === (prev + 9) % 10) {
      descRun += 1;
    } else {
      descRun = 1;
    }
    if (ascRun >= 6 || descRun >= 6) {
      return "Sequential numbers (like 9876543210 or 6789012345) are not accepted.";
    }
  }
  return null;
}
var userAdminRequestSchema = z.object({
  phone: z.string().transform((val) => normalizeIndianPhone(val)).superRefine((val, ctx) => {
    const err = getIndianPhoneError(val);
    if (err) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }
  }),
  note: z.string().transform((v) => sanitizeUntrustedText(v).trim()).pipe(z.string().max(240)).optional().default("")
}).strict();
var contactMessageSchema = z.object({
  legalName: z.string().transform((val) => sanitizeUntrustedText(val).trim()).refine((val) => val.length >= 2 && val.length <= 100, {
    message: "Please enter your full legal name (2 to 100 characters)."
  }),
  phone: z.string().transform((val) => normalizeIndianPhone(val)).superRefine((val, ctx) => {
    const err = getIndianPhoneError(val);
    if (err) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }
  }),
  email: z.string().trim().toLowerCase().email("Please enter a valid email address.").max(254),
  message: z.string().transform((val) => sanitizeUntrustedText(val).trim()).refine((val) => val.length >= 10, {
    message: "Please write at least 10 characters describing your urgent inquiry."
  }).refine((val) => val.length <= 2e3, {
    message: "Message must be 2,000 characters or fewer."
  })
}).strict();
var totpCodeSchema = z.object({
  code: z.string().transform((v) => v.replace(/\s+/g, "")).refine((v) => /^\d{6}$/.test(v), {
    message: "Enter a valid 6-digit authenticator code."
  })
}).strict();
var totpVerifySchema = z.object({
  code: z.string().transform((v) => v.replace(/\s+/g, "")).refine((v) => /^\d{6}$/.test(v)).optional(),
  recoveryCode: z.string().transform((v) => v.trim().toUpperCase().replace(/[^A-Z0-9]/g, "")).refine((v) => /^[A-Z0-9]{8,12}$/.test(v)).optional()
}).strict().refine((v) => Boolean(v.code) || Boolean(v.recoveryCode), {
  message: "Enter a 6-digit authenticator code or backup recovery code."
});
var admin2faResetSchema = z.object({
  uid: z.string().trim().min(1).max(128)
}).strict();
var createReportSchema = z.object({
  targetType: z.enum(["post", "reel"]),
  targetId: z.string().trim().min(1).max(128),
  reason: z.string().transform((v) => sanitizeUntrustedText(v).trim()).pipe(z.string().min(2).max(120))
}).strict();
var createReelErrorSchema = z.object({
  reelId: z.string().trim().min(1).max(128)
}).strict();
var adminRequestSchema = z.object({
  targetEmail: z.string().trim().toLowerCase().email().max(254),
  note: z.string().transform((v) => sanitizeUntrustedText(v).trim()).pipe(z.string().min(3).max(240))
}).strict();
var adminRequestDecisionSchema = z.object({
  decision: z.enum(["approved", "rejected"])
}).strict();
var appointAdminSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254)
}).strict();
var revokeAdminSchema = z.object({
  uid: z.string().trim().min(1).max(128)
}).strict();
var suspendUserSchema = z.object({
  suspended: z.boolean()
}).strict();
var adminPermissionsSchema = z.object({
  canModeratePosts: z.boolean(),
  canModerateReels: z.boolean(),
  canUploadReels: z.boolean(),
  canCreatePosts: z.boolean(),
  canDeletePosts: z.boolean(),
  canDeleteReels: z.boolean(),
  canResolveReports: z.boolean(),
  canRequestAdmins: z.boolean(),
  canViewUsers: z.boolean(),
  canManagePopups: z.boolean()
}).strict();
var updateAdminPermissionsSchema = z.object({
  uid: z.string().trim().min(1).max(128),
  permissions: adminPermissionsSchema
}).strict();
var safeOptionalUrl = z.string().trim().max(500).refine((val) => !val || /^https?:\/\//i.test(val), {
  message: "Links must begin with https:// or http://"
}).optional().default("");
var broadcastFontSchema = z.enum(["modern", "rounded", "geometric", "classic", "editorial", "serif", "arabic_inspired", "mono"]).optional().default("modern");
var maintenanceConfigSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(["card", "strict_blank", "dark_notice"]).optional().default("card"),
  design: z.enum(["emerald_calm", "midnight_stars", "royal_gold", "clean_minimal", "amber_alert", "strict_blank"]).optional().default("emerald_calm"),
  font: broadcastFontSchema,
  icon: z.enum(["wrench", "sparkles", "crescent", "shield", "clock"]).optional().default("wrench"),
  showButton: z.boolean().optional().default(true),
  buttonLabel: z.string().trim().max(40).optional().default("Check again"),
  sparkle: z.boolean().optional().default(false),
  title: z.string().trim().max(120),
  message: z.string().trim().max(500),
  etaText: z.string().trim().max(80).optional().default("")
});
var topBannerConfigSchema = z.object({
  enabled: z.boolean(),
  text: z.string().trim().max(220),
  tone: z.enum(["info", "warning", "update", "success"]),
  design: z.enum(["navy", "emerald", "gold", "midnight", "sunset", "rose", "ocean", "pearl", "aurora", "festive"]).optional().default("navy"),
  font: broadcastFontSchema,
  sparkle: z.boolean().optional().default(false),
  badgeLabel: z.string().trim().max(24).optional().default(""),
  actionLabel: z.string().trim().max(40).optional().default(""),
  actionUrl: safeOptionalUrl
});
var popupModalConfigSchema = z.object({
  enabled: z.boolean(),
  id: z.string().trim().min(1).max(80),
  kind: z.enum(["announcement", "maintenance_warning", "update", "welcome"]),
  design: z.enum([
    "clean",
    "emerald_header",
    "royal_gold",
    "midnight",
    "warm_cream",
    "sky_update",
    "festive_sparkle",
    "amber_alert"
  ]).optional().default("clean"),
  font: broadcastFontSchema,
  badgeLabel: z.string().trim().max(32).optional().default(""),
  sparkle: z.boolean().optional().default(false),
  title: z.string().trim().max(120),
  message: z.string().trim().max(800),
  ctaLabel: z.string().trim().max(40).optional().default(""),
  ctaUrl: safeOptionalUrl,
  dismissLabel: z.string().trim().max(30).optional().default("Got it"),
  dismissible: z.boolean()
});
var promoSlideItemSchema = z.object({
  id: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(100),
  subtitle: z.string().trim().min(1).max(280),
  badge: z.string().trim().max(30).optional().default(""),
  theme: z.enum([
    "emerald",
    "navy",
    "gold",
    "slate",
    "aurora",
    "sunset",
    "ruby",
    "pearl",
    "royal_plum",
    "festive_sparkle"
  ]),
  font: broadcastFontSchema,
  sparkle: z.boolean().optional().default(false),
  actionLabel: z.string().trim().max(40).optional().default(""),
  actionUrl: safeOptionalUrl
});
var fullScreenShowcaseSchema = z.object({
  enabled: z.boolean(),
  campaignId: z.string().trim().min(1).max(80),
  showEveryOpen: z.boolean().optional().default(false),
  allowSkip: z.boolean().optional().default(true),
  finishLabel: z.string().trim().max(40).optional().default("Enter MuslimTube"),
  slides: z.array(promoSlideItemSchema).max(6)
});
var pinnedIdsListSchema = z.array(z.string().trim().min(1).max(128)).max(15).optional();
var appConfigUpdateSchema = z.object({
  maintenance: maintenanceConfigSchema,
  topBanner: topBannerConfigSchema,
  popupModal: popupModalConfigSchema,
  promoSlidesEnabled: z.boolean(),
  promoSlides: z.array(promoSlideItemSchema).max(10),
  fullScreenShowcase: fullScreenShowcaseSchema.optional(),
  pinnedPostId: z.string().trim().max(128).nullable(),
  pinnedReelId: z.string().trim().max(128).nullable(),
  pinnedPostIds: pinnedIdsListSchema,
  pinnedReelIds: pinnedIdsListSchema,
  latestVersion: z.string().trim().min(1).max(32),
  forceUpdate: z.boolean(),
  updateUrl: safeOptionalUrl,
  releaseNotes: z.string().trim().max(500).optional().default("")
});
var appConfigPatchSchema = z.discriminatedUnion("section", [
  z.object({ section: z.literal("maintenance"), maintenance: maintenanceConfigSchema }),
  z.object({ section: z.literal("topBanner"), topBanner: topBannerConfigSchema }),
  z.object({ section: z.literal("popupModal"), popupModal: popupModalConfigSchema }),
  z.object({
    section: z.literal("promoSlides"),
    promoSlidesEnabled: z.boolean(),
    promoSlides: z.array(promoSlideItemSchema).max(10)
  }),
  z.object({
    section: z.literal("fullScreenShowcase"),
    fullScreenShowcase: fullScreenShowcaseSchema
  }),
  z.object({
    section: z.literal("pins"),
    pinnedPostId: z.string().trim().max(128).nullable().optional().default(null),
    pinnedReelId: z.string().trim().max(128).nullable().optional().default(null),
    pinnedPostIds: pinnedIdsListSchema,
    pinnedReelIds: pinnedIdsListSchema
  }),
  z.object({
    section: z.literal("version"),
    latestVersion: z.string().trim().min(1).max(32),
    forceUpdate: z.boolean(),
    updateUrl: safeOptionalUrl,
    releaseNotes: z.string().trim().max(500).optional().default("")
  })
]);
var pinContentSchema = z.object({
  targetType: z.enum(["post", "reel"]),
  targetId: z.string().trim().min(1).max(128).nullable(),
  action: z.enum(["toggle", "pin", "unpin", "move_up", "move_down"]).optional().default("toggle")
}).strict();
var bulkPostsActionSchema = z.object({
  action: z.enum(["approved", "rejected", "delete"]),
  ids: z.array(z.string().trim().min(1).max(128)).min(1).max(50),
  reason: z.string().transform((v) => sanitizeUntrustedText(v).trim()).pipe(z.string().max(120)).optional()
}).strict();
var bulkReelsActionSchema = z.object({
  action: z.enum(["approved", "rejected", "delete", "activate", "deactivate"]),
  ids: z.array(z.string().trim().min(1).max(128)).min(1).max(50),
  reason: z.string().transform((v) => sanitizeUntrustedText(v).trim()).pipe(z.string().max(120)).optional()
}).strict();
var bulkReportsActionSchema = z.object({
  action: z.enum(["dismiss", "remove_content"]),
  ids: z.array(z.string().trim().min(1).max(128)).min(1).max(50)
}).strict();
var likeToggleSchema = z.object({
  postId: z.string().trim().min(1).max(128)
}).strict();
var createCommentSchema = z.object({
  text: z.string().transform((val) => sanitizeUntrustedText(val).trim()).refine((val) => val.length >= 1, {
    message: "Comment cannot be empty."
  }).refine((val) => val.length <= MAX_COMMENT_LENGTH, {
    message: `Comment must be ${MAX_COMMENT_LENGTH} characters or less.`
  }),
  parentId: z.string().trim().min(1).max(128).nullable().optional()
}).strict();
var richTextRunSchema = z.object({
  text: z.string().transform((v) => sanitizeUntrustedText(v)).pipe(z.string().max(MAX_TEXT_POST_LENGTH)),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  highlight: z.boolean().optional()
}).strict();
var richParagraphSchema = z.object({
  dir: z.enum(["auto", "ltr", "rtl"]).optional(),
  runs: z.array(richTextRunSchema).min(1).max(200)
}).strict();
var createTextPostSchema = z.object({
  textBlocks: z.array(richParagraphSchema).min(1).max(400),
  textDirection: z.enum(["auto", "ltr", "rtl"]).default("auto")
}).strict().refine((val) => extractPlainText(val.textBlocks).length >= 1, {
  message: "Please write some text before posting."
}).refine((val) => extractPlainText(val.textBlocks).length <= MAX_TEXT_POST_LENGTH, {
  message: `Text posts must be ${MAX_TEXT_POST_LENGTH.toLocaleString()} characters or fewer.`
});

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

// api/share.ts
var OPEN_APP_SCRIPT = "document.getElementById('openAppBtn')?.addEventListener('click',function(e){var f=e.currentTarget.getAttribute('data-fallback');if(f&&f.indexOf('muslimtube://')===0){setTimeout(function(){window.location.href=f;},250);}});";
var OPEN_APP_SCRIPT_HASH = crypto.createHash("sha256").update(OPEN_APP_SCRIPT, "utf8").digest("base64");
function applyShareSecurityHeaders(res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'none'; img-src https://res.cloudinary.com data:; style-src 'unsafe-inline'; script-src 'sha256-${OPEN_APP_SCRIPT_HASH}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
  );
}
function isAllowedImageUrl(url) {
  if (!isSafeHttpUrl(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}
function escapeHtml(raw) {
  return raw.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function renderNotFoundHtml(publicBaseUrl, appDownloadUrl) {
  const safeHome = escapeHtml(publicBaseUrl);
  const safeDownload = escapeHtml(appDownloadUrl);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex" />
  <title>Post unavailable \xB7 MuslimTube</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F5F9F6;color:#0B1410;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:24px;}
    .card{max-width:400px;width:100%;background:#fff;border:1px solid rgba(11,20,16,.08);border-radius:28px;padding:28px;text-align:center;box-shadow:0 8px 24px rgba(15,60,40,.08);}
    h1{margin:0 0 8px;font-size:20px;letter-spacing:-.02em;}
    p{margin:0 0 20px;font-size:14px;color:#5D6C64;line-height:1.5;}
    .btn{display:inline-block;padding:12px 22px;border-radius:999px;background:#0B1410;color:#fff;text-decoration:none;font-weight:600;font-size:14px;}
    .sub{display:inline-block;margin-top:12px;color:#0A7655;font-size:13px;font-weight:600;text-decoration:none;}
  </style>
</head>
<body>
  <main class="card">
    <h1>Post unavailable</h1>
    <p>This shared post may have been removed or is not publicly available.</p>
    <a class="btn" href="${safeDownload}">Get MuslimTube</a><br />
    <a class="sub" href="${safeHome}">Back to MuslimTube</a>
  </main>
</body>
</html>`;
}
function renderRichBlocksHtml(blocks, fallbackText, textDirection = "auto") {
  if (!blocks || blocks.length === 0) {
    return `<p dir="auto" style="margin:0 0 10px;line-height:1.8;">${escapeHtml(sanitizeUntrustedText(fallbackText || ""))}</p>`;
  }
  return blocks.map((b) => {
    const pText = b.runs.map((r) => sanitizeUntrustedText(r.text)).join("");
    const dir = resolveParagraphDir(pText, b.dir ?? textDirection);
    const inner = b.runs.map((r) => {
      let chunk = escapeHtml(sanitizeUntrustedText(r.text));
      if (r.bold) chunk = `<strong>${chunk}</strong>`;
      if (r.italic) chunk = `<em>${chunk}</em>`;
      if (r.underline) chunk = `<u>${chunk}</u>`;
      if (r.highlight) chunk = `<mark style="background:#fef08a;padding:1px 4px;border-radius:4px;">${chunk}</mark>`;
      return chunk;
    }).join("");
    return `<p dir="${escapeHtml(dir)}" style="margin:0 0 10px;line-height:1.85;text-align:start;">${inner}</p>`;
  }).join("");
}
async function handler(req, res) {
  const env = getServerEnv();
  const postId = typeof req.query.id === "string" ? req.query.id.trim() : "";
  applyShareSecurityHeaders(res);
  if (!postId || !/^[A-Za-z0-9_-]{4,128}$/.test(postId)) {
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    res.status(404).send(renderNotFoundHtml(env.publicBaseUrl, env.appDownloadUrl));
    return;
  }
  try {
    const snap = await getAdminDb().collection("posts").doc(postId).get();
    if (!snap.exists || snap.data()?.status !== "approved") {
      res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
      res.status(404).send(renderNotFoundHtml(env.publicBaseUrl, env.appDownloadUrl));
      return;
    }
    const post = snap.data();
    const isTextPost = post.postType === "text";
    const isStaffAuthor = post.authorRole === "admin" || post.authorRole === "superadmin";
    const verifiedTickSvg = isStaffAuthor ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;margin-inline-start:5px;"><path d="M12 1.75 14.55 3.3 17.5 3.05 18.65 5.8 21.3 7.15 20.85 10.1 22.4 12.6 20.5 14.95 20.65 17.95 17.85 18.95 16.45 21.55 13.5 21.05 11.05 22.6 8.65 20.9 5.7 21.25 4.45 18.55 1.75 17.25 2.15 14.3 0.65 11.8 2.5 9.45 2.3 6.45 5.1 5.4 6.45 2.8 9.4 3.25 12 1.75Z" fill="#1d9bf0"/><path d="M8.6 12.35 10.95 14.7 15.65 9.65" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>` : "";
    const authorName = sanitizeUntrustedText(post.authorName || "MuslimTube Member") || "MuslimTube Member";
    const title = `${authorName} on MuslimTube`;
    const caption = sanitizeUntrustedText(post.caption || "Shared on MuslimTube") || "Shared on MuslimTube";
    const candidateOgImage = !isTextPost ? post.publicId ? buildShareOgImageUrl(env.cloudinaryCloudName, post.publicId) : post.imageUrl || "" : "";
    const ogImage = candidateOgImage && isAllowedImageUrl(candidateOgImage) ? candidateOgImage : "";
    const safeAppDownloadUrl = isSafeHttpUrl(env.appDownloadUrl) ? env.appDownloadUrl : env.publicBaseUrl;
    const richBodyHtml = isTextPost ? `<div style="margin:0 0 18px;padding:14px 16px;border-radius:12px;background:#fafbfa;border:1px solid rgba(11,20,16,.08);font-size:15px;">${renderRichBlocksHtml(post.textBlocks, post.textContent ?? caption, post.textDirection)}</div>` : caption ? `<p class="caption">${escapeHtml(caption)}</p>` : "";
    const pageUrl = `${env.publicBaseUrl}/p/${encodeURIComponent(postId)}`;
    const relativeTime = post.createdAt ? formatRelativeTime(post.createdAt) : "";
    const fallbackScheme = `muslimtube://p/${encodeURIComponent(postId)}`;
    const hostWithoutProto = env.publicBaseUrl.replace(/^https?:\/\//i, "");
    const androidIntentUrl = `intent://${hostWithoutProto}/p/${encodeURIComponent(postId)}#Intent;scheme=https;package=com.muslimtube.app;S.browser_fallback_url=${encodeURIComponent(env.appDownloadUrl)};end`;
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");
    res.status(200).send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(caption)}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="MuslimTube" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(caption)}" />
  <meta property="og:url" content="${escapeHtml(pageUrl)}" />
  ${ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />` : `<meta name="twitter:card" content="summary" />`}
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(caption)}" />
  ${ogImage ? `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />` : ""}
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F5F9F6;color:#0B1410;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:20px;}
    .card{max-width:440px;width:100%;background:#fff;border:1px solid rgba(11,20,16,.08);border-radius:28px;overflow:hidden;box-shadow:0 20px 48px rgba(15,60,40,.14);}
    .head{display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid rgba(11,20,16,.06);}
    .author{font-weight:700;font-size:15px;}
    .time{font-size:12px;color:#5D6C64;}
    .brand{font-size:12px;font-weight:700;color:#0A7655;background:#DDF1E6;padding:4px 10px;border-radius:999px;}
    .media{display:block;width:100%;max-height:520px;object-fit:cover;background:#EEF6F1;}
    .body{padding:18px 20px 22px;}
    .caption{margin:0 0 18px;font-size:15px;line-height:1.45;color:#0B1410;}
    .actions{display:flex;flex-direction:column;gap:10px;}
    .btn-primary{display:flex;align-items:center;justify-content:center;height:48px;border-radius:999px;background:#0B1410;color:#fff;font-weight:700;font-size:15px;text-decoration:none;}
    .btn-secondary{display:flex;align-items:center;justify-content:center;height:44px;border-radius:999px;background:#E3F5EC;color:#0A7655;font-weight:600;font-size:14px;text-decoration:none;}
  </style>
</head>
<body>
  <article class="card">
    <header class="head">
      <div>
        <div class="author">${escapeHtml(authorName)}${verifiedTickSvg}</div>
        ${relativeTime ? `<div class="time">${escapeHtml(relativeTime)}</div>` : ""}
      </div>
      <span class="brand">MuslimTube</span>
    </header>
    ${ogImage ? `<img class="media" src="${escapeHtml(ogImage)}" alt="${escapeHtml(caption)}" />` : ""}
    <div class="body">
      ${richBodyHtml}
      <div class="actions">
        <a class="btn-primary" id="openAppBtn" href="${escapeHtml(androidIntentUrl)}" data-fallback="${escapeHtml(fallbackScheme)}">Open in MuslimTube</a>
        <a class="btn-secondary" href="${escapeHtml(safeAppDownloadUrl)}">Get the app</a>
      </div>
    </div>
  </article>
  <script>${OPEN_APP_SCRIPT}</script>
</body>
</html>`);
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.status(500).send(renderNotFoundHtml(env.publicBaseUrl, env.appDownloadUrl));
  }
}
export {
  handler as default
};
