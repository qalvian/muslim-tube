import { z } from 'zod';
import { extractPlainText } from './richText.js';
import { sanitizeUntrustedText } from './utils.js';
import type { AdminPermissions, AppPublicConfig, Role } from './types.js';

export const OFFICIAL_SUPERADMIN_NAME = 'MuslimTube';

export const DEFAULT_ADMIN_PERMISSIONS: AdminPermissions = {
  canModeratePosts: true,
  canModerateReels: true,
  canUploadReels: true,
  canCreatePosts: true,
  canDeletePosts: false,
  canDeleteReels: false,
  canResolveReports: true,
  canRequestAdmins: true,
  canViewUsers: false,
  canManagePopups: false,
};

export const SUPERADMIN_PERMISSIONS: AdminPermissions = {
  canModeratePosts: true,
  canModerateReels: true,
  canUploadReels: true,
  canCreatePosts: true,
  canDeletePosts: true,
  canDeleteReels: true,
  canResolveReports: true,
  canRequestAdmins: true,
  canViewUsers: true,
  canManagePopups: true,
};

export function resolveAdminPermissions(
  role: Role,
  custom?: Partial<AdminPermissions> | null,
): AdminPermissions {
  if (role === 'superadmin') return { ...SUPERADMIN_PERMISSIONS };
  if (role !== 'admin') {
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
      canManagePopups: false,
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
    canManagePopups: custom?.canManagePopups ?? DEFAULT_ADMIN_PERMISSIONS.canManagePopups,
  };
}

export const DEFAULT_APP_PUBLIC_CONFIG: AppPublicConfig = {
  maintenance: {
    enabled: false,
    mode: 'card',
    design: 'emerald_calm',
    font: 'modern',
    icon: 'wrench',
    showButton: true,
    buttonLabel: 'Check again',
    sparkle: false,
    title: 'Scheduled maintenance',
    message: 'MuslimTube is briefly upgrading its servers. Please check back soon.',
    etaText: '',
  },
  topBanner: {
    enabled: false,
    text: '',
    tone: 'info',
    design: 'navy',
    font: 'modern',
    sparkle: false,
    badgeLabel: '',
    actionLabel: '',
    actionUrl: '',
  },
  popupModal: {
    enabled: false,
    id: 'popup-1',
    kind: 'announcement',
    design: 'clean',
    font: 'modern',
    badgeLabel: '',
    sparkle: false,
    title: '',
    message: '',
    ctaLabel: '',
    ctaUrl: '',
    dismissLabel: 'Got it',
    dismissible: true,
  },
  promoSlides: [],
  promoSlidesEnabled: false,
  fullScreenShowcase: {
    enabled: false,
    campaignId: 'launch-1',
    showEveryOpen: false,
    allowSkip: true,
    finishLabel: 'Enter MuslimTube',
    slides: [],
  },
  pinnedPostId: null,
  pinnedReelId: null,
  pinnedPostIds: [],
  pinnedReelIds: [],
  latestVersion: '1.0.0',
  forceUpdate: false,
  updateUrl: '',
  releaseNotes: '',
  updatedAt: 0,
};

export const MAX_IMAGE_BYTES = 204_800; // 200 KB exact limit
export const MAX_ORIGINAL_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_CAPTION_LENGTH = 120;
export const MAX_TEXT_POST_LENGTH = 10_000;
export const MAX_COMMENT_LENGTH = 1000;
export const SUPPORT_CONTACT_EMAIL = 'qurevotechnologies@gmail.com';
export const CURRENT_APP_VERSION = '1.0.0';
export const USER_DAILY_POST_LIMIT = 2;
export const USER_DAILY_TEXT_LIMIT = 5;
export const USER_DAILY_REEL_LIMIT = 100;
export const STAFF_DAILY_POST_LIMIT = 100;
export const STAFF_DAILY_TEXT_LIMIT = 100;
export const STAFF_DAILY_REEL_LIMIT = 100;
export const MAX_SHORT_DURATION_SEC = 180;
export const ROLLING_WINDOW_MS = 24 * 60 * 60 * 1000;
export const RECENT_AUTH_WINDOW_SEC = 30 * 60;

export const ALLOWED_IMAGE_FORMATS = ['jpg', 'jpeg', 'png', 'webp'] as const;

export const REJECT_REASONS = ['Inappropriate', 'Spam', 'Low quality', 'Other'] as const;

