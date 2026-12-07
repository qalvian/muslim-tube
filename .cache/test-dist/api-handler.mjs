// api/[...route].ts
import crypto4 from "node:crypto";

// packages/shared/src/schemas.ts
import { z } from "zod";

// packages/shared/src/richText.ts
function extractPlainText(paragraphs) {
  return paragraphs.map((p) => p.runs.map((r) => r.text).join("")).join("\n").replace(/\u00a0/g, " ").trim();
}
function buildTextExcerpt(plainText, maxLen = 120) {
  const oneLine = plainText.replace(/\s+/g, " ").trim();
  if (oneLine.length <= maxLen) return oneLine;
  return `${oneLine.slice(0, Math.max(1, maxLen - 1)).trimEnd()}\u2026`;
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
function parseIso8601Duration(iso) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return 0;
  const h = Number(match[1] ?? 0);
  const m = Number(match[2] ?? 0);
  const s = Number(match[3] ?? 0);
  return h * 3600 + m * 60 + s;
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

// api/lib/adminSearch.ts
var DEEP_SCAN_BATCH_SIZE = 60;
async function fetchUserMetaMap(db, rawUids) {
  const uids = Array.from(new Set(rawUids.map((u) => u.trim()).filter(Boolean)));
  const userMap = /* @__PURE__ */ new Map();
  if (uids.length === 0) return userMap;
  for (let i = 0; i < uids.length; i += 80) {
    const chunk = uids.slice(i, i + 80);
    const snaps = await db.getAll(
      ...chunk.map((uid) => db.collection("users").doc(uid)),
      { fieldMask: ["email", "verifiedName"] }
    );
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data();
      userMap.set(snap.id, {
        email: data?.email,
        verifiedName: data?.verifiedName
      });
    }
  }
  return userMap;
}
async function resolveEmailsToUids(db, emails) {
  const cleanEmails = Array.from(
    new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))
  ).slice(0, 4);
  if (cleanEmails.length === 0) return [];
  const snaps = await Promise.all(
    cleanEmails.map(
      (email) => db.collection("users").where("email", "==", email).limit(3).get()
    )
  );
  const uids = /* @__PURE__ */ new Set();
  for (const snap of snaps) {
    for (const doc of snap.docs) {
      uids.add(doc.id);
    }
  }
  return Array.from(uids);
}
async function getDocsByIds(db, collectionName, ids) {
  const clean = Array.from(new Set(ids.map((v) => v.trim()).filter(Boolean))).slice(0, 4);
  if (clean.length === 0) return [];
  const snaps = await Promise.all(
    clean.map((id) => db.collection(collectionName).doc(id).get())
  );
  const out = [];
  for (const snap of snaps) {
    if (snap.exists) {
      out.push({ id: snap.id, data: snap.data() });
    }
  }
  return out;
}
async function runDeepAdminSearch(config) {
  const {
    db,
    rawQuery,
    sortDir,
    deepBefore,
    maxReturn = 25,
    scanBatchSize = DEEP_SCAN_BATCH_SIZE,
    buildScanQuery,
    fetchExactCandidates,
    isAllowedDoc,
    rawToItem,
    enrichMatchedItems,
    toSearchFields
  } = config;
  const parsed = parseUniversalSearchQuery(rawQuery);
  const byId = /* @__PURE__ */ new Map();
  let exactHits = 0;
  if (!parsed.isEmpty && deepBefore === null) {
    const candidates = extractExactLookupCandidates(rawQuery);
    const resolvedEmailUids = await resolveEmailsToUids(db, candidates.emails);
    const exactRawDocs = await fetchExactCandidates({ candidates, resolvedEmailUids });
    const filteredExact = isAllowedDoc ? exactRawDocs.filter((d) => isAllowedDoc(d)) : exactRawDocs;
    const mappedExact = filteredExact.map(rawToItem);
    const enrichedExact = enrichMatchedItems ? await enrichMatchedItems(mappedExact) : mappedExact;
    for (const item of enrichedExact) {
      if (matchesSearchFields(parsed, toSearchFields(item))) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item);
          exactHits += 1;
        }
      }
    }
  }
  let scanQuery = buildScanQuery().limit(scanBatchSize);
  if (deepBefore !== null && Number.isFinite(deepBefore)) {
    scanQuery = scanQuery.startAfter(deepBefore);
  }
  const scanSnap = await scanQuery.get();
  const stageBMatched = [];
  for (const d of scanSnap.docs) {
    const item = rawToItem({
      id: d.id,
      data: d.data()
    });
    if (matchesSearchFields(parsed, toSearchFields(item))) {
      stageBMatched.push(item);
    }
  }
  const enrichedStageB = enrichMatchedItems && stageBMatched.length > 0 ? await enrichMatchedItems(stageBMatched) : stageBMatched;
  for (const item of enrichedStageB) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  const lastDoc = scanSnap.docs[scanSnap.docs.length - 1];
  const lastCreatedAt = lastDoc ? Number(lastDoc.data()?.createdAt) : NaN;
  const nextDeepCursor = scanSnap.docs.length >= scanBatchSize && Number.isFinite(lastCreatedAt) ? lastCreatedAt : null;
  const sorted = Array.from(byId.values()).sort((a, b) => {
    const ta = Number(a.createdAt ?? 0);
    const tb = Number(b.createdAt ?? 0);
    return sortDir === "asc" ? ta - tb : tb - ta;
  }).slice(0, maxReturn);
  return {
    items: sorted,
    searchMeta: {
      deep: true,
      scannedCount: scanSnap.docs.length,
      exactHits,
      nextDeepCursor,
      totalReturned: sorted.length
    }
  };
}

// api/lib/firebase.ts
import { cert, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { getFirestore } from "firebase-admin/firestore";

// api/lib/http.ts
import { ZodError } from "zod";
var MAX_BODY_BYTES = 256 * 1024;
var FORBIDDEN_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var ADMIN_2FA_COOKIE_NAME = "mt_admin_2fa";
var COOKIE_MAX_AGE_SEC = 365 * 24 * 60 * 60;
function getCookie(req, name) {
  const header = req.headers.cookie;
  if (typeof header !== "string" || !header) return "";
  for (const part of header.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eqIdx + 1).trim());
      } catch {
        return part.slice(eqIdx + 1).trim();
      }
    }
  }
  return "";
}
function buildCookieAttributes(req, maxAgeSec) {
  const host = typeof req.headers.host === "string" ? req.headers.host.toLowerCase() : "";
  const origin = typeof req.headers.origin === "string" ? req.headers.origin.toLowerCase() : "";
  const forwardedProto = typeof req.headers["x-forwarded-proto"] === "string" ? req.headers["x-forwarded-proto"].toLowerCase() : "";
  const isHttps = forwardedProto === "https" || origin.startsWith("https://") || process.env.NODE_ENV === "production";
  let sameSite = "Strict";
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== host) {
        sameSite = isHttps ? "None" : "Lax";
      }
    } catch {
      sameSite = "Strict";
    }
  }
  return `Path=/api; HttpOnly; SameSite=${sameSite}${isHttps ? "; Secure" : ""}; Max-Age=${maxAgeSec}`;
}
function setAdmin2faCookie(req, res, token) {
  const attrs = buildCookieAttributes(req, COOKIE_MAX_AGE_SEC);
  res.setHeader("Set-Cookie", `${ADMIN_2FA_COOKIE_NAME}=${encodeURIComponent(token)}; ${attrs}`);
}
function clearAdmin2faCookie(req, res) {
  const attrs = buildCookieAttributes(req, 0);
  res.setHeader("Set-Cookie", `${ADMIN_2FA_COOKIE_NAME}=; ${attrs}`);
}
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
function getClientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim().slice(0, 64);
  }
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim().slice(0, 64);
  }
  return req.socket?.remoteAddress?.slice(0, 64) ?? "unknown";
}
function applyCors(req, res) {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  const allowedRaw = process.env.ALLOWED_ORIGINS?.trim() ?? "";
  const publicBaseUrl = (process.env.PUBLIC_BASE_URL?.trim() || "").replace(/\/+$/, "");
  const isRealProduction = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production" && !process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const allowedOrigins = allowedRaw.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter((s) => {
    if (!s) return false;
    if (isRealProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(s)) {
      return false;
    }
    return true;
  });
  const effectiveAllowed = /* @__PURE__ */ new Set([...allowedOrigins, ...publicBaseUrl ? [publicBaseUrl] : []]);
  res.setHeader("Vary", "Origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cache-Control", "no-store");
  if (origin) {
    if (!effectiveAllowed.has(origin)) {
      res.status(403).json({
        error: {
          code: "CORS_FORBIDDEN",
          message: "Origin is not allowed."
        }
      });
      return false;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type, X-Admin-2FA, X-Admin-2FA-Stepup, X-Admin-Client, If-None-Match"
    );
    res.setHeader("Access-Control-Expose-Headers", "X-Admin-2FA-Refresh, ETag");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return false;
  }
  return true;
}
function assertNoForbiddenKeys(value, depth = 0) {
  if (depth > 25 || value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) {
      assertNoForbiddenKeys(item, depth + 1);
    }
    return;
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new ApiError(400, "INVALID_PAYLOAD", "Forbidden key in request payload.");
    }
    assertNoForbiddenKeys(value[key], depth + 1);
  }
}
function parseBody(req, schema) {
  const declaredLen = Number(req.headers["content-length"] ?? "0");
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BODY_BYTES) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request payload is too large.");
  }
  let parsedRaw;
  try {
    if (typeof req.body === "string") {
      if (Buffer.byteLength(req.body, "utf8") > MAX_BODY_BYTES) {
        throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request payload is too large.");
      }
      parsedRaw = JSON.parse(req.body);
    } else if (Buffer.isBuffer(req.body)) {
      if (req.body.byteLength > MAX_BODY_BYTES) {
        throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request payload is too large.");
      }
      parsedRaw = JSON.parse(req.body.toString("utf8"));
    } else {
      parsedRaw = req.body ?? {};
      const approxLen = Buffer.byteLength(JSON.stringify(parsedRaw), "utf8");
      if (approxLen > MAX_BODY_BYTES) {
        throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request payload is too large.");
      }
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  assertNoForbiddenKeys(parsedRaw);
  try {
    return schema.parse(parsedRaw);
  } catch (err) {
    if (err instanceof ZodError) {
      const firstIssue = err.issues[0];
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        firstIssue?.message ?? "Invalid request payload."
      );
    }
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid request payload.");
  }
}
function sendError(res, error) {
  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...error.extra
      }
    });
    return;
  }
  console.error("[API Internal Error]", error instanceof Error ? error.message : error);
  const message = error instanceof Error && process.env.NODE_ENV === "test" ? error.message : "An unexpected server error occurred.";
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message
    }
  });
}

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
function getExpectedProjectId() {
  getAdminApp();
  return cachedProjectId;
}
function getAdminAuth() {
  return getAuth(getAdminApp());
}
function getAdminDb() {
  return getFirestore(getAdminApp());
}
function getAdminRtdb() {
  return getDatabase(getAdminApp());
}

// api/lib/audit.ts
async function writeAuditLog(entry) {
  await getAdminDb().collection("auditLog").add({
    actorId: entry.actorId,
    actorEmail: entry.actorEmail,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId,
    meta: entry.meta ?? {},
    createdAt: Date.now()
  });
}

// api/lib/auth.ts
function extractRoleFromToken(token) {
  const claim = token.role;
  if (claim === "superadmin") return "superadmin";
  if (claim === "admin") return "admin";
  return "user";
}
async function requireAuth(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    throw new ApiError(401, "UNAUTHORIZED", "Sign in is required.");
  }
  const idToken = header.slice("Bearer ".length).trim();
  if (!idToken || idToken.length > 8192) {
    throw new ApiError(401, "UNAUTHORIZED", "Sign in is required.");
  }
  const adminAuth = getAdminAuth();
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken, true);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const code = err?.code ?? "";
    if (code === "auth/id-token-revoked") {
      throw new ApiError(401, "TOKEN_REVOKED", "Your session was revoked. Please sign in again.");
    }
    throw new ApiError(401, "INVALID_TOKEN", "Invalid or expired session. Please sign in again.");
  }
  const expectedProjectId = getExpectedProjectId();
  if (expectedProjectId && decoded.aud && decoded.aud !== expectedProjectId) {
    throw new ApiError(401, "INVALID_TOKEN", "Session token belongs to a different project.");
  }
  if (!decoded.uid || typeof decoded.uid !== "string" || decoded.uid.length > 128) {
    throw new ApiError(401, "INVALID_TOKEN", "Invalid session identity.");
  }
  const email = typeof decoded.email === "string" ? decoded.email.normalize("NFKC").trim().toLowerCase() : "";
  const provider = typeof decoded.firebase?.sign_in_provider === "string" ? decoded.firebase.sign_in_provider : "";
  return {
    uid: decoded.uid,
    email,
    emailVerified: decoded.email_verified === true,
    provider,
    role: extractRoleFromToken(decoded),
    authTime: typeof decoded.auth_time === "number" ? decoded.auth_time : 0,
    token: decoded
  };
}
async function requireStaff(req) {
  const auth = await requireAuth(req);
  if (auth.role !== "admin" && auth.role !== "superadmin") {
    throw new ApiError(403, "FORBIDDEN", "Staff access is required.");
  }
  if (!auth.emailVerified || !auth.email) {
    throw new ApiError(403, "FORBIDDEN", "Verified Google account email is required.");
  }
  return auth;
}
function requireRecentAuth(auth) {
  const nowSec = Math.floor(Date.now() / 1e3);
  if (!auth.authTime || nowSec - auth.authTime > RECENT_AUTH_WINDOW_SEC) {
    throw new ApiError(
      403,
      "REAUTH_REQUIRED",
      "For security, please sign in again before performing this action."
    );
  }
}
async function assertNotSuspended(uid) {
  const snap = await getAdminDb().collection("users").doc(uid).get();
  if (snap.exists && snap.data()?.suspended === true) {
    throw new ApiError(
      403,
      "ACCOUNT_SUSPENDED",
      "Your account is currently suspended. Contact an administrator if you believe this is a mistake."
    );
  }
}

// api/lib/cloudinary.ts
import crypto from "node:crypto";
var cachedConfig = null;
function getCloudinaryConfig() {
  if (cachedConfig) return cachedConfig;
  const env = getServerEnv();
  cachedConfig = {
    cloudName: env.cloudinaryCloudName,
    apiKey: env.cloudinaryApiKey,
    apiSecret: env.cloudinaryApiSecret
  };
  return cachedConfig;
}
function signCloudinaryParams(params) {
  const { apiSecret } = getCloudinaryConfig();
  const sorted = Object.keys(params).filter((k) => params[k] !== void 0 && params[k] !== "").sort().map((k) => `${k}=${params[k]}`).join("&");
  return crypto.createHash("sha1").update(`${sorted}${apiSecret}`).digest("hex");
}
async function verifyCloudinaryAsset(publicId) {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const encodedId = publicId.split("/").map((seg) => encodeURIComponent(seg)).join("/");
  const adminUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/resources/image/upload/${encodedId}`;
  const authHeader = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`;
  let res;
  try {
    res = await fetch(adminUrl, {
      headers: { Authorization: authHeader },
      signal: AbortSignal.timeout(6e3)
    });
  } catch {
    throw new ApiError(
      502,
      "CLOUDINARY_UNREACHABLE",
      "Could not reach Cloudinary to verify the image. Please retry."
    );
  }
  if (res.status === 404) {
    throw new ApiError(400, "ASSET_NOT_FOUND", "Uploaded image was not found on Cloudinary.");
  }
  if (res.status === 420 || res.status === 429) {
    const deliveryUrl = `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${encodedId}`;
    const headRes = await fetch(deliveryUrl, { method: "HEAD", signal: AbortSignal.timeout(5e3) });
    if (!headRes.ok) {
      throw new ApiError(400, "ASSET_NOT_FOUND", "Uploaded image could not be verified.");
    }
    const contentLen = Number(headRes.headers.get("content-length") ?? "0");
    const contentType = (headRes.headers.get("content-type") ?? "").toLowerCase();
    const format2 = contentType.split("/")[1] ?? "webp";
    if (!contentLen || contentLen > MAX_IMAGE_BYTES) {
      await destroyCloudinaryAsset(publicId).catch(() => {
      });
      throw new ApiError(400, "IMAGE_TOO_LARGE", "Image must be 200 KB or smaller.");
    }
    if (!ALLOWED_IMAGE_FORMATS.includes(format2)) {
      await destroyCloudinaryAsset(publicId).catch(() => {
      });
      throw new ApiError(400, "INVALID_FORMAT", "Only JPEG, PNG, and WebP images are allowed.");
    }
    return {
      publicId,
      secureUrl: deliveryUrl,
      bytes: contentLen,
      format: format2,
      width: 1080,
      height: 1080
    };
  }
  if (!res.ok) {
    throw new ApiError(502, "CLOUDINARY_VERIFY_FAILED", "Failed to verify uploaded image.");
  }
  const data = await res.json();
  const format = (data.format ?? "").toLowerCase();
  if (!ALLOWED_IMAGE_FORMATS.includes(format)) {
    await destroyCloudinaryAsset(publicId).catch(() => {
    });
    throw new ApiError(400, "INVALID_FORMAT", "Only JPEG, PNG, and WebP images are allowed.");
  }
  if (typeof data.bytes !== "number" || data.bytes <= 0 || data.bytes > MAX_IMAGE_BYTES) {
    await destroyCloudinaryAsset(publicId).catch(() => {
    });
    throw new ApiError(
      400,
      "IMAGE_TOO_LARGE",
      "Image exceeds the 200 KB maximum size and was removed."
    );
  }
  return {
    publicId: data.public_id,
    secureUrl: data.secure_url,
    bytes: data.bytes,
    format,
    width: Math.max(1, Number(data.width || 1080)),
    height: Math.max(1, Number(data.height || 1080))
  };
}
async function destroyCloudinaryAsset(publicId) {
  const { cloudName, apiKey } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1e3);
  const signature = signCloudinaryParams({
    invalidate: "true",
    public_id: publicId,
    timestamp
  });
  const body = new URLSearchParams({
    public_id: publicId,
    timestamp: String(timestamp),
    api_key: apiKey,
    invalidate: "true",
    signature
  });
  await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, {
    method: "POST",
    body,
    signal: AbortSignal.timeout(6e3)
  });
}

// api/lib/rateLimit.ts
import crypto2 from "node:crypto";
var buckets = /* @__PURE__ */ new Map();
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
  const hashedKey = `mt:rl:${crypto2.createHash("sha256").update(key).digest("hex").slice(0, 32)}`;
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
  const docId = crypto2.createHash("sha256").update(key).digest("hex").slice(0, 32);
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
  return crypto2.createHash("sha256").update(`2fa:${scope}:${id}`).digest("hex").slice(0, 32);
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

