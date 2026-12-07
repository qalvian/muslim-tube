// packages/shared/src/schemas.ts
import { z } from "zod";

// packages/shared/src/richText.ts
function extractPlainText(paragraphs) {
  return paragraphs.map((p) => p.runs.map((r) => r.text).join("")).join("\n").replace(/\u00a0/g, " ").trim();
}
function countRichTextChars(paragraphs) {
  return extractPlainText(paragraphs).length;
}
function buildTextExcerpt(plainText, maxLen = 120) {
  const oneLine = plainText.replace(/\s+/g, " ").trim();
  if (oneLine.length <= maxLen) return oneLine;
  return `${oneLine.slice(0, Math.max(1, maxLen - 1)).trimEnd()}\u2026`;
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
function hasUrduSpecificChars(text) {
  return /[ٹڈڑئےںپچژگکھی]/.test(text);
}
function hasArabicScript(text) {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}
function hasDevanagariScript(text) {
  return /[\u0900-\u097F]/.test(text);
}

// packages/shared/src/utils.ts
var YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
function extractYouTubeId(input) {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (YT_ID_REGEX.test(trimmed)) return trimmed;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "youtu.be") {
      const seg = url.pathname.split("/").filter(Boolean)[0] ?? "";
      return YT_ID_REGEX.test(seg) ? seg : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const v = url.searchParams.get("v");
      if (v && YT_ID_REGEX.test(v)) return v;
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length >= 2 && (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live")) {
        return YT_ID_REGEX.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}
function splitYouTubeLinkTokens(raw) {
  const normalized = raw.replace(/(?!^)(https?:\/\/)/gi, " $1").replace(
    /(\/(?:shorts|embed|live)\/[A-Za-z0-9_-]{11}|youtu\.be\/[A-Za-z0-9_-]{11})(?=(?:www\.|m\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com))/gi,
    "$1 "
  );
  return normalized.split(/[\r\n,;\s|]+/).map((s) => s.trim().replace(/^[<("'`]+|[>)"'`,.;!?]+$/g, "")).filter(Boolean);
}
function extractUniqueYouTubeIds(multilineInput) {
  const lines = splitYouTubeLinkTokens(multilineInput);
  const seen = /* @__PURE__ */ new Set();
  const ids = [];
  const invalidLines = [];
  for (const line of lines) {
    const id = extractYouTubeId(line);
    if (!id) {
      invalidLines.push(line);
      continue;
    }
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return { ids, invalidLines };
}
function extractYouTubeShortsId(input) {
  const trimmed = input.trim();
  if (!trimmed) return { id: null, isNonShortsYouTubeUrl: false };
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "youtu.be") {
      const seg = url.pathname.split("/").filter(Boolean)[0] ?? "";
      return { id: null, isNonShortsYouTubeUrl: YT_ID_REGEX.test(seg) };
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length >= 2 && parts[0] === "shorts" && YT_ID_REGEX.test(parts[1])) {
        return { id: parts[1], isNonShortsYouTubeUrl: false };
      }
      const hasWatchId = YT_ID_REGEX.test(url.searchParams.get("v") ?? "");
      const hasOtherId = parts.length >= 2 && (parts[0] === "embed" || parts[0] === "live") && YT_ID_REGEX.test(parts[1]);
      return { id: null, isNonShortsYouTubeUrl: hasWatchId || hasOtherId };
    }
  } catch {
    return { id: null, isNonShortsYouTubeUrl: false };
  }
  return { id: null, isNonShortsYouTubeUrl: false };
}
function extractUniqueYouTubeShortsIds(multilineInput) {
  const lines = splitYouTubeLinkTokens(multilineInput);
  const seen = /* @__PURE__ */ new Set();
  const ids = [];
  const invalidLines = [];
  const nonShortsLines = [];
  for (const line of lines) {
    const res = extractYouTubeShortsId(line);
    if (res.isNonShortsYouTubeUrl) {
      nonShortsLines.push(line);
      continue;
    }
    if (!res.id) {
      invalidLines.push(line);
      continue;
    }
    if (!seen.has(res.id)) {
      seen.add(res.id);
      ids.push(res.id);
    }
  }
  return { ids, invalidLines, nonShortsLines };
}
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
function formatWaitDuration(nextAvailableAtMs, nowMs = Date.now()) {
  const remainingMs = Math.max(6e4, nextAvailableAtMs - nowMs);
  const totalMinutes = Math.ceil(remainingMs / 6e4);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours} h ${minutes} m`;
  if (hours > 0) return `${hours} h`;
  return `${minutes} m`;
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
function buildCloudinaryDeliveryUrl(cloudName, publicId, width = 800, blur = false) {
  const cleanCloud = encodeURIComponent(cloudName.trim());
  const safePublicId = sanitizeCloudinaryPublicId(publicId);
  if (blur) {
    return `https://res.cloudinary.com/${cleanCloud}/image/upload/w_24,e_blur:1000,q_auto,f_auto/${safePublicId}`;
  }
  const quality = width === 1440 ? "q_auto" : "q_auto:eco";
  return `https://res.cloudinary.com/${cleanCloud}/image/upload/f_auto,${quality},c_limit,w_${width},dpr_auto/${safePublicId}`;
}
function buildShareOgImageUrl(cloudName, publicId) {
  const cleanCloud = encodeURIComponent(cloudName.trim());
  const safePublicId = sanitizeCloudinaryPublicId(publicId);
  return `https://res.cloudinary.com/${cleanCloud}/image/upload/c_fill,w_1200,h_630,g_auto,f_jpg,q_auto/${safePublicId}`;
}
function parseIso8601Duration(iso) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return 0;
  const h = Number(match[1] ?? 0);
  const m = Number(match[2] ?? 0);
  const s = Number(match[3] ?? 0);
  return h * 3600 + m * 60 + s;
}
function compareSemver(a, b) {
  const pa = a.replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

// packages/shared/src/schemas.ts
var OFFICIAL_SUPERADMIN_NAME = "MuslimTube";
var DEFAULT_ADMIN_PERMISSIONS = {
  canModeratePosts: true,
  canModerateReels: true,
  canUploadReels: true,
  canCreatePosts: true,
  canDeletePosts: false,
  canDeleteReels: false,
  canResolveReports: true,
  canRequestAdmins: true,
  canViewUsers: false,
  canManagePopups: false
};
var SUPERADMIN_PERMISSIONS = {
  canModeratePosts: true,
  canModerateReels: true,
  canUploadReels: true,
  canCreatePosts: true,
  canDeletePosts: true,
  canDeleteReels: true,
  canResolveReports: true,
  canRequestAdmins: true,
  canViewUsers: true,
  canManagePopups: true
};
function resolveAdminPermissions(role, custom) {
  if (role === "superadmin") return { ...SUPERADMIN_PERMISSIONS };
  if (role !== "admin") {
    return {
      canModeratePosts: false,
      canModerateReels: false,
      canUploadReels: false,
      canCreatePosts: false,
      canDeletePosts: false,
      canDeleteReels: false,
      canResolveReports: false,
      canRequestAdmins: false,
      canViewUsers: false,
      canManagePopups: false
    };
  }
  return {
    canModeratePosts: custom?.canModeratePosts ?? DEFAULT_ADMIN_PERMISSIONS.canModeratePosts,
    canModerateReels: custom?.canModerateReels ?? DEFAULT_ADMIN_PERMISSIONS.canModerateReels,
    canUploadReels: custom?.canUploadReels ?? DEFAULT_ADMIN_PERMISSIONS.canUploadReels,
    canCreatePosts: custom?.canCreatePosts ?? DEFAULT_ADMIN_PERMISSIONS.canCreatePosts,
    canDeletePosts: custom?.canDeletePosts ?? DEFAULT_ADMIN_PERMISSIONS.canDeletePosts,
    canDeleteReels: custom?.canDeleteReels ?? DEFAULT_ADMIN_PERMISSIONS.canDeleteReels,
    canResolveReports: custom?.canResolveReports ?? DEFAULT_ADMIN_PERMISSIONS.canResolveReports,
    canRequestAdmins: custom?.canRequestAdmins ?? DEFAULT_ADMIN_PERMISSIONS.canRequestAdmins,
    canViewUsers: custom?.canViewUsers ?? DEFAULT_ADMIN_PERMISSIONS.canViewUsers,
    canManagePopups: custom?.canManagePopups ?? DEFAULT_ADMIN_PERMISSIONS.canManagePopups
  };
}
var DEFAULT_APP_PUBLIC_CONFIG = {
  maintenance: {
    enabled: false,
    mode: "card",
    design: "emerald_calm",
    font: "modern",
    icon: "wrench",
    showButton: true,
    buttonLabel: "Check again",
    sparkle: false,
    title: "Scheduled maintenance",
    message: "MuslimTube is briefly upgrading its servers. Please check back soon.",
    etaText: ""
  },
  topBanner: {
    enabled: false,
    text: "",
    tone: "info",
    design: "navy",
    font: "modern",
    sparkle: false,
    badgeLabel: "",
    actionLabel: "",
    actionUrl: ""
  },
  popupModal: {
    enabled: false,
    id: "popup-1",
    kind: "announcement",
    design: "clean",
    font: "modern",
    badgeLabel: "",
    sparkle: false,
    title: "",
    message: "",
    ctaLabel: "",
    ctaUrl: "",
    dismissLabel: "Got it",
    dismissible: true
  },
  promoSlides: [],
  promoSlidesEnabled: false,
  fullScreenShowcase: {
    enabled: false,
    campaignId: "launch-1",
    showEveryOpen: false,
    allowSkip: true,
    finishLabel: "Enter MuslimTube",
    slides: []
  },
  pinnedPostId: null,
  pinnedReelId: null,
  pinnedPostIds: [],
  pinnedReelIds: [],
  latestVersion: "1.0.0",
  forceUpdate: false,
  updateUrl: "",
  releaseNotes: "",
  updatedAt: 0
};
var MAX_IMAGE_BYTES = 204800;
var MAX_ORIGINAL_BYTES = 10 * 1024 * 1024;
var MAX_CAPTION_LENGTH = 120;
var MAX_TEXT_POST_LENGTH = 1e4;
var MAX_COMMENT_LENGTH = 1e3;
var SUPPORT_CONTACT_EMAIL = "qurevotechnologies@gmail.com";
var CURRENT_APP_VERSION = "1.0.0";
var USER_DAILY_POST_LIMIT = 2;
var USER_DAILY_TEXT_LIMIT = 5;
var USER_DAILY_REEL_LIMIT = 100;
var STAFF_DAILY_POST_LIMIT = 100;
var STAFF_DAILY_TEXT_LIMIT = 100;
var STAFF_DAILY_REEL_LIMIT = 100;
var MAX_SHORT_DURATION_SEC = 180;
var ROLLING_WINDOW_MS = 24 * 60 * 60 * 1e3;
var RECENT_AUTH_WINDOW_SEC = 30 * 60;
var ALLOWED_IMAGE_FORMATS = ["jpg", "jpeg", "png", "webp"];
var REJECT_REASONS = ["Inappropriate", "Spam", "Low quality", "Other"];
var REPORT_REASONS = [
  "Inappropriate content",
  "Spam or misleading",
  "Harassment or hate",
  "Broken or unplayable",
  "Other"
];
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

// packages/shared/src/broadcast.ts
var BROADCAST_FONT_OPTIONS = [
  {
    key: "modern",
    label: "Modern Clean",
    previewLabel: "Aa Clean & crisp",
    cssFamily: "'Manrope Variable', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
  },
  {
    key: "rounded",
    label: "Friendly Soft",
    previewLabel: "Aa Warm & rounded",
    cssFamily: "'Nunito', 'Manrope Variable', system-ui, sans-serif"
  },
  {
    key: "geometric",
    label: "Bold Geometric",
    previewLabel: "Aa Sharp headline",
    cssFamily: "'Outfit', 'Manrope Variable', system-ui, sans-serif"
  },
  {
    key: "classic",
    label: "Everyday Sans",
    previewLabel: "Aa Balanced sans",
    cssFamily: "'Plus Jakarta Sans', 'Manrope Variable', system-ui, sans-serif"
  },
  {
    key: "editorial",
    label: "Elegant Serif",
    previewLabel: "Aa Magazine style",
    cssFamily: "'Playfair Display', Georgia, serif"
  },
  {
    key: "serif",
    label: "Book Serif",
    previewLabel: "Aa Warm reading",
    cssFamily: "'Merriweather', Georgia, serif"
  },
  {
    key: "arabic_inspired",
    label: "Classic Traditional",
    previewLabel: "Aa Heritage serif",
    cssFamily: "'Amiri', Georgia, serif"
  },
  {
    key: "mono",
    label: "Digital Mono",
    previewLabel: "Aa Crisp fixed",
    cssFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
  }
];
function getBroadcastFontFamily(font) {
  const found = BROADCAST_FONT_OPTIONS.find((item) => item.key === font);
  return (found ?? BROADCAST_FONT_OPTIONS[0]).cssFamily;
}
var TOP_BANNER_DESIGNS = [
  {
    key: "navy",
    label: "Royal Navy Glass",
    background: "linear-gradient(135deg, rgba(10, 34, 72, 0.96) 0%, rgba(20, 62, 128, 0.96) 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(255,255,255,0.84)",
    border: "1px solid rgba(147, 197, 253, 0.32)",
    buttonBg: "#ffffff",
    buttonText: "#0a254d",
    badgeBg: "rgba(255,255,255,0.18)",
    badgeText: "#ffffff",
    swatch: "#0f336b"
  },
  {
    key: "emerald",
    label: "Emerald Breeze",
    background: "linear-gradient(135deg, rgba(6, 95, 70, 0.96) 0%, rgba(13, 148, 104, 0.96) 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(255,255,255,0.88)",
    border: "1px solid rgba(167, 243, 208, 0.35)",
    buttonBg: "#ffffff",
    buttonText: "#065f46",
    badgeBg: "rgba(255,255,255,0.2)",
    badgeText: "#ffffff",
    swatch: "#0d9468"
  },
  {
    key: "gold",
    label: "Warm Gold",
    background: "linear-gradient(135deg, #78350f 0%, #b45309 55%, #d97706 100%)",
    textColor: "#fffbeb",
    subTextColor: "rgba(255, 251, 235, 0.86)",
    border: "1px solid rgba(253, 224, 71, 0.45)",
    buttonBg: "#fef3c7",
    buttonText: "#78350f",
    badgeBg: "rgba(254, 243, 199, 0.2)",
    badgeText: "#fef3c7",
    swatch: "#b45309"
  },
  {
    key: "midnight",
    label: "Midnight Slate",
    background: "linear-gradient(135deg, #090d16 0%, #172033 100%)",
    textColor: "#f8fafc",
    subTextColor: "#cbd5e1",
    border: "1px solid rgba(255, 255, 255, 0.16)",
    buttonBg: "#34d399",
    buttonText: "#06281e",
    badgeBg: "rgba(255,255,255,0.12)",
    badgeText: "#e2e8f0",
    swatch: "#0f172a"
  },
  {
    key: "sunset",
    label: "Warm Sunset",
    background: "linear-gradient(135deg, #9a3412 0%, #ea580c 52%, #f59e0b 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(255,255,255,0.9)",
    border: "1px solid rgba(254, 215, 170, 0.42)",
    buttonBg: "#ffffff",
    buttonText: "#9a3412",
    badgeBg: "rgba(255,255,255,0.22)",
    badgeText: "#ffffff",
    swatch: "#ea580c"
  },
  {
    key: "rose",
    label: "Ruby Notice",
    background: "linear-gradient(135deg, #881337 0%, #be123c 58%, #e11d48 100%)",
    textColor: "#fff1f2",
    subTextColor: "rgba(255, 241, 242, 0.86)",
    border: "1px solid rgba(254, 205, 211, 0.35)",
    buttonBg: "#ffffff",
    buttonText: "#881337",
    badgeBg: "rgba(255,255,255,0.2)",
    badgeText: "#ffffff",
    swatch: "#be123c"
  },
  {
    key: "ocean",
    label: "Ocean Wave",
    background: "linear-gradient(135deg, #0f766e 0%, #0284c7 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(255,255,255,0.88)",
    border: "1px solid rgba(186, 230, 253, 0.38)",
    buttonBg: "#ffffff",
    buttonText: "#0f766e",
    badgeBg: "rgba(255,255,255,0.2)",
    badgeText: "#ffffff",
    swatch: "#0284c7"
  },
  {
    key: "pearl",
    label: "Crisp White Card",
    background: "rgba(255, 255, 255, 0.97)",
    textColor: "#0b1410",
    subTextColor: "#475569",
    border: "1px solid rgba(13, 148, 104, 0.28)",
    buttonBg: "#0d9468",
    buttonText: "#ffffff",
    badgeBg: "#e6f7f0",
    badgeText: "#065f46",
    swatch: "#ffffff"
  },
  {
    key: "aurora",
    label: "Northern Lights",
    background: "linear-gradient(135deg, #065f46 0%, #0f766e 45%, #1d4ed8 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(255,255,255,0.88)",
    border: "1px solid rgba(110, 231, 183, 0.42)",
    buttonBg: "#ecfdf5",
    buttonText: "#065f46",
    badgeBg: "rgba(255,255,255,0.18)",
    badgeText: "#ffffff",
    swatch: "#0f766e",
    defaultSparkle: true
  },
  {
    key: "festive",
    label: "Festive Sparkle",
    background: "linear-gradient(135deg, #073b2c 0%, #0d7a57 48%, #b45309 100%)",
    textColor: "#ffffff",
    subTextColor: "#fef3c7",
    border: "1px solid rgba(250, 204, 21, 0.65)",
    buttonBg: "#fef08a",
    buttonText: "#422006",
    badgeBg: "rgba(250, 204, 21, 0.25)",
    badgeText: "#fef9c3",
    swatch: "#0d7a57",
    defaultSparkle: true
  }
];
var MAINTENANCE_DESIGNS = [
  {
    key: "emerald_calm",
    label: "Sage Oasis Card",
    background: "linear-gradient(160deg, #ecf7f1 0%, #d8efe2 100%)",
    textColor: "#0b1612",
    subTextColor: "#43584e",
    border: "1px solid rgba(13, 148, 104, 0.24)",
    buttonBg: "#0d9468",
    buttonText: "#ffffff",
    badgeBg: "#dcfce7",
    badgeText: "#065f46",
    swatch: "#d8efe2"
  },
  {
    key: "midnight_stars",
    label: "Midnight Starlight",
    background: "linear-gradient(160deg, #071310 0%, #0d2620 55%, #111c2d 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(255,255,255,0.78)",
    border: "1px solid rgba(52, 211, 153, 0.25)",
    buttonBg: "#34d399",
    buttonText: "#06261d",
    badgeBg: "rgba(52, 211, 153, 0.16)",
    badgeText: "#a7f3d0",
    swatch: "#0d2620",
    defaultSparkle: true
  },
  {
    key: "royal_gold",
    label: "Royal Navy & Gold",
    background: "linear-gradient(160deg, #071936 0%, #0f3064 60%, #173d78 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(241, 245, 249, 0.82)",
    border: "1px solid rgba(250, 204, 21, 0.45)",
    buttonBg: "#facc15",
    buttonText: "#1e1b08",
    badgeBg: "rgba(250, 204, 21, 0.18)",
    badgeText: "#fef08a",
    swatch: "#0f3064",
    defaultSparkle: true
  },
  {
    key: "clean_minimal",
    label: "Clean Crisp White",
    background: "linear-gradient(160deg, #f8fafc 0%, #eef2f6 100%)",
    textColor: "#0f172a",
    subTextColor: "#475569",
    border: "1px solid rgba(15, 23, 42, 0.12)",
    buttonBg: "#0f172a",
    buttonText: "#ffffff",
    badgeBg: "#e2e8f0",
    badgeText: "#334155",
    swatch: "#f8fafc"
  },
  {
    key: "amber_alert",
    label: "Urgent Amber Alert",
    background: "linear-gradient(160deg, #fffbeb 0%, #fef3c7 100%)",
    textColor: "#451a03",
    subTextColor: "#78350f",
    border: "1px solid rgba(217, 119, 6, 0.3)",
    buttonBg: "#b45309",
    buttonText: "#ffffff",
    badgeBg: "#fde68a",
    badgeText: "#78350f",
    swatch: "#fef3c7"
  },
  {
    key: "strict_blank",
    label: "Total Lock (No Buttons)",
    background: "#ffffff",
    textColor: "#0f172a",
    subTextColor: "#334155",
    border: "1px solid rgba(15, 23, 42, 0.08)",
    buttonBg: "#0f172a",
    buttonText: "#ffffff",
    badgeBg: "#f1f5f9",
    badgeText: "#334155",
    swatch: "#ffffff"
  }
];
var POPUP_DESIGNS = [
  {
    key: "clean",
    label: "Clean White Card",
    background: "#ffffff",
    textColor: "#0b1612",
    subTextColor: "#52635b",
    border: "1px solid rgba(16, 25, 21, 0.12)",
    buttonBg: "#0b1410",
    buttonText: "#ffffff",
    badgeBg: "#e6f7f0",
    badgeText: "#065f46",
    swatch: "#ffffff"
  },
  {
    key: "emerald_header",
    label: "Emerald Spotlight",
    background: "linear-gradient(180deg, #065f46 0%, #0d9468 42%, #ffffff 42.5%, #ffffff 100%)",
    textColor: "#0b1612",
    subTextColor: "#4b5d54",
    border: "1px solid rgba(13, 148, 104, 0.3)",
    buttonBg: "#0d9468",
    buttonText: "#ffffff",
    badgeBg: "rgba(255,255,255,0.22)",
    badgeText: "#ffffff",
    swatch: "#0d9468"
  },
  {
    key: "royal_gold",
    label: "Royal Gold Seal",
    background: "linear-gradient(155deg, #091d3e 0%, #133975 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(241, 245, 249, 0.85)",
    border: "1px solid rgba(250, 204, 21, 0.5)",
    buttonBg: "#facc15",
    buttonText: "#1e1b08",
    badgeBg: "rgba(250, 204, 21, 0.2)",
    badgeText: "#fef08a",
    swatch: "#133975",
    defaultSparkle: true
  },
  {
    key: "midnight",
    label: "Midnight Glow",
    background: "linear-gradient(155deg, #090e14 0%, #13241d 100%)",
    textColor: "#f8fafc",
    subTextColor: "#cbd5e1",
    border: "1px solid rgba(52, 211, 153, 0.3)",
    buttonBg: "#34d399",
    buttonText: "#05281e",
    badgeBg: "rgba(52, 211, 153, 0.16)",
    badgeText: "#6ee7b7",
    swatch: "#13241d"
  },
  {
    key: "warm_cream",
    label: "Warm Editorial Cream",
    background: "linear-gradient(160deg, #fffdf7 0%, #fef6e4 100%)",
    textColor: "#292116",
    subTextColor: "#665642",
    border: "1px solid rgba(180, 83, 9, 0.22)",
    buttonBg: "#92400e",
    buttonText: "#ffffff",
    badgeBg: "#fde68a",
    badgeText: "#78350f",
    swatch: "#fef6e4"
  },
  {
    key: "sky_update",
    label: "Fresh Update Blue",
    background: "linear-gradient(160deg, #eff6ff 0%, #dbeafe 100%)",
    textColor: "#0c2340",
    subTextColor: "#365173",
    border: "1px solid rgba(37, 99, 235, 0.25)",
    buttonBg: "#1d4ed8",
    buttonText: "#ffffff",
    badgeBg: "#bfdbfe",
    badgeText: "#1e3a8a",
    swatch: "#dbeafe"
  },
  {
    key: "festive_sparkle",
    label: "Sparkle Celebration",
    background: "linear-gradient(145deg, #064e3b 0%, #0d9468 55%, #b45309 100%)",
    textColor: "#ffffff",
    subTextColor: "#fef9c3",
    border: "1px solid rgba(253, 224, 71, 0.55)",
    buttonBg: "#fef08a",
    buttonText: "#422006",
    badgeBg: "rgba(254, 240, 138, 0.24)",
    badgeText: "#fef9c3",
    swatch: "#064e3b",
    defaultSparkle: true
  },
  {
    key: "amber_alert",
    label: "Urgent Notice",
    background: "linear-gradient(160deg, #fffbeb 0%, #fef3c7 100%)",
    textColor: "#451a03",
    subTextColor: "#78350f",
    border: "1px solid rgba(217, 119, 6, 0.35)",
    buttonBg: "#b45309",
    buttonText: "#ffffff",
    badgeBg: "#fde68a",
    badgeText: "#78350f",
    swatch: "#fef3c7"
  }
];
var PROMO_SLIDE_DESIGNS = [
  {
    key: "emerald",
    label: "Emerald Green",
    background: "linear-gradient(135deg, #065f46 0%, #0d9468 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(255,255,255,0.9)",
    border: "1px solid rgba(167, 243, 208, 0.35)",
    buttonBg: "#ffffff",
    buttonText: "#065f46",
    badgeBg: "rgba(255,255,255,0.2)",
    badgeText: "#ffffff",
    swatch: "#0d9468"
  },
  {
    key: "navy",
    label: "Official Navy",
    background: "linear-gradient(135deg, #0b264d 0%, #1d4ed8 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(255,255,255,0.9)",
    border: "1px solid rgba(147, 197, 253, 0.32)",
    buttonBg: "#ffffff",
    buttonText: "#0b264d",
    badgeBg: "rgba(255,255,255,0.2)",
    badgeText: "#ffffff",
    swatch: "#1d4ed8"
  },
  {
    key: "gold",
    label: "Warm Gold",
    background: "linear-gradient(135deg, #78350f 0%, #d97706 100%)",
    textColor: "#fffbeb",
    subTextColor: "rgba(255,251,235,0.92)",
    border: "1px solid rgba(253, 224, 71, 0.42)",
    buttonBg: "#fef3c7",
    buttonText: "#78350f",
    badgeBg: "rgba(255,255,255,0.22)",
    badgeText: "#ffffff",
    swatch: "#d97706"
  },
  {
    key: "slate",
    label: "Dark Slate",
    background: "linear-gradient(135deg, #111827 0%, #334155 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(241, 245, 249, 0.88)",
    border: "1px solid rgba(255,255,255,0.18)",
    buttonBg: "#ffffff",
    buttonText: "#111827",
    badgeBg: "rgba(255,255,255,0.18)",
    badgeText: "#ffffff",
    swatch: "#334155"
  },
  {
    key: "aurora",
    label: "Northern Lights",
    background: "linear-gradient(135deg, #042f2e 0%, #0f766e 48%, #2563eb 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(255,255,255,0.9)",
    border: "1px solid rgba(94, 234, 212, 0.4)",
    buttonBg: "#ecfdf5",
    buttonText: "#042f2e",
    badgeBg: "rgba(255,255,255,0.2)",
    badgeText: "#ffffff",
    swatch: "#0f766e",
    defaultSparkle: true
  },
  {
    key: "sunset",
    label: "Amber Sunset",
    background: "linear-gradient(135deg, #7c2d12 0%, #ea580c 52%, #f59e0b 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(255,255,255,0.92)",
    border: "1px solid rgba(254, 215, 170, 0.42)",
    buttonBg: "#ffffff",
    buttonText: "#9a3412",
    badgeBg: "rgba(255,255,255,0.22)",
    badgeText: "#ffffff",
    swatch: "#ea580c"
  },
  {
    key: "ruby",
    label: "Velvet Ruby",
    background: "linear-gradient(135deg, #701a32 0%, #be123c 100%)",
    textColor: "#fff1f2",
    subTextColor: "rgba(255,241,242,0.9)",
    border: "1px solid rgba(254, 205, 211, 0.35)",
    buttonBg: "#ffffff",
    buttonText: "#881337",
    badgeBg: "rgba(255,255,255,0.2)",
    badgeText: "#ffffff",
    swatch: "#be123c"
  },
  {
    key: "pearl",
    label: "Crisp Light Pearl",
    background: "linear-gradient(135deg, #ffffff 0%, #eaf6ef 100%)",
    textColor: "#0b1612",
    subTextColor: "#43584e",
    border: "1px solid rgba(13, 148, 104, 0.25)",
    buttonBg: "#0d9468",
    buttonText: "#ffffff",
    badgeBg: "#d1fae5",
    badgeText: "#065f46",
    swatch: "#eaf6ef"
  },
  {
    key: "royal_plum",
    label: "Royal Indigo",
    background: "linear-gradient(135deg, #2e1065 0%, #5b21b6 55%, #7c3aed 100%)",
    textColor: "#ffffff",
    subTextColor: "rgba(243, 232, 255, 0.9)",
    border: "1px solid rgba(216, 180, 254, 0.36)",
    buttonBg: "#ffffff",
    buttonText: "#4c1d95",
    badgeBg: "rgba(255,255,255,0.2)",
    badgeText: "#ffffff",
    swatch: "#6d28d9",
    defaultSparkle: true
  },
  {
    key: "festive_sparkle",
    label: "Celebration Sparkle",
    background: "linear-gradient(135deg, #064e3b 0%, #0d9468 45%, #d97706 100%)",
    textColor: "#ffffff",
    subTextColor: "#fef3c7",
    border: "1px solid rgba(250, 204, 21, 0.65)",
    buttonBg: "#fef08a",
    buttonText: "#422006",
    badgeBg: "rgba(254, 240, 138, 0.24)",
    badgeText: "#fef9c3",
    swatch: "#d97706",
    defaultSparkle: true
  }
];
function findPreset(list, key) {
  return list.find((item) => item.key === key) ?? list[0];
}

// packages/shared/src/search.ts
function normalizeSortOrder(value, fallback = "desc") {
  const clean = (value ?? "").trim().toLowerCase();
  if (clean === "asc" || clean === "oldest") return "asc";
  if (clean === "desc" || clean === "newest") return "desc";
  return fallback;
}
function tokenizeSearchInput(input) {
  const tokens = [];
  const regex = /"([^"]+)"|(\S+)/g;
  let match;
  while ((match = regex.exec(input)) !== null) {
    const token = (match[1] ?? match[2] ?? "").trim();
    if (token) tokens.push(token);
  }
  return tokens;
}
function parseDateBound(raw, endOfDay) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return void 0;
  const suffix = endOfDay ? "T23:59:59.999Z" : "T00:00:00.000Z";
  const ts = Date.parse(`${raw}${suffix}`);
  return Number.isFinite(ts) ? ts : void 0;
}
function parseUniversalSearchQuery(rawInput) {
  const raw = rawInput.trim();
  const parsed = {
    raw,
    terms: [],
    uids: [],
    ids: [],
    youtubeIds: [],
    emails: [],
    names: [],
    statuses: [],
    types: [],
    isEmpty: true
  };
  if (!raw) return parsed;
  for (const token of tokenizeSearchInput(raw)) {
    const colonIdx = token.indexOf(":");
    if (colonIdx > 0 && colonIdx < token.length - 1 && !/^https?$/i.test(token.slice(0, colonIdx))) {
      const prefix = token.slice(0, colonIdx).toLowerCase();
      const val = token.slice(colonIdx + 1).trim();
      const valLower = val.toLowerCase();
      if (prefix === "uid" || prefix === "user" || prefix === "author") {
        parsed.uids.push(valLower);
        continue;
      }
      if (prefix === "id" || prefix === "doc" || prefix === "target") {
        parsed.ids.push(valLower);
        continue;
      }
      if (prefix === "yt" || prefix === "youtube" || prefix === "vid") {
        const extracted = extractYouTubeId(val) ?? val;
        parsed.youtubeIds.push(extracted.toLowerCase());
        continue;
      }
      if (prefix === "email" || prefix === "mail") {
        parsed.emails.push(valLower);
        continue;
      }
      if (prefix === "name" || prefix === "title") {
        parsed.names.push(valLower);
        continue;
      }
      if (prefix === "status" || prefix === "state") {
        parsed.statuses.push(valLower);
        continue;
      }
      if (prefix === "type" || prefix === "kind") {
        parsed.types.push(valLower);
        continue;
      }
      if (prefix === "after" || prefix === "from" || prefix === "since") {
        const ms = parseDateBound(val, false);
        if (ms !== void 0) {
          parsed.afterMs = ms;
          continue;
        }
      }
      if (prefix === "before" || prefix === "to" || prefix === "until") {
        const ms = parseDateBound(val, true);
        if (ms !== void 0) {
          parsed.beforeMs = ms;
          continue;
        }
      }
    }
    const ytFromUrl = /youtu\.?be/i.test(token) ? extractYouTubeId(token) : null;
    if (ytFromUrl) {
      parsed.youtubeIds.push(ytFromUrl.toLowerCase());
    } else {
      parsed.terms.push(token.toLowerCase());
    }
  }
  parsed.isEmpty = parsed.terms.length === 0 && parsed.uids.length === 0 && parsed.ids.length === 0 && parsed.youtubeIds.length === 0 && parsed.emails.length === 0 && parsed.names.length === 0 && parsed.statuses.length === 0 && parsed.types.length === 0 && parsed.afterMs === void 0 && parsed.beforeMs === void 0;
  return parsed;
}
function extractExactLookupCandidates(rawInput) {
  const ids = /* @__PURE__ */ new Set();
  const uids = /* @__PURE__ */ new Set();
  const youtubeIds = /* @__PURE__ */ new Set();
  const emails = /* @__PURE__ */ new Set();
  for (const token of tokenizeSearchInput(rawInput.trim())) {
    const colonIdx = token.indexOf(":");
    if (colonIdx > 0 && colonIdx < token.length - 1 && !/^https?$/i.test(token.slice(0, colonIdx))) {
      const prefix = token.slice(0, colonIdx).toLowerCase();
      const val = token.slice(colonIdx + 1).trim();
      if ((prefix === "uid" || prefix === "user" || prefix === "author") && /^[A-Za-z0-9_-]{4,128}$/.test(val)) {
        uids.add(val);
        continue;
      }
      if ((prefix === "id" || prefix === "doc" || prefix === "target") && /^[A-Za-z0-9_-]{4,128}$/.test(val)) {
        ids.add(val);
        continue;
      }
      if (prefix === "yt" || prefix === "youtube" || prefix === "vid") {
        const yt = extractYouTubeId(val);
        if (yt) youtubeIds.add(yt);
        continue;
      }
      if ((prefix === "email" || prefix === "mail") && val.includes("@")) {
        emails.add(val.toLowerCase());
        continue;
      }
      continue;
    }
    if (token.includes("@") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(token)) {
      emails.add(token.toLowerCase());
      continue;
    }
    const ytFromUrl = extractYouTubeId(token);
    if (ytFromUrl) {
      youtubeIds.add(ytFromUrl);
      if (!/^[A-Za-z0-9_-]{11}$/.test(token)) continue;
    }
    if (/^[A-Za-z0-9_-]{6,128}$/.test(token)) {
      ids.add(token);
      if (token.length >= 16) {
        uids.add(token);
      }
    }
  }
  return {
    ids: Array.from(ids).slice(0, 4),
    uids: Array.from(uids).slice(0, 4),
    youtubeIds: Array.from(youtubeIds).slice(0, 4),
    emails: Array.from(emails).slice(0, 4)
  };
}
function joinLower(values) {
  if (!values || values.length === 0) return "";
  return values.filter((v) => v !== void 0 && v !== null && v !== "").map((v) => String(v).toLowerCase()).join("\n");
}
function matchesSearchFields(parsed, fields) {
  if (parsed.isEmpty) return true;
  if (parsed.afterMs !== void 0) {
    if (!fields.createdAt || fields.createdAt < parsed.afterMs) return false;
  }
  if (parsed.beforeMs !== void 0) {
    if (!fields.createdAt || fields.createdAt > parsed.beforeMs) return false;
  }
  const uidPool = joinLower([fields.id, ...fields.uids ?? []]);
  for (const uid of parsed.uids) {
    if (!uidPool.includes(uid)) return false;
  }
  const idPool = joinLower([fields.id, ...fields.uids ?? [], ...fields.extraText ?? []]);
  for (const id of parsed.ids) {
    if (!idPool.includes(id)) return false;
  }
  const ytPool = (fields.youtubeId ?? "").toLowerCase();
  for (const yt of parsed.youtubeIds) {
    if (!ytPool.includes(yt)) return false;
  }
  const emailPool = joinLower(fields.emails);
  for (const email of parsed.emails) {
    if (!emailPool.includes(email)) return false;
  }
  const namePool = joinLower(fields.names);
  for (const name of parsed.names) {
    if (!namePool.includes(name)) return false;
  }
  const statusPool = joinLower(fields.statuses);
  for (const st of parsed.statuses) {
    if (!statusPool.includes(st)) return false;
  }
  const typePool = joinLower(fields.types);
  for (const tp of parsed.types) {
    if (!typePool.includes(tp)) return false;
  }
  if (parsed.terms.length > 0) {
    let isoDate = "";
    if (fields.createdAt && Number.isFinite(fields.createdAt)) {
      try {
        isoDate = new Date(fields.createdAt).toISOString();
      } catch {
        isoDate = "";
      }
    }
    const allPool = [
      uidPool,
      ytPool,
      emailPool,
      namePool,
      statusPool,
      typePool,
      isoDate.toLowerCase(),
      joinLower(fields.extraText)
    ].join("\n");
    for (const term of parsed.terms) {
      if (!allPool.includes(term)) return false;
    }
  }
  return true;
}
function toPostSearchFields(post, options) {
  const postType = post.postType ?? "image";
  return {
    id: post.id,
    uids: [post.authorId, post.approvedBy],
    emails: [post.authorEmail],
    names: [post.authorName, post.authorVerifiedName],
    statuses: [post.status, options?.isPinned ? "pinned" : void 0],
    types: [postType, postType === "image" ? "photo" : void 0, post.authorRole],
    createdAt: post.createdAt,
    extraText: [post.caption, post.textContent, post.rejectReason, post.publicId, post.authorRole]
  };
}
function toReelSearchFields(reel, options) {
  const resolvedStatus = reel.status ?? (reel.active === false ? "rejected" : "approved");
  return {
    id: reel.id,
    uids: [reel.submittedBy, reel.createdBy, reel.approvedBy],
    youtubeId: reel.youtubeId,
    emails: [reel.submittedByEmail],
    names: [reel.title, reel.channelTitle, reel.submittedByName, reel.submittedByVerifiedName],
    statuses: [
      resolvedStatus,
      reel.active ? "visible" : "hidden",
      options?.isPinned ? "pinned" : void 0
    ],
    types: ["reel", "short", reel.submittedByRole],
    createdAt: reel.createdAt,
    extraText: [reel.caption, reel.rejectReason, reel.submittedByRole]
  };
}
function toReportSearchFields(report) {
  return {
    id: report.id,
    uids: [report.reporterId, report.targetId],
    statuses: [report.status],
    types: [report.targetType],
    createdAt: report.createdAt,
    extraText: [report.targetId, report.reason]
  };
}
function toUserSearchFields(user) {
  return {
    id: user.uid,
    uids: [user.uid],
    emails: [user.email],
    names: [user.name, user.verifiedName],
    statuses: [user.suspended ? "suspended" : "active"],
    types: ["user", user.suspended ? "suspended" : "active"],
    createdAt: user.createdAt,
    extraText: [user.country, user.countryCode, user.age]
  };
}
function toAuditSearchFields(entry) {
  return {
    id: entry.id,
    uids: [entry.actorId, entry.targetId],
    emails: [entry.actorEmail],
    statuses: [entry.action],
    types: [entry.targetType, entry.action],
    createdAt: entry.createdAt,
    extraText: [
      entry.action,
      entry.targetType,
      entry.targetId,
      entry.meta ? JSON.stringify(entry.meta) : void 0
    ]
  };
}
function toAdminRequestSearchFields(req) {
  return {
    id: req.id,
    uids: [req.requestedBy, req.targetUid, req.decidedBy, req.revokedBy],
    emails: [req.targetEmail],
    names: [req.targetName, req.targetVerifiedName, req.requestedByName],
    statuses: [req.status],
    types: [req.source ?? "staff"],
    createdAt: req.createdAt,
    extraText: [req.phone, req.note]
  };
}
function toAdminHistorySearchFields(entry) {
  return {
    id: entry.id,
    uids: [entry.targetUid],
    emails: [entry.targetEmail, entry.actorEmail],
    statuses: [entry.action],
    types: [entry.action],
    createdAt: entry.createdAt,
    extraText: [entry.summary]
  };
}
export {
  ALLOWED_IMAGE_FORMATS,
  BROADCAST_FONT_OPTIONS,
  CURRENT_APP_VERSION,
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_APP_PUBLIC_CONFIG,
  MAINTENANCE_DESIGNS,
  MAX_CAPTION_LENGTH,
  MAX_COMMENT_LENGTH,
  MAX_IMAGE_BYTES,
  MAX_ORIGINAL_BYTES,
  MAX_SHORT_DURATION_SEC,
  MAX_TEXT_POST_LENGTH,
  OFFICIAL_SUPERADMIN_NAME,
  POPUP_DESIGNS,
  PROMO_SLIDE_DESIGNS,
  RECENT_AUTH_WINDOW_SEC,
  REJECT_REASONS,
  REPORT_REASONS,
  ROLLING_WINDOW_MS,
  STAFF_DAILY_POST_LIMIT,
  STAFF_DAILY_REEL_LIMIT,
  STAFF_DAILY_TEXT_LIMIT,
  SUPERADMIN_PERMISSIONS,
  SUPPORT_CONTACT_EMAIL,
  TOP_BANNER_DESIGNS,
  USER_DAILY_POST_LIMIT,
  USER_DAILY_REEL_LIMIT,
  USER_DAILY_TEXT_LIMIT,
  admin2faResetSchema,
  adminPermissionsSchema,
  adminRequestDecisionSchema,
  adminRequestSchema,
  appConfigPatchSchema,
  appConfigUpdateSchema,
  appointAdminSchema,
  buildCloudinaryDeliveryUrl,
  buildShareOgImageUrl,
  buildTextExcerpt,
  bulkPostsActionSchema,
  bulkReelsActionSchema,
  bulkReportsActionSchema,
  captionSchema,
  checkReelsSchema,
  compareSemver,
  contactMessageSchema,
  countRichTextChars,
  createCommentSchema,
  createReelErrorSchema,
  createReelsSchema,
  createReportSchema,
  createTextPostSchema,
  extractExactLookupCandidates,
  extractPlainText,
  extractUniqueYouTubeIds,
  extractUniqueYouTubeShortsIds,
  extractYouTubeId,
  extractYouTubeShortsId,
  finalizePostSchema,
  findPreset,
  formatRelativeTime,
  formatWaitDuration,
  getBroadcastFontFamily,
  getIndianPhoneError,
  hasArabicScript,
  hasDevanagariScript,
  hasHashtag,
  hasUrduSpecificChars,
  isSafeHttpUrl,
  likeToggleSchema,
  matchesSearchFields,
  moderatePostSchema,
  moderateReelSchema,
  normalizeIndianPhone,
  normalizeSortOrder,
  parseIso8601Duration,
  parseUniversalSearchQuery,
  pinContentSchema,
  resolveAdminPermissions,
  resolveParagraphDir,
  resolveReportSchema,
  revokeAdminSchema,
  richParagraphSchema,
  richTextRunSchema,
  sanitizeUntrustedText,
  splitYouTubeLinkTokens,
  submitUserReelsSchema,
  suspendUserSchema,
  toAdminHistorySearchFields,
  toAdminRequestSearchFields,
  toAuditSearchFields,
  toPostSearchFields,
  toReelSearchFields,
  toReportSearchFields,
  toUserSearchFields,
  totpCodeSchema,
  totpVerifySchema,
  updateAdminPermissionsSchema,
  updateReelSchema,
  userAdminRequestSchema
};