export const REPORT_REASONS = [
  'Inappropriate content',
  'Spam or misleading',
  'Harassment or hate',
  'Broken or unplayable',
  'Other',
] as const;

export function hasHashtag(text: string): boolean {
  return text.includes('#') || text.includes('\uFF03');
}

export const captionSchema = z
  .string()
  .transform((val) => sanitizeUntrustedText(val).trim())
  .refine((val) => val.length <= MAX_CAPTION_LENGTH, {
    message: `Caption must be ${MAX_CAPTION_LENGTH} characters or less.`,
  })
  .refine((val) => !hasHashtag(val), {
    message: 'Hashtags (#) are not allowed in captions.',
  });

export const finalizePostSchema = z
  .object({
    publicId: z
      .string()
      .trim()
      .min(5)
      .max(200)
      .regex(/^muslimtube\/posts\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/, 'Invalid asset public ID'),
    caption: captionSchema,
  })
  .strict();

export const moderatePostSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    reason: z
      .string()
      .transform((v) => sanitizeUntrustedText(v).trim())
      .pipe(z.string().max(120))
      .optional(),
  })
  .strict();

export const checkReelsSchema = z
  .object({
    youtubeIds: z
      .array(z.string().trim().regex(/^[A-Za-z0-9_-]{11}$/))
      .min(1)
      .max(50),
  })
  .strict();

export const createReelsSchema = z
  .object({
    youtubeIds: z
      .array(z.string().trim().regex(/^[A-Za-z0-9_-]{11}$/))
      .min(1)
      .max(50),
  })
  .strict();

export const submitUserReelsSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            youtubeId: z.string().trim().regex(/^[A-Za-z0-9_-]{11}$/),
            caption: captionSchema.optional().default(''),
          })
          .strict(),
      )
      .min(1)
      .max(25),
  })
  .strict();

export const moderateReelSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    reason: z
      .string()
      .transform((v) => sanitizeUntrustedText(v).trim())
      .pipe(z.string().max(120))
      .optional(),
  })
  .strict();

export const updateReelSchema = z
  .object({
    active: z.boolean(),
  })
  .strict();

export const resolveReportSchema = z
  .object({
    action: z.enum(['dismiss', 'remove_content']),
  })
  .strict();

export function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/[\s()-]/g, '').replace(/^\+/, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function getIndianPhoneError(raw: string): string | null {
  const digits = normalizeIndianPhone(raw);
  if (!/^\d{10}$/.test(digits)) {
    return 'Enter a valid 10-digit Indian mobile number.';
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return 'Indian mobile numbers must start with 6, 7, 8, or 9.';
  }
  if (/^(\d)\1{9}$/.test(digits)) {
    return 'Please enter a real mobile number (repeated digits are not allowed).';
  }
  if (new Set(digits).size <= 2) {
    return 'Please enter a valid personal mobile number, not a placeholder pattern.';
  }
  if (/(\d)\1{4,}/.test(digits)) {
    return 'Please enter a valid mobile number (too many repeated consecutive digits).';
  }
  if (/^(\d{5})\1$/.test(digits)) {
    return 'Please enter a valid mobile number (repeating digit blocks are not allowed).';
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
      return 'Sequential numbers (like 9876543210 or 6789012345) are not accepted.';
    }
  }

  return null;
}

export const userAdminRequestSchema = z
  .object({
    phone: z
      .string()
      .transform((val) => normalizeIndianPhone(val))
      .superRefine((val, ctx) => {
        const err = getIndianPhoneError(val);
        if (err) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
        }
      }),
    note: z
      .string()
      .transform((v) => sanitizeUntrustedText(v).trim())
      .pipe(z.string().max(240))
      .optional()
      .default(''),
  })
  .strict();

export const contactMessageSchema = z
  .object({
    legalName: z
      .string()
      .transform((val) => sanitizeUntrustedText(val).trim())
      .refine((val) => val.length >= 2 && val.length <= 100, {
        message: 'Please enter your full legal name (2 to 100 characters).',
      }),
    phone: z
      .string()
      .transform((val) => normalizeIndianPhone(val))
      .superRefine((val, ctx) => {
        const err = getIndianPhoneError(val);
        if (err) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
        }
      }),
    email: z.string().trim().toLowerCase().email('Please enter a valid email address.').max(254),
    message: z
      .string()
      .transform((val) => sanitizeUntrustedText(val).trim())
      .refine((val) => val.length >= 10, {
        message: 'Please write at least 10 characters describing your urgent inquiry.',
      })
      .refine((val) => val.length <= 2000, {
        message: 'Message must be 2,000 characters or fewer.',
      }),
  })
  .strict();