// api/lib/routePolicy.ts
var ROUTE_POLICIES = [
  { id: "health", method: "GET", pattern: "/health", access: "public", description: "Liveness probe" },
  { id: "app_config_get", method: "GET", pattern: "/app-config", access: "public", description: "Cached public app configuration" },
  { id: "feed_public_get", method: "GET", pattern: "/feed/public", access: "public", description: "Edge-cached page 1 approved Home feed posts" },
  { id: "reels_public_get", method: "GET", pattern: "/reels/public", access: "public", description: "Edge-cached page 1 active Reels" },
  { id: "version_get", method: "GET", pattern: "/version", access: "public", description: "Cached latest version check" },
  { id: "session_post", method: "POST", pattern: "/session", access: "auth", description: "Bootstrap session, sync verified claims & quotas" },
  { id: "uploads_sign", method: "POST", pattern: "/uploads/sign", access: "auth", description: "Sign Cloudinary photo upload within quota" },
  { id: "posts_create", method: "POST", pattern: "/posts", access: "auth", description: "Finalize image post after server Cloudinary check" },
  { id: "posts_text_create", method: "POST", pattern: "/posts/text", access: "auth", description: "Create formatted text post within quota" },
  { id: "posts_bulk", method: "POST", pattern: "/posts/bulk", access: "staff_2fa", description: "Bulk moderate or delete posts (per-action permission enforced)" },
  { id: "posts_delete", method: "DELETE", pattern: "/posts/:id", access: "auth", permission: "canDeletePosts", description: "Delete own post OR staff cross-user delete with 2FA" },
  { id: "posts_moderate", method: "POST", pattern: "/posts/:id/moderate", access: "staff_2fa", permission: "canModeratePosts", description: "Approve/reject post" },
  { id: "posts_comments_get", method: "GET", pattern: "/posts/:id/comments", access: "auth", description: "List comments (approved or author; unapproved staff read requires 2FA)" },
  { id: "posts_comments_post", method: "POST", pattern: "/posts/:id/comments", access: "auth", description: "Create comment (approved or author; unapproved staff comment requires 2FA)" },
  { id: "posts_comments_delete", method: "DELETE", pattern: "/posts/:id/comments/:cid", access: "auth", description: "Delete own/post comment OR staff delete with 2FA" },
  { id: "likes_toggle", method: "POST", pattern: "/likes/toggle", access: "auth", description: "Server fallback for RTDB like toggle" },
  { id: "reels_mine", method: "GET", pattern: "/reels/mine", access: "auth", description: "List user submitted Shorts (max 10/page)" },
  { id: "reels_user_check", method: "POST", pattern: "/reels/user-check", access: "auth", description: "Check YouTube Shorts eligibility" },
  { id: "reels_user_submit", method: "POST", pattern: "/reels/user-submit", access: "auth", description: "Submit YouTube Shorts within quota" },
  { id: "reels_check", method: "POST", pattern: "/reels/check", access: "staff_2fa", permission: "canUploadReels", description: "Staff YouTube embed check" },
  { id: "reels_create", method: "POST", pattern: "/reels", access: "staff_2fa", permission: "canUploadReels", description: "Staff direct Reels publish" },
  { id: "reels_bulk", method: "POST", pattern: "/reels/bulk", access: "staff_2fa", description: "Bulk moderate, hide/show, or delete Reels" },
  { id: "reels_moderate", method: "POST", pattern: "/reels/:id/moderate", access: "staff_2fa", permission: "canModerateReels", description: "Approve/reject Short" },
  { id: "reels_patch", method: "PATCH", pattern: "/reels/:id", access: "staff_2fa", permission: "canModerateReels", description: "Toggle Reel active state" },
  { id: "reels_delete", method: "DELETE", pattern: "/reels/:id", access: "staff_2fa", permission: "canDeleteReels", description: "Delete Reel permanently" },
  { id: "reports_create", method: "POST", pattern: "/reports", access: "auth", description: "Report post or Reel" },
  { id: "reports_bulk", method: "POST", pattern: "/reports/bulk", access: "staff_2fa", permission: "canResolveReports", description: "Bulk resolve/remove reported content" },
  { id: "reports_resolve", method: "POST", pattern: "/reports/:id/resolve", access: "staff_2fa", permission: "canResolveReports", description: "Resolve single report" },
  { id: "reel_error_post", method: "POST", pattern: "/reels/error", access: "auth", description: "Log unplayable YouTube embed telemetry" },
  { id: "staff_badges", method: "GET", pattern: "/staff-badges", access: "public", description: "Edge-cached uid -> role map for verified ticks" },
  { id: "contact_post", method: "POST", pattern: "/contact", access: "auth", description: "Submit urgent support contact message" },
  { id: "account_delete", method: "DELETE", pattern: "/account", access: "auth", recentAuth: true, description: "Delete own active non-superadmin account" },
  { id: "admin_user_request", method: "POST", pattern: "/admin/user-request", access: "auth", description: "User requests admin role with phone verification" },
  { id: "admin_requests_post", method: "POST", pattern: "/admin/requests", access: "staff_2fa", permission: "canRequestAdmins", description: "Admin nominates another admin" },
  { id: "admin_requests_decision", method: "POST", pattern: "/admin/requests/:id/decision", access: "superadmin_2fa", recentAuth: true, description: "Approve or reject admin request" },
  { id: "admin_invites_get", method: "GET", pattern: "/admin/invites", access: "superadmin_2fa", description: "List pending admin invites" },
  { id: "admin_appoint", method: "POST", pattern: "/admin/appoint", access: "superadmin_2fa", recentAuth: true, description: "Appoint or pre-approve admin" },
  { id: "admin_revoke", method: "POST", pattern: "/admin/revoke", access: "superadmin_2fa", recentAuth: true, description: "Revoke admin access & clear tokens/ticks" },
  { id: "admin_permissions", method: "POST", pattern: "/admin/permissions", access: "superadmin_2fa", recentAuth: true, description: "Update granular admin permissions" },
  { id: "admin_history", method: "GET", pattern: "/admin/history", access: "superadmin_2fa", description: "List admin appointment/revocation history" },
  { id: "admin_users", method: "GET", pattern: "/admin/users", access: "staff_2fa", permission: "canViewUsers", description: "Paginated member directory" },
  { id: "admin_user_suspend", method: "POST", pattern: "/admin/users/:uid/suspend", access: "superadmin_2fa", recentAuth: true, description: "Suspend or unsuspend a user" },
  { id: "admin_contacts", method: "GET", pattern: "/admin/contacts", access: "superadmin_2fa", description: "List urgent user contact messages" },
  // Mandatory 2FA-enforced Admin Read Routes (eliminating direct Firestore 2FA bypasses)
  { id: "admin_overview", method: "GET", pattern: "/admin/overview", access: "staff_2fa", description: "Admin overview counts behind 2FA" },
  { id: "admin_posts_list", method: "GET", pattern: "/admin/posts", access: "staff_2fa", description: "Admin posts moderation queue behind 2FA" },
  { id: "admin_reels_list", method: "GET", pattern: "/admin/reels", access: "staff_2fa", description: "Admin reels moderation queue behind 2FA" },
  { id: "admin_reports_list", method: "GET", pattern: "/admin/reports", access: "staff_2fa", permission: "canResolveReports", description: "Admin reports list behind 2FA" },
  { id: "admin_reports_target_get", method: "GET", pattern: "/admin/reports/target", access: "staff_2fa", description: "Inspect reported post or Reel details behind 2FA" },
  { id: "admin_reel_errors_list", method: "GET", pattern: "/admin/reel-errors", access: "staff_2fa", description: "Admin playback error summary behind 2FA" },
  { id: "admin_roles_list", method: "GET", pattern: "/admin/roles", access: "superadmin_2fa", description: "Superadmin staff roster behind 2FA" },
  { id: "admin_requests_list", method: "GET", pattern: "/admin/requests", access: "staff_2fa", description: "Admin requests list behind 2FA" },
  { id: "admin_audit_log", method: "GET", pattern: "/admin/audit-log", access: "superadmin_2fa", description: "Superadmin audit log behind 2FA" },
  // 2FA Setup, Enable, Verify, Disable, Superadmin Reset
  { id: "admin_2fa_setup", method: "POST", pattern: "/admin/2fa/setup", access: "staff_enrollment", recentAuth: true, description: "Initialize Google Authenticator secret" },
  { id: "admin_2fa_enable", method: "POST", pattern: "/admin/2fa/enable", access: "staff_enrollment", recentAuth: true, description: "Verify first OTP code, activate 2FA & issue hashed backup codes" },
  { id: "admin_2fa_verify", method: "POST", pattern: "/admin/2fa/verify", access: "staff_enrollment", description: "Verify OTP or one-time backup code for 2FA session proof" },
  { id: "admin_2fa_logout", method: "POST", pattern: "/admin/2fa/logout", access: "public", description: "Clear current device Admin 2FA cookie cleanly" },
  { id: "admin_2fa_disable", method: "POST", pattern: "/admin/2fa/disable", access: "staff_2fa", recentAuth: true, description: "Disable 2FA after valid 2FA + step-up OTP" },
  { id: "admin_2fa_reset", method: "POST", pattern: "/admin/2fa/reset", access: "superadmin_2fa", recentAuth: true, description: "Superadmin-assisted 2FA reset for locked-out admin" },
  // App Config & Pinning
  { id: "admin_app_config_put", method: "PUT", pattern: "/admin/app-config", access: "staff_2fa", permission: "canManagePopups", description: "Overwrite full public broadcast configuration" },
  { id: "admin_app_config_patch", method: "PATCH", pattern: "/admin/app-config", access: "staff_2fa", permission: "canManagePopups", description: "Patch individual public broadcast section" },
  { id: "admin_pin", method: "POST", pattern: "/admin/pin", access: "staff_2fa", permission: "canManagePopups", description: "Pin, unpin, or reorder featured posts/Reels" }
];
function matchRoutePolicy(method, segments) {
  const m = method.toUpperCase();
  for (const policy of ROUTE_POLICIES) {
    if (policy.method !== m) continue;
    const pSegs = policy.pattern.replace(/^\/+/, "").split("/").filter(Boolean);
    if (pSegs.length !== segments.length) continue;
    let matches = true;
    for (let i = 0; i < pSegs.length; i++) {
      if (!pSegs[i].startsWith(":") && pSegs[i] !== segments[i]) {
        matches = false;
        break;
      }
    }
    if (matches) return policy;
  }
  return null;
}

// api/lib/totp.ts
import crypto3 from "node:crypto";
var BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
var BACKUP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var TOTP_STEP_SEC = 30;
var TOTP_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1e3;
var TOTP_RENEW_AFTER_MS = 24 * 60 * 60 * 1e3;
function deriveKeyFromRaw(rawKey, versionTag) {
  if (versionTag === "legacy") {
    return crypto3.createHash("sha256").update(`muslimtube:totp-enc:${rawKey}`).digest();
  }
  return crypto3.createHash("sha256").update(`muslimtube:totp-enc:${versionTag}:${rawKey}`).digest();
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
  return crypto3.createHash("sha256").update(`muslimtube:totp-sess:v2:${totpSessionSecret}`).digest();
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
function generateTotpSecret() {
  const raw = crypto3.randomBytes(20);
  return { raw, base32: encodeBase32(raw) };
}
function encryptTotpSecret(rawSecret, aadUid) {
  const key = deriveEncryptionKey();
  const iv = crypto3.randomBytes(12);
  const cipher = crypto3.createCipheriv("aes-256-gcm", key, iv);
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
    const decipher = crypto3.createDecipheriv("aes-256-gcm", key, iv);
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
  const hmac = crypto3.createHmac("sha1", secret).update(counterBuf).digest();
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
    if (expected.length === cleanBuf.length && crypto3.timingSafeEqual(expected, cleanBuf)) {
      return { ok: true, step: candidateStep };
    }
  }
  return { ok: false };
}
function generateBackupCodes(count = 8) {
  const plaintextCodes = [];
  const hashedEntries = [];
  for (let i = 0; i < count; i++) {
    const rnd = crypto3.randomBytes(8);
    let raw = "";
    for (let j = 0; j < 8; j++) {
      raw += BACKUP_ALPHABET[rnd[j] % BACKUP_ALPHABET.length];
    }
    const display = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    const salt = crypto3.randomBytes(16).toString("hex");
    const hash = crypto3.scryptSync(raw, salt, 32).toString("hex");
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
    const candidateHash = crypto3.scryptSync(normalized, entry.salt, 32);
    const expectedHash = Buffer.from(entry.hash, "hex");
    if (candidateHash.length === expectedHash.length && crypto3.timingSafeEqual(candidateHash, expectedHash) && matchedIndex === -1) {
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
  return crypto3.createHash("sha256").update(raw).digest("hex").slice(0, 24);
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
  const sig = crypto3.createHmac("sha256", deriveSessionHmacKey()).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${sig}`;
}
function verifyAdmin2faTokenWithInfo(token, expected, nowMs = Date.now()) {
  if (!token) return { ok: false, shouldRenew: false };
  const parts = token.trim().split(".");
  if (parts.length !== 2) return { ok: false, shouldRenew: false };
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return { ok: false, shouldRenew: false };
  const expectedSig = crypto3.createHmac("sha256", deriveSessionHmacKey()).update(encodedPayload).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto3.timingSafeEqual(sigBuf, expectedBuf)) {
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

// api/lib/youtube.ts
var YT_CACHE_TTL_MS = 24 * 60 * 60 * 1e3;
var ytMetaCache = /* @__PURE__ */ new Map();
async function checkYouTubeVideos(youtubeIds, options) {
  const uniqueIds = Array.from(new Set(youtubeIds)).slice(0, 50);
  if (uniqueIds.length === 0) return [];
  const db = getAdminDb();
  const now = Date.now();
  const memMissIds = [];
  for (const id of uniqueIds) {
    const cached = ytMetaCache.get(id);
    if (!cached || cached.expiresAt <= now) {
      memMissIds.push(id);
    }
  }
  const uncachedIds = [];
  if (memMissIds.length > 0) {
    try {
      const refs = memMissIds.map((id) => db.collection("ytCache").doc(id));
      const snaps = await db.getAll(...refs);
      for (let i = 0; i < memMissIds.length; i++) {
        const id = memMissIds[i];
        const snap = snaps[i];
        const data = snap?.exists ? snap.data() : void 0;
        if (data && typeof data.expiresAt === "number" && data.expiresAt > now) {
          ytMetaCache.set(id, data);
        } else {
          uncachedIds.push(id);
        }
      }
    } catch {
      uncachedIds.push(...memMissIds);
    }
  }
  if (uncachedIds.length > 0) {
    const { youtubeApiKey, killSwitchYoutube } = getServerEnv();
    if (killSwitchYoutube) {
      throw new ApiError(
        503,
        "SERVICE_DISABLED",
        "YouTube Reel checks are temporarily paused by an administrator."
      );
    }
    const params = new URLSearchParams({
      part: "snippet,status,contentDetails",
      id: uncachedIds.join(","),
      key: youtubeApiKey
    });
    const response = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params.toString()}`, {
      signal: AbortSignal.timeout(6e3)
    });
    if (!response.ok) {
      throw new ApiError(502, "YOUTUBE_API_ERROR", "Failed to query YouTube Data API.");
    }
    const payload = await response.json();
    const byId = /* @__PURE__ */ new Map();
    for (const item of payload.items ?? []) {
      byId.set(item.id, item);
    }
    if (ytMetaCache.size > 500) {
      ytMetaCache.clear();
    }
    for (const id of uncachedIds) {
      const item = byId.get(id);
      if (!item) {
        ytMetaCache.set(id, {
          found: false,
          title: "",
          channelTitle: "YouTube",
          thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          durationSec: 0,
          embeddable: false,
          privacyStatus: "unknown",
          expiresAt: now + YT_CACHE_TTL_MS
        });
      } else {
        const durationSec = item.contentDetails?.duration ? parseIso8601Duration(item.contentDetails.duration) : 0;
        const thumbnailUrl = item.snippet?.thumbnails?.high?.url ?? item.snippet?.thumbnails?.medium?.url ?? item.snippet?.thumbnails?.default?.url ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
        ytMetaCache.set(id, {
          found: true,
          title: item.snippet?.title ?? "Untitled video",
          channelTitle: item.snippet?.channelTitle ?? "YouTube",
          thumbnailUrl,
          durationSec,
          embeddable: item.status?.embeddable === true,
          privacyStatus: item.status?.privacyStatus ?? "unknown",
          expiresAt: now + YT_CACHE_TTL_MS
        });
      }
    }
    try {
      const batch = db.batch();
      for (const id of uncachedIds) {
        const entry = ytMetaCache.get(id);
        if (entry) {
          batch.set(db.collection("ytCache").doc(id), entry);
        }
      }
      await batch.commit().catch(() => {
      });
    } catch {
    }
  }
  const existingSet = /* @__PURE__ */ new Set();
  for (let i = 0; i < uniqueIds.length; i += 30) {
    const slice = uniqueIds.slice(i, i + 30);
    const snap = await db.collection("reels").where("youtubeId", "in", slice).select("youtubeId").get();
    for (const doc of snap.docs) {
      const yid = doc.data()?.youtubeId;
      if (typeof yid === "string") existingSet.add(yid);
    }
  }
  return uniqueIds.map((id) => {
    const meta = ytMetaCache.get(id);
    if (!meta || !meta.found) {
      return {
        youtubeId: id,
        ok: false,
        reason: "Video not found or private."
      };
    }
    const { embeddable, privacyStatus, thumbnailUrl, durationSec, title, channelTitle } = meta;
    const isPublicOrUnlisted = privacyStatus === "public" || privacyStatus === "unlisted";
    const duplicate = existingSet.has(id);
    const isShortDuration = durationSec > 0 && durationSec <= MAX_SHORT_DURATION_SEC;
    let reason;
    if (!embeddable) {
      reason = "Embedding is disabled by the creator \u2014 cannot be played in MuslimTube.";
    } else if (!isPublicOrUnlisted) {
      reason = `Video is ${privacyStatus}.`;
    } else if (options?.shortsOnly && !isShortDuration) {
      reason = durationSec === 0 ? "Livestreams and videos without duration are not allowed. Submit YouTube Shorts only." : `Video is ${durationSec}s long. Only YouTube Shorts (\u2264 ${MAX_SHORT_DURATION_SEC}s) are allowed.`;
    } else if (duplicate) {
      reason = "Already added to MuslimTube Reels.";
    }
    return {
      youtubeId: id,
      ok: embeddable && isPublicOrUnlisted && !duplicate && (!options?.shortsOnly || isShortDuration),
      reason,
      title,
      channelTitle,
      thumbnailUrl,
      durationSec,
      embeddable,
      privacyStatus,
      duplicate
    };
  });
}