export const totpCodeSchema = z
  .object({
    code: z
      .string()
      .transform((v) => v.replace(/\s+/g, ''))
      .refine((v) => /^\d{6}$/.test(v), {
        message: 'Enter a valid 6-digit authenticator code.',
      }),
  })
  .strict();

export const totpVerifySchema = z
  .object({
    code: z
      .string()
      .transform((v) => v.replace(/\s+/g, ''))
      .refine((v) => /^\d{6}$/.test(v))
      .optional(),
    recoveryCode: z
      .string()
      .transform((v) => v.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''))
      .refine((v) => /^[A-Z0-9]{8,12}$/.test(v))
      .optional(),
  })
  .strict()
  .refine((v) => Boolean(v.code) || Boolean(v.recoveryCode), {
    message: 'Enter a 6-digit authenticator code or backup recovery code.',
  });

export const admin2faResetSchema = z
  .object({
    uid: z.string().trim().min(1).max(128),
  })
  .strict();

export const createReportSchema = z
  .object({
    targetType: z.enum(['post', 'reel']),
    targetId: z.string().trim().min(1).max(128),
    reason: z
      .string()
      .transform((v) => sanitizeUntrustedText(v).trim())
      .pipe(z.string().min(2).max(120)),
  })
  .strict();

export const createReelErrorSchema = z
  .object({
    reelId: z.string().trim().min(1).max(128),
  })
  .strict();

export const adminRequestSchema = z
  .object({
    targetEmail: z.string().trim().toLowerCase().email().max(254),
    note: z
      .string()
      .transform((v) => sanitizeUntrustedText(v).trim())
      .pipe(z.string().min(3).max(240)),
  })
  .strict();

export const adminRequestDecisionSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
  })
  .strict();

export const appointAdminSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
  })
  .strict();

export const revokeAdminSchema = z
  .object({
    uid: z.string().trim().min(1).max(128),
  })
  .strict();

export const suspendUserSchema = z
  .object({
    suspended: z.boolean(),
  })
  .strict();

export const adminPermissionsSchema = z
  .object({
    canModeratePosts: z.boolean(),
    canModerateReels: z.boolean(),
    canUploadReels: z.boolean(),
    canCreatePosts: z.boolean(),
    canDeletePosts: z.boolean(),
    canDeleteReels: z.boolean(),
    canResolveReports: z.boolean(),
    canRequestAdmins: z.boolean(),
    canViewUsers: z.boolean(),
    canManagePopups: z.boolean(),
  })
  .strict();

export const updateAdminPermissionsSchema = z
  .object({
    uid: z.string().trim().min(1).max(128),
    permissions: adminPermissionsSchema,
  })
  .strict();

const safeOptionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((val) => !val || /^https?:\/\//i.test(val), {
    message: 'Links must begin with https:// or http://',
  })
  .optional()
  .default('');

const broadcastFontSchema = z
  .enum(['modern', 'rounded', 'geometric', 'classic', 'editorial', 'serif', 'arabic_inspired', 'mono'])
  .optional()
  .default('modern');

const broadcastArtworkSchema = z
  .enum([
    'none',
    'crescent_stars',
    'mosque_dome',
    'lantern_glow',
    'islamic_star',
    'sparkles_burst',
    'book_noor',
    'megaphone_wave',
    'rocket_launch',
    'shield_lock',
    'hourglass',
    'gift_ribbon',
  ])
  .optional()
  .default('none');

const broadcastPatternSchema = z
  .enum(['none', 'islamic_lattice', 'mihrab_arch', 'radial_halo', 'dot_matrix', 'horizon_waves'])
  .optional()
  .default('none');

const broadcastButtonStyleSchema = z
  .enum(['pill', 'rounded', 'glass_outline', 'gold_foil'])
  .optional()
  .default('pill');

const fullScreenLayoutSchema = z
  .enum(['centered_hero', 'glass_card', 'mihrab_arch'])
  .optional()
  .default('centered_hero');

const maintenanceConfigSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(['card', 'strict_blank', 'dark_notice']).optional().default('card'),
  design: z
    .enum(['emerald_calm', 'midnight_stars', 'royal_gold', 'clean_minimal', 'amber_alert', 'strict_blank'])
    .optional()
    .default('emerald_calm'),
  font: broadcastFontSchema,
  icon: z.enum(['wrench', 'sparkles', 'crescent', 'shield', 'clock']).optional().default('wrench'),
  artwork: broadcastArtworkSchema,
  pattern: broadcastPatternSchema,
  buttonStyle: broadcastButtonStyleSchema,
  showButton: z.boolean().optional().default(true),
  buttonLabel: z.string().trim().max(40).optional().default('Check again'),
  sparkle: z.boolean().optional().default(false),
  title: z.string().trim().max(120),
  message: z.string().trim().max(500),
  etaText: z.string().trim().max(80).optional().default(''),
});

const topBannerConfigSchema = z.object({
  enabled: z.boolean(),
  text: z.string().trim().max(220),
  tone: z.enum(['info', 'warning', 'update', 'success']),
  design: z
    .enum(['navy', 'emerald', 'gold', 'midnight', 'sunset', 'rose', 'ocean', 'pearl', 'aurora', 'festive'])
    .optional()
    .default('navy'),
  font: broadcastFontSchema,
  artwork: broadcastArtworkSchema,
  pattern: broadcastPatternSchema,
  buttonStyle: broadcastButtonStyleSchema,
  sparkle: z.boolean().optional().default(false),
  badgeLabel: z.string().trim().max(24).optional().default(''),
  actionLabel: z.string().trim().max(40).optional().default(''),
  actionUrl: safeOptionalUrl,
});

const popupModalConfigSchema = z.object({
  enabled: z.boolean(),
  id: z.string().trim().min(1).max(80),
  kind: z.enum(['announcement', 'maintenance_warning', 'update', 'welcome']),
  design: z
    .enum([
      'clean',
      'emerald_header',
      'royal_gold',
      'midnight',
      'warm_cream',
      'sky_update',
      'festive_sparkle',
      'amber_alert',
    ])
    .optional()
    .default('clean'),
  font: broadcastFontSchema,
  artwork: broadcastArtworkSchema,
  pattern: broadcastPatternSchema,
  buttonStyle: broadcastButtonStyleSchema,
  badgeLabel: z.string().trim().max(32).optional().default(''),
  sparkle: z.boolean().optional().default(false),
  title: z.string().trim().max(120),
  message: z.string().trim().max(800),
  ctaLabel: z.string().trim().max(40).optional().default(''),
  ctaUrl: safeOptionalUrl,
  dismissLabel: z.string().trim().max(30).optional().default('Got it'),
  dismissible: z.boolean(),
});

const promoSlideItemSchema = z.object({
  id: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(100),
  subtitle: z.string().trim().min(1).max(280),
  badge: z.string().trim().max(30).optional().default(''),
  theme: z.enum([
    'madinah_emerald',
    'kaaba_obsidian',
    'fajr_dawn',
    'andalus_ivory',
    'sapphire_moon',
    'oasis_teal',
    'oud_burgundy',
    'celestial_silver',
    'amber_sand',
    'diamond_sky',
    'emerald',
    'navy',
    'gold',
    'slate',
    'aurora',
    'sunset',
    'ruby',
    'pearl',
    'royal_plum',
    'festive_sparkle',
  ]),
  font: broadcastFontSchema,
  artwork: broadcastArtworkSchema,
  pattern: broadcastPatternSchema,
  buttonStyle: broadcastButtonStyleSchema,
  layout: fullScreenLayoutSchema,
  highlights: z.array(z.string().trim().min(1).max(48)).max(3).optional().default([]),
  sparkle: z.boolean().optional().default(false),
  actionLabel: z.string().trim().max(40).optional().default(''),
  actionUrl: safeOptionalUrl,
});

const fullScreenShowcaseSchema = z.object({
  enabled: z.boolean(),
  campaignId: z.string().trim().min(1).max(80),
  showEveryOpen: z.boolean().optional().default(false),
  allowSkip: z.boolean().optional().default(true),
  finishLabel: z.string().trim().max(40).optional().default('Enter MuslimTube'),
  slides: z.array(promoSlideItemSchema).max(6),
});

const pinnedIdsListSchema = z.array(z.string().trim().min(1).max(128)).max(15).optional();

export const appConfigUpdateSchema = z.object({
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
  releaseNotes: z.string().trim().max(500).optional().default(''),
});

export const appConfigPatchSchema = z.discriminatedUnion('section', [
  z.object({ section: z.literal('maintenance'), maintenance: maintenanceConfigSchema }),
  z.object({ section: z.literal('topBanner'), topBanner: topBannerConfigSchema }),
  z.object({ section: z.literal('popupModal'), popupModal: popupModalConfigSchema }),
  z.object({
    section: z.literal('promoSlides'),
    promoSlidesEnabled: z.boolean(),
    promoSlides: z.array(promoSlideItemSchema).max(10),
  }),
  z.object({
    section: z.literal('fullScreenShowcase'),
    fullScreenShowcase: fullScreenShowcaseSchema,
  }),
  z.object({
    section: z.literal('pins'),
    pinnedPostId: z.string().trim().max(128).nullable().optional().default(null),
    pinnedReelId: z.string().trim().max(128).nullable().optional().default(null),
    pinnedPostIds: pinnedIdsListSchema,
    pinnedReelIds: pinnedIdsListSchema,
  }),
  z.object({
    section: z.literal('version'),
    latestVersion: z.string().trim().min(1).max(32),
    forceUpdate: z.boolean(),
    updateUrl: safeOptionalUrl,
    releaseNotes: z.string().trim().max(500).optional().default(''),
  }),
]);

export const pinContentSchema = z
  .object({
    targetType: z.enum(['post', 'reel']),
    targetId: z.string().trim().min(1).max(128).nullable(),
    action: z.enum(['toggle', 'pin', 'unpin', 'move_up', 'move_down']).optional().default('toggle'),
  })
  .strict();

export const bulkPostsActionSchema = z
  .object({
    action: z.enum(['approved', 'rejected', 'delete']),
    ids: z.array(z.string().trim().min(1).max(128)).min(1).max(50),
    reason: z
      .string()
      .transform((v) => sanitizeUntrustedText(v).trim())
      .pipe(z.string().max(120))
      .optional(),
  })
  .strict();

export const bulkReelsActionSchema = z
  .object({
    action: z.enum(['approved', 'rejected', 'delete', 'activate', 'deactivate']),
    ids: z.array(z.string().trim().min(1).max(128)).min(1).max(50),
    reason: z
      .string()
      .transform((v) => sanitizeUntrustedText(v).trim())
      .pipe(z.string().max(120))
      .optional(),
  })
  .strict();

export const bulkReportsActionSchema = z
  .object({
    action: z.enum(['dismiss', 'remove_content']),
    ids: z.array(z.string().trim().min(1).max(128)).min(1).max(50),
  })
  .strict();

export const likeToggleSchema = z
  .object({
    postId: z.string().trim().min(1).max(128),
  })
  .strict();

export const createCommentSchema = z
  .object({
    text: z
      .string()
      .transform((val) => sanitizeUntrustedText(val).trim())
      .refine((val) => val.length >= 1, {
        message: 'Comment cannot be empty.',
      })
      .refine((val) => val.length <= MAX_COMMENT_LENGTH, {
        message: `Comment must be ${MAX_COMMENT_LENGTH} characters or less.`,
      }),
    parentId: z.string().trim().min(1).max(128).nullable().optional(),
  })
  .strict();

export const richTextRunSchema = z
  .object({
    text: z
      .string()
      .transform((v) => sanitizeUntrustedText(v))
      .pipe(z.string().max(MAX_TEXT_POST_LENGTH)),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    underline: z.boolean().optional(),
    highlight: z.boolean().optional(),
  })
  .strict();

export const richParagraphSchema = z
  .object({
    dir: z.enum(['auto', 'ltr', 'rtl']).optional(),
    runs: z.array(richTextRunSchema).min(1).max(200),
  })
  .strict();

export const createTextPostSchema = z
  .object({
    textBlocks: z.array(richParagraphSchema).min(1).max(400),
    textDirection: z.enum(['auto', 'ltr', 'rtl']).default('auto'),
  })
  .strict()
  .refine((val) => extractPlainText(val.textBlocks).length >= 1, {
    message: 'Please write some text before posting.',
  })
  .refine((val) => extractPlainText(val.textBlocks).length <= MAX_TEXT_POST_LENGTH, {
    message: `Text posts must be ${MAX_TEXT_POST_LENGTH.toLocaleString()} characters or fewer.`,
  });

export const registerFcmTokenSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(20)
      .max(512)
      .regex(/^[A-Za-z0-9:_-]+$/, 'Invalid push registration token'),
    platform: z.enum(['android', 'ios', 'web']).default('android'),
    sdkInt: z.number().int().min(0).max(100).optional(),
  })
  .strict();

export const unregisterFcmTokenSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(20)
      .max(512)
      .regex(/^[A-Za-z0-9:_-]+$/)
      .optional(),
  })
  .strict();