// api/[...route].ts
var SESSION_CACHE_TTL_MS = 2e4;
var sessionCache = /* @__PURE__ */ new Map();
function invalidateSessionCache(uid) {
  if (!uid) return;
  sessionCache.delete(uid);
}
var STAFF_BADGES_CACHE_TTL_MS = 6e4;
var staffBadgesCache = null;
function invalidateStaffBadgesCache() {
  staffBadgesCache = null;
}
var PUBLIC_FEED_CACHE_TTL_MS = 2e4;
var publicFeedCache = null;
function invalidatePublicFeedCache() {
  publicFeedCache = null;
}
var PUBLIC_REELS_CACHE_TTL_MS = 2e4;
var publicReelsCache = null;
function invalidatePublicReelsCache() {
  publicReelsCache = null;
}
var APP_CONFIG_CACHE_TTL_MS = 6e4;
var appConfigCache = null;
async function saveAppConfigEverywhere(nextConfig) {
  await Promise.all([
    getAdminDb().collection("appConfig").doc("public").set(nextConfig),
    getAdminRtdb().ref("appConfig/public").set(nextConfig).catch(() => {
    })
  ]);
  appConfigCache = { config: nextConfig, expiresAt: Date.now() + APP_CONFIG_CACHE_TTL_MS };
}
function normalizePinArrays(idsInput, legacySingle) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  if (Array.isArray(idsInput)) {
    for (const raw of idsInput) {
      if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          out.push(trimmed);
        }
      }
    }
  }
  if (typeof legacySingle === "string" && legacySingle.trim() && !seen.has(legacySingle.trim())) {
    out.unshift(legacySingle.trim());
  }
  return out.slice(0, 15);
}
async function getCachedAppConfig() {
  const now = Date.now();
  if (appConfigCache && appConfigCache.expiresAt > now) {
    return appConfigCache.config;
  }
  const snap = await getAdminDb().collection("appConfig").doc("public").get();
  const data = snap.exists ? snap.data() : {};
  const legacyPostPin = typeof data.pinnedPostId === "string" && data.pinnedPostId ? data.pinnedPostId : null;
  const legacyReelPin = typeof data.pinnedReelId === "string" && data.pinnedReelId ? data.pinnedReelId : null;
  const pinnedPostIds = normalizePinArrays(data.pinnedPostIds, legacyPostPin);
  const pinnedReelIds = normalizePinArrays(data.pinnedReelIds, legacyReelPin);
  const merged = {
    maintenance: {
      ...DEFAULT_APP_PUBLIC_CONFIG.maintenance,
      ...data.maintenance ?? {}
    },
    topBanner: {
      ...DEFAULT_APP_PUBLIC_CONFIG.topBanner,
      ...data.topBanner ?? {}
    },
    popupModal: {
      ...DEFAULT_APP_PUBLIC_CONFIG.popupModal,
      ...data.popupModal ?? {}
    },
    promoSlides: Array.isArray(data.promoSlides) ? data.promoSlides : [],
    promoSlidesEnabled: data.promoSlidesEnabled === true,
    fullScreenShowcase: {
      ...DEFAULT_APP_PUBLIC_CONFIG.fullScreenShowcase,
      ...data.fullScreenShowcase ?? {},
      slides: Array.isArray(data.fullScreenShowcase?.slides) ? data.fullScreenShowcase.slides : []
    },
    pinnedPostId: pinnedPostIds[0] ?? null,
    pinnedReelId: pinnedReelIds[0] ?? null,
    pinnedPostIds,
    pinnedReelIds,
    latestVersion: typeof data.latestVersion === "string" && data.latestVersion.trim() || (process.env.LATEST_APP_VERSION?.trim() || CURRENT_APP_VERSION).replace(/^v/i, ""),
    forceUpdate: data.forceUpdate === true,
    updateUrl: typeof data.updateUrl === "string" && data.updateUrl.trim() || process.env.APP_UPDATE_URL?.trim() || process.env.PUBLIC_BASE_URL?.trim() || "",
    releaseNotes: typeof data.releaseNotes === "string" && data.releaseNotes.trim() || process.env.APP_RELEASE_NOTES?.trim() || "Latest stability, design, and performance improvements.",
    updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : 0
  };
  appConfigCache = { config: merged, expiresAt: now + APP_CONFIG_CACHE_TTL_MS };
  return merged;
}
function resolvePublicAuthorName(role, rawName) {
  if (role === "superadmin") return OFFICIAL_SUPERADMIN_NAME;
  return rawName?.trim() || "MuslimTube Member";
}
async function recordAdminHistory(entry) {
  await getAdminDb().collection("adminHistory").add({
    action: entry.action,
    targetEmail: entry.targetEmail,
    ...entry.targetUid ? { targetUid: entry.targetUid } : {},
    actorEmail: entry.actorEmail,
    summary: entry.summary,
    createdAt: Date.now()
  }).catch(() => {
  });
}
var OVERVIEW_CACHE_TTL_MS = 3e4;
var overviewCache = null;
function invalidateOverviewCache() {
  overviewCache = null;
}
async function getStaffSecretData(uid) {
  const snap = await getAdminDb().collection("staffSecrets").doc(uid).get();
  return snap.exists ? snap.data() : null;
}
var activeResByReq = /* @__PURE__ */ new WeakMap();
function getHeaderAdmin2faToken(req) {
  const rawHeader = req.headers["x-admin-2fa"];
  if (typeof rawHeader === "string" && rawHeader.trim()) return rawHeader.trim();
  return getCookie(req, ADMIN_2FA_COOKIE_NAME);
}
function getRequestClientHash(req) {
  const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : "";
  const clientHeader = typeof req.headers["x-admin-client"] === "string" ? req.headers["x-admin-client"] : "";
  return computeClientFingerprint(ua, clientHeader);
}
async function requireAdminStepUp2FA(req, auth, clientIp) {
  const rawStepup = req.headers["x-admin-2fa-stepup"];
  const code = typeof rawStepup === "string" ? rawStepup.replace(/\D+/g, "").trim() : "";
  if (!/^\d{6}$/.test(code)) {
    throw new ApiError(
      403,
      "STEPUP_2FA_REQUIRED",
      "Enter your 6-digit Google Authenticator code to confirm this sensitive action."
    );
  }
  await assert2faNotLocked(auth.uid, clientIp);
  const db = getAdminDb();
  const secretRef = db.collection("staffSecrets").doc(auth.uid);
  const secretSnap = await secretRef.get();
  const secretData = secretSnap.exists ? secretSnap.data() : null;
  if (!secretData?.enabled || !secretData.encryptedSecret) {
    throw new ApiError(403, "TOTP_ENROLLMENT_REQUIRED", "Two-step verification must be active first.");
  }
  let secret;
  try {
    secret = decryptTotpSecret(secretData.encryptedSecret, auth.uid);
  } catch {
    throw new ApiError(
      409,
      "TOTP_KEY_MISMATCH",
      'Your saved 2-step verification secret does not match the server encryption key. Delete your doc in Firestore "staffSecrets" (or set TOTP_ENCRYPTION_KEY_PREVIOUS) and re-enroll.'
    );
  }
  const verification = verifyTotpCode(secret, code, Date.now(), secretData.lastUsedStep);
  if (!verification.ok) {
    await record2faFailure(auth.uid, clientIp);
    throw new ApiError(400, "INVALID_2FA_CODE", "Verification code invalid or already used.");
  }
  await Promise.all([
    secretRef.update({ lastUsedStep: verification.step, updatedAt: Date.now() }),
    clear2faFailures(auth.uid, clientIp)
  ]);
}
async function requireAdminWith2FA(req, optionsOrSuperOnly = false) {
  const opts = typeof optionsOrSuperOnly === "boolean" ? { superOnly: optionsOrSuperOnly } : optionsOrSuperOnly;
  const res = activeResByReq.get(req);
  let auth;
  try {
    auth = await requireStaff(req);
  } catch (err) {
    if (res) clearAdmin2faCookie(req, res);
    throw err;
  }
  if (opts.superOnly && auth.role !== "superadmin") {
    throw new ApiError(403, "FORBIDDEN", "Superadmin access is required.");
  }
  const db = getAdminDb();
  const [roleSnap, userSnap, secretSnap] = await Promise.all([
    auth.role === "admin" ? db.collection("roles").doc(auth.uid).get() : Promise.resolve(null),
    db.collection("users").doc(auth.uid).get(),
    db.collection("staffSecrets").doc(auth.uid).get()
  ]);
  if (userSnap.exists && userSnap.data()?.suspended === true) {
    if (res) clearAdmin2faCookie(req, res);
    throw new ApiError(403, "ACCOUNT_SUSPENDED", "Your account is suspended.");
  }
  if (auth.role === "admin" && (!roleSnap?.exists || roleSnap.data()?.role !== "admin")) {
    if (res) clearAdmin2faCookie(req, res);
    throw new ApiError(403, "FORBIDDEN", "Admin privileges have been revoked.");
  }
  const permissions = resolveAdminPermissions(
    auth.role,
    roleSnap?.exists ? roleSnap.data()?.permissions : void 0
  );
  if (opts.permission && auth.role !== "superadmin" && !permissions[opts.permission]) {
    throw new ApiError(
      403,
      "FORBIDDEN_PERMISSION",
      "Superadmin has not enabled this permission for your admin account."
    );
  }
  const secretData = secretSnap.exists ? secretSnap.data() : null;
  if (!secretData?.enabled) {
    if (res) clearAdmin2faCookie(req, res);
    throw new ApiError(
      403,
      "TOTP_ENROLLMENT_REQUIRED",
      "Two-step verification must be set up with Google Authenticator before using Admin controls."
    );
  }
  const token = getHeaderAdmin2faToken(req);
  const check = verifyAdmin2faTokenWithInfo(token, {
    uid: auth.uid,
    authTime: auth.authTime,
    role: auth.role,
    sessionVersion: Number(secretData.sessionVersion || 1),
    clientHash: getRequestClientHash(req)
  });
  if (!check.ok) {
    if (res) clearAdmin2faCookie(req, res);
    throw new ApiError(
      403,
      "TOTP_REQUIRED",
      "Google Authenticator verification is required for this admin session."
    );
  }
  if (check.shouldRenew && res) {
    const freshToken = signAdmin2faToken({
      uid: auth.uid,
      authTime: auth.authTime,
      role: auth.role,
      sessionVersion: Number(secretData.sessionVersion || 1),
      clientHash: getRequestClientHash(req)
    });
    setAdmin2faCookie(req, res, freshToken);
    if (typeof req.headers["x-admin-2fa"] === "string") {
      res.setHeader("X-Admin-2FA-Refresh", freshToken);
    }
  }
  return { ...auth, permissions };
}
function getPathSegments(req) {
  const rawUrl = req.url ?? "/";
  if (rawUrl.length > 2048 || rawUrl.includes("\0")) {
    throw new ApiError(400, "INVALID_URL", "Malformed request path.");
  }
  let url;
  try {
    url = new URL(rawUrl, "https://localhost");
  } catch {
    throw new ApiError(400, "INVALID_URL", "Malformed request URL.");
  }
  const trimmed = url.pathname.replace(/^\/api\/?/, "").replace(/\/+$/, "");
  if (!trimmed) return [];
  try {
    const rawSegs = trimmed.split("/").filter(Boolean);
    return rawSegs.map((s) => decodeURIComponent(s));
  } catch {
    throw new ApiError(400, "INVALID_URL", "Malformed URL encoding.");
  }
}
function sendJsonWithEtag(req, res, payload, cacheControl) {
  const body = JSON.stringify(payload);
  const etag = `"${crypto4.createHash("sha1").update(body).digest("base64url")}"`;
  res.setHeader("Cache-Control", cacheControl);
  res.setHeader("ETag", etag);
  const ifNoneMatch = typeof req.headers["if-none-match"] === "string" ? req.headers["if-none-match"] : "";
  if (ifNoneMatch === etag) {
    res.status(304).end();
    return;
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.status(200).send(body);
}
function getDailyLimitForRole(role, kind = "image") {
  if (kind === "text") {
    return role === "admin" || role === "superadmin" ? STAFF_DAILY_TEXT_LIMIT : USER_DAILY_TEXT_LIMIT;
  }
  if (kind === "reel") {
    return role === "admin" || role === "superadmin" ? STAFF_DAILY_REEL_LIMIT : USER_DAILY_REEL_LIMIT;
  }
  return role === "admin" || role === "superadmin" ? STAFF_DAILY_POST_LIMIT : USER_DAILY_POST_LIMIT;
}
function computeRollingLimit(recentRaw, role, now = Date.now(), kind = "image") {
  const dailyLimit = getDailyLimitForRole(role, kind);
  const cutoff = now - ROLLING_WINDOW_MS;
  const recent = Array.isArray(recentRaw) ? recentRaw.filter((ts) => typeof ts === "number" && ts > cutoff).sort((a, b) => a - b) : [];
  const remainingToday = Math.max(0, dailyLimit - recent.length);
  const nextAvailableAt = remainingToday === 0 && recent.length > 0 ? recent[0] + ROLLING_WINDOW_MS : null;
  return { recent, dailyLimit, remainingToday, nextAvailableAt };
}
function toUtcDayKey(ms) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function addUtcDays(dayKey, delta) {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return toUtcDayKey(dt.getTime());
}
function computeApprovedPostStreak(approvedTimestamps, now = Date.now()) {
  const daySet = new Set(approvedTimestamps.map((ts) => toUtcDayKey(ts)));
  const todayKey = toUtcDayKey(now);
  const yesterdayKey = addUtcDays(todayKey, -1);
  const postedToday = daySet.has(todayKey);
  const utcDay = new Date(now).getUTCDay();
  const monOffset = (utcDay + 6) % 7;
  const mondayKey = addUtcDays(todayKey, -monOffset);
  const weekDays = [];
  for (let i = 0; i < 7; i++) {
    weekDays.push(daySet.has(addUtcDays(mondayKey, i)));
  }
  let current = 0;
  let cursor = postedToday ? todayKey : daySet.has(yesterdayKey) ? yesterdayKey : null;
  while (cursor && daySet.has(cursor)) {
    current += 1;
    cursor = addUtcDays(cursor, -1);
  }
  const sortedDays = Array.from(daySet).sort();
  let longest = 0;
  let run = 0;
  let prevDay = null;
  for (const day of sortedDays) {
    if (prevDay && addUtcDays(prevDay, 1) === day) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prevDay = day;
  }
  return { current, longest, postedToday, weekDays };
}
async function deletePostAndAssets(postId) {
  const db = getAdminDb();
  const rtdb = getAdminRtdb();
  const postRef = db.collection("posts").doc(postId);
  const snap = await postRef.get();
  if (!snap.exists) {
    throw new ApiError(404, "POST_NOT_FOUND", "Post not found.");
  }
  const data = snap.data();
  const commentsSnap = await postRef.collection("comments").get();
  if (!commentsSnap.empty) {
    for (let i = 0; i < commentsSnap.docs.length; i += 400) {
      const batch = db.batch();
      commentsSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await postRef.delete();
  const tasks = [
    rtdb.ref(`likes/${postId}`).remove().catch(() => {
    }),
    rtdb.ref(`likeCounts/${postId}`).remove().catch(() => {
    })
  ];
  if (data.publicId) {
    tasks.push(destroyCloudinaryAsset(data.publicId).catch(() => {
    }));
  }
  await Promise.all(tasks);
  return { publicId: data.publicId };
}
async function handler(req, res) {
  activeResByReq.set(req, res);
  try {
    if (!applyCors(req, res)) return;
    const method = (req.method ?? "GET").toUpperCase();
    const segments = getPathSegments(req);
    const route = `/${segments.join("/")}`;
    const policy = matchRoutePolicy(method, segments);
    if (!policy) {
      throw new ApiError(404, "NOT_FOUND", "Route not found.");
    }
    const serverEnv = getServerEnv();
    if (serverEnv.killSwitchReadOnly && method !== "GET" && policy.id !== "session_post" && !policy.pattern.startsWith("/admin/2fa")) {
      throw new ApiError(
        503,
        "READ_ONLY_MODE",
        "Write operations are temporarily paused for maintenance."
      );
    }
    if (serverEnv.killSwitchUploads && (policy.id === "uploads_sign" || policy.id === "posts_create" || policy.id === "posts_text_create" || policy.id === "reels_user_submit")) {
      throw new ApiError(
        503,
        "UPLOADS_DISABLED",
        "New uploads are temporarily paused by an administrator."
      );
    }
    const clientIp = getClientIp(req);
    if (method === "GET" && route === "/health") {
      enforceRateLimit(clientIp, "health_ip", 120, 6e4);
      res.status(200).json({ ok: true, timestamp: Date.now() });
      return;
    }
    if (method === "GET" && route === "/app-config") {
      enforceRateLimit(clientIp, "app_config_ip", 120, 6e4);
      const config = await getCachedAppConfig();
      sendJsonWithEtag(req, res, config, "public, max-age=15, s-maxage=30, stale-while-revalidate=120");
      return;
    }
    if (method === "GET" && route === "/feed/public") {
      enforceRateLimit(clientIp, "public_feed_ip", 120, 6e4);
      const now = Date.now();
      if (publicFeedCache && publicFeedCache.expiresAt > now) {
        sendJsonWithEtag(
          req,
          res,
          publicFeedCache.payload,
          "public, max-age=10, s-maxage=25, stale-while-revalidate=90"
        );
        return;
      }
      const snap = await getAdminDb().collection("posts").where("status", "==", "approved").orderBy("createdAt", "desc").limit(13).get();
      const hasMore = snap.docs.length > 12;
      const sliced = snap.docs.slice(0, 12);
      const posts = sliced.map((d) => ({
        id: d.id,
        ...d.data()
      }));
      const last = posts[posts.length - 1];
      const nextCursor = typeof last?.createdAt === "number" ? last.createdAt : null;
      const payload = { posts, hasMore, nextCursor };
      publicFeedCache = { payload, expiresAt: now + PUBLIC_FEED_CACHE_TTL_MS };
      sendJsonWithEtag(
        req,
        res,
        payload,
        "public, max-age=10, s-maxage=25, stale-while-revalidate=90"
      );
      return;
    }
    if (method === "GET" && route === "/reels/public") {
      enforceRateLimit(clientIp, "public_reels_ip", 120, 6e4);
      const now = Date.now();
      if (publicReelsCache && publicReelsCache.expiresAt > now) {
        sendJsonWithEtag(
          req,
          res,
          publicReelsCache.payload,
          "public, max-age=10, s-maxage=25, stale-while-revalidate=90"
        );
        return;
      }
      const db = getAdminDb();
      const snap = await db.collection("reels").where("active", "==", true).orderBy("createdAt", "desc").limit(11).get();
      const hasMore = snap.docs.length > 10;
      const sliced = snap.docs.slice(0, 10);
      const subUids = Array.from(
        new Set(
          sliced.map((d) => String(d.data()?.submittedBy || d.data()?.createdBy || "")).filter(Boolean)
        )
      );
      const userMap = /* @__PURE__ */ new Map();
      if (subUids.length > 0) {
        const [userSnaps, roleSnaps] = await Promise.all([
          db.getAll(...subUids.map((uid) => db.collection("users").doc(uid)), {
            fieldMask: ["name", "role"]
          }),
          db.getAll(...subUids.map((uid) => db.collection("roles").doc(uid)), {
            fieldMask: ["role"]
          })
        ]);
        for (let i = 0; i < subUids.length; i++) {
          const uData = userSnaps[i]?.exists ? userSnaps[i].data() : void 0;
          const rData = roleSnaps[i]?.exists ? roleSnaps[i].data() : void 0;
          const effRole = rData?.role ?? uData?.role;
          userMap.set(subUids[i], { name: uData?.name, role: effRole });
        }
      }
      const reels = sliced.map((d) => {
        const raw = d.data();
        const subUid = String(raw.submittedBy || raw.createdBy || "");
        const meta = userMap.get(subUid);
        const rawRole = raw.submittedByRole;
        const effectiveRole = meta?.role === "superadmin" || rawRole === "superadmin" ? "superadmin" : meta?.role === "admin" || rawRole === "admin" ? "admin" : "user";
        const storedName = typeof raw.submittedByName === "string" ? raw.submittedByName.trim() : "";
        const ytChannel = typeof raw.channelTitle === "string" ? raw.channelTitle.trim() : "";
        const candidateName = meta?.name?.trim() || (storedName && storedName !== ytChannel ? storedName : "");
        const submittedByName = resolvePublicAuthorName(effectiveRole, candidateName || void 0);
        return {
          id: d.id,
          ...raw,
          submittedByName,
          submittedByRole: effectiveRole
        };
      });
      const last = reels[reels.length - 1];
      const nextCursor = typeof last?.createdAt === "number" ? last.createdAt : null;
      const payload = { reels, hasMore, nextCursor };
      publicReelsCache = { payload, expiresAt: now + PUBLIC_REELS_CACHE_TTL_MS };
      sendJsonWithEtag(
        req,
        res,
        payload,
        "public, max-age=10, s-maxage=25, stale-while-revalidate=90"
      );
      return;
    }
    if (method === "GET" && route === "/version") {
      enforceRateLimit(clientIp, "version_ip", 120, 6e4);
      const config = await getCachedAppConfig();
      sendJsonWithEtag(
        req,
        res,
        {
          currentServerVersion: CURRENT_APP_VERSION,
          latestVersion: config.latestVersion,
          forceUpdate: config.forceUpdate,
          updateUrl: config.updateUrl,
          releaseNotes: config.releaseNotes
        },
        "public, max-age=30, s-maxage=60, stale-while-revalidate=120"
      );
      return;
    }
    if (method === "POST" && route === "/session") {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, "session", 30, 6e4);
      const now = Date.now();
      const cachedEntry = sessionCache.get(auth.uid);
      if (cachedEntry && cachedEntry.expiresAt > now) {
        const cachedPayload = cachedEntry.payload;
        if (cachedPayload.role === "admin" || cachedPayload.role === "superadmin") {
          const secretData = await getStaffSecretData(auth.uid);
          const totpEnabled2 = secretData?.enabled === true;
          const headerToken = getHeaderAdmin2faToken(req);
          const check = verifyAdmin2faTokenWithInfo(headerToken, {
            uid: auth.uid,
            authTime: auth.authTime,
            role: cachedPayload.role,
            sessionVersion: Number(secretData?.sessionVersion || 1),
            clientHash: getRequestClientHash(req)
          });
          const totpVerified2 = totpEnabled2 && check.ok;
          if (totpVerified2 && check.shouldRenew) {
            const renewed = signAdmin2faToken({
              uid: auth.uid,
              authTime: auth.authTime,
              role: cachedPayload.role,
              sessionVersion: Number(secretData?.sessionVersion || 1),
              clientHash: getRequestClientHash(req)
            });
            setAdmin2faCookie(req, res, renewed);
          } else if (totpEnabled2 && !check.ok) {
            clearAdmin2faCookie(req, res);
          }
          res.status(200).json({ ...cachedPayload, totpEnabled: totpEnabled2, totpVerified: totpVerified2 });
          return;
        }
        res.status(200).json(cachedPayload);
        return;
      }
      const db = getAdminDb();
      const userSnap = await db.collection("users").doc(auth.uid).get();
      const verifiedGoogleName = typeof auth.token.name === "string" && auth.token.name.trim() ? auth.token.name.trim() : "";
      const displayName = (userSnap.exists ? userSnap.data()?.name : void 0) ?? (verifiedGoogleName || void 0);
      if (userSnap.exists && verifiedGoogleName && userSnap.data()?.verifiedName !== verifiedGoogleName) {
        await db.collection("users").doc(auth.uid).set({ verifiedName: verifiedGoogleName }, { merge: true }).catch(() => {
        });
      }
      const { role, roleUpdated } = await resolveAndSyncUserRole({
        uid: auth.uid,
        email: auth.email,
        emailVerified: auth.emailVerified,
        provider: auth.provider,
        currentRole: auth.role,
        displayName
      });
      if (roleUpdated) {
        invalidateStaffBadgesCache();
      }
      const userData = userSnap.exists ? userSnap.data() : void 0;
      const suspended = userData?.suspended === true;
      const suspendedSynced = userData?.suspendedSynced === true;
      if (suspended && !suspendedSynced) {
        const rtdb = getAdminRtdb();
        await Promise.race([
          rtdb.ref(`suspended/${auth.uid}`).set(true).catch(() => {
          }),
          new Promise((resolve) => setTimeout(resolve, 2500))
        ]);
        await db.collection("users").doc(auth.uid).set({ suspendedSynced: true }, { merge: true }).catch(() => {
        });
      } else if (!suspended && suspendedSynced) {
        const rtdb = getAdminRtdb();
        await Promise.race([
          rtdb.ref(`suspended/${auth.uid}`).remove().catch(() => {
          }),
          new Promise((resolve) => setTimeout(resolve, 2500))
        ]);
        await db.collection("users").doc(auth.uid).set({ suspendedSynced: false }, { merge: true }).catch(() => {
        });
      }
      const [limitsSnap, userPostsSnap, userAdminReqSnap] = await Promise.all([
        db.collection("userLimits").doc(auth.uid).get(),
        db.collection("posts").where("authorId", "==", auth.uid).where("status", "==", "approved").select("createdAt").get(),
        db.collection("adminRequests").where("requestedBy", "==", auth.uid).select("status", "phone", "createdAt", "source").get()
      ]);
      const limitData = limitsSnap.exists ? limitsSnap.data() : {};
      const { dailyLimit, remainingToday, nextAvailableAt } = computeRollingLimit(
        limitData?.recent,
        role,
        now,
        "image"
      );
      const {
        dailyLimit: dailyTextLimit,
        remainingToday: remainingTextToday,
        nextAvailableAt: nextTextAvailableAt
      } = computeRollingLimit(limitData?.recentText, role, now, "text");
      const {
        dailyLimit: dailyReelLimit,
        remainingToday: remainingReelsToday,
        nextAvailableAt: nextReelAvailableAt
      } = computeRollingLimit(limitData?.recentReels, role, now, "reel");
      const approvedTimestamps = userPostsSnap.docs.map((d) => d.data()?.createdAt).filter((ts) => typeof ts === "number");
      const streak = computeApprovedPostStreak(approvedTimestamps);
      const userAdminRequests = userAdminReqSnap.docs.map((d) => d.data()).filter((r) => r.source === "user" || typeof r.phone === "string").sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      const latestAdminReq = userAdminRequests[0];
      let totpEnabled = false;
      let totpVerified = false;
      let backupCodesRemaining = 0;
      let customPermissions;
      if (role === "admin" || role === "superadmin") {
        const [secretData, roleDocSnap] = await Promise.all([
          getStaffSecretData(auth.uid),
          role === "admin" ? db.collection("roles").doc(auth.uid).get() : Promise.resolve(null)
        ]);
        totpEnabled = secretData?.enabled === true;
        if (totpEnabled) {
          const headerToken = getHeaderAdmin2faToken(req);
          const check = verifyAdmin2faTokenWithInfo(headerToken, {
            uid: auth.uid,
            authTime: auth.authTime,
            role,
            sessionVersion: Number(secretData?.sessionVersion || 1),
            clientHash: getRequestClientHash(req)
          });
          totpVerified = check.ok;
          if (totpVerified && check.shouldRenew) {
            const renewed = signAdmin2faToken({
              uid: auth.uid,
              authTime: auth.authTime,
              role,
              sessionVersion: Number(secretData?.sessionVersion || 1),
              clientHash: getRequestClientHash(req)
            });
            setAdmin2faCookie(req, res, renewed);
          } else if (!check.ok) {
            clearAdmin2faCookie(req, res);
          }
          backupCodesRemaining = Array.isArray(secretData?.backupCodeHashes) ? secretData.backupCodeHashes.filter((b) => !b.used).length : 0;
        }
        if (suspended) {
          clearAdmin2faCookie(req, res);
          totpVerified = false;
        }
        customPermissions = roleDocSnap?.exists ? roleDocSnap.data()?.permissions : void 0;
      }
      const permissions = resolveAdminPermissions(role, customPermissions);
      const sessionPayload = {
        uid: auth.uid,
        email: auth.email,
        role,
        roleUpdated,
        suspended,
        remainingToday,
        dailyLimit,
        nextAvailableAt,
        remainingTextToday,
        dailyTextLimit,
        nextTextAvailableAt,
        remainingReelsToday,
        dailyReelLimit,
        nextReelAvailableAt,
        adminRequestStatus: latestAdminReq?.status ?? null,
        adminRequestPhone: latestAdminReq?.phone ?? null,
        streak,
        totpEnabled,
        totpVerified,
        ...role === "admin" || role === "superadmin" ? { permissions, backupCodesRemaining } : {}
      };
      if (sessionCache.size > 200) sessionCache.clear();
      sessionCache.set(auth.uid, {
        payload: { ...sessionPayload, roleUpdated: false, totpVerified: false },
        expiresAt: now + SESSION_CACHE_TTL_MS
      });
      res.status(200).json(sessionPayload);
      return;
    }
    if (method === "POST" && route === "/uploads/sign") {
      const auth = await requireAuth(req);
      const isStaff = auth.role === "admin" || auth.role === "superadmin";
      await enforceDistributedRateLimit(auth.uid, "uploads_sign", isStaff ? 120 : 15, 6e4);
      await assertNotSuspended(auth.uid);
      const db = getAdminDb();
      const limitsSnap = await db.collection("userLimits").doc(auth.uid).get();
      const { dailyLimit, remainingToday, nextAvailableAt } = computeRollingLimit(
        limitsSnap.exists ? limitsSnap.data()?.recent : [],
        auth.role
      );
      if (remainingToday <= 0 && nextAvailableAt) {
        throw new ApiError(
          429,
          "DAILY_LIMIT_REACHED",
          `You can post again in ${formatWaitDuration(nextAvailableAt)}.`,
          { nextAvailableAt }
        );
      }
      const { cloudName, apiKey } = getCloudinaryConfig();
      const folder = `muslimtube/posts/${auth.uid}`;
      const shortId = crypto4.randomBytes(8).toString("hex");
      const timestamp = Math.floor(Date.now() / 1e3);
      const transformation = "c_limit,w_1080,h_1350";
      const allowedFormats = "jpg,png,webp";
      const signature = signCloudinaryParams({
        allowed_formats: allowedFormats,
        folder,
        public_id: shortId,
        timestamp,
        transformation
      });
      res.status(200).json({
        cloudName,
        apiKey,
        timestamp,
        signature,
        folder,
        publicId: shortId,
        transformation,
        allowedFormats,
        remainingToday,
        dailyLimit
      });
      return;
    }
    if (method === "POST" && route === "/posts") {
      const auth = await requireAuth(req);
      const isStaff = auth.role === "admin" || auth.role === "superadmin";
      enforceRateLimit(auth.uid, "create_post", isStaff ? 120 : 10, 6e4);
      await assertNotSuspended(auth.uid);
      const body = parseBody(req, finalizePostSchema);
      const expectedPrefix = `muslimtube/posts/${auth.uid}/`;
      if (!body.publicId.startsWith(expectedPrefix)) {
        throw new ApiError(403, "FORBIDDEN_ASSET", "Asset must belong to your upload folder.");
      }
      const db = getAdminDb();
      const existingSnap = await db.collection("posts").where("publicId", "==", body.publicId).limit(1).get();
      if (!existingSnap.empty) {
        throw new ApiError(409, "DUPLICATE_ASSET", "This image has already been posted.");
      }
      const asset = await verifyCloudinaryAsset(body.publicId);
      if (asset.bytes > MAX_IMAGE_BYTES) {
        await destroyCloudinaryAsset(body.publicId).catch(() => {
        });
        throw new ApiError(400, "IMAGE_TOO_LARGE", "Image must be 200 KB or smaller.");
      }
      const userSnap = await db.collection("users").doc(auth.uid).get();
      if (!userSnap.exists || userSnap.data()?.profileCompleted !== true) {
        await destroyCloudinaryAsset(body.publicId).catch(() => {
        });
        throw new ApiError(403, "PROFILE_INCOMPLETE", "Please complete your profile first.");
      }
      const userData = userSnap.data();
      if (userData.suspended === true) {
        await destroyCloudinaryAsset(body.publicId).catch(() => {
        });
        throw new ApiError(403, "ACCOUNT_SUSPENDED", "Your account is suspended.");
      }
      const now = Date.now();
      const { cloudName } = getCloudinaryConfig();
      const imageUrl = buildCloudinaryDeliveryUrl(cloudName, asset.publicId, 800, false);
      const postRef = db.collection("posts").doc();
      const limitRef = db.collection("userLimits").doc(auth.uid);
      try {
        await db.runTransaction(async (tx) => {
          const limitDoc = await tx.get(limitRef);
          const { recent, remainingToday, nextAvailableAt } = computeRollingLimit(
            limitDoc.exists ? limitDoc.data()?.recent : [],
            auth.role,
            now
          );
          if (remainingToday <= 0 && nextAvailableAt) {
            throw new ApiError(
              429,
              "DAILY_LIMIT_REACHED",
              `You can post again in ${formatWaitDuration(nextAvailableAt)}.`,
              { nextAvailableAt }
            );
          }
          tx.set(limitRef, { recent: [...recent, now] }, { merge: true });
          tx.set(postRef, {
            postType: "image",
            authorId: auth.uid,
            authorName: resolvePublicAuthorName(auth.role, userData.name),
            authorPhoto: userData.photoURL ?? null,
            authorRole: auth.role,
            caption: body.caption,
            imageUrl,
            publicId: asset.publicId,
            width: asset.width,
            height: asset.height,
            bytes: asset.bytes,
            status: isStaff ? "approved" : "pending",
            commentCount: 0,
            createdAt: now,
            ...isStaff ? { approvedAt: now, approvedBy: auth.uid } : {}
          });
        });
      } catch (err) {
        await destroyCloudinaryAsset(asset.publicId).catch(() => {
        });
        throw err;
      }
      invalidateSessionCache(auth.uid);
      invalidateOverviewCache();
      if (isStaff) invalidatePublicFeedCache();
      res.status(201).json({
        id: postRef.id,
        status: isStaff ? "approved" : "pending",
        createdAt: now
      });
      return;
    }
    if (method === "POST" && route === "/posts/text") {
      const auth = await requireAuth(req);
      const isStaff = auth.role === "admin" || auth.role === "superadmin";
      enforceRateLimit(auth.uid, "create_text_post", isStaff ? 120 : 20, 6e4);
      await assertNotSuspended(auth.uid);
      const body = parseBody(req, createTextPostSchema);
      const plainText = extractPlainText(body.textBlocks);
      const excerpt = buildTextExcerpt(plainText, 120);
      const sanitizedBlocks = body.textBlocks.map((p) => ({
        ...p.dir ? { dir: p.dir } : {},
        runs: p.runs.map((r) => ({
          text: r.text,
          ...r.bold ? { bold: true } : {},
          ...r.italic ? { italic: true } : {},
          ...r.underline ? { underline: true } : {},
          ...r.highlight ? { highlight: true } : {}
        }))
      }));
      const db = getAdminDb();
      const userSnap = await db.collection("users").doc(auth.uid).get();
      if (!userSnap.exists || userSnap.data()?.profileCompleted !== true) {
        throw new ApiError(403, "PROFILE_INCOMPLETE", "Please complete your profile first.");
      }
      const userData = userSnap.data();
      if (userData.suspended === true) {
        throw new ApiError(403, "ACCOUNT_SUSPENDED", "Your account is suspended.");
      }
      const now = Date.now();
      const postRef = db.collection("posts").doc();
      const limitRef = db.collection("userLimits").doc(auth.uid);
      const postPayload = {
        postType: "text",
        authorId: auth.uid,
        authorName: resolvePublicAuthorName(auth.role, userData.name),
        authorPhoto: userData.photoURL ?? null,
        authorRole: auth.role,
        caption: excerpt,
        textContent: plainText,
        textBlocks: sanitizedBlocks,
        textDirection: body.textDirection,
        imageUrl: "",
        publicId: "",
        width: 0,
        height: 0,
        bytes: 0,
        status: isStaff ? "approved" : "pending",
        commentCount: 0,
        createdAt: now,
        ...isStaff ? { approvedAt: now, approvedBy: auth.uid } : {}
      };
      await db.runTransaction(async (tx) => {
        const limitDoc = await tx.get(limitRef);
        const { recent, remainingToday, nextAvailableAt } = computeRollingLimit(
          limitDoc.exists ? limitDoc.data()?.recentText : [],
          auth.role,
          now,
          "text"
        );
        if (remainingToday <= 0 && nextAvailableAt) {
          throw new ApiError(
            429,
            "DAILY_TEXT_LIMIT_REACHED",
            `You can publish another text post in ${formatWaitDuration(nextAvailableAt)}.`,
            { nextAvailableAt }
          );
        }
        tx.set(limitRef, { recentText: [...recent, now] }, { merge: true });
        tx.set(postRef, postPayload);
      });
      invalidateSessionCache(auth.uid);
      invalidateOverviewCache();
      if (isStaff) invalidatePublicFeedCache();
      res.status(201).json({
        id: postRef.id,
        status: postPayload.status,
        createdAt: now,
        post: { id: postRef.id, ...postPayload }
      });
      return;
    }
    if (method === "POST" && route === "/posts/bulk") {
      const body = parseBody(req, bulkPostsActionSchema);
      const auth = await requireAdminWith2FA(req, {
        permission: body.action === "delete" ? "canDeletePosts" : "canModeratePosts"
      });
      enforceRateLimit(auth.uid, "bulk_posts", 20, 6e4);
      const db = getAdminDb();
      const uniqueIds = Array.from(new Set(body.ids));
      let processed = 0;
      if (body.action === "delete") {
        for (const id of uniqueIds) {
          const snap = await db.collection("posts").doc(id).get();
          if (!snap.exists) continue;
          await deletePostAndAssets(id);
          processed += 1;
        }
        await writeAuditLog({
          actorId: auth.uid,
          actorEmail: auth.email,
          action: "posts_bulk_deleted",
          targetType: "post",
          targetId: uniqueIds.join(",").slice(0, 120),
          meta: { count: processed }
        });
      } else {
        const now = Date.now();
        const batch = db.batch();
        const snaps = await Promise.all(uniqueIds.map((id) => db.collection("posts").doc(id).get()));
        for (const snap of snaps) {
          if (!snap.exists) continue;
          processed += 1;
          if (body.action === "approved") {
            batch.update(snap.ref, {
              status: "approved",
              approvedAt: now,
              approvedBy: auth.uid,
              rejectReason: null
            });
          } else {
            batch.update(snap.ref, {
              status: "rejected",
              rejectReason: body.reason || "Other",
              approvedAt: null,
              approvedBy: auth.uid
            });
          }
        }
        if (processed > 0) await batch.commit();
      }
      invalidateOverviewCache();
      invalidatePublicFeedCache();
      res.status(200).json({ processed, action: body.action });
      return;
    }
    if (method === "DELETE" && segments.length === 2 && segments[0] === "posts") {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, "delete_post", 20, 6e4);
      const postId = segments[1];
      const db = getAdminDb();
      const snap = await db.collection("posts").doc(postId).get();
      if (!snap.exists) {
        throw new ApiError(404, "POST_NOT_FOUND", "Post not found.");
      }
      const postData = snap.data();
      let isStaffModerator = false;
      if (postData.authorId !== auth.uid) {
        await requireAdminWith2FA(req, { permission: "canDeletePosts" });
        isStaffModerator = true;
      }
      await deletePostAndAssets(postId);
      if (isStaffModerator && postData.authorId !== auth.uid) {
        await writeAuditLog({
          actorId: auth.uid,
          actorEmail: auth.email,
          action: "post_removed",
          targetType: "post",
          targetId: postId
        });
      }
      invalidateOverviewCache();
      invalidatePublicFeedCache();
      res.status(200).json({ deleted: true, id: postId });
      return;
    }
    if (method === "POST" && segments.length === 3 && segments[0] === "posts" && segments[2] === "moderate") {
      const auth = await requireAdminWith2FA(req, { permission: "canModeratePosts" });
      enforceRateLimit(auth.uid, "moderate_post", 60, 6e4);
      const postId = segments[1];
      const body = parseBody(req, moderatePostSchema);
      const db = getAdminDb();
      const postRef = db.collection("posts").doc(postId);
      const snap = await postRef.get();
      if (!snap.exists) {
        throw new ApiError(404, "POST_NOT_FOUND", "Post not found.");
      }
      const now = Date.now();
      if (body.decision === "approved") {
        await postRef.update({
          status: "approved",
          approvedAt: now,
          approvedBy: auth.uid,
          rejectReason: null
        });
      } else {
        await postRef.update({
          status: "rejected",
          rejectReason: body.reason || "Other",
          approvedAt: null,
          approvedBy: auth.uid
        });
      }
      invalidateOverviewCache();
      invalidatePublicFeedCache();
      res.status(200).json({ id: postId, status: body.decision });
      return;
    }
    if (method === "GET" && segments.length === 3 && segments[0] === "posts" && segments[2] === "comments") {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, "list_comments", 80, 6e4);
      const postId = segments[1];
      const db = getAdminDb();
      const postSnap = await db.collection("posts").doc(postId).get();
      if (!postSnap.exists) {
        throw new ApiError(404, "POST_NOT_FOUND", "Post not found.");
      }
      const postData = postSnap.data();
      if (postData.status !== "approved" && postData.authorId !== auth.uid) {
        if (auth.role === "admin" || auth.role === "superadmin") {
          await requireAdminWith2FA(req);
        } else {
          throw new ApiError(403, "FORBIDDEN", "Comments are not available for this post.");
        }
      }
      const commentsSnap = await db.collection("posts").doc(postId).collection("comments").orderBy("createdAt", "asc").limit(200).get();
      const comments = commentsSnap.docs.map((d) => ({
        id: d.id,
        postId,
        ...d.data()
      }));
      res.status(200).json({
        comments,
        commentCount: typeof postSnap.data().commentCount === "number" ? postSnap.data().commentCount : comments.length
      });
      return;
    }
    if (method === "POST" && segments.length === 3 && segments[0] === "posts" && segments[2] === "comments") {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, "create_comment", 25, 6e4);
      await assertNotSuspended(auth.uid);
      const postId = segments[1];
      const body = parseBody(req, createCommentSchema);
      const db = getAdminDb();
      const postRef = db.collection("posts").doc(postId);
      const postSnap = await postRef.get();
      if (!postSnap.exists) {
        throw new ApiError(404, "POST_NOT_FOUND", "Post not found.");
      }
      const postData = postSnap.data();
      if (postData.status !== "approved" && postData.authorId !== auth.uid) {
        if (auth.role === "admin" || auth.role === "superadmin") {
          await requireAdminWith2FA(req);
        } else {
          throw new ApiError(403, "FORBIDDEN", "Cannot comment on this post.");
        }
      }
      const userSnap = await db.collection("users").doc(auth.uid).get();
      const userData = userSnap.exists ? userSnap.data() : {};
      if (userData.suspended === true) {
        throw new ApiError(403, "ACCOUNT_SUSPENDED", "Your account is suspended.");
      }
      let resolvedParentId = null;
      let replyToName = null;
      if (body.parentId) {
        const parentSnap = await postRef.collection("comments").doc(body.parentId).get();
        if (!parentSnap.exists) {
          throw new ApiError(404, "COMMENT_NOT_FOUND", "The comment you are replying to was removed.");
        }
        const parentData = parentSnap.data();
        resolvedParentId = parentData.parentId ? parentData.parentId : parentSnap.id;
        replyToName = parentData.authorName ?? "Member";
      }
      const now = Date.now();
      const commentRef = postRef.collection("comments").doc();
      const authorName = resolvePublicAuthorName(
        auth.role,
        userData.name || typeof auth.token.name === "string" && auth.token.name || void 0
      );
      const authorPhoto = userData.photoURL !== void 0 ? userData.photoURL : typeof auth.token.picture === "string" ? auth.token.picture : null;
      const commentPayload = {
        authorId: auth.uid,
        authorName,
        authorPhoto: authorPhoto ?? null,
        authorRole: auth.role,
        text: body.text,
        parentId: resolvedParentId,
        replyToName,
        createdAt: now
      };
      const nextCount = await db.runTransaction(async (tx) => {
        const latestPost = await tx.get(postRef);
        if (!latestPost.exists) {
          throw new ApiError(404, "POST_NOT_FOUND", "Post not found.");
        }
        const currentCount = Number(latestPost.data().commentCount || 0);
        const updatedCount = Math.max(0, currentCount) + 1;
        tx.set(commentRef, commentPayload);
        tx.update(postRef, { commentCount: updatedCount });
        return updatedCount;
      });
      res.status(201).json({
        comment: {
          id: commentRef.id,
          postId,
          ...commentPayload
        },
        commentCount: nextCount
      });
      return;
    }
    if (method === "DELETE" && segments.length === 4 && segments[0] === "posts" && segments[2] === "comments") {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, "delete_comment", 30, 6e4);
      const postId = segments[1];
      const commentId = segments[3];
      const db = getAdminDb();
      const postRef = db.collection("posts").doc(postId);
      const postSnap = await postRef.get();
      if (!postSnap.exists) {
        throw new ApiError(404, "POST_NOT_FOUND", "Post not found.");
      }
      const postData = postSnap.data();
      const commentRef = postRef.collection("comments").doc(commentId);
      const commentSnap = await commentRef.get();
      if (!commentSnap.exists) {
        throw new ApiError(404, "COMMENT_NOT_FOUND", "Comment not found.");
      }
      const commentData = commentSnap.data();
      if (commentData.authorId !== auth.uid && postData.authorId !== auth.uid) {
        await requireAdminWith2FA(req);
      }
      const repliesSnap = await postRef.collection("comments").where("parentId", "==", commentId).get();
      const toDeleteRefs = [commentRef, ...repliesSnap.docs.map((d) => d.ref)];
      const deletedIds = [commentId, ...repliesSnap.docs.map((d) => d.id)];
      const nextCount = await db.runTransaction(async (tx) => {
        const latestPost = await tx.get(postRef);
        const currentCount = Number(
          (latestPost.exists ? latestPost.data().commentCount : 0) || 0
        );
        const updatedCount = Math.max(0, currentCount - toDeleteRefs.length);
        for (const ref of toDeleteRefs) {
          tx.delete(ref);
        }
        if (latestPost.exists) {
          tx.update(postRef, { commentCount: updatedCount });
        }
        return updatedCount;
      });
      res.status(200).json({ deletedIds, commentCount: nextCount });
      return;
    }
    if (method === "POST" && route === "/likes/toggle") {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, "like_toggle", 60, 6e4);
      await assertNotSuspended(auth.uid);
      const body = parseBody(req, likeToggleSchema);
      const rtdb = getAdminRtdb();
      const likeRef = rtdb.ref(`likes/${body.postId}/${auth.uid}`);
      const countRef = rtdb.ref(`likeCounts/${body.postId}`);
      const likeSnap = await likeRef.get();
      const currentlyLiked = likeSnap.exists() && likeSnap.val() === true;
      if (currentlyLiked) {
        await likeRef.remove();
        await countRef.transaction((current) => Math.max(0, (Number(current) || 0) - 1));
      } else {
        await likeRef.set(true);
        await countRef.transaction((current) => (Number(current) || 0) + 1);
      }
      const updatedCountSnap = await countRef.get();
      res.status(200).json({
        liked: !currentlyLiked,
        count: Number(updatedCountSnap.val() || 0)
      });
      return;
    }
    if (method === "GET" && route === "/reels/mine") {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, "my_reels", 40, 6e4);
      const url = new URL(req.url ?? "/", "https://localhost");
      const reqLimit = Math.min(10, Math.max(1, Number(url.searchParams.get("limit") || "10")));
      const beforeRaw = url.searchParams.get("before");
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const db = getAdminDb();
      let items = [];
      let hasMore = false;
      try {
        let q = db.collection("reels").where("submittedBy", "==", auth.uid).orderBy("createdAt", "desc").limit(reqLimit + 1);
        if (beforeTs && Number.isFinite(beforeTs)) {
          q = q.startAfter(beforeTs);
        }
        const snap = await q.get();
        hasMore = snap.docs.length > reqLimit;
        items = snap.docs.slice(0, reqLimit).map((d) => ({ id: d.id, ...d.data() }));
      } catch {
        const fallbackSnap = await db.collection("reels").where("submittedBy", "==", auth.uid).limit(50).get();
        const sorted = fallbackSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => !beforeTs || (r.createdAt ?? 0) < beforeTs).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        hasMore = sorted.length > reqLimit;
        items = sorted.slice(0, reqLimit);
      }
      res.status(200).json({ reels: items, hasMore });
      return;
    }
    if (method === "POST" && route === "/reels/user-check") {
      const auth = await requireAuth(req);
      await enforceDistributedRateLimit(auth.uid, "user_reels_check", 30, 6e4);
      await assertNotSuspended(auth.uid);
      const body = parseBody(req, checkReelsSchema);
      const items = await checkYouTubeVideos(body.youtubeIds, { shortsOnly: true });
      res.status(200).json({ items });
      return;
    }
    if (method === "POST" && route === "/reels/user-submit") {
      const auth = await requireAuth(req);
      const isStaff = auth.role === "admin" || auth.role === "superadmin";
      await enforceDistributedRateLimit(auth.uid, "user_reels_submit", isStaff ? 60 : 25, 6e4);
      await assertNotSuspended(auth.uid);
      const body = parseBody(req, submitUserReelsSchema);
      const dedupedItems = /* @__PURE__ */ new Map();
      for (const entry of body.items) {
        if (!dedupedItems.has(entry.youtubeId)) {
          dedupedItems.set(entry.youtubeId, entry.caption ?? "");
        }
      }
      const uniqueIds = Array.from(dedupedItems.keys());
      const checked = await checkYouTubeVideos(uniqueIds, { shortsOnly: true });
      const valid = checked.filter((item) => item.ok);
      if (valid.length === 0) {
        throw new ApiError(
          400,
          "NO_VALID_SHORTS",
          checked[0]?.reason || "No valid, embeddable YouTube Shorts were found."
        );
      }
      const db = getAdminDb();
      const userSnap = await db.collection("users").doc(auth.uid).get();
      if (!userSnap.exists || userSnap.data()?.profileCompleted !== true) {
        throw new ApiError(403, "PROFILE_INCOMPLETE", "Please complete your profile first.");
      }
      const userData = userSnap.data();
      if (userData.suspended === true) {
        throw new ApiError(403, "ACCOUNT_SUSPENDED", "Your account is suspended.");
      }
      const verifiedTokenName = typeof auth.token.name === "string" && auth.token.name.trim() ? auth.token.name.trim() : "";
      const submittedByName = resolvePublicAuthorName(
        auth.role,
        userData.name || verifiedTokenName || void 0
      );
      const now = Date.now();
      const limitRef = db.collection("userLimits").doc(auth.uid);
      const createdIds = [];
      await db.runTransaction(async (tx) => {
        const limitDoc = await tx.get(limitRef);
        const { recent, remainingToday, nextAvailableAt } = computeRollingLimit(
          limitDoc.exists ? limitDoc.data()?.recentReels : [],
          auth.role,
          now,
          "reel"
        );
        if (remainingToday < valid.length && nextAvailableAt) {
          throw new ApiError(
            429,
            "DAILY_REEL_LIMIT_REACHED",
            remainingToday === 0 ? `Daily Reel limit reached. Try again in ${formatWaitDuration(nextAvailableAt)}.` : `You only have ${remainingToday} Reel slots remaining today (tried to submit ${valid.length}).`,
            { nextAvailableAt }
          );
        }
        const nextRecent = [...recent, ...Array.from({ length: valid.length }, () => now)];
        tx.set(limitRef, { recentReels: nextRecent }, { merge: true });
        valid.forEach((item, idx) => {
          const ref = db.collection("reels").doc();
          const caption = dedupedItems.get(item.youtubeId) ?? "";
          const itemCreatedAt = now - idx;
          tx.set(ref, {
            youtubeId: item.youtubeId,
            title: item.title ?? "Untitled Short",
            channelTitle: item.channelTitle ?? "YouTube",
            thumbnailUrl: item.thumbnailUrl ?? `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`,
            durationSec: item.durationSec ?? 0,
            embeddable: true,
            active: isStaff,
            status: isStaff ? "approved" : "pending",
            caption,
            createdAt: itemCreatedAt,
            createdBy: auth.uid,
            submittedBy: auth.uid,
            submittedByName,
            submittedByRole: auth.role,
            ...isStaff ? { approvedAt: now, approvedBy: auth.uid } : {}
          });
          createdIds.push(ref.id);
        });
      });
      invalidateOverviewCache();
      invalidateSessionCache(auth.uid);
      if (isStaff) invalidatePublicReelsCache();
      res.status(201).json({
        createdIds,
        status: isStaff ? "approved" : "pending",
        skipped: checked.filter((i) => !i.ok)
      });
      return;
    }
    if (method === "POST" && route === "/reels/check") {
      const auth = await requireAdminWith2FA(req, { permission: "canUploadReels" });
      await enforceDistributedRateLimit(auth.uid, "reels_check", 30, 6e4);
      const body = parseBody(req, checkReelsSchema);
      const items = await checkYouTubeVideos(body.youtubeIds);
      res.status(200).json({ items });
      return;
    }
    if (method === "POST" && route === "/reels") {
      const auth = await requireAdminWith2FA(req, { permission: "canUploadReels" });
      await enforceDistributedRateLimit(auth.uid, "create_reels", 20, 6e4);
      const body = parseBody(req, createReelsSchema);
      const checked = await checkYouTubeVideos(body.youtubeIds);
      const valid = checked.filter((item) => item.ok);
      if (valid.length === 0) {
        throw new ApiError(
          400,
          "NO_VALID_REELS",
          checked[0]?.reason || "No embeddable, non-duplicate videos found."
        );
      }
      const db = getAdminDb();
      const userSnap = await db.collection("users").doc(auth.uid).get();
      const staffName = resolvePublicAuthorName(
        auth.role,
        (userSnap.exists ? userSnap.data()?.name : void 0) || auth.email
      );
      const now = Date.now();
      const createdIds = [];
      for (let i = 0; i < valid.length; i++) {
        const item = valid[i];
        const ref = db.collection("reels").doc();
        const itemCreatedAt = now - i;
        await ref.set({
          youtubeId: item.youtubeId,
          title: item.title ?? "Untitled",
          channelTitle: item.channelTitle ?? "YouTube",
          thumbnailUrl: item.thumbnailUrl ?? `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`,
          durationSec: item.durationSec ?? 0,
          embeddable: true,
          active: true,
          status: "approved",
          caption: "",
          createdAt: itemCreatedAt,
          createdBy: auth.uid,
          submittedBy: auth.uid,
          submittedByName: staffName,
          submittedByRole: auth.role,
          approvedAt: now,
          approvedBy: auth.uid
        });
        createdIds.push(ref.id);
      }
      invalidateOverviewCache();
      invalidatePublicReelsCache();
      res.status(201).json({ createdIds, skipped: checked.filter((i) => !i.ok) });
      return;
    }
    if (method === "POST" && route === "/reels/bulk") {
      const body = parseBody(req, bulkReelsActionSchema);
      const auth = await requireAdminWith2FA(req, {
        permission: body.action === "delete" ? "canDeleteReels" : "canModerateReels"
      });
      enforceRateLimit(auth.uid, "bulk_reels", 20, 6e4);
      const db = getAdminDb();
      const uniqueIds = Array.from(new Set(body.ids));
      const snaps = await Promise.all(uniqueIds.map((id) => db.collection("reels").doc(id).get()));
      const batch = db.batch();
      const now = Date.now();
      let processed = 0;
      for (const snap of snaps) {
        if (!snap.exists) continue;
        processed += 1;
        if (body.action === "delete") {
          batch.delete(snap.ref);
        } else if (body.action === "approved") {
          batch.update(snap.ref, {
            status: "approved",
            active: true,
            approvedAt: now,
            approvedBy: auth.uid,
            rejectReason: null
          });
        } else if (body.action === "rejected") {
          batch.update(snap.ref, {
            status: "rejected",
            active: false,
            rejectReason: body.reason || "Other",
            approvedAt: null,
            approvedBy: auth.uid
          });
        } else if (body.action === "activate") {
          batch.update(snap.ref, { active: true, status: "approved" });
        } else if (body.action === "deactivate") {
          batch.update(snap.ref, { active: false });
        }
      }
      if (processed > 0) await batch.commit();
      if (body.action === "delete" && processed > 0) {
        await writeAuditLog({
          actorId: auth.uid,
          actorEmail: auth.email,
          action: "reels_bulk_deleted",
          targetType: "reel",
          targetId: uniqueIds.join(",").slice(0, 120),
          meta: { count: processed }
        });
      }
      invalidateOverviewCache();
      invalidatePublicReelsCache();
      res.status(200).json({ processed, action: body.action });
      return;
    }
    if (method === "POST" && segments.length === 3 && segments[0] === "reels" && segments[2] === "moderate") {
      const auth = await requireAdminWith2FA(req, { permission: "canModerateReels" });
      enforceRateLimit(auth.uid, "moderate_reel", 60, 6e4);
      const reelId = segments[1];
      const body = parseBody(req, moderateReelSchema);
      const db = getAdminDb();
      const ref = db.collection("reels").doc(reelId);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new ApiError(404, "REEL_NOT_FOUND", "Reel not found.");
      }
      const now = Date.now();
      if (body.decision === "approved") {
        await ref.update({
          status: "approved",
          active: true,
          approvedAt: now,
          approvedBy: auth.uid,
          rejectReason: null
        });
      } else {
        await ref.update({
          status: "rejected",
          active: false,
          rejectReason: body.reason || "Other",
          approvedAt: null,
          approvedBy: auth.uid
        });
      }
      invalidateOverviewCache();
      invalidatePublicReelsCache();
      res.status(200).json({
        id: reelId,
        status: body.decision,
        active: body.decision === "approved"
      });
      return;
    }
    if (method === "PATCH" && segments.length === 2 && segments[0] === "reels") {
      const auth = await requireAdminWith2FA(req, { permission: "canModerateReels" });
      enforceRateLimit(auth.uid, "update_reel", 30, 6e4);
      const reelId = segments[1];
      const body = parseBody(req, updateReelSchema);
      const db = getAdminDb();
      const ref = db.collection("reels").doc(reelId);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new ApiError(404, "REEL_NOT_FOUND", "Reel not found.");
      }
      await ref.update({
        active: body.active,
        ...body.active ? { status: "approved" } : {}
      });
      invalidateOverviewCache();
      invalidatePublicReelsCache();
      res.status(200).json({ id: reelId, active: body.active });
      return;
    }
    if (method === "DELETE" && segments.length === 2 && segments[0] === "reels") {
      const auth = await requireAdminWith2FA(req, { permission: "canDeleteReels" });
      enforceRateLimit(auth.uid, "delete_reel", 20, 6e4);
      const reelId = segments[1];
      const db = getAdminDb();
      const ref = db.collection("reels").doc(reelId);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new ApiError(404, "REEL_NOT_FOUND", "Reel not found.");
      }
      await ref.delete();
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: "reel_deleted",
        targetType: "reel",
        targetId: reelId
      });
      invalidateOverviewCache();
      invalidatePublicReelsCache();
      res.status(200).json({ deleted: true, id: reelId });
      return;
    }
    if (method === "POST" && route === "/reports/bulk") {
      const auth = await requireAdminWith2FA(req, { permission: "canResolveReports" });
      enforceRateLimit(auth.uid, "bulk_reports", 20, 6e4);
      const body = parseBody(req, bulkReportsActionSchema);
      const db = getAdminDb();
      const uniqueIds = Array.from(new Set(body.ids));
      const snaps = await Promise.all(uniqueIds.map((id) => db.collection("reports").doc(id).get()));
      const batch = db.batch();
      const now = Date.now();
      let processed = 0;
      for (const snap of snaps) {
        if (!snap.exists) continue;
        processed += 1;
        const report = snap.data();
        if (body.action === "remove_content" && report.targetId) {
          if (report.targetType === "post") {
            await deletePostAndAssets(report.targetId).catch(() => {
            });
          } else if (report.targetType === "reel") {
            await db.collection("reels").doc(report.targetId).update({ active: false }).catch(() => {
            });
          }
        }
        batch.update(snap.ref, {
          status: body.action === "dismiss" ? "dismissed" : "actioned",
          resolvedBy: auth.uid,
          resolvedAt: now
        });
      }
      if (processed > 0) await batch.commit();
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: body.action === "dismiss" ? "reports_bulk_dismissed" : "reports_bulk_removed",
        targetType: "report",
        targetId: uniqueIds.join(",").slice(0, 120),
        meta: { count: processed }
      });
      invalidateOverviewCache();
      if (body.action === "remove_content") {
        invalidatePublicFeedCache();
        invalidatePublicReelsCache();
      }
      res.status(200).json({ processed, action: body.action });
      return;
    }
    if (method === "POST" && segments.length === 3 && segments[0] === "reports" && segments[2] === "resolve") {
      const auth = await requireAdminWith2FA(req, { permission: "canResolveReports" });
      enforceRateLimit(auth.uid, "resolve_report", 40, 6e4);
      const reportId = segments[1];
      const body = parseBody(req, resolveReportSchema);
      const db = getAdminDb();
      const reportRef = db.collection("reports").doc(reportId);
      const reportSnap = await reportRef.get();
      if (!reportSnap.exists) {
        throw new ApiError(404, "REPORT_NOT_FOUND", "Report not found.");
      }
      const report = reportSnap.data();
      if (body.action === "remove_content" && report.targetId) {
        if (report.targetType === "post") {
          await deletePostAndAssets(report.targetId).catch(() => {
          });
        } else if (report.targetType === "reel") {
          await db.collection("reels").doc(report.targetId).update({ active: false }).catch(() => {
          });
        }
      }
      const nextStatus = body.action === "dismiss" ? "dismissed" : "actioned";
      await reportRef.update({
        status: nextStatus,
        resolvedBy: auth.uid,
        resolvedAt: Date.now()
      });
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: body.action === "dismiss" ? "report_dismissed" : "report_content_removed",
        targetType: report.targetType ?? "unknown",
        targetId: report.targetId ?? reportId,
        meta: { reportId }
      });
      invalidateOverviewCache();
      if (body.action === "remove_content") {
        invalidatePublicFeedCache();
        invalidatePublicReelsCache();
      }
      res.status(200).json({ id: reportId, status: nextStatus });
      return;
    }
    if (method === "GET" && route === "/admin/invites") {
      const auth = await requireAdminWith2FA(req, true);
      enforceRateLimit(auth.uid, "list_invites", 30, 6e4);
      const snap = await getAdminDb().collection("adminInvites").orderBy("createdAt", "desc").limit(50).get();
      const invites = snap.docs.map((doc) => ({
        email: doc.id,
        ...doc.data()
      }));
      res.status(200).json({ invites });
      return;
    }
    if (method === "POST" && route === "/admin/user-request") {
      const auth = await requireAuth(req);
      await enforceDistributedRateLimit(auth.uid, "user_admin_request", 10, 6e4);
      await assertNotSuspended(auth.uid);
      if (auth.role === "admin" || auth.role === "superadmin" || isSuperadminEmail(auth.email)) {
        throw new ApiError(400, "ALREADY_STAFF", "You already have admin access.");
      }
      const body = parseBody(req, userAdminRequestSchema);
      const db = getAdminDb();
      const existingSnap = await db.collection("adminRequests").where("requestedBy", "==", auth.uid).get();
      const hasPending = existingSnap.docs.some((d) => d.data()?.status === "pending");
      if (hasPending) {
        throw new ApiError(
          409,
          "REQUEST_ALREADY_PENDING",
          "You already have a pending admin request. Please wait until it is approved or rejected."
        );
      }
      const userSnap = await db.collection("users").doc(auth.uid).get();
      const userData = userSnap.exists ? userSnap.data() : {};
      if (!userSnap.exists || userData.profileCompleted !== true) {
        throw new ApiError(403, "PROFILE_INCOMPLETE", "Please complete your profile first.");
      }
      const verifiedTokenName = typeof auth.token.name === "string" && auth.token.name.trim() ? auth.token.name.trim() : "";
      const targetName = userData.name || verifiedTokenName || auth.email;
      const targetVerifiedName = userData.verifiedName || verifiedTokenName || "";
      const ref = db.collection("adminRequests").doc();
      const now = Date.now();
      await ref.set({
        requestedBy: auth.uid,
        requestedByName: targetName,
        targetEmail: auth.email.toLowerCase(),
        targetUid: auth.uid,
        targetName,
        targetVerifiedName,
        phone: body.phone,
        source: "user",
        note: body.note || "User requested admin role via Settings",
        status: "pending",
        createdAt: now
      });
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: "user_admin_requested",
        targetType: "adminRequest",
        targetId: ref.id,
        meta: { targetEmail: auth.email.toLowerCase(), phone: body.phone }
      });
      invalidateSessionCache(auth.uid);
      res.status(201).json({
        id: ref.id,
        status: "pending",
        phone: body.phone,
        createdAt: now
      });
      return;
    }
    if (method === "POST" && route === "/admin/requests") {
      const auth = await requireAdminWith2FA(req, { permission: "canRequestAdmins" });
      enforceRateLimit(auth.uid, "admin_request", 10, 6e4);
      const body = parseBody(req, adminRequestSchema);
      const normalizedTargetEmail = normalizeStrictEmail(body.targetEmail);
      if (!normalizedTargetEmail) {
        throw new ApiError(400, "INVALID_EMAIL", "Invalid target email address.");
      }
      if (isSuperadminEmail(normalizedTargetEmail)) {
        throw new ApiError(400, "INVALID_TARGET", "That email is already the superadmin.");
      }
      const db = getAdminDb();
      const userSnap = await db.collection("users").doc(auth.uid).get();
      const requestedByName = (userSnap.exists ? userSnap.data()?.name : void 0) || auth.email;
      const ref = db.collection("adminRequests").doc();
      const now = Date.now();
      await ref.set({
        requestedBy: auth.uid,
        requestedByName,
        targetEmail: normalizedTargetEmail,
        note: body.note,
        status: "pending",
        createdAt: now
      });
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: "admin_requested",
        targetType: "adminRequest",
        targetId: ref.id,
        meta: { targetEmail: normalizedTargetEmail }
      });
      res.status(201).json({ id: ref.id, status: "pending", createdAt: now });
      return;
    }
    if (method === "POST" && segments.length === 4 && segments[0] === "admin" && segments[1] === "requests" && segments[3] === "decision") {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      enforceRateLimit(auth.uid, "admin_request_decision", 20, 6e4);
      const requestId = segments[2];
      const body = parseBody(req, adminRequestDecisionSchema);
      const db = getAdminDb();
      const reqRef = db.collection("adminRequests").doc(requestId);
      const reqSnap = await reqRef.get();
      if (!reqSnap.exists) {
        throw new ApiError(404, "REQUEST_NOT_FOUND", "Admin request not found.");
      }
      const reqData = reqSnap.data();
      if (reqData.status !== "pending") {
        throw new ApiError(409, "ALREADY_DECIDED", "This request has already been processed.");
      }
      let appointedUid = reqData.targetUid || reqData.requestedBy;
      if (body.decision === "approved") {
        const resAppoint = await appointByEmail(reqData.targetEmail, auth.uid, auth.email);
        if ("uid" in resAppoint && resAppoint.uid) {
          appointedUid = resAppoint.uid;
        }
      }
      invalidateSessionCache(appointedUid);
      await reqRef.update({
        status: body.decision,
        decidedBy: auth.uid,
        decidedByEmail: auth.email,
        decidedAt: Date.now()
      });
      await recordAdminHistory({
        action: body.decision === "approved" ? "request_approved" : "request_rejected",
        targetEmail: reqData.targetEmail,
        targetUid: appointedUid,
        actorEmail: auth.email,
        summary: body.decision === "approved" ? `Approved admin request for ${reqData.targetEmail}` : `Rejected admin request for ${reqData.targetEmail}`
      });
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: body.decision === "approved" ? "admin_request_approved" : "admin_request_rejected",
        targetType: "adminRequest",
        targetId: requestId,
        meta: { targetEmail: reqData.targetEmail }
      });
      res.status(200).json({ id: requestId, status: body.decision });
      return;
    }
    if (method === "POST" && route === "/admin/appoint") {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      enforceRateLimit(auth.uid, "admin_appoint", 20, 6e4);
      const body = parseBody(req, appointAdminSchema);
      const result = await appointByEmail(body.email, auth.uid, auth.email);
      res.status(200).json(result);
      return;
    }
    if (method === "POST" && route === "/admin/revoke") {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      enforceRateLimit(auth.uid, "admin_revoke", 20, 6e4);
      const body = parseBody(req, revokeAdminSchema);
      const adminAuth = getAdminAuth();
      const targetUser = await adminAuth.getUser(body.uid).catch(() => null);
      if (!targetUser) {
        throw new ApiError(404, "USER_NOT_FOUND", "User not found.");
      }
      if (isSuperadminEmail(targetUser.email ?? "")) {
        throw new ApiError(403, "PROTECTED_SUPERADMIN", "The superadmin cannot be revoked.");
      }
      const db = getAdminDb();
      const revokeNow = Date.now();
      await adminAuth.setCustomUserClaims(body.uid, { role: null });
      await adminAuth.revokeRefreshTokens(body.uid);
      await Promise.all([
        db.collection("roles").doc(body.uid).delete(),
        db.collection("staffSecrets").doc(body.uid).delete().catch(() => {
        })
      ]);
      const targetEmailLower = (targetUser.email ?? "").trim().toLowerCase();
      if (targetEmailLower) {
        const matchingReqsSnap = await db.collection("adminRequests").where("targetEmail", "==", targetEmailLower).get().catch(() => null);
        if (matchingReqsSnap && !matchingReqsSnap.empty) {
          const batch = db.batch();
          let anyUpdate = false;
          matchingReqsSnap.docs.forEach((d) => {
            const dData = d.data();
            if (dData.status === "approved" && !dData.revokedAt) {
              batch.update(d.ref, { revokedAt: revokeNow, revokedBy: auth.email });
              anyUpdate = true;
            }
          });
          if (anyUpdate) await batch.commit().catch(() => {
          });
        }
      }
      invalidateSessionCache(body.uid);
      invalidateStaffBadgesCache();
      await recordAdminHistory({
        action: "revoked",
        targetEmail: targetUser.email ?? body.uid,
        targetUid: body.uid,
        actorEmail: auth.email,
        summary: `Revoked admin privileges for ${targetUser.email ?? body.uid}`
      });
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: "admin_revoked",
        targetType: "user",
        targetId: body.uid,
        meta: { targetEmail: targetUser.email ?? "" }
      });
      res.status(200).json({ revoked: true, uid: body.uid });
      return;
    }
    if (method === "POST" && segments.length === 4 && segments[0] === "admin" && segments[1] === "users" && segments[3] === "suspend") {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      enforceRateLimit(auth.uid, "suspend_user", 20, 6e4);
      const targetUid = segments[2];
      const body = parseBody(req, suspendUserSchema);
      const adminAuth = getAdminAuth();
      const targetUser = await adminAuth.getUser(targetUid).catch(() => null);
      if (targetUser && isSuperadminEmail(targetUser.email ?? "")) {
        throw new ApiError(403, "PROTECTED_SUPERADMIN", "The superadmin cannot be suspended.");
      }
      const db = getAdminDb();
      const rtdb = getAdminRtdb();
      await db.collection("users").doc(targetUid).set({ suspended: body.suspended, suspendedSynced: body.suspended }, { merge: true });
      if (body.suspended) {
        await Promise.all([
          rtdb.ref(`suspended/${targetUid}`).set(true),
          adminAuth.revokeRefreshTokens(targetUid).catch(() => {
          }),
          db.collection("staffSecrets").doc(targetUid).set({ sessionVersion: Date.now() }, { merge: true }).catch(() => {
          })
        ]);
      } else {
        await rtdb.ref(`suspended/${targetUid}`).remove().catch(() => {
        });
      }
      invalidateSessionCache(targetUid);
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: body.suspended ? "user_suspended" : "user_unsuspended",
        targetType: "user",
        targetId: targetUid,
        meta: { targetEmail: targetUser?.email ?? "" }
      });
      res.status(200).json({ uid: targetUid, suspended: body.suspended });
      return;
    }
    if (method === "POST" && route === "/contact") {
      const auth = await requireAuth(req);
      await enforceDistributedRateLimit(auth.uid, "contact_message", 5, 36e5);
      await assertNotSuspended(auth.uid);
      const body = parseBody(req, contactMessageSchema);
      const db = getAdminDb();
      const now = Date.now();
      const ref = db.collection("contactMessages").doc();
      await ref.set({
        uid: auth.uid,
        legalName: body.legalName,
        phone: body.phone,
        email: body.email,
        message: body.message,
        status: "new",
        createdAt: now
      });
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: "contact_message_sent",
        targetType: "contactMessage",
        targetId: ref.id,
        meta: { email: body.email, phone: body.phone }
      });
      res.status(201).json({ id: ref.id, createdAt: now });
      return;
    }
    if (method === "DELETE" && route === "/account") {
      const auth = await requireAuth(req);
      requireRecentAuth(auth);
      await assertNotSuspended(auth.uid);
      await enforceDistributedRateLimit(auth.uid, "delete_account", 5, 6e4);
      if (isSuperadminEmail(auth.email)) {
        throw new ApiError(
          403,
          "PROTECTED_SUPERADMIN",
          "Superadmin account deletion is disabled via API."
        );
      }
      const db = getAdminDb();
      const rtdb = getAdminRtdb();
      const [postsSnap, reelsSnap] = await Promise.all([
        db.collection("posts").where("authorId", "==", auth.uid).get(),
        db.collection("reels").where("submittedBy", "==", auth.uid).get()
      ]);
      for (const doc of postsSnap.docs) {
        await deletePostAndAssets(doc.id).catch(() => {
        });
      }
      if (!reelsSnap.empty) {
        const batch = db.batch();
        reelsSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit().catch(() => {
        });
      }
      await Promise.all([
        db.collection("users").doc(auth.uid).delete().catch(() => {
        }),
        db.collection("userLimits").doc(auth.uid).delete().catch(() => {
        }),
        db.collection("roles").doc(auth.uid).delete().catch(() => {
        }),
        db.collection("staffSecrets").doc(auth.uid).delete().catch(() => {
        }),
        rtdb.ref(`suspended/${auth.uid}`).remove().catch(() => {
        })
      ]);
      invalidateSessionCache(auth.uid);
      invalidateStaffBadgesCache();
      invalidateOverviewCache();
      invalidatePublicFeedCache();
      invalidatePublicReelsCache();
      await getAdminAuth().deleteUser(auth.uid);
      res.status(200).json({ deleted: true });
      return;
    }
    if (method === "GET" && route === "/staff-badges") {
      enforceRateLimit(clientIp, "staff_badges", 120, 6e4);
      const now = Date.now();
      if (staffBadgesCache && staffBadgesCache.expiresAt > now) {
        sendJsonWithEtag(
          req,
          res,
          { badges: staffBadgesCache.badges },
          "public, max-age=15, s-maxage=60, stale-while-revalidate=300"
        );
        return;
      }
      const snap = await getAdminDb().collection("roles").select("role").get();
      const badges = {};
      snap.docs.forEach((doc) => {
        const r = doc.data()?.role;
        if (r === "admin" || r === "superadmin") {
          badges[doc.id] = r;
        }
      });
      staffBadgesCache = { badges, expiresAt: now + STAFF_BADGES_CACHE_TTL_MS };
      sendJsonWithEtag(
        req,
        res,
        { badges },
        "public, max-age=15, s-maxage=60, stale-while-revalidate=300"
      );
      return;
    }
    if (method === "POST" && route === "/reports") {
      const auth = await requireAuth(req);
      await enforceDistributedRateLimit(auth.uid, "create_report", 15, 36e5);
      await assertNotSuspended(auth.uid);
      const body = parseBody(req, createReportSchema);
      const db = getAdminDb();
      const targetCollection = body.targetType === "post" ? "posts" : "reels";
      const targetSnap = await db.collection(targetCollection).doc(body.targetId).get();
      if (!targetSnap.exists) {
        throw new ApiError(404, "TARGET_NOT_FOUND", "Reported item no longer exists.");
      }
      const existingSnap = await db.collection("reports").where("reporterId", "==", auth.uid).where("targetId", "==", body.targetId).where("status", "==", "open").limit(1).get();
      if (!existingSnap.empty) {
        throw new ApiError(409, "ALREADY_REPORTED", "You have already reported this content.");
      }
      const now = Date.now();
      const ref = db.collection("reports").doc();
      await ref.set({
        targetType: body.targetType,
        targetId: body.targetId,
        reason: body.reason,
        reporterId: auth.uid,
        createdAt: now,
        status: "open"
      });
      invalidateOverviewCache();
      res.status(201).json({ id: ref.id, createdAt: now });
      return;
    }
    if (method === "POST" && route === "/reels/error") {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, "reel_error", 40, 36e5);
      await assertNotSuspended(auth.uid);
      const body = parseBody(req, createReelErrorSchema);
      const db = getAdminDb();
      const now = Date.now();
      const ref = db.collection("reelErrors").doc();
      await ref.set({
        reelId: body.reelId,
        reporterId: auth.uid,
        createdAt: now
      });
      invalidateOverviewCache();
      res.status(201).json({ id: ref.id, createdAt: now });
      return;
    }
    if (method === "GET" && route === "/admin/contacts") {
      const auth = await requireAdminWith2FA(req, true);
      enforceRateLimit(auth.uid, "list_contacts", 30, 6e4);
      const snap = await getAdminDb().collection("contactMessages").orderBy("createdAt", "desc").limit(50).get();
      const contacts = snap.docs.map((d) => ({
        id: d.id,
        ...d.data()
      }));
      res.status(200).json({ contacts });
      return;
    }
    if (method === "POST" && route === "/admin/2fa/setup") {
      const auth = await requireStaff(req);
      await enforceDistributedRateLimit(auth.uid, "totp_setup", 10, 3e5);
      const existing = await getStaffSecretData(auth.uid);
      if (existing?.enabled) {
        throw new ApiError(
          409,
          "TOTP_ALREADY_ENABLED",
          "Two-step verification is already active. Disable or reset it first."
        );
      }
      const generated = generateTotpSecret();
      const pendingEncryptedSecret = encryptTotpSecret(generated.raw, auth.uid);
      const otpauthUrl = buildTotpUri(auth.email || auth.uid, generated.base32);
      const now = Date.now();
      await getAdminDb().collection("staffSecrets").doc(auth.uid).set(
        {
          enabled: false,
          pendingEncryptedSecret,
          sessionVersion: Number(existing?.sessionVersion || 0),
          updatedAt: now
        },
        { merge: true }
      );
      res.status(200).json({ otpauthUrl, secret: generated.base32 });
      return;
    }
    if (method === "POST" && route === "/admin/2fa/enable") {
      const auth = await requireStaff(req);
      await enforceDistributedRateLimit(auth.uid, "totp_enable", 10, 3e5);
      const body = parseBody(req, totpCodeSchema);
      const secretData = await getStaffSecretData(auth.uid);
      if (!secretData?.pendingEncryptedSecret) {
        throw new ApiError(400, "TOTP_NOT_INITIALIZED", "Start 2FA setup first before verifying.");
      }
      const secret = decryptTotpSecret(secretData.pendingEncryptedSecret, auth.uid);
      const verification = verifyTotpCode(secret, body.code, Date.now(), secretData.lastUsedStep);
      if (!verification.ok) {
        throw new ApiError(400, "INVALID_2FA_CODE", "Verification code is invalid or expired.");
      }
      const nextSessionVersion = Number(secretData.sessionVersion || 0) + 1;
      const { plaintextCodes, hashedEntries } = generateBackupCodes(8);
      const now = Date.now();
      await getAdminDb().collection("staffSecrets").doc(auth.uid).set({
        enabled: true,
        encryptedSecret: secretData.pendingEncryptedSecret,
        lastUsedStep: verification.step,
        sessionVersion: nextSessionVersion,
        backupCodeHashes: hashedEntries,
        createdAt: secretData.createdAt ?? now,
        updatedAt: now
      });
      await clear2faFailures(auth.uid, clientIp);
      invalidateSessionCache(auth.uid);
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: "totp_enabled",
        targetType: "user",
        targetId: auth.uid
      });
      const token = signAdmin2faToken({
        uid: auth.uid,
        authTime: auth.authTime,
        role: auth.role,
        sessionVersion: nextSessionVersion,
        clientHash: getRequestClientHash(req)
      });
      setAdmin2faCookie(req, res, token);
      const isWebClient = req.headers["x-admin-client"] === "web-admin";
      res.status(200).json(
        isWebClient ? { enabled: true, backupCodes: plaintextCodes } : { enabled: true, token, backupCodes: plaintextCodes }
      );
      return;
    }
    if (method === "POST" && route === "/admin/2fa/verify") {
      const auth = await requireStaff(req);
      await assert2faNotLocked(auth.uid, clientIp);
      await enforceDistributedRateLimit(auth.uid, "totp_verify", 12, 9e5);
      const body = parseBody(req, totpVerifySchema);
      const db = getAdminDb();
      const secretRef = db.collection("staffSecrets").doc(auth.uid);
      const secretData = await getStaffSecretData(auth.uid);
      if (!secretData?.enabled || !secretData.encryptedSecret) {
        throw new ApiError(400, "TOTP_NOT_ENABLED", "Two-step verification is not enabled on this account.");
      }
      if (body.recoveryCode) {
        const entries = Array.isArray(secretData.backupCodeHashes) ? [...secretData.backupCodeHashes] : [];
        const backupMatch = verifyBackupCode(body.recoveryCode, entries);
        if (!backupMatch.ok) {
          await record2faFailure(auth.uid, clientIp);
          throw new ApiError(400, "INVALID_2FA_CODE", "Verification failed. Check your code and try again.");
        }
        entries[backupMatch.index] = { ...entries[backupMatch.index], used: true };
        await secretRef.update({ backupCodeHashes: entries, updatedAt: Date.now() });
        await writeAuditLog({
          actorId: auth.uid,
          actorEmail: auth.email,
          action: "totp_backup_code_used",
          targetType: "user",
          targetId: auth.uid,
          meta: { remaining: entries.filter((e) => !e.used).length }
        });
      } else {
        let secret;
        try {
          secret = decryptTotpSecret(secretData.encryptedSecret, auth.uid);
        } catch {
          throw new ApiError(
            409,
            "TOTP_KEY_MISMATCH",
            'Your saved 2-step verification secret does not match the server encryption key. Delete your doc in Firestore "staffSecrets" (or set TOTP_ENCRYPTION_KEY_PREVIOUS) and re-enroll.'
          );
        }
        const verification = verifyTotpCode(secret, body.code ?? "", Date.now(), secretData.lastUsedStep);
        if (!verification.ok) {
          await record2faFailure(auth.uid, clientIp);
          throw new ApiError(400, "INVALID_2FA_CODE", "Verification failed. Check your code and try again.");
        }
        await secretRef.update({
          lastUsedStep: verification.step,
          updatedAt: Date.now()
        });
      }
      await clear2faFailures(auth.uid, clientIp);
      invalidateSessionCache(auth.uid);
      const token = signAdmin2faToken({
        uid: auth.uid,
        authTime: auth.authTime,
        role: auth.role,
        sessionVersion: Number(secretData.sessionVersion || 1),
        clientHash: getRequestClientHash(req)
      });
      setAdmin2faCookie(req, res, token);
      const isWebClient = req.headers["x-admin-client"] === "web-admin";
      res.status(200).json(isWebClient ? { verified: true } : { verified: true, token });
      return;
    }
    if (method === "POST" && route === "/admin/2fa/logout") {
      clearAdmin2faCookie(req, res);
      res.status(200).json({ loggedOut: true });
      return;
    }
    if (method === "POST" && route === "/admin/2fa/disable") {
      const auth = await requireAdminWith2FA(req);
      await enforceDistributedRateLimit(auth.uid, "totp_disable", 10, 9e5);
      const body = parseBody(req, totpCodeSchema);
      const secretData = await getStaffSecretData(auth.uid);
      if (!secretData?.enabled || !secretData.encryptedSecret) {
        throw new ApiError(400, "TOTP_NOT_ENABLED", "Two-step verification is not enabled.");
      }
      const secret = decryptTotpSecret(secretData.encryptedSecret, auth.uid);
      const verification = verifyTotpCode(secret, body.code, Date.now(), secretData.lastUsedStep);
      if (!verification.ok) {
        await record2faFailure(auth.uid, clientIp);
        throw new ApiError(400, "INVALID_2FA_CODE", "Verification failed. Check your code and try again.");
      }
      await getAdminDb().collection("staffSecrets").doc(auth.uid).delete();
      await clear2faFailures(auth.uid, clientIp);
      invalidateSessionCache(auth.uid);
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: "totp_disabled",
        targetType: "user",
        targetId: auth.uid
      });
      clearAdmin2faCookie(req, res);
      res.status(200).json({ enabled: false, reenrollRequired: true });
      return;
    }
    if (method === "POST" && route === "/admin/2fa/reset") {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      await enforceDistributedRateLimit(auth.uid, "totp_reset", 10, 9e5);
      const body = parseBody(req, admin2faResetSchema);
      const db = getAdminDb();
      const targetRoleSnap = await db.collection("roles").doc(body.uid).get();
      if (!targetRoleSnap.exists) {
        throw new ApiError(404, "ROLE_NOT_FOUND", "Staff member not found.");
      }
      const targetEmail = String(targetRoleSnap.data()?.email ?? body.uid);
      await Promise.all([
        db.collection("staffSecrets").doc(body.uid).delete().catch(() => {
        }),
        clear2faFailures(body.uid, clientIp),
        getAdminAuth().revokeRefreshTokens(body.uid).catch(() => {
        })
      ]);
      invalidateSessionCache(body.uid);
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: "totp_reset_by_superadmin",
        targetType: "user",
        targetId: body.uid,
        meta: { targetEmail }
      });
      res.status(200).json({ reset: true, uid: body.uid });
      return;
    }
    if (method === "GET" && route === "/admin/overview") {
      const auth = await requireAdminWith2FA(req);
      enforceRateLimit(auth.uid, "admin_overview", 60, 6e4);
      const now = Date.now();
      if (overviewCache && overviewCache.expiresAt > now) {
        res.status(200).json(overviewCache.data);
        return;
      }
      const db = getAdminDb();
      const [pendingSnap, pendingReelsSnap, reportsSnap, reelsSnap] = await Promise.all([
        db.collection("posts").where("status", "==", "pending").count().get(),
        db.collection("reels").where("status", "==", "pending").count().get(),
        db.collection("reports").where("status", "==", "open").count().get(),
        db.collection("reels").where("active", "==", true).count().get()
      ]);
      const data = {
        pendingPosts: pendingSnap.data().count,
        pendingReels: pendingReelsSnap.data().count,
        openReports: reportsSnap.data().count,
        activeReels: reelsSnap.data().count
      };
      overviewCache = { data, expiresAt: now + OVERVIEW_CACHE_TTL_MS };
      res.status(200).json(data);
      return;
    }
    if (method === "GET" && route === "/admin/posts") {
      const auth = await requireAdminWith2FA(req);
      if (auth.role !== "superadmin" && !auth.permissions.canModeratePosts && !auth.permissions.canDeletePosts && !auth.permissions.canCreatePosts && !auth.permissions.canManagePopups) {
        throw new ApiError(403, "FORBIDDEN_PERMISSION", "Posts access is not enabled for your admin account.");
      }
      enforceRateLimit(auth.uid, "admin_list_posts", 60, 6e4);
      const url = new URL(req.url ?? "/", "https://localhost");
      const rawStatus = url.searchParams.get("status") || "pending";
      const status = rawStatus === "approved" || rawStatus === "rejected" ? rawStatus : "pending";
      const dir = normalizeSortOrder(
        url.searchParams.get("sort"),
        status === "pending" ? "asc" : "desc"
      );
      const reqLimit = Math.min(25, Math.max(5, Number(url.searchParams.get("limit") || "8")));
      const beforeRaw = url.searchParams.get("before");
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const qParam = (url.searchParams.get("q") || "").trim();
      const deepBeforeRaw = url.searchParams.get("deepBefore");
      const deepBeforeTs = deepBeforeRaw ? Number(deepBeforeRaw) : null;
      const db = getAdminDb();
      const mapRawPost = (raw) => ({
        id: raw.id,
        ...raw.data
      });
      const enrichPosts = async (items) => {
        if (items.length === 0) return items;
        const userMap = await fetchUserMetaMap(
          db,
          items.map((p) => String(p.authorId || ""))
        );
        return items.map((p) => {
          const uMeta = userMap.get(String(p.authorId || ""));
          const isSuperAuthor = p.authorRole === "superadmin";
          return {
            ...p,
            authorEmail: isSuperAuthor ? "" : p.authorEmail ?? uMeta?.email ?? "",
            authorVerifiedName: isSuperAuthor ? "" : p.authorVerifiedName ?? uMeta?.verifiedName ?? ""
          };
        });
      };
      if (qParam) {
        const result = await runDeepAdminSearch({
          db,
          rawQuery: qParam,
          sortDir: dir,
          deepBefore: deepBeforeTs && Number.isFinite(deepBeforeTs) ? deepBeforeTs : null,
          maxReturn: 25,
          buildScanQuery: () => db.collection("posts").where("status", "==", status).orderBy("createdAt", dir),
          fetchExactCandidates: async ({ candidates, resolvedEmailUids }) => {
            const byIdDocs = await getDocsByIds(db, "posts", candidates.ids);
            const authorUids = Array.from(
              /* @__PURE__ */ new Set([...candidates.uids, ...resolvedEmailUids])
            ).slice(0, 4);
            const authorSnaps = await Promise.all(
              authorUids.map(
                (uid) => db.collection("posts").where("authorId", "==", uid).limit(20).get()
              )
            );
            const all = [...byIdDocs];
            for (const s of authorSnaps) {
              for (const d of s.docs) {
                all.push({ id: d.id, data: d.data() });
              }
            }
            return all;
          },
          isAllowedDoc: (raw) => String(raw.data.status || "pending") === status,
          rawToItem: mapRawPost,
          enrichMatchedItems: enrichPosts,
          toSearchFields: (p) => toPostSearchFields(p)
        });
        res.status(200).json({ posts: result.items, hasMore: false, searchMeta: result.searchMeta });
        return;
      }
      let q = db.collection("posts").where("status", "==", status).orderBy("createdAt", dir).limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }
      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const basePosts = snap.docs.slice(0, reqLimit).map((d) => mapRawPost({ id: d.id, data: d.data() }));
      const posts = await enrichPosts(basePosts);
      res.status(200).json({ posts, hasMore });
      return;
    }
    if (method === "GET" && route === "/admin/reels") {
      const auth = await requireAdminWith2FA(req);
      if (auth.role !== "superadmin" && !auth.permissions.canModerateReels && !auth.permissions.canDeleteReels && !auth.permissions.canUploadReels && !auth.permissions.canManagePopups) {
        throw new ApiError(403, "FORBIDDEN_PERMISSION", "Reels access is not enabled for your admin account.");
      }
      enforceRateLimit(auth.uid, "admin_list_reels", 60, 6e4);
      const url = new URL(req.url ?? "/", "https://localhost");
      const rawStatus = url.searchParams.get("status") || "pending";
      const status = rawStatus === "approved" || rawStatus === "rejected" ? rawStatus : "pending";
      const dir = normalizeSortOrder(url.searchParams.get("sort"), "desc");
      const reqLimit = Math.min(25, Math.max(5, Number(url.searchParams.get("limit") || "8")));
      const beforeRaw = url.searchParams.get("before");
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const qParam = (url.searchParams.get("q") || "").trim();
      const deepBeforeRaw = url.searchParams.get("deepBefore");
      const deepBeforeTs = deepBeforeRaw ? Number(deepBeforeRaw) : null;
      const db = getAdminDb();
      const mapRawReel = (raw) => ({
        id: raw.id,
        ...raw.data
      });
      const enrichReels = async (items) => {
        if (items.length === 0) return items;
        const userMap = await fetchUserMetaMap(
          db,
          items.map((r) => String(r.submittedBy || r.createdBy || ""))
        );
        return items.map((r) => {
          const subUid = String(r.submittedBy || r.createdBy || "");
          const uMeta = userMap.get(subUid);
          const isSuperAuthor = r.submittedByRole === "superadmin";
          return {
            ...r,
            submittedByEmail: isSuperAuthor ? "" : r.submittedByEmail ?? uMeta?.email ?? "",
            submittedByVerifiedName: isSuperAuthor ? "" : r.submittedByVerifiedName ?? uMeta?.verifiedName ?? ""
          };
        });
      };
      if (qParam) {
        const result = await runDeepAdminSearch({
          db,
          rawQuery: qParam,
          sortDir: dir,
          deepBefore: deepBeforeTs && Number.isFinite(deepBeforeTs) ? deepBeforeTs : null,
          maxReturn: 25,
          buildScanQuery: () => db.collection("reels").where("status", "==", status).orderBy("createdAt", dir),
          fetchExactCandidates: async ({ candidates, resolvedEmailUids }) => {
            const byIdDocs = await getDocsByIds(db, "reels", candidates.ids);
            const ytSnaps = await Promise.all(
              candidates.youtubeIds.map(
                (yt) => db.collection("reels").where("youtubeId", "==", yt).limit(5).get()
              )
            );
            const authorUids = Array.from(
              /* @__PURE__ */ new Set([...candidates.uids, ...resolvedEmailUids])
            ).slice(0, 4);
            const subSnaps = await Promise.all([
              ...authorUids.map(
                (uid) => db.collection("reels").where("submittedBy", "==", uid).limit(20).get()
              ),
              ...authorUids.map(
                (uid) => db.collection("reels").where("createdBy", "==", uid).limit(20).get()
              )
            ]);
            const all = [...byIdDocs];
            for (const s of [...ytSnaps, ...subSnaps]) {
              for (const d of s.docs) {
                all.push({ id: d.id, data: d.data() });
              }
            }
            return all;
          },
          isAllowedDoc: (raw) => {
            const st = raw.data.status ?? (raw.data.active === false ? "rejected" : "approved");
            return st === status;
          },
          rawToItem: mapRawReel,
          enrichMatchedItems: enrichReels,
          toSearchFields: (r) => toReelSearchFields(r)
        });
        res.status(200).json({ reels: result.items, hasMore: false, searchMeta: result.searchMeta });
        return;
      }
      let q = db.collection("reels").where("status", "==", status).orderBy("createdAt", dir).limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }
      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const sliced = snap.docs.slice(0, reqLimit).map((d) => mapRawReel({ id: d.id, data: d.data() }));
      const reels = await enrichReels(sliced);
      res.status(200).json({ reels, hasMore });
      return;
    }
    if (method === "GET" && route === "/admin/reports/target") {
      const auth = await requireAdminWith2FA(req);
      if (auth.role !== "superadmin" && !auth.permissions.canResolveReports && !auth.permissions.canModeratePosts && !auth.permissions.canModerateReels && !auth.permissions.canDeletePosts && !auth.permissions.canDeleteReels) {
        throw new ApiError(403, "FORBIDDEN_PERMISSION", "Report inspection access is not enabled for your admin account.");
      }
      enforceRateLimit(auth.uid, "admin_inspect_report_target", 60, 6e4);
      const url = new URL(req.url ?? "/", "https://localhost");
      const targetType = url.searchParams.get("type");
      const targetId = (url.searchParams.get("id") || "").trim();
      if (targetType !== "post" && targetType !== "reel" || !/^[A-Za-z0-9_-]{4,128}$/.test(targetId)) {
        throw new ApiError(400, "INVALID_TARGET", "Invalid target type or ID.");
      }
      const db = getAdminDb();
      if (targetType === "post") {
        const postRef = db.collection("posts").doc(targetId);
        const [postSnap, commentsSnap] = await Promise.all([
          postRef.get(),
          postRef.collection("comments").orderBy("createdAt", "desc").limit(25).get()
        ]);
        if (!postSnap.exists) {
          res.status(200).json({ exists: false, type: "post", id: targetId });
          return;
        }
        const postData = postSnap.data();
        const comments = commentsSnap.docs.map((c) => ({ id: c.id, ...c.data() }));
        let authorMeta;
        const postAuthorId = typeof postData.authorId === "string" ? postData.authorId : "";
        if (postData.authorRole !== "superadmin" && postAuthorId) {
          const us = await db.collection("users").doc(postAuthorId).get();
          if (us.exists) {
            const uData = us.data();
            authorMeta = { email: uData.email, verifiedName: uData.verifiedName };
          }
        }
        res.status(200).json({
          exists: true,
          type: "post",
          item: { id: postSnap.id, ...postData },
          authorMeta,
          comments
        });
        return;
      }
      const reelSnap = await db.collection("reels").doc(targetId).get();
      if (!reelSnap.exists) {
        res.status(200).json({ exists: false, type: "reel", id: targetId });
        return;
      }
      const rData = reelSnap.data();
      const subUid = String(rData.submittedBy || rData.createdBy || "");
      let submittedByEmail = "";
      let submittedByVerifiedName = "";
      const isSuperAuthor = rData.submittedByRole === "superadmin";
      if (!isSuperAuthor && subUid) {
        const us = await db.collection("users").doc(subUid).get();
        if (us.exists) {
          const uData = us.data();
          submittedByEmail = uData.email ?? "";
          submittedByVerifiedName = uData.verifiedName ?? "";
        }
      }
      res.status(200).json({
        exists: true,
        type: "reel",
        item: {
          id: reelSnap.id,
          ...rData,
          submittedByEmail,
          submittedByVerifiedName
        }
      });
      return;
    }
    if (method === "GET" && route === "/admin/reports") {
      const auth = await requireAdminWith2FA(req, { permission: "canResolveReports" });
      enforceRateLimit(auth.uid, "admin_list_reports", 60, 6e4);
      const url = new URL(req.url ?? "/", "https://localhost");
      const dir = normalizeSortOrder(url.searchParams.get("sort"), "desc");
      const reqLimit = Math.min(25, Math.max(5, Number(url.searchParams.get("limit") || "8")));
      const beforeRaw = url.searchParams.get("before");
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const qParam = (url.searchParams.get("q") || "").trim();
      const deepBeforeRaw = url.searchParams.get("deepBefore");
      const deepBeforeTs = deepBeforeRaw ? Number(deepBeforeRaw) : null;
      const db = getAdminDb();
      const mapRawReport = (raw) => ({
        id: raw.id,
        ...raw.data
      });
      if (qParam) {
        const result = await runDeepAdminSearch({
          db,
          rawQuery: qParam,
          sortDir: dir,
          deepBefore: deepBeforeTs && Number.isFinite(deepBeforeTs) ? deepBeforeTs : null,
          maxReturn: 25,
          buildScanQuery: () => db.collection("reports").where("status", "==", "open").orderBy("createdAt", dir),
          fetchExactCandidates: async ({ candidates, resolvedEmailUids }) => {
            const byIdDocs = await getDocsByIds(db, "reports", candidates.ids);
            const targetIds = Array.from(/* @__PURE__ */ new Set([...candidates.ids, ...candidates.uids])).slice(0, 3);
            const reporterUids = Array.from(
              /* @__PURE__ */ new Set([...candidates.uids, ...resolvedEmailUids])
            ).slice(0, 4);
            const [targetSnaps, reporterSnaps] = await Promise.all([
              Promise.all(
                targetIds.map(
                  (tid) => db.collection("reports").where("targetId", "==", tid).limit(15).get()
                )
              ),
              Promise.all(
                reporterUids.map(
                  (uid) => db.collection("reports").where("reporterId", "==", uid).limit(15).get()
                )
              )
            ]);
            const all = [...byIdDocs];
            for (const s of [...targetSnaps, ...reporterSnaps]) {
              for (const d of s.docs) {
                all.push({ id: d.id, data: d.data() });
              }
            }
            return all;
          },
          isAllowedDoc: (raw) => String(raw.data.status || "open") === "open",
          rawToItem: mapRawReport,
          toSearchFields: (r) => toReportSearchFields(r)
        });
        res.status(200).json({ reports: result.items, hasMore: false, searchMeta: result.searchMeta });
        return;
      }
      let q = db.collection("reports").where("status", "==", "open").orderBy("createdAt", dir).limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }
      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const reports = snap.docs.slice(0, reqLimit).map((d) => ({ id: d.id, ...d.data() }));
      res.status(200).json({ reports, hasMore });
      return;
    }
    if (method === "GET" && route === "/admin/reel-errors") {
      const auth = await requireAdminWith2FA(req);
      if (auth.role !== "superadmin" && !auth.permissions.canResolveReports && !auth.permissions.canModerateReels) {
        throw new ApiError(403, "FORBIDDEN_PERMISSION", "Permission required.");
      }
      enforceRateLimit(auth.uid, "admin_list_reel_errors", 60, 6e4);
      const snap = await getAdminDb().collection("reelErrors").orderBy("createdAt", "desc").limit(30).get();
      const errors = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      res.status(200).json({ errors });
      return;
    }
    if (method === "GET" && route === "/admin/roles") {
      const auth = await requireAdminWith2FA(req, true);
      enforceRateLimit(auth.uid, "admin_list_roles", 40, 6e4);
      const snap = await getAdminDb().collection("roles").orderBy("createdAt", "desc").limit(50).get();
      const roles = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
      res.status(200).json({ roles });
      return;
    }
    if (method === "GET" && route === "/admin/requests") {
      const auth = await requireAdminWith2FA(req);
      if (auth.role !== "superadmin" && !auth.permissions.canRequestAdmins) {
        throw new ApiError(403, "FORBIDDEN_PERMISSION", "Permission required.");
      }
      enforceRateLimit(auth.uid, "admin_list_requests", 40, 6e4);
      const url = new URL(req.url ?? "/", "https://localhost");
      const reqLimit = Math.min(25, Math.max(5, Number(url.searchParams.get("limit") || "8")));
      const beforeRaw = url.searchParams.get("before");
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const db = getAdminDb();
      let q = auth.role === "superadmin" ? db.collection("adminRequests").orderBy("createdAt", "desc").limit(reqLimit + 1) : db.collection("adminRequests").where("requestedBy", "==", auth.uid).orderBy("createdAt", "desc").limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }
      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const requests = snap.docs.slice(0, reqLimit).map((d) => ({ id: d.id, ...d.data() }));
      res.status(200).json({ requests, hasMore });
      return;
    }
    if (method === "GET" && route === "/admin/audit-log") {
      const auth = await requireAdminWith2FA(req, true);
      enforceRateLimit(auth.uid, "admin_list_audit", 40, 6e4);
      const url = new URL(req.url ?? "/", "https://localhost");
      const dir = normalizeSortOrder(url.searchParams.get("sort"), "desc");
      const reqLimit = Math.min(25, Math.max(5, Number(url.searchParams.get("limit") || "8")));
      const beforeRaw = url.searchParams.get("before");
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const qParam = (url.searchParams.get("q") || "").trim();
      const deepBeforeRaw = url.searchParams.get("deepBefore");
      const deepBeforeTs = deepBeforeRaw ? Number(deepBeforeRaw) : null;
      const db = getAdminDb();
      const mapRawAudit = (raw) => ({
        id: raw.id,
        ...raw.data
      });
      if (qParam) {
        const result = await runDeepAdminSearch({
          db,
          rawQuery: qParam,
          sortDir: dir,
          deepBefore: deepBeforeTs && Number.isFinite(deepBeforeTs) ? deepBeforeTs : null,
          maxReturn: 25,
          buildScanQuery: () => db.collection("auditLog").orderBy("createdAt", dir),
          fetchExactCandidates: async ({ candidates, resolvedEmailUids }) => {
            const byIdDocs = await getDocsByIds(db, "auditLog", candidates.ids);
            const actorUids = Array.from(
              /* @__PURE__ */ new Set([...candidates.uids, ...resolvedEmailUids])
            ).slice(0, 4);
            const targetIds = Array.from(/* @__PURE__ */ new Set([...candidates.ids, ...candidates.uids])).slice(0, 3);
            const [actorSnaps, targetSnaps, emailSnaps] = await Promise.all([
              Promise.all(
                actorUids.map(
                  (uid) => db.collection("auditLog").where("actorId", "==", uid).limit(15).get()
                )
              ),
              Promise.all(
                targetIds.map(
                  (tid) => db.collection("auditLog").where("targetId", "==", tid).limit(15).get()
                )
              ),
              Promise.all(
                candidates.emails.map(
                  (email) => db.collection("auditLog").where("actorEmail", "==", email).limit(15).get()
                )
              )
            ]);
            const all = [...byIdDocs];
            for (const s of [...actorSnaps, ...targetSnaps, ...emailSnaps]) {
              for (const d of s.docs) {
                all.push({ id: d.id, data: d.data() });
              }
            }
            return all;
          },
          rawToItem: mapRawAudit,
          toSearchFields: (a) => toAuditSearchFields(a)
        });
        res.status(200).json({ audit: result.items, hasMore: false, searchMeta: result.searchMeta });
        return;
      }
      let q = db.collection("auditLog").orderBy("createdAt", dir).limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }
      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const audit = snap.docs.slice(0, reqLimit).map((d) => ({ id: d.id, ...d.data() }));
      res.status(200).json({ audit, hasMore });
      return;
    }
    if (method === "PUT" && route === "/admin/app-config") {
      const auth = await requireAdminWith2FA(req, { permission: "canManagePopups" });
      enforceRateLimit(auth.uid, "update_app_config", 20, 6e4);
      const body = parseBody(req, appConfigUpdateSchema);
      const pinnedPostIds = normalizePinArrays(body.pinnedPostIds, body.pinnedPostId);
      const pinnedReelIds = normalizePinArrays(body.pinnedReelIds, body.pinnedReelId);
      const nextConfig = {
        ...body,
        updateUrl: body.updateUrl ?? "",
        releaseNotes: body.releaseNotes ?? "",
        fullScreenShowcase: body.fullScreenShowcase ?? DEFAULT_APP_PUBLIC_CONFIG.fullScreenShowcase,
        pinnedPostIds,
        pinnedReelIds,
        pinnedPostId: pinnedPostIds[0] ?? null,
        pinnedReelId: pinnedReelIds[0] ?? null,
        updatedAt: Date.now()
      };
      await saveAppConfigEverywhere(nextConfig);
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: "app_config_updated",
        targetType: "appConfig",
        targetId: "public",
        meta: {
          maintenance: nextConfig.maintenance.enabled,
          popup: nextConfig.popupModal.enabled,
          banner: nextConfig.topBanner.enabled,
          fullScreenShowcase: nextConfig.fullScreenShowcase?.enabled ?? false
        }
      });
      res.status(200).json(nextConfig);
      return;
    }
    if (method === "PATCH" && route === "/admin/app-config") {
      const auth = await requireAdminWith2FA(req, { permission: "canManagePopups" });
      enforceRateLimit(auth.uid, "update_app_config", 40, 6e4);
      const patch = parseBody(req, appConfigPatchSchema);
      const current = await getCachedAppConfig();
      const now = Date.now();
      let nextConfig = { ...current, updatedAt: now };
      if (patch.section === "maintenance") {
        nextConfig = { ...nextConfig, maintenance: patch.maintenance };
      } else if (patch.section === "topBanner") {
        nextConfig = { ...nextConfig, topBanner: patch.topBanner };
      } else if (patch.section === "popupModal") {
        nextConfig = { ...nextConfig, popupModal: patch.popupModal };
      } else if (patch.section === "promoSlides") {
        nextConfig = {
          ...nextConfig,
          promoSlidesEnabled: patch.promoSlidesEnabled,
          promoSlides: patch.promoSlides
        };
      } else if (patch.section === "fullScreenShowcase") {
        nextConfig = {
          ...nextConfig,
          fullScreenShowcase: patch.fullScreenShowcase
        };
      } else if (patch.section === "pins") {
        const pinnedPostIds = normalizePinArrays(
          patch.pinnedPostIds ?? (patch.pinnedPostId ? [patch.pinnedPostId] : []),
          patch.pinnedPostId
        );
        const pinnedReelIds = normalizePinArrays(
          patch.pinnedReelIds ?? (patch.pinnedReelId ? [patch.pinnedReelId] : []),
          patch.pinnedReelId
        );
        nextConfig = {
          ...nextConfig,
          pinnedPostIds,
          pinnedReelIds,
          pinnedPostId: pinnedPostIds[0] ?? null,
          pinnedReelId: pinnedReelIds[0] ?? null
        };
      } else if (patch.section === "version") {
        nextConfig = {
          ...nextConfig,
          latestVersion: patch.latestVersion,
          forceUpdate: patch.forceUpdate,
          updateUrl: patch.updateUrl ?? "",
          releaseNotes: patch.releaseNotes ?? ""
        };
      }
      await saveAppConfigEverywhere(nextConfig);
      res.status(200).json(nextConfig);
      return;
    }
    if (method === "POST" && route === "/admin/pin") {
      const auth = await requireAdminWith2FA(req, { permission: "canManagePopups" });
      enforceRateLimit(auth.uid, "pin_content", 30, 6e4);
      const body = parseBody(req, pinContentSchema);
      const current = await getCachedAppConfig();
      const existingList = body.targetType === "post" ? [...current.pinnedPostIds ?? (current.pinnedPostId ? [current.pinnedPostId] : [])] : [...current.pinnedReelIds ?? (current.pinnedReelId ? [current.pinnedReelId] : [])];
      let nextList = existingList;
      if (!body.targetId) {
        nextList = [];
      } else {
        const idx = existingList.indexOf(body.targetId);
        if (body.action === "unpin") {
          nextList = existingList.filter((id) => id !== body.targetId);
        } else if (body.action === "pin") {
          nextList = idx === -1 ? [...existingList, body.targetId].slice(0, 15) : existingList;
        } else if (body.action === "move_up") {
          if (idx > 0) {
            nextList = [...existingList];
            [nextList[idx - 1], nextList[idx]] = [nextList[idx], nextList[idx - 1]];
          }
        } else if (body.action === "move_down") {
          if (idx >= 0 && idx < existingList.length - 1) {
            nextList = [...existingList];
            [nextList[idx], nextList[idx + 1]] = [nextList[idx + 1], nextList[idx]];
          }
        } else {
          nextList = idx >= 0 ? existingList.filter((id) => id !== body.targetId) : [...existingList, body.targetId].slice(0, 15);
        }
      }
      const nextConfig = {
        ...current,
        ...body.targetType === "post" ? { pinnedPostIds: nextList, pinnedPostId: nextList[0] ?? null } : { pinnedReelIds: nextList, pinnedReelId: nextList[0] ?? null },
        updatedAt: Date.now()
      };
      await saveAppConfigEverywhere(nextConfig);
      res.status(200).json(nextConfig);
      return;
    }
    if (method === "POST" && route === "/admin/permissions") {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      enforceRateLimit(auth.uid, "admin_permissions", 30, 6e4);
      const body = parseBody(req, updateAdminPermissionsSchema);
      const db = getAdminDb();
      const roleRef = db.collection("roles").doc(body.uid);
      const roleSnap = await roleRef.get();
      if (!roleSnap.exists) {
        throw new ApiError(404, "ROLE_NOT_FOUND", "Admin record not found.");
      }
      const roleData = roleSnap.data();
      if (roleData.role === "superadmin") {
        throw new ApiError(400, "PROTECTED_SUPERADMIN", "Superadmin always holds full permissions.");
      }
      await roleRef.update({ permissions: body.permissions });
      invalidateSessionCache(body.uid);
      await recordAdminHistory({
        action: "permissions_updated",
        targetEmail: roleData.email || body.uid,
        targetUid: body.uid,
        actorEmail: auth.email,
        summary: `Updated custom permissions for ${roleData.email || body.uid}`
      });
      res.status(200).json({ uid: body.uid, permissions: body.permissions });
      return;
    }
    if (method === "GET" && route === "/admin/history") {
      const auth = await requireAdminWith2FA(req, true);
      enforceRateLimit(auth.uid, "admin_history", 30, 6e4);
      const url = new URL(req.url ?? "/", "https://localhost");
      const dir = normalizeSortOrder(url.searchParams.get("sort"), "desc");
      const reqLimit = Math.min(20, Math.max(5, Number(url.searchParams.get("limit") || "8")));
      const beforeRaw = url.searchParams.get("before");
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const db = getAdminDb();
      let q = db.collection("adminHistory").orderBy("createdAt", dir).limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }
      const snap = await q.get();
      let items = snap.docs.map((d) => ({
        id: d.id,
        ...d.data()
      }));
      const hasMore = items.length > reqLimit;
      if (hasMore) {
        items = items.slice(0, reqLimit);
      }
      if (!beforeTs && items.length < reqLimit) {
        const auditSnap = await db.collection("auditLog").orderBy("createdAt", dir).limit(35).get().catch(() => null);
        if (auditSnap && !auditSnap.empty) {
          const actionMap = {
            admin_appointed: "appointed",
            admin_invited: "invited",
            admin_request_approved: "request_approved",
            admin_request_rejected: "request_rejected",
            admin_revoked: "revoked"
          };
          const existingKeys = new Set(items.map((h) => `${h.action}:${h.targetEmail}:${Math.floor(h.createdAt / 2e3)}`));
          const legacyItems = auditSnap.docs.map((d) => {
            const row = d.data();
            const mapped = row.action ? actionMap[row.action] : void 0;
            if (!mapped || !row.createdAt) return null;
            const targetEmail = String(row.meta?.targetEmail || row.meta?.email || row.targetId || "");
            const dedupeKey = `${mapped}:${targetEmail}:${Math.floor(row.createdAt / 2e3)}`;
            if (existingKeys.has(dedupeKey)) return null;
            return {
              id: `legacy-${d.id}`,
              action: mapped,
              targetEmail,
              actorEmail: row.actorEmail || "Superadmin",
              summary: mapped === "revoked" ? `Revoked admin privileges for ${targetEmail}` : mapped === "request_approved" ? `Approved admin request for ${targetEmail}` : mapped === "request_rejected" ? `Rejected admin request for ${targetEmail}` : mapped === "invited" ? `Pre-approved ${targetEmail} for admin` : `Appointed ${targetEmail} as admin`,
              createdAt: row.createdAt
            };
          }).filter((x) => x !== null);
          items = [...items, ...legacyItems].sort((a, b) => dir === "asc" ? a.createdAt - b.createdAt : b.createdAt - a.createdAt).slice(0, reqLimit);
        }
      }
      res.status(200).json({ history: items, hasMore });
      return;
    }
    if (method === "GET" && route === "/admin/users") {
      const auth = await requireAdminWith2FA(req, { permission: "canViewUsers" });
      enforceRateLimit(auth.uid, "list_users", 40, 6e4);
      const url = new URL(req.url ?? "/", "https://localhost");
      const dir = normalizeSortOrder(url.searchParams.get("sort"), "desc");
      const reqLimit = Math.min(20, Math.max(5, Number(url.searchParams.get("limit") || "8")));
      const beforeRaw = url.searchParams.get("before");
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const qParam = (url.searchParams.get("q") || "").trim();
      const deepBeforeRaw = url.searchParams.get("deepBefore");
      const deepBeforeTs = deepBeforeRaw ? Number(deepBeforeRaw) : null;
      const db = getAdminDb();
      const mapRawUser = (raw) => ({
        id: raw.id,
        uid: raw.id,
        ...raw.data
      });
      if (qParam) {
        const result = await runDeepAdminSearch({
          db,
          rawQuery: qParam,
          sortDir: dir,
          deepBefore: deepBeforeTs && Number.isFinite(deepBeforeTs) ? deepBeforeTs : null,
          maxReturn: 25,
          buildScanQuery: () => db.collection("users").orderBy("createdAt", dir),
          fetchExactCandidates: async ({ candidates }) => {
            const byIdDocs = await getDocsByIds(db, "users", [...candidates.uids, ...candidates.ids]);
            const emailSnaps = await Promise.all(
              candidates.emails.map(
                (email) => db.collection("users").where("email", "==", email).limit(5).get()
              )
            );
            const all = [...byIdDocs];
            for (const s of emailSnaps) {
              for (const d of s.docs) {
                all.push({ id: d.id, data: d.data() });
              }
            }
            return all;
          },
          rawToItem: mapRawUser,
          toSearchFields: (u) => toUserSearchFields(u)
        });
        const cleanUsers = result.items.map((item) => {
          const copy = { ...item };
          delete copy.id;
          return copy;
        });
        res.status(200).json({ users: cleanUsers, hasMore: false, searchMeta: result.searchMeta });
        return;
      }
      let q = db.collection("users").orderBy("createdAt", dir).limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }
      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const users = snap.docs.slice(0, reqLimit).map((d) => ({
        uid: d.id,
        ...d.data()
      }));
      res.status(200).json({ users, hasMore });
      return;
    }
    throw new ApiError(404, "NOT_FOUND", `Route not found: ${method} ${route}`);
  } catch (err) {
    sendError(res, err);
  }
}
async function appointByEmail(email, actorUid, actorEmail) {
  const emailLower = normalizeStrictEmail(email);
  if (!emailLower) {
    throw new ApiError(400, "INVALID_EMAIL", "Invalid email address.");
  }
  if (isSuperadminEmail(emailLower)) {
    throw new ApiError(400, "ALREADY_SUPERADMIN", "That user is already the superadmin.");
  }
  const adminAuth = getAdminAuth();
  const db = getAdminDb();
  const existingUser = await adminAuth.getUserByEmail(emailLower).catch(() => null);
  if (existingUser) {
    await adminAuth.setCustomUserClaims(existingUser.uid, { role: "admin" });
    await db.collection("roles").doc(existingUser.uid).set({
      role: "admin",
      email: emailLower,
      name: existingUser.displayName || emailLower.split("@")[0],
      appointedBy: actorUid,
      createdAt: Date.now()
    });
    await db.collection("adminInvites").doc(emailLower).delete().catch(() => {
    });
    invalidateSessionCache(existingUser.uid);
    invalidateStaffBadgesCache();
    await recordAdminHistory({
      action: "appointed",
      targetEmail: emailLower,
      targetUid: existingUser.uid,
      actorEmail,
      summary: `Appointed ${emailLower} as admin`
    });
    await writeAuditLog({
      actorId: actorUid,
      actorEmail,
      action: "admin_appointed",
      targetType: "user",
      targetId: existingUser.uid,
      meta: { email: emailLower, immediate: true }
    });
    return { status: "appointed", uid: existingUser.uid, email: emailLower };
  }
  await db.collection("adminInvites").doc(emailLower).set({
    invitedBy: actorUid,
    createdAt: Date.now()
  });
  await recordAdminHistory({
    action: "invited",
    targetEmail: emailLower,
    actorEmail,
    summary: `Pre-approved ${emailLower} for admin on first sign-in`
  });
  await writeAuditLog({
    actorId: actorUid,
    actorEmail,
    action: "admin_invited",
    targetType: "invite",
    targetId: emailLower,
    meta: { email: emailLower, immediate: false }
  });
  return { status: "invited", email: emailLower };
}
export {
  handler as default
};
