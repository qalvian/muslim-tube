import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  CURRENT_APP_VERSION,
  REELS_RING_BUCKETS,
  bucketToAnchor,
  generateReelRandKey,
  normalizeBucket,
  pickRandomBucket,
  shuffleDiverseCreators,
  DEFAULT_APP_PUBLIC_CONFIG,
  MAX_IMAGE_BYTES,
  OFFICIAL_SUPERADMIN_NAME,
  ROLLING_WINDOW_MS,
  STAFF_DAILY_POST_LIMIT,
  STAFF_DAILY_REEL_LIMIT,
  STAFF_DAILY_TEXT_LIMIT,
  USER_DAILY_POST_LIMIT,
  USER_DAILY_REEL_LIMIT,
  USER_DAILY_TEXT_LIMIT,
  admin2faResetSchema,
  adminRequestDecisionSchema,
  adminRequestSchema,
  appConfigPatchSchema,
  appConfigUpdateSchema,
  appointAdminSchema,
  buildCloudinaryDeliveryUrl,
  buildTextExcerpt,
  bulkPostsActionSchema,
  bulkReelsActionSchema,
  bulkReportsActionSchema,
  checkReelsSchema,
  contactMessageSchema,
  createCommentSchema,
  createReelErrorSchema,
  createReelsSchema,
  createReportSchema,
  createTextPostSchema,
  extractPlainText,
  finalizePostSchema,
  formatWaitDuration,
  likeToggleSchema,
  moderatePostSchema,
  moderateReelSchema,
  normalizeSortOrder,
  pinContentSchema,
  registerFcmTokenSchema,
  resolveAdminPermissions,
  resolveReportSchema,
  revokeAdminSchema,
  submitUserReelsSchema,
  suspendUserSchema,
  toAuditSearchFields,
  toPostSearchFields,
  toReelSearchFields,
  toReportSearchFields,
  toUserSearchFields,
  totpCodeSchema,
  totpVerifySchema,
  unregisterFcmTokenSchema,
  updateAdminPermissionsSchema,
  updateReelSchema,
  userAdminRequestSchema,
  type AdminHistoryAction,
  type AdminPermissions,
  type AdminRequestStatus,
  type AppPublicConfig,
  type AuditLogRecord,
  type DailyStreakSummary,
  type PostRecord,
  type ReelRecord,
  type ReportRecord,
  type Role,
  type SessionResponse,
  type UserProfile,
} from '@muslimtube/shared';
import {
  fetchUserMetaMap,
  getDocsByIds,
  runDeepAdminSearch,
  type RawDocItem,
} from './lib/adminSearch.js';
import { writeAuditLog } from './lib/audit.js';
import {
  notifyUsersOfNewPost,
  registerUserFcmToken,
  unregisterUserFcmToken,
  type NewPostNotificationPayload,
} from './lib/notifications.js';
import {
  assertNotSuspended,
  requireAuth,
  requireRecentAuth,
  requireStaff,
  type AuthContext,
} from './lib/auth.js';
import {
  destroyCloudinaryAsset,
  getCloudinaryConfig,
  signCloudinaryParams,
  verifyCloudinaryAsset,
} from './lib/cloudinary.js';
import { getServerEnv } from './lib/env.js';
import { getAdminAuth, getAdminDb, getAdminRtdb } from './lib/firebase.js';
import {
  ADMIN_2FA_COOKIE_NAME,
  ApiError,
  applyCors,
  clearAdmin2faCookie,
  getClientIp,
  getCookie,
  parseBody,
  sendError,
  setAdmin2faCookie,
} from './lib/http.js';
import {
  assert2faNotLocked,
  clear2faFailures,
  enforceDistributedRateLimit,
  enforceRateLimit,
  record2faFailure,
} from './lib/rateLimit.js';
import { isSuperadminEmail, normalizeStrictEmail, resolveAndSyncUserRole } from './lib/roles.js';
import { matchRoutePolicy } from './lib/routePolicy.js';
import {
  buildTotpUri,
  computeClientFingerprint,
  decryptTotpSecret,
  encryptTotpSecret,
  generateBackupCodes,
  generateTotpSecret,
  signAdmin2faToken,
  verifyAdmin2faTokenWithInfo,
  verifyBackupCode,
  verifyTotpCode,
  type BackupCodeEntry,
} from './lib/totp.js';
import { checkYouTubeVideos } from './lib/youtube.js';

const SESSION_CACHE_TTL_MS = 20_000;
const sessionCache = new Map<string, { payload: SessionResponse; expiresAt: number }>();

function invalidateSessionCache(uid?: string | null) {
  if (!uid) return;
  sessionCache.delete(uid);
}

const STAFF_BADGES_CACHE_TTL_MS = 60_000;
let staffBadgesCache: { badges: Record<string, 'admin' | 'superadmin'>; expiresAt: number } | null = null;

function invalidateStaffBadgesCache() {
  staffBadgesCache = null;
}

const PUBLIC_FEED_CACHE_TTL_MS = 5_000;
let publicFeedCache: {
  payload: { posts: Array<Record<string, unknown>>; hasMore: boolean; nextCursor: number | null };
  expiresAt: number;
} | null = null;

function invalidatePublicFeedCache() {
  publicFeedCache = null;
}

const PUBLIC_REELS_CACHE_TTL_MS = 10_000;
const PUBLIC_REELS_BUCKET_SLICE_SIZE = 20;
const publicReelsBucketCache = new Map<
  number,
  {
    orderedReels: Array<Record<string, unknown>>;
    hasMore: boolean;
    mode: 'randKey' | 'createdAt_fallback';
    anchor: number;
    phase: 1 | 2;
    cursorRandKey: number | null;
    minCreatedAt: number | null;
    maxCreatedAt: number | null;
    expiresAt: number;
  }
>();
let reelsBoundsCache: { minCreatedAt: number; maxCreatedAt: number; expiresAt: number } | null = null;
let lastReelsBackfillAt = 0;
let reelsBackfillExhaustedUntil = 0;
let reelsBackfillCursor: number | null = null;
let reelsBackfillDirection: 'desc' | 'asc' = 'desc';

function invalidatePublicReelsCache() {
  publicReelsBucketCache.clear();
  reelsBoundsCache = null;
  reelsBackfillExhaustedUntil = 0;
}

async function safeNotifyNewPost(payload: NewPostNotificationPayload): Promise<void> {
  await Promise.race([
    notifyUsersOfNewPost(payload),
    new Promise((resolve) => setTimeout(resolve, 4_500)),
  ]).catch(() => {});
}

async function stampMissingRandKeys(
  db: ReturnType<typeof getAdminDb>,
  docs: Array<FirebaseFirestore.QueryDocumentSnapshot>,
): Promise<Map<string, number>> {
  const stamped = new Map<string, number>();
  const missing = docs.filter((d) => {
    const rk = d.data()?.randKey;
    return typeof rk !== 'number' || !Number.isFinite(rk);
  });
  if (missing.length === 0) return stamped;

  for (let i = 0; i < missing.length; i += 400) {
    const chunk = missing.slice(i, i + 400);
    const batch = db.batch();
    for (const d of chunk) {
      const nextKey = generateReelRandKey();
      stamped.set(d.id, nextKey);
      batch.update(d.ref, { randKey: nextKey });
    }
    await batch.commit();
  }
  return stamped;
}

async function maybeBackfillLegacyReelsRandKeys(
  db: ReturnType<typeof getAdminDb>,
): Promise<void> {
  const now = Date.now();
  if (now < reelsBackfillExhaustedUntil) return;
  if (now - lastReelsBackfillAt < 45_000) return;
  lastReelsBackfillAt = now;

  try {
    let q = db
      .collection('reels')
      .where('active', '==', true)
      .orderBy('createdAt', reelsBackfillDirection)
      .limit(350);
    if (reelsBackfillCursor !== null) {
      q = q.startAfter(reelsBackfillCursor);
    }
    const snap = await q.get();
    if (snap.empty) {
      reelsBackfillCursor = null;
      reelsBackfillDirection = reelsBackfillDirection === 'desc' ? 'asc' : 'desc';
      if (reelsBackfillDirection === 'desc') {
        reelsBackfillExhaustedUntil = now + 5 * 60_000;
      }
      return;
    }

    const stamped = await stampMissingRandKeys(db, snap.docs);
    const lastCreated = snap.docs[snap.docs.length - 1]?.data()?.createdAt;
    if (snap.docs.length < 350) {
      reelsBackfillCursor = null;
      reelsBackfillDirection = reelsBackfillDirection === 'desc' ? 'asc' : 'desc';
      if (stamped.size === 0 && reelsBackfillDirection === 'desc') {
        reelsBackfillExhaustedUntil = now + 5 * 60_000;
      }
    } else if (typeof lastCreated === 'number') {
      reelsBackfillCursor = lastCreated;
    }
  } catch {
    // Best-effort background backfill; never disrupt public feed responses
  }
}

async function getActiveReelsCreatedAtBounds(
  db: ReturnType<typeof getAdminDb>,
): Promise<{ minCreatedAt: number; maxCreatedAt: number }> {
  const now = Date.now();
  if (reelsBoundsCache && reelsBoundsCache.expiresAt > now) {
    return {
      minCreatedAt: reelsBoundsCache.minCreatedAt,
      maxCreatedAt: reelsBoundsCache.maxCreatedAt,
    };
  }

  const [newestSnap, oldestSnap] = await Promise.all([
    db.collection('reels').where('active', '==', true).orderBy('createdAt', 'desc').limit(1).get(),
    db.collection('reels').where('status', '==', 'approved').orderBy('createdAt', 'asc').limit(1).get(),
  ]);

  const maxRaw = newestSnap.docs[0]?.data()?.createdAt;
  const minRaw = oldestSnap.docs[0]?.data()?.createdAt;
  const maxCreatedAt = typeof maxRaw === 'number' ? maxRaw : now;
  const minCreatedAt = typeof minRaw === 'number' ? Math.min(minRaw, maxCreatedAt) : maxCreatedAt;
  reelsBoundsCache = { minCreatedAt, maxCreatedAt, expiresAt: now + 60_000 };
  return { minCreatedAt, maxCreatedAt };
}

const APP_CONFIG_CACHE_TTL_MS = 2_000;
let appConfigCache: { config: AppPublicConfig; expiresAt: number } | null = null;

async function saveAppConfigEverywhere(nextConfig: AppPublicConfig): Promise<void> {
  await Promise.all([
    getAdminDb().collection('appConfig').doc('public').set(nextConfig),
    getAdminRtdb().ref('appConfig/public').set(nextConfig).catch(() => {}),
  ]);
  appConfigCache = { config: nextConfig, expiresAt: Date.now() + APP_CONFIG_CACHE_TTL_MS };
}

function normalizePinArrays(
  idsInput: unknown,
  legacySingle: string | null | undefined,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(idsInput)) {
    for (const raw of idsInput) {
      if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          out.push(trimmed);
        }
      }
    }
  }
  if (typeof legacySingle === 'string' && legacySingle.trim() && !seen.has(legacySingle.trim())) {
    out.unshift(legacySingle.trim());
  }
  return out.slice(0, 15);
}

async function getCachedAppConfig(bypassCache = false): Promise<AppPublicConfig> {
  const now = Date.now();
  if (!bypassCache && appConfigCache && appConfigCache.expiresAt > now) {
    return appConfigCache.config;
  }

  const snap = await getAdminDb().collection('appConfig').doc('public').get();
  const data = snap.exists ? (snap.data() as Partial<AppPublicConfig>) : {};
  const legacyPostPin = typeof data.pinnedPostId === 'string' && data.pinnedPostId ? data.pinnedPostId : null;
  const legacyReelPin = typeof data.pinnedReelId === 'string' && data.pinnedReelId ? data.pinnedReelId : null;
  const pinnedPostIds = normalizePinArrays(data.pinnedPostIds, legacyPostPin);
  const pinnedReelIds = normalizePinArrays(data.pinnedReelIds, legacyReelPin);

  const merged: AppPublicConfig = {
    maintenance: {
      ...DEFAULT_APP_PUBLIC_CONFIG.maintenance,
      ...(data.maintenance ?? {}),
    },
    topBanner: {
      ...DEFAULT_APP_PUBLIC_CONFIG.topBanner,
      ...(data.topBanner ?? {}),
    },
    popupModal: {
      ...DEFAULT_APP_PUBLIC_CONFIG.popupModal,
      ...(data.popupModal ?? {}),
    },
    promoSlides: Array.isArray(data.promoSlides) ? data.promoSlides : [],
    promoSlidesEnabled: data.promoSlidesEnabled === true,
    fullScreenShowcase: {
      ...DEFAULT_APP_PUBLIC_CONFIG.fullScreenShowcase!,
      ...(data.fullScreenShowcase ?? {}),
      slides: Array.isArray(data.fullScreenShowcase?.slides) ? data.fullScreenShowcase.slides : [],
    },
    pinnedPostId: pinnedPostIds[0] ?? null,
    pinnedReelId: pinnedReelIds[0] ?? null,
    pinnedPostIds,
    pinnedReelIds,
    latestVersion:
      (typeof data.latestVersion === 'string' && data.latestVersion.trim()) ||
      (process.env.LATEST_APP_VERSION?.trim() || CURRENT_APP_VERSION).replace(/^v/i, ''),
    forceUpdate: data.forceUpdate === true,
    updateUrl:
      (typeof data.updateUrl === 'string' && data.updateUrl.trim()) ||
      process.env.APP_UPDATE_URL?.trim() ||
      process.env.PUBLIC_BASE_URL?.trim() ||
      '',
    releaseNotes:
      (typeof data.releaseNotes === 'string' && data.releaseNotes.trim()) ||
      process.env.APP_RELEASE_NOTES?.trim() ||
      'Latest stability, design, and performance improvements.',
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
  };

  appConfigCache = { config: merged, expiresAt: now + APP_CONFIG_CACHE_TTL_MS };
  return merged;
}

function resolvePublicAuthorName(role: Role, rawName?: string | null): string {
  if (role === 'superadmin') return OFFICIAL_SUPERADMIN_NAME;
  return rawName?.trim() || 'MuslimTube Member';
}

async function recordAdminHistory(entry: {
  action: AdminHistoryAction;
  targetEmail: string;
  targetUid?: string;
  actorEmail: string;
  summary: string;
}): Promise<void> {
  await getAdminDb()
    .collection('adminHistory')
    .add({
      action: entry.action,
      targetEmail: entry.targetEmail,
      ...(entry.targetUid ? { targetUid: entry.targetUid } : {}),
      actorEmail: entry.actorEmail,
      summary: entry.summary,
      createdAt: Date.now(),
    })
    .catch(() => {});
}

interface StaffSecretDoc {
  enabled?: boolean;
  encryptedSecret?: string;
  pendingEncryptedSecret?: string;
  lastUsedStep?: number;
  sessionVersion?: number;
  backupCodeHashes?: BackupCodeEntry[];
  createdAt?: number;
  updatedAt?: number;
}

const OVERVIEW_CACHE_TTL_MS = 30_000;
let overviewCache: {
  data: { pendingPosts: number; pendingReels: number; openReports: number; activeReels: number };
  expiresAt: number;
} | null = null;

function invalidateOverviewCache() {
  overviewCache = null;
}

async function getStaffSecretData(uid: string): Promise<StaffSecretDoc | null> {
  const snap = await getAdminDb().collection('staffSecrets').doc(uid).get();
  return snap.exists ? (snap.data() as StaffSecretDoc) : null;
}

const activeResByReq = new WeakMap<VercelRequest, VercelResponse>();

function getHeaderAdmin2faToken(req: VercelRequest): string {
  const rawHeader = req.headers['x-admin-2fa'];
  if (typeof rawHeader === 'string' && rawHeader.trim()) return rawHeader.trim();
  return getCookie(req, ADMIN_2FA_COOKIE_NAME);
}

function getRequestClientHash(req: VercelRequest): string {
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  const clientHeader =
    typeof req.headers['x-admin-client'] === 'string' ? req.headers['x-admin-client'] : '';
  return computeClientFingerprint(ua, clientHeader);
}

async function requireAdminStepUp2FA(
  req: VercelRequest,
  auth: { uid: string; email: string },
  clientIp: string,
): Promise<void> {
  const rawStepup = req.headers['x-admin-2fa-stepup'];
  const code = typeof rawStepup === 'string' ? rawStepup.replace(/\D+/g, '').trim() : '';
  if (!/^\d{6}$/.test(code)) {
    throw new ApiError(
      403,
      'STEPUP_2FA_REQUIRED',
      'Enter your 6-digit Google Authenticator code to confirm this sensitive action.',
    );
  }

  await assert2faNotLocked(auth.uid, clientIp);
  const db = getAdminDb();
  const secretRef = db.collection('staffSecrets').doc(auth.uid);
  const secretSnap = await secretRef.get();
  const secretData = secretSnap.exists ? (secretSnap.data() as StaffSecretDoc) : null;
  if (!secretData?.enabled || !secretData.encryptedSecret) {
    throw new ApiError(403, 'TOTP_ENROLLMENT_REQUIRED', 'Two-step verification must be active first.');
  }

  let secret: Buffer;
  try {
    secret = decryptTotpSecret(secretData.encryptedSecret, auth.uid);
  } catch {
    throw new ApiError(
      409,
      'TOTP_KEY_MISMATCH',
      'Your saved 2-step verification secret does not match the server encryption key. Delete your doc in Firestore "staffSecrets" (or set TOTP_ENCRYPTION_KEY_PREVIOUS) and re-enroll.',
    );
  }
  const verification = verifyTotpCode(secret, code, Date.now(), secretData.lastUsedStep);
  if (!verification.ok) {
    await record2faFailure(auth.uid, clientIp);
    throw new ApiError(400, 'INVALID_2FA_CODE', 'Verification code invalid or already used.');
  }

  await Promise.all([
    secretRef.update({ lastUsedStep: verification.step, updatedAt: Date.now() }),
    clear2faFailures(auth.uid, clientIp),
  ]);
}

async function requireAdminWith2FA(
  req: VercelRequest,
  optionsOrSuperOnly: boolean | { superOnly?: boolean; permission?: keyof AdminPermissions } = false,
): Promise<AuthContext & { role: 'admin' | 'superadmin'; permissions: AdminPermissions }> {
  const opts =
    typeof optionsOrSuperOnly === 'boolean' ? { superOnly: optionsOrSuperOnly } : optionsOrSuperOnly;
  const res = activeResByReq.get(req);

  let auth: AuthContext & { role: 'admin' | 'superadmin' };
  try {
    auth = await requireStaff(req);
  } catch (err) {
    if (res) clearAdmin2faCookie(req, res);
    throw err;
  }

  if (opts.superOnly && auth.role !== 'superadmin') {
    throw new ApiError(403, 'FORBIDDEN', 'Superadmin access is required.');
  }

  const db = getAdminDb();
  const [roleSnap, userSnap, secretSnap] = await Promise.all([
    auth.role === 'admin' ? db.collection('roles').doc(auth.uid).get() : Promise.resolve(null),
    db.collection('users').doc(auth.uid).get(),
    db.collection('staffSecrets').doc(auth.uid).get(),
  ]);

  if (userSnap.exists && userSnap.data()?.suspended === true) {
    if (res) clearAdmin2faCookie(req, res);
    throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended.');
  }

  if (auth.role === 'admin' && (!roleSnap?.exists || roleSnap.data()?.role !== 'admin')) {
    if (res) clearAdmin2faCookie(req, res);
    throw new ApiError(403, 'FORBIDDEN', 'Admin privileges have been revoked.');
  }

  const permissions = resolveAdminPermissions(
    auth.role,
    roleSnap?.exists ? (roleSnap.data()?.permissions as Partial<AdminPermissions> | undefined) : undefined,
  );

  if (opts.permission && auth.role !== 'superadmin' && !permissions[opts.permission]) {
    throw new ApiError(
      403,
      'FORBIDDEN_PERMISSION',
      'Superadmin has not enabled this permission for your admin account.',
    );
  }

  const secretData = secretSnap.exists ? (secretSnap.data() as StaffSecretDoc) : null;
  if (!secretData?.enabled) {
    if (res) clearAdmin2faCookie(req, res);
    throw new ApiError(
      403,
      'TOTP_ENROLLMENT_REQUIRED',
      'Two-step verification must be set up with Google Authenticator before using Admin controls.',
    );
  }

  const token = getHeaderAdmin2faToken(req);
  const check = verifyAdmin2faTokenWithInfo(token, {
    uid: auth.uid,
    authTime: auth.authTime,
    role: auth.role,
    sessionVersion: Number(secretData.sessionVersion || 1),
    clientHash: getRequestClientHash(req),
  });
  if (!check.ok) {
    if (res) clearAdmin2faCookie(req, res);
    throw new ApiError(
      403,
      'TOTP_REQUIRED',
      'Google Authenticator verification is required for this admin session.',
    );
  }

  // Silently extend active persistent session whenever proof is older than 24h
  if (check.shouldRenew && res) {
    const freshToken = signAdmin2faToken({
      uid: auth.uid,
      authTime: auth.authTime,
      role: auth.role,
      sessionVersion: Number(secretData.sessionVersion || 1),
      clientHash: getRequestClientHash(req),
    });
    setAdmin2faCookie(req, res, freshToken);
    if (typeof req.headers['x-admin-2fa'] === 'string') {
      res.setHeader('X-Admin-2FA-Refresh', freshToken);
    }
  }

  return { ...auth, permissions };
}

function getPathSegments(req: VercelRequest): string[] {
  const rawUrl = req.url ?? '/';
  if (rawUrl.length > 2048 || rawUrl.includes('\0')) {
    throw new ApiError(400, 'INVALID_URL', 'Malformed request path.');
  }
  let url: URL;
  try {
    url = new URL(rawUrl, 'https://localhost');
  } catch {
    throw new ApiError(400, 'INVALID_URL', 'Malformed request URL.');
  }
  const trimmed = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
  if (!trimmed) return [];
  try {
    const rawSegs = trimmed.split('/').filter(Boolean);
    return rawSegs.map((s) => decodeURIComponent(s));
  } catch {
    throw new ApiError(400, 'INVALID_URL', 'Malformed URL encoding.');
  }
}

function sendJsonWithEtag(
  req: VercelRequest,
  res: VercelResponse,
  payload: unknown,
  cacheControl: string,
): void {
  const body = JSON.stringify(payload);
  const etag = `"${crypto.createHash('sha1').update(body).digest('base64url')}"`;
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('ETag', etag);
  const ifNoneMatch = typeof req.headers['if-none-match'] === 'string' ? req.headers['if-none-match'] : '';
  if (ifNoneMatch === etag) {
    res.status(304).end();
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(200).send(body);
}

function getDailyLimitForRole(role: Role, kind: 'image' | 'text' | 'reel' = 'image'): number {
  if (kind === 'text') {
    return role === 'admin' || role === 'superadmin'
      ? STAFF_DAILY_TEXT_LIMIT
      : USER_DAILY_TEXT_LIMIT;
  }
  if (kind === 'reel') {
    return role === 'admin' || role === 'superadmin'
      ? STAFF_DAILY_REEL_LIMIT
      : USER_DAILY_REEL_LIMIT;
  }
  return role === 'admin' || role === 'superadmin'
    ? STAFF_DAILY_POST_LIMIT
    : USER_DAILY_POST_LIMIT;
}

function computeRollingLimit(
  recentRaw: unknown,
  role: Role,
  now = Date.now(),
  kind: 'image' | 'text' | 'reel' = 'image',
) {
  const dailyLimit = getDailyLimitForRole(role, kind);
  const cutoff = now - ROLLING_WINDOW_MS;
  const recent = Array.isArray(recentRaw)
    ? recentRaw
        .filter((ts): ts is number => typeof ts === 'number' && ts > cutoff)
        .sort((a, b) => a - b)
    : [];
  const remainingToday = Math.max(0, dailyLimit - recent.length);
  const nextAvailableAt = remainingToday === 0 && recent.length > 0 ? recent[0] + ROLLING_WINDOW_MS : null;
  return { recent, dailyLimit, remainingToday, nextAvailableAt };
}

function toUtcDayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addUtcDays(dayKey: string, delta: number): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return toUtcDayKey(dt.getTime());
}

function computeApprovedPostStreak(approvedTimestamps: number[], now = Date.now()): DailyStreakSummary {
  const daySet = new Set(approvedTimestamps.map((ts) => toUtcDayKey(ts)));
  const todayKey = toUtcDayKey(now);
  const yesterdayKey = addUtcDays(todayKey, -1);
  const postedToday = daySet.has(todayKey);

  // Calendar week starting Monday (Mon=0 .. Sun=6) so Monday always maps to the first dot
  const utcDay = new Date(now).getUTCDay();
  const monOffset = (utcDay + 6) % 7;
  const mondayKey = addUtcDays(todayKey, -monOffset);
  const weekDays: boolean[] = [];
  for (let i = 0; i < 7; i++) {
    weekDays.push(daySet.has(addUtcDays(mondayKey, i)));
  }

  let current = 0;
  let cursor = postedToday ? todayKey : daySet.has(yesterdayKey) ? yesterdayKey : null;
  while (cursor && daySet.has(cursor)) {
    current += 1;
    cursor = addUtcDays(cursor, -1);
  }

  // Compute longest streak across all recorded approved days
  const sortedDays = Array.from(daySet).sort();
  let longest = 0;
  let run = 0;
  let prevDay: string | null = null;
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

async function deletePostAndAssets(postId: string): Promise<{ publicId?: string }> {
  const db = getAdminDb();
  const rtdb = getAdminRtdb();
  const postRef = db.collection('posts').doc(postId);
  const snap = await postRef.get();
  if (!snap.exists) {
    throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found.');
  }
  const data = snap.data() as { publicId?: string };

  // Delete comments subcollection in batches before deleting the post doc
  const commentsSnap = await postRef.collection('comments').get();
  if (!commentsSnap.empty) {
    for (let i = 0; i < commentsSnap.docs.length; i += 400) {
      const batch = db.batch();
      commentsSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  await postRef.delete();

  const tasks: Promise<unknown>[] = [
    rtdb.ref(`likes/${postId}`).remove().catch(() => {}),
    rtdb.ref(`likeCounts/${postId}`).remove().catch(() => {}),
  ];
  if (data.publicId) {
    tasks.push(destroyCloudinaryAsset(data.publicId).catch(() => {}));
  }
  await Promise.all(tasks);
  return { publicId: data.publicId };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  activeResByReq.set(req, res);
  try {
    if (!applyCors(req, res)) return;

    const method = (req.method ?? 'GET').toUpperCase();
    const segments = getPathSegments(req);
    const route = `/${segments.join('/')}`;
    const policy = matchRoutePolicy(method, segments);

    // Default deny: fail closed if route/method lacks an explicit policy declaration
    if (!policy) {
      throw new ApiError(404, 'NOT_FOUND', 'Route not found.');
    }

    const serverEnv = getServerEnv();
    if (
      serverEnv.killSwitchReadOnly &&
      method !== 'GET' &&
      policy.id !== 'session_post' &&
      !policy.pattern.startsWith('/admin/2fa')
    ) {
      throw new ApiError(
        503,
        'READ_ONLY_MODE',
        'Write operations are temporarily paused for maintenance.',
      );
    }

    if (
      serverEnv.killSwitchUploads &&
      (policy.id === 'uploads_sign' ||
        policy.id === 'posts_create' ||
        policy.id === 'posts_text_create' ||
        policy.id === 'reels_user_submit')
    ) {
      throw new ApiError(
        503,
        'UPLOADS_DISABLED',
        'New uploads are temporarily paused by an administrator.',
      );
    }

    const clientIp = getClientIp(req);

    // GET /api/health
    if (method === 'GET' && route === '/health') {
      enforceRateLimit(clientIp, 'health_ip', 120, 60_000);
      res.status(200).json({ ok: true, timestamp: Date.now() });
      return;
    }

    // GET /api/app-config (short 2s edge TTL + ETag, or ?fresh=1 to bypass caches completely)
    if (method === 'GET' && route === '/app-config') {
      enforceRateLimit(clientIp, 'app_config_ip', 180, 60_000);
      const url = new URL(req.url ?? '/', 'https://localhost');
      const fresh = url.searchParams.get('fresh') === '1';
      const config = await getCachedAppConfig(fresh);
      sendJsonWithEtag(
        req,
        res,
        config,
        fresh ? 'no-store' : 'public, max-age=0, s-maxage=2, must-revalidate',
      );
      return;
    }

    // GET /api/feed/public (CDN-cached Page 1 approved Home feed)
    if (method === 'GET' && route === '/feed/public') {
      enforceRateLimit(clientIp, 'public_feed_ip', 120, 60_000);
      const now = Date.now();
      if (publicFeedCache && publicFeedCache.expiresAt > now) {
        sendJsonWithEtag(
          req,
          res,
          publicFeedCache.payload,
          'public, max-age=0, s-maxage=5, stale-while-revalidate=15',
        );
        return;
      }

      const snap = await getAdminDb()
        .collection('posts')
        .where('status', '==', 'approved')
        .orderBy('createdAt', 'desc')
        .limit(13)
        .get();
      const hasMore = snap.docs.length > 12;
      const sliced = snap.docs.slice(0, 12);
      const posts: Array<Record<string, unknown>> = sliced.map((d) => ({
        id: d.id,
        ...(d.data() as Record<string, unknown>),
      }));
      const last = posts[posts.length - 1];
      const nextCursor = typeof last?.createdAt === 'number' ? last.createdAt : null;
      const payload = { posts, hasMore, nextCursor };
      publicFeedCache = { payload, expiresAt: now + PUBLIC_FEED_CACHE_TTL_MS };
      sendJsonWithEtag(
        req,
        res,
        payload,
        'public, max-age=0, s-maxage=5, stale-while-revalidate=15',
      );
      return;
    }

    // GET /api/reels/public (Bucketed random-ring Page 1 active Reels with CDN caching & legacy backfill)
    if (method === 'GET' && route === '/reels/public') {
      enforceRateLimit(clientIp, 'public_reels_ip', 120, 60_000);
      const now = Date.now();
      const rawBucket = typeof req.query.bucket === 'string' ? req.query.bucket.trim() : '';
      const hasExplicitBucket = rawBucket !== '' && Number.isFinite(Number(rawBucket));
      const bucket = hasExplicitBucket
        ? normalizeBucket(Number(rawBucket), REELS_RING_BUCKETS)
        : pickRandomBucket(REELS_RING_BUCKETS);
      const cachePolicyHeader = hasExplicitBucket
        ? 'public, max-age=0, s-maxage=10, stale-while-revalidate=20'
        : 'no-store';

      const cachedBucket = hasExplicitBucket ? publicReelsBucketCache.get(bucket) : undefined;
      if (cachedBucket && cachedBucket.expiresAt > now) {
        const shuffledReels = shuffleDiverseCreators(
          cachedBucket.orderedReels as Array<{
            channelTitle?: string;
            submittedBy?: string;
            submittedByName?: string;
          }>,
        );
        sendJsonWithEtag(
          req,
          res,
          {
            reels: shuffledReels,
            hasMore: cachedBucket.hasMore,
            nextCursor: cachedBucket.cursorRandKey,
            mode: cachedBucket.mode,
            bucket,
            anchor: cachedBucket.anchor,
            phase: cachedBucket.phase,
            cursorRandKey: cachedBucket.cursorRandKey,
            minCreatedAt: cachedBucket.minCreatedAt,
            maxCreatedAt: cachedBucket.maxCreatedAt,
          },
          cachePolicyHeader,
        );
        return;
      }

      const db = getAdminDb();
      const anchor = bucketToAnchor(bucket, REELS_RING_BUCKETS);
      let mode: 'randKey' | 'createdAt_fallback' = 'randKey';
      let orderedDocs: Array<FirebaseFirestore.QueryDocumentSnapshot> = [];
      let stampedNow = new Map<string, number>();
      let phase: 1 | 2 = 1;
      let cursorRandKey: number | null = null;
      let hasMore = false;
      let minCreatedAt: number | null = null;
      let maxCreatedAt: number | null = null;

      try {
        // Sample 10 evenly-spaced spokes around the [0, 1) randKey circle so every Page 1 spans diverse upload clusters
        const spokeOffsets = [0, 3, 6, 9, 13, 16, 19, 22, 26, 29];
        const spokeSnaps = await Promise.all(
          spokeOffsets.map((off) => {
            const spokeAnchor = bucketToAnchor((bucket + off) % REELS_RING_BUCKETS, REELS_RING_BUCKETS);
            return db
              .collection('reels')
              .where('active', '==', true)
              .orderBy('randKey', 'asc')
              .startAt(spokeAnchor)
              .limit(5)
              .get();
          }),
        );

        const seenIds = new Set<string>();
        const seenYt = new Set<string>();
        const combined: Array<FirebaseFirestore.QueryDocumentSnapshot> = [];
        for (const s of spokeSnaps) {
          for (const d of s.docs) {
            const yt = typeof d.data()?.youtubeId === 'string' ? String(d.data().youtubeId) : '';
            if (seenIds.has(d.id) || (yt && seenYt.has(yt))) continue;
            seenIds.add(d.id);
            if (yt) seenYt.add(yt);
            combined.push(d);
          }
        }

        // Guard against partially backfilled libraries where older creator batches still lack randKey
        if (combined.length < PUBLIC_REELS_BUCKET_SLICE_SIZE) {
          const unkeyedProbe = await db
            .collection('reels')
            .where('active', '==', true)
            .orderBy('createdAt', 'desc')
            .limit(40)
            .get();
          const hasUnkeyed = unkeyedProbe.docs.some((d) => typeof d.data()?.randKey !== 'number');
          if (hasUnkeyed) {
            throw new Error('LEGACY_REELS_UNKEYED_FALLBACK');
          }
        }

        hasMore = combined.length > 0;
        orderedDocs = shuffleDiverseCreators(
          combined.map((d) => ({
            doc: d,
            channelTitle: String(d.data()?.channelTitle ?? ''),
            submittedBy: String(d.data()?.submittedBy ?? ''),
            submittedByName: String(d.data()?.submittedByName ?? ''),
          })),
        )
          .slice(0, PUBLIC_REELS_BUCKET_SLICE_SIZE)
          .map((x) => x.doc);

        phase = 1;
        cursorRandKey = null;
        void maybeBackfillLegacyReelsRandKeys(db);
      } catch {
        // Multi-spoke stratified sampling across [minCreatedAt, maxCreatedAt] so bulk upload batches of one creator mix cleanly
        mode = 'createdAt_fallback';
        const bounds = await getActiveReelsCreatedAtBounds(db);
        minCreatedAt = bounds.minCreatedAt;
        maxCreatedAt = bounds.maxCreatedAt;
        const span = Math.max(0, maxCreatedAt - minCreatedAt);

        const slicePromises: Array<Promise<FirebaseFirestore.QuerySnapshot>> = [];
        if (span > 60_000) {
          const offsets = [0, 3, 6, 9, 13, 16, 19, 22, 26, 29];
          for (const off of offsets) {
            const frac = ((bucket + off) % REELS_RING_BUCKETS) / REELS_RING_BUCKETS;
            const probeTs = Math.floor(maxCreatedAt - frac * span) + 1;
            slicePromises.push(
              db
                .collection('reels')
                .where('active', '==', true)
                .orderBy('createdAt', 'desc')
                .startAfter(probeTs)
                .limit(5)
                .get(),
            );
          }
        } else {
          slicePromises.push(
            db
              .collection('reels')
              .where('active', '==', true)
              .orderBy('createdAt', 'desc')
              .limit(60)
              .get(),
          );
        }

        const snaps = await Promise.all(slicePromises);
        const pool: Array<FirebaseFirestore.QueryDocumentSnapshot> = [];
        const seenIds = new Set<string>();
        const seenYt = new Set<string>();
        for (const s of snaps) {
          for (const d of s.docs) {
            const yt = typeof d.data()?.youtubeId === 'string' ? String(d.data().youtubeId) : '';
            if (seenIds.has(d.id) || (yt && seenYt.has(yt))) continue;
            seenIds.add(d.id);
            if (yt) seenYt.add(yt);
            pool.push(d);
          }
        }
        stampedNow = await stampMissingRandKeys(db, pool).catch(() => new Map<string, number>());
        void maybeBackfillLegacyReelsRandKeys(db);

        const shuffledPool = shuffleDiverseCreators(
          pool.map((d) => ({
            doc: d,
            channelTitle: String(d.data()?.channelTitle ?? ''),
            submittedBy: String(d.data()?.submittedBy ?? ''),
            submittedByName: String(d.data()?.submittedByName ?? ''),
          })),
        ).map((x) => x.doc);
        hasMore = shuffledPool.length > PUBLIC_REELS_BUCKET_SLICE_SIZE || span > 60_000;
        orderedDocs = shuffledPool.slice(0, PUBLIC_REELS_BUCKET_SLICE_SIZE);
      }

      // Enrich MuslimTube uploader name & staff role so old reels never display YouTube creator names
      const subUids = Array.from(
        new Set(
          orderedDocs
            .map((d) => String(d.data()?.submittedBy || d.data()?.createdBy || ''))
            .filter(Boolean),
        ),
      );
      const userMap = new Map<string, { name?: string; role?: Role }>();
      if (subUids.length > 0) {
        const [userSnaps, roleSnaps] = await Promise.all([
          db.getAll(...subUids.map((uid) => db.collection('users').doc(uid)), {
            fieldMask: ['name', 'role'],
          }),
          db.getAll(...subUids.map((uid) => db.collection('roles').doc(uid)), {
            fieldMask: ['role'],
          }),
        ]);
        for (let i = 0; i < subUids.length; i++) {
          const uData = userSnaps[i]?.exists
            ? (userSnaps[i].data() as { name?: string; role?: Role })
            : undefined;
          const rData = roleSnaps[i]?.exists ? (roleSnaps[i].data() as { role?: Role }) : undefined;
          const effRole = rData?.role ?? uData?.role;
          userMap.set(subUids[i], { name: uData?.name, role: effRole });
        }
      }

      const orderedReels: Array<Record<string, unknown>> = orderedDocs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        const subUid = String(raw.submittedBy || raw.createdBy || '');
        const meta = userMap.get(subUid);
        const rawRole = raw.submittedByRole;
        const effectiveRole: Role =
          meta?.role === 'superadmin' || rawRole === 'superadmin'
            ? 'superadmin'
            : meta?.role === 'admin' || rawRole === 'admin'
              ? 'admin'
              : 'user';
        const storedName = typeof raw.submittedByName === 'string' ? raw.submittedByName.trim() : '';
        const ytChannel = typeof raw.channelTitle === 'string' ? raw.channelTitle.trim() : '';
        const candidateName =
          meta?.name?.trim() || (storedName && storedName !== ytChannel ? storedName : '');
        const submittedByName = resolvePublicAuthorName(effectiveRole, candidateName || undefined);
        const resolvedRandKey =
          typeof raw.randKey === 'number' ? raw.randKey : stampedNow.get(d.id);
        return {
          id: d.id,
          ...raw,
          ...(typeof resolvedRandKey === 'number' ? { randKey: resolvedRandKey } : {}),
          submittedByName,
          submittedByRole: effectiveRole,
        };
      });

      if (hasExplicitBucket) {
        if (publicReelsBucketCache.size >= REELS_RING_BUCKETS) {
          const oldestKey = publicReelsBucketCache.keys().next().value;
          if (typeof oldestKey === 'number') publicReelsBucketCache.delete(oldestKey);
        }
        publicReelsBucketCache.set(bucket, {
          orderedReels,
          hasMore,
          mode,
          anchor,
          phase,
          cursorRandKey,
          minCreatedAt,
          maxCreatedAt,
          expiresAt: now + PUBLIC_REELS_CACHE_TTL_MS,
        });
      }

      const reels = shuffleDiverseCreators(
        orderedReels as Array<{
          channelTitle?: string;
          submittedBy?: string;
          submittedByName?: string;
        }>,
      );
      const payload = {
        reels,
        hasMore,
        nextCursor: cursorRandKey,
        mode,
        bucket,
        anchor,
        phase,
        cursorRandKey,
        minCreatedAt,
        maxCreatedAt,
      };
      sendJsonWithEtag(req, res, payload, cachePolicyHeader);
      return;
    }

    // GET /api/version (app update check backed by cached appConfig)
    if (method === 'GET' && route === '/version') {
      enforceRateLimit(clientIp, 'version_ip', 120, 60_000);
      const config = await getCachedAppConfig();
      sendJsonWithEtag(
        req,
        res,
        {
          currentServerVersion: CURRENT_APP_VERSION,
          latestVersion: config.latestVersion,
          forceUpdate: config.forceUpdate,
          updateUrl: config.updateUrl,
          releaseNotes: config.releaseNotes,
        },
        'public, max-age=30, s-maxage=60, stale-while-revalidate=120',
      );
      return;
    }

    // POST /api/session
    if (method === 'POST' && route === '/session') {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, 'session', 30, 60_000);

      const now = Date.now();
      const cachedEntry = sessionCache.get(auth.uid);
      if (cachedEntry && cachedEntry.expiresAt > now) {
        const cachedPayload = cachedEntry.payload;
        if (cachedPayload.role === 'admin' || cachedPayload.role === 'superadmin') {
          const secretData = await getStaffSecretData(auth.uid);
          const totpEnabled = secretData?.enabled === true;
          const headerToken = getHeaderAdmin2faToken(req);
          const check = verifyAdmin2faTokenWithInfo(headerToken, {
            uid: auth.uid,
            authTime: auth.authTime,
            role: cachedPayload.role,
            sessionVersion: Number(secretData?.sessionVersion || 1),
            clientHash: getRequestClientHash(req),
          });
          const totpVerified = totpEnabled && check.ok;
          if (totpVerified && check.shouldRenew) {
            const renewed = signAdmin2faToken({
              uid: auth.uid,
              authTime: auth.authTime,
              role: cachedPayload.role,
              sessionVersion: Number(secretData?.sessionVersion || 1),
              clientHash: getRequestClientHash(req),
            });
            setAdmin2faCookie(req, res, renewed);
          } else if (totpEnabled && !check.ok) {
            clearAdmin2faCookie(req, res);
          }
          res.status(200).json({ ...cachedPayload, totpEnabled, totpVerified });
          return;
        }
        res.status(200).json(cachedPayload);
        return;
      }

      const db = getAdminDb();
      const userSnap = await db.collection('users').doc(auth.uid).get();
      const verifiedGoogleName =
        typeof auth.token.name === 'string' && auth.token.name.trim()
          ? auth.token.name.trim()
          : '';
      const displayName =
        (userSnap.exists ? (userSnap.data()?.name as string | undefined) : undefined) ??
        (verifiedGoogleName || undefined);

      // Sync the email-verified Google account name separately so admins can compare with user nickname
      if (userSnap.exists && verifiedGoogleName && userSnap.data()?.verifiedName !== verifiedGoogleName) {
        await db
          .collection('users')
          .doc(auth.uid)
          .set({ verifiedName: verifiedGoogleName }, { merge: true })
          .catch(() => {});
      }

      const { role, roleUpdated } = await resolveAndSyncUserRole({
        uid: auth.uid,
        email: auth.email,
        emailVerified: auth.emailVerified,
        provider: auth.provider,
        currentRole: auth.role,
        displayName,
      });
      if (roleUpdated) {
        invalidateStaffBadgesCache();
      }

      const userData = userSnap.exists ? userSnap.data() : undefined;
      const suspended = userData?.suspended === true;
      const suspendedSynced = userData?.suspendedSynced === true;

      // Only write to RTDB when suspended state changed from what RTDB already holds
      if (suspended && !suspendedSynced) {
        const rtdb = getAdminRtdb();
        await Promise.race([
          rtdb.ref(`suspended/${auth.uid}`).set(true).catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 2500)),
        ]);
        await db.collection('users').doc(auth.uid).set({ suspendedSynced: true }, { merge: true }).catch(() => {});
      } else if (!suspended && suspendedSynced) {
        const rtdb = getAdminRtdb();
        await Promise.race([
          rtdb.ref(`suspended/${auth.uid}`).remove().catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 2500)),
        ]);
        await db.collection('users').doc(auth.uid).set({ suspendedSynced: false }, { merge: true }).catch(() => {});
      }

      const [limitsSnap, userPostsSnap, userAdminReqSnap] = await Promise.all([
        db.collection('userLimits').doc(auth.uid).get(),
        db
          .collection('posts')
          .where('authorId', '==', auth.uid)
          .where('status', '==', 'approved')
          .select('createdAt')
          .get(),
        db
          .collection('adminRequests')
          .where('requestedBy', '==', auth.uid)
          .select('status', 'phone', 'createdAt', 'source')
          .get(),
      ]);
      const limitData = limitsSnap.exists ? limitsSnap.data() : {};
      const { dailyLimit, remainingToday, nextAvailableAt } = computeRollingLimit(
        limitData?.recent,
        role,
        now,
        'image',
      );
      const {
        dailyLimit: dailyTextLimit,
        remainingToday: remainingTextToday,
        nextAvailableAt: nextTextAvailableAt,
      } = computeRollingLimit(limitData?.recentText, role, now, 'text');
      const {
        dailyLimit: dailyReelLimit,
        remainingToday: remainingReelsToday,
        nextAvailableAt: nextReelAvailableAt,
      } = computeRollingLimit(limitData?.recentReels, role, now, 'reel');
      const approvedTimestamps = userPostsSnap.docs
        .map((d) => d.data()?.createdAt)
        .filter((ts): ts is number => typeof ts === 'number');
      const streak = computeApprovedPostStreak(approvedTimestamps);

      const userAdminRequests = userAdminReqSnap.docs
        .map((d) => d.data() as { status?: AdminRequestStatus; phone?: string; createdAt?: number; source?: string })
        .filter((r) => r.source === 'user' || typeof r.phone === 'string')
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      const latestAdminReq = userAdminRequests[0];

      let totpEnabled = false;
      let totpVerified = false;
      let backupCodesRemaining = 0;
      let customPermissions: Partial<AdminPermissions> | undefined;
      if (role === 'admin' || role === 'superadmin') {
        const [secretData, roleDocSnap] = await Promise.all([
          getStaffSecretData(auth.uid),
          role === 'admin' ? db.collection('roles').doc(auth.uid).get() : Promise.resolve(null),
        ]);
        totpEnabled = secretData?.enabled === true;
        if (totpEnabled) {
          const headerToken = getHeaderAdmin2faToken(req);
          const check = verifyAdmin2faTokenWithInfo(headerToken, {
            uid: auth.uid,
            authTime: auth.authTime,
            role,
            sessionVersion: Number(secretData?.sessionVersion || 1),
            clientHash: getRequestClientHash(req),
          });
          totpVerified = check.ok;
          if (totpVerified && check.shouldRenew) {
            const renewed = signAdmin2faToken({
              uid: auth.uid,
              authTime: auth.authTime,
              role,
              sessionVersion: Number(secretData?.sessionVersion || 1),
              clientHash: getRequestClientHash(req),
            });
            setAdmin2faCookie(req, res, renewed);
          } else if (!check.ok) {
            clearAdmin2faCookie(req, res);
          }
          backupCodesRemaining = Array.isArray(secretData?.backupCodeHashes)
            ? secretData.backupCodeHashes.filter((b) => !b.used).length
            : 0;
        }
        if (suspended) {
          clearAdmin2faCookie(req, res);
          totpVerified = false;
        }
        customPermissions = roleDocSnap?.exists
          ? (roleDocSnap.data()?.permissions as Partial<AdminPermissions> | undefined)
          : undefined;
      }
      const permissions = resolveAdminPermissions(role, customPermissions);

      const sessionPayload: SessionResponse & { backupCodesRemaining?: number } = {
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
        ...(role === 'admin' || role === 'superadmin' ? { permissions, backupCodesRemaining } : {}),
      };

      if (sessionCache.size > 200) sessionCache.clear();
      sessionCache.set(auth.uid, {
        payload: { ...sessionPayload, roleUpdated: false, totpVerified: false },
        expiresAt: now + SESSION_CACHE_TTL_MS,
      });

      res.status(200).json(sessionPayload);
      return;
    }

    // POST /api/uploads/sign
    if (method === 'POST' && route === '/uploads/sign') {
      const auth = await requireAuth(req);
      const isStaff = auth.role === 'admin' || auth.role === 'superadmin';
      await enforceDistributedRateLimit(auth.uid, 'uploads_sign', isStaff ? 120 : 15, 60_000);
      await assertNotSuspended(auth.uid);

      const db = getAdminDb();
      const limitsSnap = await db.collection('userLimits').doc(auth.uid).get();
      const { dailyLimit, remainingToday, nextAvailableAt } = computeRollingLimit(
        limitsSnap.exists ? limitsSnap.data()?.recent : [],
        auth.role,
      );

      if (remainingToday <= 0 && nextAvailableAt) {
        throw new ApiError(
          429,
          'DAILY_LIMIT_REACHED',
          `You can post again in ${formatWaitDuration(nextAvailableAt)}.`,
          { nextAvailableAt },
        );
      }

      const { cloudName, apiKey } = getCloudinaryConfig();
      const folder = `muslimtube/posts/${auth.uid}`;
      const shortId = crypto.randomBytes(8).toString('hex');
      const timestamp = Math.floor(Date.now() / 1000);
      const transformation = 'c_limit,w_1080,h_1350';
      const allowedFormats = 'jpg,png,webp';

      const signature = signCloudinaryParams({
        allowed_formats: allowedFormats,
        folder,
        public_id: shortId,
        timestamp,
        transformation,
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
        dailyLimit,
      });
      return;
    }

    // POST /api/posts (finalize post after Cloudinary upload)
    if (method === 'POST' && route === '/posts') {
      const auth = await requireAuth(req);
      const isStaff = auth.role === 'admin' || auth.role === 'superadmin';
      enforceRateLimit(auth.uid, 'create_post', isStaff ? 120 : 10, 60_000);
      await assertNotSuspended(auth.uid);

      const body = parseBody(req, finalizePostSchema);
      const expectedPrefix = `muslimtube/posts/${auth.uid}/`;
      if (!body.publicId.startsWith(expectedPrefix)) {
        throw new ApiError(403, 'FORBIDDEN_ASSET', 'Asset must belong to your upload folder.');
      }

      const db = getAdminDb();
      const existingSnap = await db
        .collection('posts')
        .where('publicId', '==', body.publicId)
        .limit(1)
        .get();
      if (!existingSnap.empty) {
        throw new ApiError(409, 'DUPLICATE_ASSET', 'This image has already been posted.');
      }

      const asset = await verifyCloudinaryAsset(body.publicId);
      if (asset.bytes > MAX_IMAGE_BYTES) {
        await destroyCloudinaryAsset(body.publicId).catch(() => {});
        throw new ApiError(400, 'IMAGE_TOO_LARGE', 'Image must be 200 KB or smaller.');
      }

      const userSnap = await db.collection('users').doc(auth.uid).get();
      if (!userSnap.exists || userSnap.data()?.profileCompleted !== true) {
        await destroyCloudinaryAsset(body.publicId).catch(() => {});
        throw new ApiError(403, 'PROFILE_INCOMPLETE', 'Please complete your profile first.');
      }
      const userData = userSnap.data() as {
        name?: string;
        photoURL?: string | null;
        suspended?: boolean;
      };
      if (userData.suspended === true) {
        await destroyCloudinaryAsset(body.publicId).catch(() => {});
        throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended.');
      }

      const now = Date.now();
      const { cloudName } = getCloudinaryConfig();
      const imageUrl = buildCloudinaryDeliveryUrl(cloudName, asset.publicId, 800, false);

      const postRef = db.collection('posts').doc();
      const limitRef = db.collection('userLimits').doc(auth.uid);

      try {
        await db.runTransaction(async (tx) => {
          const limitDoc = await tx.get(limitRef);
          const { recent, remainingToday, nextAvailableAt } = computeRollingLimit(
            limitDoc.exists ? limitDoc.data()?.recent : [],
            auth.role,
            now,
          );

          if (remainingToday <= 0 && nextAvailableAt) {
            throw new ApiError(
              429,
              'DAILY_LIMIT_REACHED',
              `You can post again in ${formatWaitDuration(nextAvailableAt)}.`,
              { nextAvailableAt },
            );
          }

          tx.set(limitRef, { recent: [...recent, now] }, { merge: true });
          tx.set(postRef, {
            postType: 'image',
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
            status: isStaff ? 'approved' : 'pending',
            commentCount: 0,
            createdAt: now,
            ...(isStaff ? { approvedAt: now, approvedBy: auth.uid } : {}),
          });
        });
      } catch (err) {
        await destroyCloudinaryAsset(asset.publicId).catch(() => {});
        throw err;
      }

      invalidateSessionCache(auth.uid);
      invalidateOverviewCache();
      if (isStaff) {
        invalidatePublicFeedCache();
        await safeNotifyNewPost({
          id: postRef.id,
          authorId: auth.uid,
          authorName: resolvePublicAuthorName(auth.role, userData.name),
          postType: 'image',
          caption: body.caption,
          imageUrl,
        });
      }
      res.status(201).json({
        id: postRef.id,
        status: isStaff ? 'approved' : 'pending',
        createdAt: now,
      });
      return;
    }

    // POST /api/posts/text (create rich text post, 5/day for users, up to 10,000 chars)
    if (method === 'POST' && route === '/posts/text') {
      const auth = await requireAuth(req);
      const isStaff = auth.role === 'admin' || auth.role === 'superadmin';
      enforceRateLimit(auth.uid, 'create_text_post', isStaff ? 120 : 20, 60_000);
      await assertNotSuspended(auth.uid);

      const body = parseBody(req, createTextPostSchema);
      const plainText = extractPlainText(body.textBlocks);
      const excerpt = buildTextExcerpt(plainText, 120);

      // Sanitize runs strictly down to allowed formatting flags
      const sanitizedBlocks = body.textBlocks.map((p) => ({
        ...(p.dir ? { dir: p.dir } : {}),
        runs: p.runs.map((r) => ({
          text: r.text,
          ...(r.bold ? { bold: true } : {}),
          ...(r.italic ? { italic: true } : {}),
          ...(r.underline ? { underline: true } : {}),
          ...(r.highlight ? { highlight: true } : {}),
        })),
      }));

      const db = getAdminDb();
      const userSnap = await db.collection('users').doc(auth.uid).get();
      if (!userSnap.exists || userSnap.data()?.profileCompleted !== true) {
        throw new ApiError(403, 'PROFILE_INCOMPLETE', 'Please complete your profile first.');
      }
      const userData = userSnap.data() as {
        name?: string;
        photoURL?: string | null;
        suspended?: boolean;
      };
      if (userData.suspended === true) {
        throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended.');
      }

      const now = Date.now();
      const postRef = db.collection('posts').doc();
      const limitRef = db.collection('userLimits').doc(auth.uid);

      const postPayload = {
        postType: 'text' as const,
        authorId: auth.uid,
        authorName: resolvePublicAuthorName(auth.role, userData.name),
        authorPhoto: userData.photoURL ?? null,
        authorRole: auth.role,
        caption: excerpt,
        textContent: plainText,
        textBlocks: sanitizedBlocks,
        textDirection: body.textDirection,
        imageUrl: '',
        publicId: '',
        width: 0,
        height: 0,
        bytes: 0,
        status: (isStaff ? 'approved' : 'pending') as 'approved' | 'pending',
        commentCount: 0,
        createdAt: now,
        ...(isStaff ? { approvedAt: now, approvedBy: auth.uid } : {}),
      };

      await db.runTransaction(async (tx) => {
        const limitDoc = await tx.get(limitRef);
        const { recent, remainingToday, nextAvailableAt } = computeRollingLimit(
          limitDoc.exists ? limitDoc.data()?.recentText : [],
          auth.role,
          now,
          'text',
        );

        if (remainingToday <= 0 && nextAvailableAt) {
          throw new ApiError(
            429,
            'DAILY_TEXT_LIMIT_REACHED',
            `You can publish another text post in ${formatWaitDuration(nextAvailableAt)}.`,
            { nextAvailableAt },
          );
        }

        tx.set(limitRef, { recentText: [...recent, now] }, { merge: true });
        tx.set(postRef, postPayload);
      });

      invalidateSessionCache(auth.uid);
      invalidateOverviewCache();
      if (isStaff) {
        invalidatePublicFeedCache();
        await safeNotifyNewPost({
          id: postRef.id,
          authorId: auth.uid,
          authorName: postPayload.authorName,
          postType: 'text',
          caption: excerpt,
        });
      }
      res.status(201).json({
        id: postRef.id,
        status: postPayload.status,
        createdAt: now,
        post: { id: postRef.id, ...postPayload },
      });
      return;
    }

    // POST /api/posts/bulk (staff bulk approve, reject, or delete up to 50 posts)
    if (method === 'POST' && route === '/posts/bulk') {
      const body = parseBody(req, bulkPostsActionSchema);
      const auth = await requireAdminWith2FA(req, {
        permission: body.action === 'delete' ? 'canDeletePosts' : 'canModeratePosts',
      });
      enforceRateLimit(auth.uid, 'bulk_posts', 20, 60_000);

      const db = getAdminDb();
      const uniqueIds = Array.from(new Set(body.ids));
      let processed = 0;

      if (body.action === 'delete') {
        for (const id of uniqueIds) {
          const snap = await db.collection('posts').doc(id).get();
          if (!snap.exists) continue;
          await deletePostAndAssets(id);
          processed += 1;
        }
        await writeAuditLog({
          actorId: auth.uid,
          actorEmail: auth.email,
          action: 'posts_bulk_deleted',
          targetType: 'post',
          targetId: uniqueIds.join(',').slice(0, 120),
          meta: { count: processed },
        });
      } else {
        const now = Date.now();
        const batch = db.batch();
        const snaps = await Promise.all(uniqueIds.map((id) => db.collection('posts').doc(id).get()));
        let notifyTarget: NewPostNotificationPayload | null = null;
        for (const snap of snaps) {
          if (!snap.exists) continue;
          processed += 1;
          if (body.action === 'approved') {
            const pData = snap.data() as {
              status?: string;
              authorId?: string;
              authorName?: string;
              postType?: 'image' | 'text';
              caption?: string;
              imageUrl?: string;
            };
            if (pData.status !== 'approved' && !notifyTarget) {
              notifyTarget = {
                id: snap.id,
                authorId: pData.authorId || '',
                authorName: pData.authorName || 'MuslimTube',
                postType: pData.postType === 'text' ? 'text' : 'image',
                caption: pData.caption,
                imageUrl: pData.imageUrl,
              };
            }
            batch.update(snap.ref, {
              status: 'approved',
              approvedAt: now,
              approvedBy: auth.uid,
              rejectReason: null,
            });
          } else {
            batch.update(snap.ref, {
              status: 'rejected',
              rejectReason: body.reason || 'Other',
              approvedAt: null,
              approvedBy: auth.uid,
            });
          }
        }
        if (processed > 0) await batch.commit();
        if (notifyTarget) await safeNotifyNewPost(notifyTarget);
      }

      invalidateOverviewCache();
      invalidatePublicFeedCache();
      res.status(200).json({ processed, action: body.action });
      return;
    }

    // DELETE /api/posts/:id
    if (method === 'DELETE' && segments.length === 2 && segments[0] === 'posts') {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, 'delete_post', 20, 60_000);
      const postId = segments[1];
      const db = getAdminDb();
      const snap = await db.collection('posts').doc(postId).get();
      if (!snap.exists) {
        throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found.');
      }
      const postData = snap.data() as { authorId?: string };
      let isStaffModerator = false;
      if (postData.authorId !== auth.uid) {
        await requireAdminWith2FA(req, { permission: 'canDeletePosts' });
        isStaffModerator = true;
      }

      await deletePostAndAssets(postId);

      if (isStaffModerator && postData.authorId !== auth.uid) {
        await writeAuditLog({
          actorId: auth.uid,
          actorEmail: auth.email,
          action: 'post_removed',
          targetType: 'post',
          targetId: postId,
        });
      }

      invalidateOverviewCache();
      invalidatePublicFeedCache();
      res.status(200).json({ deleted: true, id: postId });
      return;
    }

    // POST /api/posts/:id/moderate
    if (
      method === 'POST' &&
      segments.length === 3 &&
      segments[0] === 'posts' &&
      segments[2] === 'moderate'
    ) {
      const auth = await requireAdminWith2FA(req, { permission: 'canModeratePosts' });
      enforceRateLimit(auth.uid, 'moderate_post', 60, 60_000);
      const postId = segments[1];
      const body = parseBody(req, moderatePostSchema);

      const db = getAdminDb();
      const postRef = db.collection('posts').doc(postId);
      const snap = await postRef.get();
      if (!snap.exists) {
        throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found.');
      }

      const now = Date.now();
      const postData = snap.data() as {
        status?: string;
        authorId?: string;
        authorName?: string;
        postType?: 'image' | 'text';
        caption?: string;
        imageUrl?: string;
      };
      if (body.decision === 'approved') {
        await postRef.update({
          status: 'approved',
          approvedAt: now,
          approvedBy: auth.uid,
          rejectReason: null,
        });
        if (postData.status !== 'approved') {
          await safeNotifyNewPost({
            id: postId,
            authorId: postData.authorId || '',
            authorName: postData.authorName || 'MuslimTube',
            postType: postData.postType === 'text' ? 'text' : 'image',
            caption: postData.caption,
            imageUrl: postData.imageUrl,
          });
        }
      } else {
        await postRef.update({
          status: 'rejected',
          rejectReason: body.reason || 'Other',
          approvedAt: null,
          approvedBy: auth.uid,
        });
      }

      invalidateOverviewCache();
      invalidatePublicFeedCache();
      res.status(200).json({ id: postId, status: body.decision });
      return;
    }

    // GET /api/posts/:id/comments
    if (
      method === 'GET' &&
      segments.length === 3 &&
      segments[0] === 'posts' &&
      segments[2] === 'comments'
    ) {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, 'list_comments', 80, 60_000);
      const postId = segments[1];
      const db = getAdminDb();

      const postSnap = await db.collection('posts').doc(postId).get();
      if (!postSnap.exists) {
        throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found.');
      }
      const postData = postSnap.data() as { status?: string; authorId?: string };
      if (postData.status !== 'approved' && postData.authorId !== auth.uid) {
        if (auth.role === 'admin' || auth.role === 'superadmin') {
          await requireAdminWith2FA(req);
        } else {
          throw new ApiError(403, 'FORBIDDEN', 'Comments are not available for this post.');
        }
      }

      const commentsSnap = await db
        .collection('posts')
        .doc(postId)
        .collection('comments')
        .orderBy('createdAt', 'asc')
        .limit(200)
        .get();

      const comments = commentsSnap.docs.map((d) => ({
        id: d.id,
        postId,
        ...(d.data() as {
          authorId: string;
          authorName: string;
          authorPhoto: string | null;
          text: string;
          parentId: string | null;
          replyToName?: string | null;
          createdAt: number;
        }),
      }));

      res.status(200).json({
        comments,
        commentCount: typeof (postSnap.data() as { commentCount?: number }).commentCount === 'number'
          ? (postSnap.data() as { commentCount: number }).commentCount
          : comments.length,
      });
      return;
    }

    // POST /api/posts/:id/comments
    if (
      method === 'POST' &&
      segments.length === 3 &&
      segments[0] === 'posts' &&
      segments[2] === 'comments'
    ) {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, 'create_comment', 25, 60_000);
      await assertNotSuspended(auth.uid);

      const postId = segments[1];
      const body = parseBody(req, createCommentSchema);
      const db = getAdminDb();
      const postRef = db.collection('posts').doc(postId);
      const postSnap = await postRef.get();
      if (!postSnap.exists) {
        throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found.');
      }
      const postData = postSnap.data() as { status?: string; authorId?: string };
      if (postData.status !== 'approved' && postData.authorId !== auth.uid) {
        if (auth.role === 'admin' || auth.role === 'superadmin') {
          await requireAdminWith2FA(req);
        } else {
          throw new ApiError(403, 'FORBIDDEN', 'Cannot comment on this post.');
        }
      }

      const userSnap = await db.collection('users').doc(auth.uid).get();
      const userData = (userSnap.exists ? userSnap.data() : {}) as {
        name?: string;
        photoURL?: string | null;
        suspended?: boolean;
        profileCompleted?: boolean;
      };
      if (userData.suspended === true) {
        throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended.');
      }

      let resolvedParentId: string | null = null;
      let replyToName: string | null = null;

      if (body.parentId) {
        const parentSnap = await postRef.collection('comments').doc(body.parentId).get();
        if (!parentSnap.exists) {
          throw new ApiError(404, 'COMMENT_NOT_FOUND', 'The comment you are replying to was removed.');
        }
        const parentData = parentSnap.data() as { parentId?: string | null; authorName?: string };
        // Keep clean 2-level threads: replies to a reply attach to the top-level parent, while storing @replyToName
        resolvedParentId = parentData.parentId ? parentData.parentId : parentSnap.id;
        replyToName = parentData.authorName ?? 'Member';
      }

      const now = Date.now();
      const commentRef = postRef.collection('comments').doc();
      const authorName = resolvePublicAuthorName(
        auth.role,
        userData.name || (typeof auth.token.name === 'string' && auth.token.name) || undefined,
      );
      const authorPhoto =
        userData.photoURL !== undefined
          ? userData.photoURL
          : typeof auth.token.picture === 'string'
            ? auth.token.picture
            : null;

      const commentPayload = {
        authorId: auth.uid,
        authorName,
        authorPhoto: authorPhoto ?? null,
        authorRole: auth.role,
        text: body.text,
        parentId: resolvedParentId,
        replyToName,
        createdAt: now,
      };

      const nextCount = await db.runTransaction(async (tx) => {
        const latestPost = await tx.get(postRef);
        if (!latestPost.exists) {
          throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found.');
        }
        const currentCount = Number((latestPost.data() as { commentCount?: number }).commentCount || 0);
        const updatedCount = Math.max(0, currentCount) + 1;
        tx.set(commentRef, commentPayload);
        tx.update(postRef, { commentCount: updatedCount });
        return updatedCount;
      });

      res.status(201).json({
        comment: {
          id: commentRef.id,
          postId,
          ...commentPayload,
        },
        commentCount: nextCount,
      });
      return;
    }

    // DELETE /api/posts/:id/comments/:commentId
    if (
      method === 'DELETE' &&
      segments.length === 4 &&
      segments[0] === 'posts' &&
      segments[2] === 'comments'
    ) {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, 'delete_comment', 30, 60_000);
      const postId = segments[1];
      const commentId = segments[3];
      const db = getAdminDb();

      const postRef = db.collection('posts').doc(postId);
      const postSnap = await postRef.get();
      if (!postSnap.exists) {
        throw new ApiError(404, 'POST_NOT_FOUND', 'Post not found.');
      }
      const postData = postSnap.data() as { authorId?: string };

      const commentRef = postRef.collection('comments').doc(commentId);
      const commentSnap = await commentRef.get();
      if (!commentSnap.exists) {
        throw new ApiError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
      }
      const commentData = commentSnap.data() as { authorId?: string };
      if (commentData.authorId !== auth.uid && postData.authorId !== auth.uid) {
        await requireAdminWith2FA(req);
      }

      const repliesSnap = await postRef
        .collection('comments')
        .where('parentId', '==', commentId)
        .get();

      const toDeleteRefs = [commentRef, ...repliesSnap.docs.map((d) => d.ref)];
      const deletedIds = [commentId, ...repliesSnap.docs.map((d) => d.id)];

      const nextCount = await db.runTransaction(async (tx) => {
        const latestPost = await tx.get(postRef);
        const currentCount = Number(
          (latestPost.exists ? (latestPost.data() as { commentCount?: number }).commentCount : 0) || 0,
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

    // POST /api/likes/toggle (Admin SDK transaction fallback for RTDB likes)
    if (method === 'POST' && route === '/likes/toggle') {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, 'like_toggle', 60, 60_000);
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
        count: Number(updatedCountSnap.val() || 0),
      });
      return;
    }

    // GET /api/reels/mine?limit=10&before=<createdAt> (user's own submitted Shorts, max 10 per page)
    if (method === 'GET' && route === '/reels/mine') {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, 'my_reels', 40, 60_000);
      const url = new URL(req.url ?? '/', 'https://localhost');
      const reqLimit = Math.min(10, Math.max(1, Number(url.searchParams.get('limit') || '10')));
      const beforeRaw = url.searchParams.get('before');
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;

      const db = getAdminDb();
      let items: Array<Record<string, unknown>> = [];
      let hasMore = false;

      try {
        let q = db
          .collection('reels')
          .where('submittedBy', '==', auth.uid)
          .orderBy('createdAt', 'desc')
          .limit(reqLimit + 1);
        if (beforeTs && Number.isFinite(beforeTs)) {
          q = q.startAfter(beforeTs);
        }
        const snap = await q.get();
        hasMore = snap.docs.length > reqLimit;
        items = snap.docs.slice(0, reqLimit).map((d) => ({ id: d.id, ...d.data() }));
      } catch {
        // Fallback when composite index (submittedBy, createdAt) is not yet deployed
        const fallbackSnap = await db
          .collection('reels')
          .where('submittedBy', '==', auth.uid)
          .limit(50)
          .get();
        const sorted = fallbackSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown> & { createdAt?: number }) }))
          .filter((r) => !beforeTs || (r.createdAt ?? 0) < beforeTs)
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        hasMore = sorted.length > reqLimit;
        items = sorted.slice(0, reqLimit);
      }

      res.status(200).json({ reels: items, hasMore });
      return;
    }

    // POST /api/reels/user-check (Shorts only + embeddable + not duplicate)
    if (method === 'POST' && route === '/reels/user-check') {
      const auth = await requireAuth(req);
      await enforceDistributedRateLimit(auth.uid, 'user_reels_check', 30, 60_000);
      await assertNotSuspended(auth.uid);
      const body = parseBody(req, checkReelsSchema);
      const items = await checkYouTubeVideos(body.youtubeIds, { shortsOnly: true });
      res.status(200).json({ items });
      return;
    }

    // POST /api/reels/user-submit (users submit YouTube Shorts for approval, 100/day, optional caption)
    if (method === 'POST' && route === '/reels/user-submit') {
      const auth = await requireAuth(req);
      const isStaff = auth.role === 'admin' || auth.role === 'superadmin';
      await enforceDistributedRateLimit(auth.uid, 'user_reels_submit', isStaff ? 60 : 25, 60_000);
      await assertNotSuspended(auth.uid);

      const body = parseBody(req, submitUserReelsSchema);
      const dedupedItems = new Map<string, string>();
      for (const entry of body.items) {
        if (!dedupedItems.has(entry.youtubeId)) {
          dedupedItems.set(entry.youtubeId, entry.caption ?? '');
        }
      }
      const uniqueIds = Array.from(dedupedItems.keys());
      const checked = await checkYouTubeVideos(uniqueIds, { shortsOnly: true });
      const valid = checked.filter((item) => item.ok);
      if (valid.length === 0) {
        throw new ApiError(
          400,
          'NO_VALID_SHORTS',
          checked[0]?.reason || 'No valid, embeddable YouTube Shorts were found.',
        );
      }

      const db = getAdminDb();
      const userSnap = await db.collection('users').doc(auth.uid).get();
      if (!userSnap.exists || userSnap.data()?.profileCompleted !== true) {
        throw new ApiError(403, 'PROFILE_INCOMPLETE', 'Please complete your profile first.');
      }
      const userData = userSnap.data() as {
        name?: string;
        verifiedName?: string;
        email?: string;
        suspended?: boolean;
      };
      if (userData.suspended === true) {
        throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended.');
      }

      const verifiedTokenName =
        typeof auth.token.name === 'string' && auth.token.name.trim()
          ? auth.token.name.trim()
          : '';
      const submittedByName = resolvePublicAuthorName(
        auth.role,
        userData.name || verifiedTokenName || undefined,
      );

      const now = Date.now();
      const limitRef = db.collection('userLimits').doc(auth.uid);
      const createdIds: string[] = [];

      await db.runTransaction(async (tx) => {
        const limitDoc = await tx.get(limitRef);
        const { recent, remainingToday, nextAvailableAt } = computeRollingLimit(
          limitDoc.exists ? limitDoc.data()?.recentReels : [],
          auth.role,
          now,
          'reel',
        );

        if (remainingToday < valid.length && nextAvailableAt) {
          throw new ApiError(
            429,
            'DAILY_REEL_LIMIT_REACHED',
            remainingToday === 0
              ? `Daily Reel limit reached. Try again in ${formatWaitDuration(nextAvailableAt)}.`
              : `You only have ${remainingToday} Reel slots remaining today (tried to submit ${valid.length}).`,
            { nextAvailableAt },
          );
        }

        const nextRecent = [...recent, ...Array.from({ length: valid.length }, () => now)];
        tx.set(limitRef, { recentReels: nextRecent }, { merge: true });

        valid.forEach((item, idx) => {
          const ref = db.collection('reels').doc();
          const caption = dedupedItems.get(item.youtubeId) ?? '';
          const itemCreatedAt = now - idx;
          // Public `reels` documents never store user email or legal verifiedName PII
          tx.set(ref, {
            youtubeId: item.youtubeId,
            title: item.title ?? 'Untitled Short',
            channelTitle: item.channelTitle ?? 'YouTube',
            thumbnailUrl: item.thumbnailUrl ?? `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`,
            durationSec: item.durationSec ?? 0,
            embeddable: true,
            active: isStaff,
            status: isStaff ? 'approved' : 'pending',
            caption,
            randKey: generateReelRandKey(),
            createdAt: itemCreatedAt,
            createdBy: auth.uid,
            submittedBy: auth.uid,
            submittedByName,
            submittedByRole: auth.role,
            ...(isStaff ? { approvedAt: now, approvedBy: auth.uid } : {}),
          });
          createdIds.push(ref.id);
        });
      });

      invalidateOverviewCache();
      invalidateSessionCache(auth.uid);
      if (isStaff) invalidatePublicReelsCache();
      res.status(201).json({
        createdIds,
        status: isStaff ? 'approved' : 'pending',
        skipped: checked.filter((i) => !i.ok),
      });
      return;
    }

    // POST /api/reels/check
    if (method === 'POST' && route === '/reels/check') {
      const auth = await requireAdminWith2FA(req, { permission: 'canUploadReels' });
      await enforceDistributedRateLimit(auth.uid, 'reels_check', 30, 60_000);
      const body = parseBody(req, checkReelsSchema);
      const items = await checkYouTubeVideos(body.youtubeIds);
      res.status(200).json({ items });
      return;
    }

    // POST /api/reels
    if (method === 'POST' && route === '/reels') {
      const auth = await requireAdminWith2FA(req, { permission: 'canUploadReels' });
      await enforceDistributedRateLimit(auth.uid, 'create_reels', 20, 60_000);
      const body = parseBody(req, createReelsSchema);
      const checked = await checkYouTubeVideos(body.youtubeIds);

      const valid = checked.filter((item) => item.ok);
      if (valid.length === 0) {
        throw new ApiError(
          400,
          'NO_VALID_REELS',
          checked[0]?.reason || 'No embeddable, non-duplicate videos found.',
        );
      }

      const db = getAdminDb();
      const userSnap = await db.collection('users').doc(auth.uid).get();
      const staffName = resolvePublicAuthorName(
        auth.role,
        (userSnap.exists ? (userSnap.data()?.name as string | undefined) : undefined) || auth.email,
      );
      const now = Date.now();
      const createdIds: string[] = [];

      for (let i = 0; i < valid.length; i++) {
        const item = valid[i];
        const ref = db.collection('reels').doc();
        const itemCreatedAt = now - i;
        await ref.set({
          youtubeId: item.youtubeId,
          title: item.title ?? 'Untitled',
          channelTitle: item.channelTitle ?? 'YouTube',
          thumbnailUrl: item.thumbnailUrl ?? `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`,
          durationSec: item.durationSec ?? 0,
          embeddable: true,
          active: true,
          status: 'approved',
          caption: '',
          randKey: generateReelRandKey(),
          createdAt: itemCreatedAt,
          createdBy: auth.uid,
          submittedBy: auth.uid,
          submittedByName: staffName,
          submittedByRole: auth.role,
          approvedAt: now,
          approvedBy: auth.uid,
        });
        createdIds.push(ref.id);
      }

      invalidateOverviewCache();
      invalidatePublicReelsCache();
      res.status(201).json({ createdIds, skipped: checked.filter((i) => !i.ok) });
      return;
    }

    // POST /api/reels/bulk (staff bulk approve, reject, activate, deactivate, or delete up to 50 reels)
    if (method === 'POST' && route === '/reels/bulk') {
      const body = parseBody(req, bulkReelsActionSchema);
      const auth = await requireAdminWith2FA(req, {
        permission: body.action === 'delete' ? 'canDeleteReels' : 'canModerateReels',
      });
      enforceRateLimit(auth.uid, 'bulk_reels', 20, 60_000);

      const db = getAdminDb();
      const uniqueIds = Array.from(new Set(body.ids));
      const snaps = await Promise.all(uniqueIds.map((id) => db.collection('reels').doc(id).get()));
      const batch = db.batch();
      const now = Date.now();
      let processed = 0;

      for (const snap of snaps) {
        if (!snap.exists) continue;
        processed += 1;
        if (body.action === 'delete') {
          batch.delete(snap.ref);
        } else if (body.action === 'approved') {
          batch.update(snap.ref, {
            status: 'approved',
            active: true,
            approvedAt: now,
            approvedBy: auth.uid,
            rejectReason: null,
            ...(typeof snap.data()?.randKey !== 'number' ? { randKey: generateReelRandKey() } : {}),
          });
        } else if (body.action === 'rejected') {
          batch.update(snap.ref, {
            status: 'rejected',
            active: false,
            rejectReason: body.reason || 'Other',
            approvedAt: null,
            approvedBy: auth.uid,
          });
        } else if (body.action === 'activate') {
          batch.update(snap.ref, {
            active: true,
            status: 'approved',
            ...(typeof snap.data()?.randKey !== 'number' ? { randKey: generateReelRandKey() } : {}),
          });
        } else if (body.action === 'deactivate') {
          batch.update(snap.ref, { active: false });
        }
      }

      if (processed > 0) await batch.commit();
      if (body.action === 'delete' && processed > 0) {
        await writeAuditLog({
          actorId: auth.uid,
          actorEmail: auth.email,
          action: 'reels_bulk_deleted',
          targetType: 'reel',
          targetId: uniqueIds.join(',').slice(0, 120),
          meta: { count: processed },
        });
      }

      invalidateOverviewCache();
      invalidatePublicReelsCache();
      res.status(200).json({ processed, action: body.action });
      return;
    }

    // POST /api/reels/:id/moderate
    if (
      method === 'POST' &&
      segments.length === 3 &&
      segments[0] === 'reels' &&
      segments[2] === 'moderate'
    ) {
      const auth = await requireAdminWith2FA(req, { permission: 'canModerateReels' });
      enforceRateLimit(auth.uid, 'moderate_reel', 60, 60_000);
      const reelId = segments[1];
      const body = parseBody(req, moderateReelSchema);

      const db = getAdminDb();
      const ref = db.collection('reels').doc(reelId);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new ApiError(404, 'REEL_NOT_FOUND', 'Reel not found.');
      }

      const now = Date.now();
      if (body.decision === 'approved') {
        await ref.update({
          status: 'approved',
          active: true,
          approvedAt: now,
          approvedBy: auth.uid,
          rejectReason: null,
          ...(typeof snap.data()?.randKey !== 'number' ? { randKey: generateReelRandKey() } : {}),
        });
      } else {
        await ref.update({
          status: 'rejected',
          active: false,
          rejectReason: body.reason || 'Other',
          approvedAt: null,
          approvedBy: auth.uid,
        });
      }

      invalidateOverviewCache();
      invalidatePublicReelsCache();
      res.status(200).json({
        id: reelId,
        status: body.decision,
        active: body.decision === 'approved',
      });
      return;
    }

    // PATCH /api/reels/:id
    if (method === 'PATCH' && segments.length === 2 && segments[0] === 'reels') {
      const auth = await requireAdminWith2FA(req, { permission: 'canModerateReels' });
      enforceRateLimit(auth.uid, 'update_reel', 30, 60_000);
      const reelId = segments[1];
      const body = parseBody(req, updateReelSchema);

      const db = getAdminDb();
      const ref = db.collection('reels').doc(reelId);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new ApiError(404, 'REEL_NOT_FOUND', 'Reel not found.');
      }

      await ref.update({
        active: body.active,
        ...(body.active ? { status: 'approved' } : {}),
        ...(body.active && typeof snap.data()?.randKey !== 'number'
          ? { randKey: generateReelRandKey() }
          : {}),
      });

      invalidateOverviewCache();
      invalidatePublicReelsCache();
      res.status(200).json({ id: reelId, active: body.active });
      return;
    }

    // DELETE /api/reels/:id
    if (method === 'DELETE' && segments.length === 2 && segments[0] === 'reels') {
      const auth = await requireAdminWith2FA(req, { permission: 'canDeleteReels' });
      enforceRateLimit(auth.uid, 'delete_reel', 20, 60_000);
      const reelId = segments[1];

      const db = getAdminDb();
      const ref = db.collection('reels').doc(reelId);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new ApiError(404, 'REEL_NOT_FOUND', 'Reel not found.');
      }

      await ref.delete();
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: 'reel_deleted',
        targetType: 'reel',
        targetId: reelId,
      });

      invalidateOverviewCache();
      invalidatePublicReelsCache();
      res.status(200).json({ deleted: true, id: reelId });
      return;
    }

    // POST /api/reports/bulk (staff bulk dismiss or remove reported content)
    if (method === 'POST' && route === '/reports/bulk') {
      const auth = await requireAdminWith2FA(req, { permission: 'canResolveReports' });
      enforceRateLimit(auth.uid, 'bulk_reports', 20, 60_000);
      const body = parseBody(req, bulkReportsActionSchema);

      const db = getAdminDb();
      const uniqueIds = Array.from(new Set(body.ids));
      const snaps = await Promise.all(uniqueIds.map((id) => db.collection('reports').doc(id).get()));
      const batch = db.batch();
      const now = Date.now();
      let processed = 0;

      for (const snap of snaps) {
        if (!snap.exists) continue;
        processed += 1;
        const report = snap.data() as { targetType?: string; targetId?: string };
        if (body.action === 'remove_content' && report.targetId) {
          if (report.targetType === 'post') {
            await deletePostAndAssets(report.targetId).catch(() => {});
          } else if (report.targetType === 'reel') {
            await db.collection('reels').doc(report.targetId).update({ active: false }).catch(() => {});
          }
        }
        batch.update(snap.ref, {
          status: body.action === 'dismiss' ? 'dismissed' : 'actioned',
          resolvedBy: auth.uid,
          resolvedAt: now,
        });
      }

      if (processed > 0) await batch.commit();
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: body.action === 'dismiss' ? 'reports_bulk_dismissed' : 'reports_bulk_removed',
        targetType: 'report',
        targetId: uniqueIds.join(',').slice(0, 120),
        meta: { count: processed },
      });

      invalidateOverviewCache();
      if (body.action === 'remove_content') {
        invalidatePublicFeedCache();
        invalidatePublicReelsCache();
      }
      res.status(200).json({ processed, action: body.action });
      return;
    }

    // POST /api/reports/:id/resolve
    if (
      method === 'POST' &&
      segments.length === 3 &&
      segments[0] === 'reports' &&
      segments[2] === 'resolve'
    ) {
      const auth = await requireAdminWith2FA(req, { permission: 'canResolveReports' });
      enforceRateLimit(auth.uid, 'resolve_report', 40, 60_000);
      const reportId = segments[1];
      const body = parseBody(req, resolveReportSchema);

      const db = getAdminDb();
      const reportRef = db.collection('reports').doc(reportId);
      const reportSnap = await reportRef.get();
      if (!reportSnap.exists) {
        throw new ApiError(404, 'REPORT_NOT_FOUND', 'Report not found.');
      }

      const report = reportSnap.data() as { targetType?: string; targetId?: string };
      if (body.action === 'remove_content' && report.targetId) {
        if (report.targetType === 'post') {
          await deletePostAndAssets(report.targetId).catch(() => {});
        } else if (report.targetType === 'reel') {
          await db
            .collection('reels')
            .doc(report.targetId)
            .update({ active: false })
            .catch(() => {});
        }
      }

      const nextStatus = body.action === 'dismiss' ? 'dismissed' : 'actioned';
      await reportRef.update({
        status: nextStatus,
        resolvedBy: auth.uid,
        resolvedAt: Date.now(),
      });

      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: body.action === 'dismiss' ? 'report_dismissed' : 'report_content_removed',
        targetType: report.targetType ?? 'unknown',
        targetId: report.targetId ?? reportId,
        meta: { reportId },
      });

      invalidateOverviewCache();
      if (body.action === 'remove_content') {
        invalidatePublicFeedCache();
        invalidatePublicReelsCache();
      }
      res.status(200).json({ id: reportId, status: nextStatus });
      return;
    }

    // GET /api/admin/invites (superadmin only — adminInvites is locked from client Firestore)
    if (method === 'GET' && route === '/admin/invites') {
      const auth = await requireAdminWith2FA(req, true);
      enforceRateLimit(auth.uid, 'list_invites', 30, 60_000);
      const snap = await getAdminDb()
        .collection('adminInvites')
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();
      const invites = snap.docs.map((doc) => ({
        email: doc.id,
        ...(doc.data() as { invitedBy: string; createdAt: number }),
      }));
      res.status(200).json({ invites });
      return;
    }

    // POST /api/admin/user-request (any user can request admin role with a valid 10-digit Indian phone number, once while pending)
    if (method === 'POST' && route === '/admin/user-request') {
      const auth = await requireAuth(req);
      await enforceDistributedRateLimit(auth.uid, 'user_admin_request', 10, 60_000);
      await assertNotSuspended(auth.uid);

      if (auth.role === 'admin' || auth.role === 'superadmin' || isSuperadminEmail(auth.email)) {
        throw new ApiError(400, 'ALREADY_STAFF', 'You already have admin access.');
      }

      const body = parseBody(req, userAdminRequestSchema);
      const db = getAdminDb();

      const existingSnap = await db
        .collection('adminRequests')
        .where('requestedBy', '==', auth.uid)
        .get();
      const hasPending = existingSnap.docs.some((d) => d.data()?.status === 'pending');
      if (hasPending) {
        throw new ApiError(
          409,
          'REQUEST_ALREADY_PENDING',
          'You already have a pending admin request. Please wait until it is approved or rejected.',
        );
      }

      const userSnap = await db.collection('users').doc(auth.uid).get();
      const userData = (userSnap.exists ? userSnap.data() : {}) as {
        name?: string;
        verifiedName?: string;
        profileCompleted?: boolean;
      };
      if (!userSnap.exists || userData.profileCompleted !== true) {
        throw new ApiError(403, 'PROFILE_INCOMPLETE', 'Please complete your profile first.');
      }

      const verifiedTokenName =
        typeof auth.token.name === 'string' && auth.token.name.trim()
          ? auth.token.name.trim()
          : '';
      const targetName = userData.name || verifiedTokenName || auth.email;
      const targetVerifiedName = userData.verifiedName || verifiedTokenName || '';

      const ref = db.collection('adminRequests').doc();
      const now = Date.now();
      await ref.set({
        requestedBy: auth.uid,
        requestedByName: targetName,
        targetEmail: auth.email.toLowerCase(),
        targetUid: auth.uid,
        targetName,
        targetVerifiedName,
        phone: body.phone,
        source: 'user',
        note: body.note || 'User requested admin role via Settings',
        status: 'pending',
        createdAt: now,
      });

      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: 'user_admin_requested',
        targetType: 'adminRequest',
        targetId: ref.id,
        meta: { targetEmail: auth.email.toLowerCase(), phone: body.phone },
      });

      invalidateSessionCache(auth.uid);
      res.status(201).json({
        id: ref.id,
        status: 'pending',
        phone: body.phone,
        createdAt: now,
      });
      return;
    }

    // POST /api/admin/requests (admins & superadmin can request a new admin)
    if (method === 'POST' && route === '/admin/requests') {
      const auth = await requireAdminWith2FA(req, { permission: 'canRequestAdmins' });
      enforceRateLimit(auth.uid, 'admin_request', 10, 60_000);
      const body = parseBody(req, adminRequestSchema);
      const normalizedTargetEmail = normalizeStrictEmail(body.targetEmail);
      if (!normalizedTargetEmail) {
        throw new ApiError(400, 'INVALID_EMAIL', 'Invalid target email address.');
      }

      if (isSuperadminEmail(normalizedTargetEmail)) {
        throw new ApiError(400, 'INVALID_TARGET', 'That email is already the superadmin.');
      }

      const db = getAdminDb();
      const userSnap = await db.collection('users').doc(auth.uid).get();
      const requestedByName =
        (userSnap.exists ? (userSnap.data()?.name as string | undefined) : undefined) || auth.email;

      const ref = db.collection('adminRequests').doc();
      const now = Date.now();
      await ref.set({
        requestedBy: auth.uid,
        requestedByName,
        targetEmail: normalizedTargetEmail,
        note: body.note,
        status: 'pending',
        createdAt: now,
      });

      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: 'admin_requested',
        targetType: 'adminRequest',
        targetId: ref.id,
        meta: { targetEmail: normalizedTargetEmail },
      });

      res.status(201).json({ id: ref.id, status: 'pending', createdAt: now });
      return;
    }

    // POST /api/admin/requests/:id/decision (superadmin + step-up 6-digit OTP)
    if (
      method === 'POST' &&
      segments.length === 4 &&
      segments[0] === 'admin' &&
      segments[1] === 'requests' &&
      segments[3] === 'decision'
    ) {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      enforceRateLimit(auth.uid, 'admin_request_decision', 20, 60_000);

      const requestId = segments[2];
      const body = parseBody(req, adminRequestDecisionSchema);
      const db = getAdminDb();
      const reqRef = db.collection('adminRequests').doc(requestId);
      const reqSnap = await reqRef.get();
      if (!reqSnap.exists) {
        throw new ApiError(404, 'REQUEST_NOT_FOUND', 'Admin request not found.');
      }
      const reqData = reqSnap.data() as { targetEmail: string; targetUid?: string; requestedBy?: string; status: string };
      if (reqData.status !== 'pending') {
        throw new ApiError(409, 'ALREADY_DECIDED', 'This request has already been processed.');
      }

      let appointedUid = reqData.targetUid || reqData.requestedBy;
      if (body.decision === 'approved') {
        const resAppoint = await appointByEmail(reqData.targetEmail, auth.uid, auth.email);
        if ('uid' in resAppoint && resAppoint.uid) {
          appointedUid = resAppoint.uid;
        }
      }
      invalidateSessionCache(appointedUid);

      await reqRef.update({
        status: body.decision,
        decidedBy: auth.uid,
        decidedByEmail: auth.email,
        decidedAt: Date.now(),
      });

      await recordAdminHistory({
        action: body.decision === 'approved' ? 'request_approved' : 'request_rejected',
        targetEmail: reqData.targetEmail,
        targetUid: appointedUid,
        actorEmail: auth.email,
        summary:
          body.decision === 'approved'
            ? `Approved admin request for ${reqData.targetEmail}`
            : `Rejected admin request for ${reqData.targetEmail}`,
      });

      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: body.decision === 'approved' ? 'admin_request_approved' : 'admin_request_rejected',
        targetType: 'adminRequest',
        targetId: requestId,
        meta: { targetEmail: reqData.targetEmail },
      });

      res.status(200).json({ id: requestId, status: body.decision });
      return;
    }

    // POST /api/admin/appoint (superadmin + step-up 6-digit OTP)
    if (method === 'POST' && route === '/admin/appoint') {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      enforceRateLimit(auth.uid, 'admin_appoint', 20, 60_000);

      const body = parseBody(req, appointAdminSchema);
      const result = await appointByEmail(body.email, auth.uid, auth.email);
      res.status(200).json(result);
      return;
    }

    // POST /api/admin/revoke (superadmin + step-up 6-digit OTP)
    if (method === 'POST' && route === '/admin/revoke') {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      enforceRateLimit(auth.uid, 'admin_revoke', 20, 60_000);

      const body = parseBody(req, revokeAdminSchema);
      const adminAuth = getAdminAuth();
      const targetUser = await adminAuth.getUser(body.uid).catch(() => null);
      if (!targetUser) {
        throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');
      }

      if (isSuperadminEmail(targetUser.email ?? '')) {
        throw new ApiError(403, 'PROTECTED_SUPERADMIN', 'The superadmin cannot be revoked.');
      }

      const db = getAdminDb();
      const revokeNow = Date.now();
      await adminAuth.setCustomUserClaims(body.uid, { role: null });
      await adminAuth.revokeRefreshTokens(body.uid);
      await Promise.all([
        db.collection('roles').doc(body.uid).delete(),
        db.collection('staffSecrets').doc(body.uid).delete().catch(() => {}),
      ]);

      // Stamp revocation onto matching approved adminRequests so full approval -> revocation timeline is visible
      const targetEmailLower = (targetUser.email ?? '').trim().toLowerCase();
      if (targetEmailLower) {
        const matchingReqsSnap = await db
          .collection('adminRequests')
          .where('targetEmail', '==', targetEmailLower)
          .get()
          .catch(() => null);
        if (matchingReqsSnap && !matchingReqsSnap.empty) {
          const batch = db.batch();
          let anyUpdate = false;
          matchingReqsSnap.docs.forEach((d) => {
            const dData = d.data() as { status?: string; revokedAt?: number };
            if (dData.status === 'approved' && !dData.revokedAt) {
              batch.update(d.ref, { revokedAt: revokeNow, revokedBy: auth.email });
              anyUpdate = true;
            }
          });
          if (anyUpdate) await batch.commit().catch(() => {});
        }
      }

      invalidateSessionCache(body.uid);
      invalidateStaffBadgesCache();

      await recordAdminHistory({
        action: 'revoked',
        targetEmail: targetUser.email ?? body.uid,
        targetUid: body.uid,
        actorEmail: auth.email,
        summary: `Revoked admin privileges for ${targetUser.email ?? body.uid}`,
      });

      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: 'admin_revoked',
        targetType: 'user',
        targetId: body.uid,
        meta: { targetEmail: targetUser.email ?? '' },
      });

      res.status(200).json({ revoked: true, uid: body.uid });
      return;
    }

    // POST /api/admin/users/:uid/suspend (superadmin + step-up 6-digit OTP)
    if (
      method === 'POST' &&
      segments.length === 4 &&
      segments[0] === 'admin' &&
      segments[1] === 'users' &&
      segments[3] === 'suspend'
    ) {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      enforceRateLimit(auth.uid, 'suspend_user', 20, 60_000);

      const targetUid = segments[2];
      const body = parseBody(req, suspendUserSchema);
      const adminAuth = getAdminAuth();
      const targetUser = await adminAuth.getUser(targetUid).catch(() => null);
      if (targetUser && isSuperadminEmail(targetUser.email ?? '')) {
        throw new ApiError(403, 'PROTECTED_SUPERADMIN', 'The superadmin cannot be suspended.');
      }

      const db = getAdminDb();
      const rtdb = getAdminRtdb();
      await db
        .collection('users')
        .doc(targetUid)
        .set({ suspended: body.suspended, suspendedSynced: body.suspended }, { merge: true });

      if (body.suspended) {
        await Promise.all([
          rtdb.ref(`suspended/${targetUid}`).set(true),
          adminAuth.revokeRefreshTokens(targetUid).catch(() => {}),
          db
            .collection('staffSecrets')
            .doc(targetUid)
            .set({ sessionVersion: Date.now() }, { merge: true })
            .catch(() => {}),
        ]);
      } else {
        await rtdb.ref(`suspended/${targetUid}`).remove().catch(() => {});
      }
      invalidateSessionCache(targetUid);

      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: body.suspended ? 'user_suspended' : 'user_unsuspended',
        targetType: 'user',
        targetId: targetUid,
        meta: { targetEmail: targetUser?.email ?? '' },
      });

      res.status(200).json({ uid: targetUid, suspended: body.suspended });
      return;
    }

    // POST /api/contact (urgent contact form -> stored for qurevotechnologies@gmail.com review)
    if (method === 'POST' && route === '/contact') {
      const auth = await requireAuth(req);
      await enforceDistributedRateLimit(auth.uid, 'contact_message', 5, 3_600_000);
      await assertNotSuspended(auth.uid);

      const body = parseBody(req, contactMessageSchema);
      const db = getAdminDb();
      const now = Date.now();
      const ref = db.collection('contactMessages').doc();
      await ref.set({
        uid: auth.uid,
        legalName: body.legalName,
        phone: body.phone,
        email: body.email,
        message: body.message,
        status: 'new',
        createdAt: now,
      });

      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: 'contact_message_sent',
        targetType: 'contactMessage',
        targetId: ref.id,
        meta: { email: body.email, phone: body.phone },
      });

      res.status(201).json({ id: ref.id, createdAt: now });
      return;
    }

    // DELETE /api/account
    if (method === 'DELETE' && route === '/account') {
      const auth = await requireAuth(req);
      requireRecentAuth(auth);
      await assertNotSuspended(auth.uid);
      await enforceDistributedRateLimit(auth.uid, 'delete_account', 5, 60_000);

      if (isSuperadminEmail(auth.email)) {
        throw new ApiError(
          403,
          'PROTECTED_SUPERADMIN',
          'Superadmin account deletion is disabled via API.',
        );
      }

      const db = getAdminDb();
      const rtdb = getAdminRtdb();
      const [postsSnap, reelsSnap] = await Promise.all([
        db.collection('posts').where('authorId', '==', auth.uid).get(),
        db.collection('reels').where('submittedBy', '==', auth.uid).get(),
      ]);

      for (const doc of postsSnap.docs) {
        await deletePostAndAssets(doc.id).catch(() => {});
      }
      if (!reelsSnap.empty) {
        const batch = db.batch();
        reelsSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit().catch(() => {});
      }

      await Promise.all([
        db.collection('users').doc(auth.uid).delete().catch(() => {}),
        db.collection('userLimits').doc(auth.uid).delete().catch(() => {}),
        db.collection('roles').doc(auth.uid).delete().catch(() => {}),
        db.collection('staffSecrets').doc(auth.uid).delete().catch(() => {}),
        rtdb.ref(`suspended/${auth.uid}`).remove().catch(() => {}),
        unregisterUserFcmToken(auth.uid).catch(() => {}),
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

    // POST /api/notifications/register (register or refresh FCM push token with per-user pruning)
    if (method === 'POST' && route === '/notifications/register') {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, 'fcm_register', 20, 60_000);
      await assertNotSuspended(auth.uid);
      const body = parseBody(req, registerFcmTokenSchema);
      await registerUserFcmToken({
        uid: auth.uid,
        token: body.token,
        platform: body.platform ?? 'android',
        sdkInt: body.sdkInt,
      });
      res.status(200).json({ registered: true });
      return;
    }

    // DELETE /api/notifications/register (remove device FCM token on sign-out)
    if (method === 'DELETE' && route === '/notifications/register') {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, 'fcm_unregister', 20, 60_000);
      const body = parseBody(req, unregisterFcmTokenSchema);
      await unregisterUserFcmToken(auth.uid, body.token);
      res.status(200).json({ unregistered: true });
      return;
    }

    // GET /api/staff-badges (public edge-cached uid -> role map so badges stay fresh with near-zero DB reads)
    if (method === 'GET' && route === '/staff-badges') {
      enforceRateLimit(clientIp, 'staff_badges', 120, 60_000);

      const now = Date.now();
      if (staffBadgesCache && staffBadgesCache.expiresAt > now) {
        sendJsonWithEtag(
          req,
          res,
          { badges: staffBadgesCache.badges },
          'public, max-age=15, s-maxage=60, stale-while-revalidate=300',
        );
        return;
      }

      const snap = await getAdminDb().collection('roles').select('role').get();
      const badges: Record<string, 'admin' | 'superadmin'> = {};
      snap.docs.forEach((doc) => {
        const r = doc.data()?.role;
        if (r === 'admin' || r === 'superadmin') {
          badges[doc.id] = r;
        }
      });

      staffBadgesCache = { badges, expiresAt: now + STAFF_BADGES_CACHE_TTL_MS };
      sendJsonWithEtag(
        req,
        res,
        { badges },
        'public, max-age=15, s-maxage=60, stale-while-revalidate=300',
      );
      return;
    }

    // POST /api/reports (authenticated, rate-limited & deduplicated content reporting)
    if (method === 'POST' && route === '/reports') {
      const auth = await requireAuth(req);
      await enforceDistributedRateLimit(auth.uid, 'create_report', 15, 3_600_000);
      await assertNotSuspended(auth.uid);

      const body = parseBody(req, createReportSchema);
      const db = getAdminDb();

      const targetCollection = body.targetType === 'post' ? 'posts' : 'reels';
      const targetSnap = await db.collection(targetCollection).doc(body.targetId).get();
      if (!targetSnap.exists) {
        throw new ApiError(404, 'TARGET_NOT_FOUND', 'Reported item no longer exists.');
      }

      const existingSnap = await db
        .collection('reports')
        .where('reporterId', '==', auth.uid)
        .where('targetId', '==', body.targetId)
        .where('status', '==', 'open')
        .limit(1)
        .get();
      if (!existingSnap.empty) {
        throw new ApiError(409, 'ALREADY_REPORTED', 'You have already reported this content.');
      }

      const now = Date.now();
      const ref = db.collection('reports').doc();
      await ref.set({
        targetType: body.targetType,
        targetId: body.targetId,
        reason: body.reason,
        reporterId: auth.uid,
        createdAt: now,
        status: 'open',
      });

      invalidateOverviewCache();
      res.status(201).json({ id: ref.id, createdAt: now });
      return;
    }

    // POST /api/reels/error (authenticated, rate-limited YouTube embed failure telemetry)
    if (method === 'POST' && route === '/reels/error') {
      const auth = await requireAuth(req);
      enforceRateLimit(auth.uid, 'reel_error', 40, 3_600_000);
      await assertNotSuspended(auth.uid);

      const body = parseBody(req, createReelErrorSchema);
      const db = getAdminDb();
      const now = Date.now();
      const ref = db.collection('reelErrors').doc();
      await ref.set({
        reelId: body.reelId,
        reporterId: auth.uid,
        createdAt: now,
      });

      invalidateOverviewCache();
      res.status(201).json({ id: ref.id, createdAt: now });
      return;
    }

    // GET /api/admin/contacts (superadmin + 2FA required — contactMessages locked from client Firestore)
    if (method === 'GET' && route === '/admin/contacts') {
      const auth = await requireAdminWith2FA(req, true);
      enforceRateLimit(auth.uid, 'list_contacts', 30, 60_000);

      const snap = await getAdminDb()
        .collection('contactMessages')
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();
      const contacts = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as {
          uid: string;
          legalName: string;
          phone: string;
          email: string;
          message: string;
          status?: string;
          createdAt: number;
        }),
      }));
      res.status(200).json({ contacts });
      return;
    }

    // POST /api/admin/2fa/setup (begin mandatory Google Authenticator setup)
    if (method === 'POST' && route === '/admin/2fa/setup') {
      const auth = await requireStaff(req);
      await enforceDistributedRateLimit(auth.uid, 'totp_setup', 10, 300_000);

      const existing = await getStaffSecretData(auth.uid);
      if (existing?.enabled) {
        throw new ApiError(
          409,
          'TOTP_ALREADY_ENABLED',
          'Two-step verification is already active. Disable or reset it first.',
        );
      }

      const generated = generateTotpSecret();
      const pendingEncryptedSecret = encryptTotpSecret(generated.raw, auth.uid);
      const otpauthUrl = buildTotpUri(auth.email || auth.uid, generated.base32);
      const now = Date.now();

      await getAdminDb().collection('staffSecrets').doc(auth.uid).set(
        {
          enabled: false,
          pendingEncryptedSecret,
          sessionVersion: Number(existing?.sessionVersion || 0),
          updatedAt: now,
        },
        { merge: true },
      );

      res.status(200).json({ otpauthUrl, secret: generated.base32 });
      return;
    }

    // POST /api/admin/2fa/enable (confirm TOTP setup code, enable 2FA, and issue 8 one-time backup codes)
    if (method === 'POST' && route === '/admin/2fa/enable') {
      const auth = await requireStaff(req);
      await enforceDistributedRateLimit(auth.uid, 'totp_enable', 10, 300_000);

      const body = parseBody(req, totpCodeSchema);
      const secretData = await getStaffSecretData(auth.uid);
      if (!secretData?.pendingEncryptedSecret) {
        throw new ApiError(400, 'TOTP_NOT_INITIALIZED', 'Start 2FA setup first before verifying.');
      }

      const secret = decryptTotpSecret(secretData.pendingEncryptedSecret, auth.uid);
      const verification = verifyTotpCode(secret, body.code, Date.now(), secretData.lastUsedStep);
      if (!verification.ok) {
        throw new ApiError(400, 'INVALID_2FA_CODE', 'Verification code is invalid or expired.');
      }

      const nextSessionVersion = Number(secretData.sessionVersion || 0) + 1;
      const { plaintextCodes, hashedEntries } = generateBackupCodes(8);
      const now = Date.now();

      await getAdminDb().collection('staffSecrets').doc(auth.uid).set({
        enabled: true,
        encryptedSecret: secretData.pendingEncryptedSecret,
        lastUsedStep: verification.step,
        sessionVersion: nextSessionVersion,
        backupCodeHashes: hashedEntries,
        createdAt: secretData.createdAt ?? now,
        updatedAt: now,
      });

      await clear2faFailures(auth.uid, clientIp);
      invalidateSessionCache(auth.uid);
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: 'totp_enabled',
        targetType: 'user',
        targetId: auth.uid,
      });

      const token = signAdmin2faToken({
        uid: auth.uid,
        authTime: auth.authTime,
        role: auth.role,
        sessionVersion: nextSessionVersion,
        clientHash: getRequestClientHash(req),
      });
      setAdmin2faCookie(req, res, token);
      const isWebClient = req.headers['x-admin-client'] === 'web-admin';
      res.status(200).json(
        isWebClient
          ? { enabled: true, backupCodes: plaintextCodes }
          : { enabled: true, token, backupCodes: plaintextCodes },
      );
      return;
    }

    // POST /api/admin/2fa/verify (verify OTP OR single-use backup code with persistent lockout)
    if (method === 'POST' && route === '/admin/2fa/verify') {
      const auth = await requireStaff(req);
      await assert2faNotLocked(auth.uid, clientIp);
      await enforceDistributedRateLimit(auth.uid, 'totp_verify', 12, 900_000);

      const body = parseBody(req, totpVerifySchema);
      const db = getAdminDb();
      const secretRef = db.collection('staffSecrets').doc(auth.uid);
      const secretData = await getStaffSecretData(auth.uid);
      if (!secretData?.enabled || !secretData.encryptedSecret) {
        throw new ApiError(400, 'TOTP_NOT_ENABLED', 'Two-step verification is not enabled on this account.');
      }

      if (body.recoveryCode) {
        const entries = Array.isArray(secretData.backupCodeHashes) ? [...secretData.backupCodeHashes] : [];
        const backupMatch = verifyBackupCode(body.recoveryCode, entries);
        if (!backupMatch.ok) {
          await record2faFailure(auth.uid, clientIp);
          throw new ApiError(400, 'INVALID_2FA_CODE', 'Verification failed. Check your code and try again.');
        }

        // Consume single-use backup code atomically
        entries[backupMatch.index] = { ...entries[backupMatch.index], used: true };
        await secretRef.update({ backupCodeHashes: entries, updatedAt: Date.now() });
        await writeAuditLog({
          actorId: auth.uid,
          actorEmail: auth.email,
          action: 'totp_backup_code_used',
          targetType: 'user',
          targetId: auth.uid,
          meta: { remaining: entries.filter((e) => !e.used).length },
        });
      } else {
        let secret: Buffer;
        try {
          secret = decryptTotpSecret(secretData.encryptedSecret, auth.uid);
        } catch {
          throw new ApiError(
            409,
            'TOTP_KEY_MISMATCH',
            'Your saved 2-step verification secret does not match the server encryption key. Delete your doc in Firestore "staffSecrets" (or set TOTP_ENCRYPTION_KEY_PREVIOUS) and re-enroll.',
          );
        }
        const verification = verifyTotpCode(secret, body.code ?? '', Date.now(), secretData.lastUsedStep);
        if (!verification.ok) {
          await record2faFailure(auth.uid, clientIp);
          throw new ApiError(400, 'INVALID_2FA_CODE', 'Verification failed. Check your code and try again.');
        }
        await secretRef.update({
          lastUsedStep: verification.step,
          updatedAt: Date.now(),
        });
      }

      await clear2faFailures(auth.uid, clientIp);
      invalidateSessionCache(auth.uid);

      const token = signAdmin2faToken({
        uid: auth.uid,
        authTime: auth.authTime,
        role: auth.role,
        sessionVersion: Number(secretData.sessionVersion || 1),
        clientHash: getRequestClientHash(req),
      });
      setAdmin2faCookie(req, res, token);
      const isWebClient = req.headers['x-admin-client'] === 'web-admin';
      res.status(200).json(isWebClient ? { verified: true } : { verified: true, token });
      return;
    }

    // POST /api/admin/2fa/logout (clear this device's HttpOnly Admin 2FA cookie cleanly without kicking other devices)
    if (method === 'POST' && route === '/admin/2fa/logout') {
      clearAdmin2faCookie(req, res);
      res.status(200).json({ loggedOut: true });
      return;
    }

    // POST /api/admin/2fa/disable (requires active 2FA + valid current OTP code)
    if (method === 'POST' && route === '/admin/2fa/disable') {
      const auth = await requireAdminWith2FA(req);
      await enforceDistributedRateLimit(auth.uid, 'totp_disable', 10, 900_000);

      const body = parseBody(req, totpCodeSchema);
      const secretData = await getStaffSecretData(auth.uid);
      if (!secretData?.enabled || !secretData.encryptedSecret) {
        throw new ApiError(400, 'TOTP_NOT_ENABLED', 'Two-step verification is not enabled.');
      }

      const secret = decryptTotpSecret(secretData.encryptedSecret, auth.uid);
      const verification = verifyTotpCode(secret, body.code, Date.now(), secretData.lastUsedStep);
      if (!verification.ok) {
        await record2faFailure(auth.uid, clientIp);
        throw new ApiError(400, 'INVALID_2FA_CODE', 'Verification failed. Check your code and try again.');
      }

      await getAdminDb().collection('staffSecrets').doc(auth.uid).delete();
      await clear2faFailures(auth.uid, clientIp);
      invalidateSessionCache(auth.uid);
      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: 'totp_disabled',
        targetType: 'user',
        targetId: auth.uid,
      });

      clearAdmin2faCookie(req, res);
      res.status(200).json({ enabled: false, reenrollRequired: true });
      return;
    }

    // POST /api/admin/2fa/reset (superadmin + 2FA + step-up 6-digit OTP: reset an admin's lost 2FA)
    if (method === 'POST' && route === '/admin/2fa/reset') {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      await enforceDistributedRateLimit(auth.uid, 'totp_reset', 10, 900_000);

      const body = parseBody(req, admin2faResetSchema);
      const db = getAdminDb();
      const targetRoleSnap = await db.collection('roles').doc(body.uid).get();
      if (!targetRoleSnap.exists) {
        throw new ApiError(404, 'ROLE_NOT_FOUND', 'Staff member not found.');
      }
      const targetEmail = String(targetRoleSnap.data()?.email ?? body.uid);

      await Promise.all([
        db.collection('staffSecrets').doc(body.uid).delete().catch(() => {}),
        clear2faFailures(body.uid, clientIp),
        getAdminAuth().revokeRefreshTokens(body.uid).catch(() => {}),
      ]);
      invalidateSessionCache(body.uid);

      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: 'totp_reset_by_superadmin',
        targetType: 'user',
        targetId: body.uid,
        meta: { targetEmail },
      });

      res.status(200).json({ reset: true, uid: body.uid });
      return;
    }

    // =========================================================================
    // 2FA-ENFORCED ADMIN READ ROUTES (eliminating direct Firestore 2FA bypasses)
    // =========================================================================

    // GET /api/admin/overview
    if (method === 'GET' && route === '/admin/overview') {
      const auth = await requireAdminWith2FA(req);
      enforceRateLimit(auth.uid, 'admin_overview', 60, 60_000);

      const now = Date.now();
      if (overviewCache && overviewCache.expiresAt > now) {
        res.status(200).json(overviewCache.data);
        return;
      }

      const db = getAdminDb();
      const [pendingSnap, pendingReelsSnap, reportsSnap, reelsSnap] = await Promise.all([
        db.collection('posts').where('status', '==', 'pending').count().get(),
        db.collection('reels').where('status', '==', 'pending').count().get(),
        db.collection('reports').where('status', '==', 'open').count().get(),
        db.collection('reels').where('active', '==', true).count().get(),
      ]);

      const data = {
        pendingPosts: pendingSnap.data().count,
        pendingReels: pendingReelsSnap.data().count,
        openReports: reportsSnap.data().count,
        activeReels: reelsSnap.data().count,
      };
      overviewCache = { data, expiresAt: now + OVERVIEW_CACHE_TTL_MS };
      res.status(200).json(data);
      return;
    }

    // GET /api/admin/posts?status=pending|approved|rejected&limit=8&before=<createdAt>
    if (method === 'GET' && route === '/admin/posts') {
      const auth = await requireAdminWith2FA(req);
      if (
        auth.role !== 'superadmin' &&
        !auth.permissions.canModeratePosts &&
        !auth.permissions.canDeletePosts &&
        !auth.permissions.canCreatePosts &&
        !auth.permissions.canManagePopups
      ) {
        throw new ApiError(403, 'FORBIDDEN_PERMISSION', 'Posts access is not enabled for your admin account.');
      }
      enforceRateLimit(auth.uid, 'admin_list_posts', 60, 60_000);

      const url = new URL(req.url ?? '/', 'https://localhost');
      const rawStatus = url.searchParams.get('status') || 'pending';
      const status = rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
      const dir = normalizeSortOrder(
        url.searchParams.get('sort'),
        status === 'pending' ? 'asc' : 'desc',
      );
      const reqLimit = Math.min(25, Math.max(5, Number(url.searchParams.get('limit') || '8')));
      const beforeRaw = url.searchParams.get('before');
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const qParam = (url.searchParams.get('q') || '').trim();
      const deepBeforeRaw = url.searchParams.get('deepBefore');
      const deepBeforeTs = deepBeforeRaw ? Number(deepBeforeRaw) : null;
      const db = getAdminDb();

      const mapRawPost = (raw: RawDocItem): PostRecord => ({
        id: raw.id,
        ...(raw.data as Omit<PostRecord, 'id'>),
      });
      const enrichPosts = async (items: PostRecord[]): Promise<PostRecord[]> => {
        if (items.length === 0) return items;
        const userMap = await fetchUserMetaMap(
          db,
          items.map((p) => String(p.authorId || '')),
        );
        return items.map((p) => {
          const uMeta = userMap.get(String(p.authorId || ''));
          const isSuperAuthor = p.authorRole === 'superadmin';
          return {
            ...p,
            authorEmail: isSuperAuthor ? '' : (p.authorEmail ?? uMeta?.email ?? ''),
            authorVerifiedName: isSuperAuthor ? '' : (p.authorVerifiedName ?? uMeta?.verifiedName ?? ''),
          };
        });
      };

      if (qParam) {
        const result = await runDeepAdminSearch<PostRecord>({
          db,
          rawQuery: qParam,
          sortDir: dir,
          deepBefore: deepBeforeTs && Number.isFinite(deepBeforeTs) ? deepBeforeTs : null,
          maxReturn: 25,
          buildScanQuery: () =>
            db.collection('posts').where('status', '==', status).orderBy('createdAt', dir),
          fetchExactCandidates: async ({ candidates, resolvedEmailUids }) => {
            const byIdDocs = await getDocsByIds(db, 'posts', candidates.ids);
            const authorUids = Array.from(
              new Set([...candidates.uids, ...resolvedEmailUids]),
            ).slice(0, 4);
            const authorSnaps = await Promise.all(
              authorUids.map((uid) =>
                db.collection('posts').where('authorId', '==', uid).limit(20).get(),
              ),
            );
            const all = [...byIdDocs];
            for (const s of authorSnaps) {
              for (const d of s.docs) {
                all.push({ id: d.id, data: d.data() as Record<string, unknown> });
              }
            }
            return all;
          },
          isAllowedDoc: (raw) => String(raw.data.status || 'pending') === status,
          rawToItem: mapRawPost,
          enrichMatchedItems: enrichPosts,
          toSearchFields: (p) => toPostSearchFields(p),
        });
        res.status(200).json({ posts: result.items, hasMore: false, searchMeta: result.searchMeta });
        return;
      }

      let q = db
        .collection('posts')
        .where('status', '==', status)
        .orderBy('createdAt', dir)
        .limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }

      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const basePosts = snap.docs
        .slice(0, reqLimit)
        .map((d) => mapRawPost({ id: d.id, data: d.data() as Record<string, unknown> }));
      const skipEnrich = url.searchParams.get('minimal') === '1';
      const posts = skipEnrich ? basePosts : await enrichPosts(basePosts);
      res.status(200).json({ posts, hasMore });
      return;
    }

    // GET /api/admin/reels?status=pending|approved|rejected&limit=8&before=<createdAt>
    if (method === 'GET' && route === '/admin/reels') {
      const auth = await requireAdminWith2FA(req);
      if (
        auth.role !== 'superadmin' &&
        !auth.permissions.canModerateReels &&
        !auth.permissions.canDeleteReels &&
        !auth.permissions.canUploadReels &&
        !auth.permissions.canManagePopups
      ) {
        throw new ApiError(403, 'FORBIDDEN_PERMISSION', 'Reels access is not enabled for your admin account.');
      }
      enforceRateLimit(auth.uid, 'admin_list_reels', 60, 60_000);

      const url = new URL(req.url ?? '/', 'https://localhost');
      const rawStatus = url.searchParams.get('status') || 'pending';
      const status = rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
      const dir = normalizeSortOrder(url.searchParams.get('sort'), 'desc');
      const reqLimit = Math.min(25, Math.max(5, Number(url.searchParams.get('limit') || '8')));
      const beforeRaw = url.searchParams.get('before');
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const qParam = (url.searchParams.get('q') || '').trim();
      const deepBeforeRaw = url.searchParams.get('deepBefore');
      const deepBeforeTs = deepBeforeRaw ? Number(deepBeforeRaw) : null;

      const db = getAdminDb();
      const mapRawReel = (raw: RawDocItem): ReelRecord => ({
        id: raw.id,
        ...(raw.data as Omit<ReelRecord, 'id'>),
      });
      const enrichReels = async (items: ReelRecord[]): Promise<ReelRecord[]> => {
        if (items.length === 0) return items;
        const userMap = await fetchUserMetaMap(
          db,
          items.map((r) => String(r.submittedBy || r.createdBy || '')),
        );
        return items.map((r) => {
          const subUid = String(r.submittedBy || r.createdBy || '');
          const uMeta = userMap.get(subUid);
          const isSuperAuthor = r.submittedByRole === 'superadmin';
          return {
            ...r,
            submittedByEmail: isSuperAuthor ? '' : (r.submittedByEmail ?? uMeta?.email ?? ''),
            submittedByVerifiedName: isSuperAuthor
              ? ''
              : (r.submittedByVerifiedName ?? uMeta?.verifiedName ?? ''),
          };
        });
      };

      if (qParam) {
        const result = await runDeepAdminSearch<ReelRecord>({
          db,
          rawQuery: qParam,
          sortDir: dir,
          deepBefore: deepBeforeTs && Number.isFinite(deepBeforeTs) ? deepBeforeTs : null,
          maxReturn: 25,
          buildScanQuery: () =>
            db.collection('reels').where('status', '==', status).orderBy('createdAt', dir),
          fetchExactCandidates: async ({ candidates, resolvedEmailUids }) => {
            const byIdDocs = await getDocsByIds(db, 'reels', candidates.ids);
            const ytSnaps = await Promise.all(
              candidates.youtubeIds.map((yt) =>
                db.collection('reels').where('youtubeId', '==', yt).limit(5).get(),
              ),
            );
            const authorUids = Array.from(
              new Set([...candidates.uids, ...resolvedEmailUids]),
            ).slice(0, 4);
            const subSnaps = await Promise.all([
              ...authorUids.map((uid) =>
                db.collection('reels').where('submittedBy', '==', uid).limit(20).get(),
              ),
              ...authorUids.map((uid) =>
                db.collection('reels').where('createdBy', '==', uid).limit(20).get(),
              ),
            ]);
            const all = [...byIdDocs];
            for (const s of [...ytSnaps, ...subSnaps]) {
              for (const d of s.docs) {
                all.push({ id: d.id, data: d.data() as Record<string, unknown> });
              }
            }
            return all;
          },
          isAllowedDoc: (raw) => {
            const st = raw.data.status ?? (raw.data.active === false ? 'rejected' : 'approved');
            return st === status;
          },
          rawToItem: mapRawReel,
          enrichMatchedItems: enrichReels,
          toSearchFields: (r) => toReelSearchFields(r),
        });
        res.status(200).json({ reels: result.items, hasMore: false, searchMeta: result.searchMeta });
        return;
      }

      let q = db
        .collection('reels')
        .where('status', '==', status)
        .orderBy('createdAt', dir)
        .limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }

      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const sliced = snap.docs
        .slice(0, reqLimit)
        .map((d) => mapRawReel({ id: d.id, data: d.data() as Record<string, unknown> }));
      const skipEnrich = url.searchParams.get('minimal') === '1';
      const reels = skipEnrich ? sliced : await enrichReels(sliced);
      res.status(200).json({ reels, hasMore });
      return;
    }

    // GET /api/admin/reports/target?type=post|reel&id=<targetId>
    if (method === 'GET' && route === '/admin/reports/target') {
      const auth = await requireAdminWith2FA(req);
      if (
        auth.role !== 'superadmin' &&
        !auth.permissions.canResolveReports &&
        !auth.permissions.canModeratePosts &&
        !auth.permissions.canModerateReels &&
        !auth.permissions.canDeletePosts &&
        !auth.permissions.canDeleteReels
      ) {
        throw new ApiError(403, 'FORBIDDEN_PERMISSION', 'Report inspection access is not enabled for your admin account.');
      }
      enforceRateLimit(auth.uid, 'admin_inspect_report_target', 60, 60_000);

      const url = new URL(req.url ?? '/', 'https://localhost');
      const targetType = url.searchParams.get('type');
      const targetId = (url.searchParams.get('id') || '').trim();
      if ((targetType !== 'post' && targetType !== 'reel') || !/^[A-Za-z0-9_-]{4,128}$/.test(targetId)) {
        throw new ApiError(400, 'INVALID_TARGET', 'Invalid target type or ID.');
      }

      const db = getAdminDb();
      if (targetType === 'post') {
        const postRef = db.collection('posts').doc(targetId);
        const [postSnap, commentsSnap] = await Promise.all([
          postRef.get(),
          postRef.collection('comments').orderBy('createdAt', 'desc').limit(25).get(),
        ]);
        if (!postSnap.exists) {
          res.status(200).json({ exists: false, type: 'post', id: targetId });
          return;
        }
        const postData = postSnap.data() as Record<string, unknown>;
        const comments = commentsSnap.docs.map((c) => ({ id: c.id, ...c.data() }));
        let authorMeta: { email?: string; verifiedName?: string } | undefined;
        const postAuthorId = typeof postData.authorId === 'string' ? postData.authorId : '';
        if (postData.authorRole !== 'superadmin' && postAuthorId) {
          const us = await db.collection('users').doc(postAuthorId).get();
          if (us.exists) {
            const uData = us.data() as { email?: string; verifiedName?: string };
            authorMeta = { email: uData.email, verifiedName: uData.verifiedName };
          }
        }
        res.status(200).json({
          exists: true,
          type: 'post',
          item: { id: postSnap.id, ...postData },
          authorMeta,
          comments,
        });
        return;
      }

      const reelSnap = await db.collection('reels').doc(targetId).get();
      if (!reelSnap.exists) {
        res.status(200).json({ exists: false, type: 'reel', id: targetId });
        return;
      }
      const rData = reelSnap.data() as Record<string, unknown>;
      const subUid = String(rData.submittedBy || rData.createdBy || '');
      let submittedByEmail = '';
      let submittedByVerifiedName = '';
      const isSuperAuthor = rData.submittedByRole === 'superadmin';
      if (!isSuperAuthor && subUid) {
        const us = await db.collection('users').doc(subUid).get();
        if (us.exists) {
          const uData = us.data() as { email?: string; verifiedName?: string };
          submittedByEmail = uData.email ?? '';
          submittedByVerifiedName = uData.verifiedName ?? '';
        }
      }
      res.status(200).json({
        exists: true,
        type: 'reel',
        item: {
          id: reelSnap.id,
          ...rData,
          submittedByEmail,
          submittedByVerifiedName,
        },
      });
      return;
    }

    // GET /api/admin/reports?limit=8&before=<createdAt>
    if (method === 'GET' && route === '/admin/reports') {
      const auth = await requireAdminWith2FA(req, { permission: 'canResolveReports' });
      enforceRateLimit(auth.uid, 'admin_list_reports', 60, 60_000);

      const url = new URL(req.url ?? '/', 'https://localhost');
      const dir = normalizeSortOrder(url.searchParams.get('sort'), 'desc');
      const reqLimit = Math.min(25, Math.max(5, Number(url.searchParams.get('limit') || '8')));
      const beforeRaw = url.searchParams.get('before');
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const qParam = (url.searchParams.get('q') || '').trim();
      const deepBeforeRaw = url.searchParams.get('deepBefore');
      const deepBeforeTs = deepBeforeRaw ? Number(deepBeforeRaw) : null;
      const db = getAdminDb();

      const mapRawReport = (raw: RawDocItem): ReportRecord => ({
        id: raw.id,
        ...(raw.data as Omit<ReportRecord, 'id'>),
      });

      if (qParam) {
        const result = await runDeepAdminSearch<ReportRecord>({
          db,
          rawQuery: qParam,
          sortDir: dir,
          deepBefore: deepBeforeTs && Number.isFinite(deepBeforeTs) ? deepBeforeTs : null,
          maxReturn: 25,
          buildScanQuery: () =>
            db.collection('reports').where('status', '==', 'open').orderBy('createdAt', dir),
          fetchExactCandidates: async ({ candidates, resolvedEmailUids }) => {
            const byIdDocs = await getDocsByIds(db, 'reports', candidates.ids);
            const targetIds = Array.from(new Set([...candidates.ids, ...candidates.uids])).slice(0, 3);
            const reporterUids = Array.from(
              new Set([...candidates.uids, ...resolvedEmailUids]),
            ).slice(0, 4);
            const [targetSnaps, reporterSnaps] = await Promise.all([
              Promise.all(
                targetIds.map((tid) =>
                  db.collection('reports').where('targetId', '==', tid).limit(15).get(),
                ),
              ),
              Promise.all(
                reporterUids.map((uid) =>
                  db.collection('reports').where('reporterId', '==', uid).limit(15).get(),
                ),
              ),
            ]);
            const all = [...byIdDocs];
            for (const s of [...targetSnaps, ...reporterSnaps]) {
              for (const d of s.docs) {
                all.push({ id: d.id, data: d.data() as Record<string, unknown> });
              }
            }
            return all;
          },
          isAllowedDoc: (raw) => String(raw.data.status || 'open') === 'open',
          rawToItem: mapRawReport,
          toSearchFields: (r) => toReportSearchFields(r),
        });
        res.status(200).json({ reports: result.items, hasMore: false, searchMeta: result.searchMeta });
        return;
      }

      let q = db
        .collection('reports')
        .where('status', '==', 'open')
        .orderBy('createdAt', dir)
        .limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }

      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const reports = snap.docs.slice(0, reqLimit).map((d) => ({ id: d.id, ...d.data() }));
      res.status(200).json({ reports, hasMore });
      return;
    }

    // GET /api/admin/reel-errors?limit=20
    if (method === 'GET' && route === '/admin/reel-errors') {
      const auth = await requireAdminWith2FA(req);
      if (
        auth.role !== 'superadmin' &&
        !auth.permissions.canResolveReports &&
        !auth.permissions.canModerateReels
      ) {
        throw new ApiError(403, 'FORBIDDEN_PERMISSION', 'Permission required.');
      }
      enforceRateLimit(auth.uid, 'admin_list_reel_errors', 60, 60_000);

      const snap = await getAdminDb()
        .collection('reelErrors')
        .orderBy('createdAt', 'desc')
        .limit(30)
        .get();
      const errors = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      res.status(200).json({ errors });
      return;
    }

    // GET /api/admin/roles (superadmin + 2FA)
    if (method === 'GET' && route === '/admin/roles') {
      const auth = await requireAdminWith2FA(req, true);
      enforceRateLimit(auth.uid, 'admin_list_roles', 40, 60_000);

      const snap = await getAdminDb()
        .collection('roles')
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get();
      const roles = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
      res.status(200).json({ roles });
      return;
    }

    // GET /api/admin/requests?limit=8&before=<createdAt>
    if (method === 'GET' && route === '/admin/requests') {
      const auth = await requireAdminWith2FA(req);
      if (auth.role !== 'superadmin' && !auth.permissions.canRequestAdmins) {
        throw new ApiError(403, 'FORBIDDEN_PERMISSION', 'Permission required.');
      }
      enforceRateLimit(auth.uid, 'admin_list_requests', 40, 60_000);

      const url = new URL(req.url ?? '/', 'https://localhost');
      const reqLimit = Math.min(25, Math.max(5, Number(url.searchParams.get('limit') || '8')));
      const beforeRaw = url.searchParams.get('before');
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;

      const db = getAdminDb();
      let q =
        auth.role === 'superadmin'
          ? db.collection('adminRequests').orderBy('createdAt', 'desc').limit(reqLimit + 1)
          : db
              .collection('adminRequests')
              .where('requestedBy', '==', auth.uid)
              .orderBy('createdAt', 'desc')
              .limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }

      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const requests = snap.docs.slice(0, reqLimit).map((d) => ({ id: d.id, ...d.data() }));
      res.status(200).json({ requests, hasMore });
      return;
    }

    // GET /api/admin/audit-log?limit=8&before=<createdAt> (superadmin + 2FA)
    if (method === 'GET' && route === '/admin/audit-log') {
      const auth = await requireAdminWith2FA(req, true);
      enforceRateLimit(auth.uid, 'admin_list_audit', 40, 60_000);

      const url = new URL(req.url ?? '/', 'https://localhost');
      const dir = normalizeSortOrder(url.searchParams.get('sort'), 'desc');
      const reqLimit = Math.min(25, Math.max(5, Number(url.searchParams.get('limit') || '8')));
      const beforeRaw = url.searchParams.get('before');
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const qParam = (url.searchParams.get('q') || '').trim();
      const deepBeforeRaw = url.searchParams.get('deepBefore');
      const deepBeforeTs = deepBeforeRaw ? Number(deepBeforeRaw) : null;
      const db = getAdminDb();

      const mapRawAudit = (raw: RawDocItem): AuditLogRecord => ({
        id: raw.id,
        ...(raw.data as Omit<AuditLogRecord, 'id'>),
      });

      if (qParam) {
        const result = await runDeepAdminSearch<AuditLogRecord>({
          db,
          rawQuery: qParam,
          sortDir: dir,
          deepBefore: deepBeforeTs && Number.isFinite(deepBeforeTs) ? deepBeforeTs : null,
          maxReturn: 25,
          buildScanQuery: () => db.collection('auditLog').orderBy('createdAt', dir),
          fetchExactCandidates: async ({ candidates, resolvedEmailUids }) => {
            const byIdDocs = await getDocsByIds(db, 'auditLog', candidates.ids);
            const actorUids = Array.from(
              new Set([...candidates.uids, ...resolvedEmailUids]),
            ).slice(0, 4);
            const targetIds = Array.from(new Set([...candidates.ids, ...candidates.uids])).slice(0, 3);
            const [actorSnaps, targetSnaps, emailSnaps] = await Promise.all([
              Promise.all(
                actorUids.map((uid) =>
                  db.collection('auditLog').where('actorId', '==', uid).limit(15).get(),
                ),
              ),
              Promise.all(
                targetIds.map((tid) =>
                  db.collection('auditLog').where('targetId', '==', tid).limit(15).get(),
                ),
              ),
              Promise.all(
                candidates.emails.map((email) =>
                  db.collection('auditLog').where('actorEmail', '==', email).limit(15).get(),
                ),
              ),
            ]);
            const all = [...byIdDocs];
            for (const s of [...actorSnaps, ...targetSnaps, ...emailSnaps]) {
              for (const d of s.docs) {
                all.push({ id: d.id, data: d.data() as Record<string, unknown> });
              }
            }
            return all;
          },
          rawToItem: mapRawAudit,
          toSearchFields: (a) => toAuditSearchFields(a),
        });
        res.status(200).json({ audit: result.items, hasMore: false, searchMeta: result.searchMeta });
        return;
      }

      let q = db
        .collection('auditLog')
        .orderBy('createdAt', dir)
        .limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }

      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const audit = snap.docs.slice(0, reqLimit).map((d) => ({ id: d.id, ...d.data() }));
      res.status(200).json({ audit, hasMore });
      return;
    }

    // PUT /api/admin/app-config (update popups, maintenance mode, sliding pages, pinned content, app version)
    if (method === 'PUT' && route === '/admin/app-config') {
      const auth = await requireAdminWith2FA(req, { permission: 'canManagePopups' });
      enforceRateLimit(auth.uid, 'update_app_config', 20, 60_000);

      const body = parseBody(req, appConfigUpdateSchema);
      const pinnedPostIds = normalizePinArrays(body.pinnedPostIds, body.pinnedPostId);
      const pinnedReelIds = normalizePinArrays(body.pinnedReelIds, body.pinnedReelId);

      const nextConfig: AppPublicConfig = {
        ...body,
        updateUrl: body.updateUrl ?? '',
        releaseNotes: body.releaseNotes ?? '',
        fullScreenShowcase: body.fullScreenShowcase ?? DEFAULT_APP_PUBLIC_CONFIG.fullScreenShowcase,
        pinnedPostIds,
        pinnedReelIds,
        pinnedPostId: pinnedPostIds[0] ?? null,
        pinnedReelId: pinnedReelIds[0] ?? null,
        updatedAt: Date.now(),
      };

      await saveAppConfigEverywhere(nextConfig);

      await writeAuditLog({
        actorId: auth.uid,
        actorEmail: auth.email,
        action: 'app_config_updated',
        targetType: 'appConfig',
        targetId: 'public',
        meta: {
          maintenance: nextConfig.maintenance.enabled,
          popup: nextConfig.popupModal.enabled,
          banner: nextConfig.topBanner.enabled,
          fullScreenShowcase: nextConfig.fullScreenShowcase?.enabled ?? false,
        },
      });

      res.status(200).json(nextConfig);
      return;
    }

    // PATCH /api/admin/app-config (push a single section independently without saving unrelated tabs)
    if (method === 'PATCH' && route === '/admin/app-config') {
      const auth = await requireAdminWith2FA(req, { permission: 'canManagePopups' });
      enforceRateLimit(auth.uid, 'update_app_config', 40, 60_000);

      const patch = parseBody(req, appConfigPatchSchema);
      const current = await getCachedAppConfig(true);
      const now = Date.now();
      let nextConfig: AppPublicConfig = { ...current, updatedAt: now };

      if (patch.section === 'maintenance') {
        nextConfig = { ...nextConfig, maintenance: patch.maintenance };
      } else if (patch.section === 'topBanner') {
        nextConfig = { ...nextConfig, topBanner: patch.topBanner };
      } else if (patch.section === 'popupModal') {
        nextConfig = { ...nextConfig, popupModal: patch.popupModal };
      } else if (patch.section === 'promoSlides') {
        nextConfig = {
          ...nextConfig,
          promoSlidesEnabled: patch.promoSlidesEnabled,
          promoSlides: patch.promoSlides,
        };
      } else if (patch.section === 'fullScreenShowcase') {
        nextConfig = {
          ...nextConfig,
          fullScreenShowcase: patch.fullScreenShowcase,
        };
      } else if (patch.section === 'pins') {
        const pinnedPostIds = normalizePinArrays(
          patch.pinnedPostIds ?? (patch.pinnedPostId ? [patch.pinnedPostId] : []),
          patch.pinnedPostId,
        );
        const pinnedReelIds = normalizePinArrays(
          patch.pinnedReelIds ?? (patch.pinnedReelId ? [patch.pinnedReelId] : []),
          patch.pinnedReelId,
        );
        nextConfig = {
          ...nextConfig,
          pinnedPostIds,
          pinnedReelIds,
          pinnedPostId: pinnedPostIds[0] ?? null,
          pinnedReelId: pinnedReelIds[0] ?? null,
        };
      } else if (patch.section === 'version') {
        nextConfig = {
          ...nextConfig,
          latestVersion: patch.latestVersion,
          forceUpdate: patch.forceUpdate,
          updateUrl: patch.updateUrl ?? '',
          releaseNotes: patch.releaseNotes ?? '',
        };
      }

      await saveAppConfigEverywhere(nextConfig);
      res.status(200).json(nextConfig);
      return;
    }

    // POST /api/admin/pin (quick pin/unpin/reorder posts or reels)
    if (method === 'POST' && route === '/admin/pin') {
      const auth = await requireAdminWith2FA(req, { permission: 'canManagePopups' });
      enforceRateLimit(auth.uid, 'pin_content', 30, 60_000);

      const body = parseBody(req, pinContentSchema);
      const current = await getCachedAppConfig(true);
      const existingList =
        body.targetType === 'post'
          ? [...(current.pinnedPostIds ?? (current.pinnedPostId ? [current.pinnedPostId] : []))]
          : [...(current.pinnedReelIds ?? (current.pinnedReelId ? [current.pinnedReelId] : []))];

      let nextList = existingList;
      if (!body.targetId) {
        nextList = [];
      } else {
        const idx = existingList.indexOf(body.targetId);
        if (body.action === 'unpin') {
          nextList = existingList.filter((id) => id !== body.targetId);
        } else if (body.action === 'pin') {
          nextList = idx === -1 ? [...existingList, body.targetId].slice(0, 15) : existingList;
        } else if (body.action === 'move_up') {
          if (idx > 0) {
            nextList = [...existingList];
            [nextList[idx - 1], nextList[idx]] = [nextList[idx], nextList[idx - 1]];
          }
        } else if (body.action === 'move_down') {
          if (idx >= 0 && idx < existingList.length - 1) {
            nextList = [...existingList];
            [nextList[idx], nextList[idx + 1]] = [nextList[idx + 1], nextList[idx]];
          }
        } else {
          // toggle
          nextList =
            idx >= 0
              ? existingList.filter((id) => id !== body.targetId)
              : [...existingList, body.targetId].slice(0, 15);
        }
      }

      const nextConfig: AppPublicConfig = {
        ...current,
        ...(body.targetType === 'post'
          ? { pinnedPostIds: nextList, pinnedPostId: nextList[0] ?? null }
          : { pinnedReelIds: nextList, pinnedReelId: nextList[0] ?? null }),
        updatedAt: Date.now(),
      };

      await saveAppConfigEverywhere(nextConfig);

      res.status(200).json(nextConfig);
      return;
    }

    // POST /api/admin/permissions (superadmin + step-up 6-digit OTP: customize per-admin granular powers)
    if (method === 'POST' && route === '/admin/permissions') {
      const auth = await requireAdminWith2FA(req, true);
      await requireAdminStepUp2FA(req, auth, clientIp);
      enforceRateLimit(auth.uid, 'admin_permissions', 30, 60_000);

      const body = parseBody(req, updateAdminPermissionsSchema);
      const db = getAdminDb();
      const roleRef = db.collection('roles').doc(body.uid);
      const roleSnap = await roleRef.get();
      if (!roleSnap.exists) {
        throw new ApiError(404, 'ROLE_NOT_FOUND', 'Admin record not found.');
      }
      const roleData = roleSnap.data() as { role?: string; email?: string };
      if (roleData.role === 'superadmin') {
        throw new ApiError(400, 'PROTECTED_SUPERADMIN', 'Superadmin always holds full permissions.');
      }

      await roleRef.update({ permissions: body.permissions });
      invalidateSessionCache(body.uid);

      await recordAdminHistory({
        action: 'permissions_updated',
        targetEmail: roleData.email || body.uid,
        targetUid: body.uid,
        actorEmail: auth.email,
        summary: `Updated custom permissions for ${roleData.email || body.uid}`,
      });

      res.status(200).json({ uid: body.uid, permissions: body.permissions });
      return;
    }

    // GET /api/admin/history?limit=8&before=<createdAt> (superadmin only — clean admin appointment/request/revocation history)
    if (method === 'GET' && route === '/admin/history') {
      const auth = await requireAdminWith2FA(req, true);
      enforceRateLimit(auth.uid, 'admin_history', 30, 60_000);

      const url = new URL(req.url ?? '/', 'https://localhost');
      const dir = normalizeSortOrder(url.searchParams.get('sort'), 'desc');
      const reqLimit = Math.min(20, Math.max(5, Number(url.searchParams.get('limit') || '8')));
      const beforeRaw = url.searchParams.get('before');
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;

      const db = getAdminDb();
      let q = db.collection('adminHistory').orderBy('createdAt', dir).limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }

      const snap = await q.get();
      let items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as {
          action: AdminHistoryAction;
          targetEmail: string;
          targetUid?: string;
          actorEmail: string;
          summary: string;
          createdAt: number;
        }),
      }));
      const hasMore = items.length > reqLimit;
      if (hasMore) {
        items = items.slice(0, reqLimit);
      }

      // First-page fallback backfill from auditLog if adminHistory has few entries from prior versions
      if (!beforeTs && items.length < reqLimit) {
        const auditSnap = await db
          .collection('auditLog')
          .orderBy('createdAt', dir)
          .limit(35)
          .get()
          .catch(() => null);
        if (auditSnap && !auditSnap.empty) {
          const actionMap: Record<string, AdminHistoryAction> = {
            admin_appointed: 'appointed',
            admin_invited: 'invited',
            admin_request_approved: 'request_approved',
            admin_request_rejected: 'request_rejected',
            admin_revoked: 'revoked',
          };
          const existingKeys = new Set(items.map((h) => `${h.action}:${h.targetEmail}:${Math.floor(h.createdAt / 2000)}`));
          const legacyItems = auditSnap.docs
            .map((d) => {
              const row = d.data() as {
                action?: string;
                actorEmail?: string;
                targetId?: string;
                meta?: { targetEmail?: string; email?: string };
                createdAt?: number;
              };
              const mapped = row.action ? actionMap[row.action] : undefined;
              if (!mapped || !row.createdAt) return null;
              const targetEmail = String(row.meta?.targetEmail || row.meta?.email || row.targetId || '');
              const dedupeKey = `${mapped}:${targetEmail}:${Math.floor(row.createdAt / 2000)}`;
              if (existingKeys.has(dedupeKey)) return null;
              return {
                id: `legacy-${d.id}`,
                action: mapped,
                targetEmail,
                actorEmail: row.actorEmail || 'Superadmin',
                summary:
                  mapped === 'revoked'
                    ? `Revoked admin privileges for ${targetEmail}`
                    : mapped === 'request_approved'
                      ? `Approved admin request for ${targetEmail}`
                      : mapped === 'request_rejected'
                        ? `Rejected admin request for ${targetEmail}`
                        : mapped === 'invited'
                          ? `Pre-approved ${targetEmail} for admin`
                          : `Appointed ${targetEmail} as admin`,
                createdAt: row.createdAt,
              };
            })
            .filter((x): x is NonNullable<typeof x> => x !== null);

          items = [...items, ...legacyItems]
            .sort((a, b) => (dir === 'asc' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt))
            .slice(0, reqLimit);
        }
      }

      res.status(200).json({ history: items, hasMore });
      return;
    }

    // GET /api/admin/users?limit=8&before=<createdAt> (superadmin OR admin with canViewUsers)
    if (method === 'GET' && route === '/admin/users') {
      const auth = await requireAdminWith2FA(req, { permission: 'canViewUsers' });
      enforceRateLimit(auth.uid, 'list_users', 40, 60_000);

      const url = new URL(req.url ?? '/', 'https://localhost');
      const dir = normalizeSortOrder(url.searchParams.get('sort'), 'desc');
      const reqLimit = Math.min(20, Math.max(5, Number(url.searchParams.get('limit') || '8')));
      const beforeRaw = url.searchParams.get('before');
      const beforeTs = beforeRaw ? Number(beforeRaw) : null;
      const qParam = (url.searchParams.get('q') || '').trim();
      const deepBeforeRaw = url.searchParams.get('deepBefore');
      const deepBeforeTs = deepBeforeRaw ? Number(deepBeforeRaw) : null;
      const db = getAdminDb();

      type UserSearchItem = UserProfile & { id: string };
      const mapRawUser = (raw: RawDocItem): UserSearchItem => ({
        id: raw.id,
        uid: raw.id,
        ...(raw.data as Omit<UserProfile, 'uid'>),
      });

      if (qParam) {
        const result = await runDeepAdminSearch<UserSearchItem>({
          db,
          rawQuery: qParam,
          sortDir: dir,
          deepBefore: deepBeforeTs && Number.isFinite(deepBeforeTs) ? deepBeforeTs : null,
          maxReturn: 25,
          buildScanQuery: () => db.collection('users').orderBy('createdAt', dir),
          fetchExactCandidates: async ({ candidates }) => {
            const byIdDocs = await getDocsByIds(db, 'users', [...candidates.uids, ...candidates.ids]);
            const emailSnaps = await Promise.all(
              candidates.emails.map((email) =>
                db.collection('users').where('email', '==', email).limit(5).get(),
              ),
            );
            const all = [...byIdDocs];
            for (const s of emailSnaps) {
              for (const d of s.docs) {
                all.push({ id: d.id, data: d.data() as Record<string, unknown> });
              }
            }
            return all;
          },
          rawToItem: mapRawUser,
          toSearchFields: (u) => toUserSearchFields(u),
        });
        const cleanUsers = result.items.map((item) => {
          const copy = { ...item } as Record<string, unknown>;
          delete copy.id;
          return copy as unknown as UserProfile;
        });
        res.status(200).json({ users: cleanUsers, hasMore: false, searchMeta: result.searchMeta });
        return;
      }

      let q = db
        .collection('users')
        .orderBy('createdAt', dir)
        .limit(reqLimit + 1);
      if (beforeTs && Number.isFinite(beforeTs)) {
        q = q.startAfter(beforeTs);
      }

      const snap = await q.get();
      const hasMore = snap.docs.length > reqLimit;
      const users = snap.docs.slice(0, reqLimit).map((d) => ({
        uid: d.id,
        ...d.data(),
      }));
      res.status(200).json({ users, hasMore });
      return;
    }

    throw new ApiError(404, 'NOT_FOUND', `Route not found: ${method} ${route}`);
  } catch (err) {
    sendError(res, err);
  }
}

async function appointByEmail(email: string, actorUid: string, actorEmail: string) {
  const emailLower = normalizeStrictEmail(email);
  if (!emailLower) {
    throw new ApiError(400, 'INVALID_EMAIL', 'Invalid email address.');
  }
  if (isSuperadminEmail(emailLower)) {
    throw new ApiError(400, 'ALREADY_SUPERADMIN', 'That user is already the superadmin.');
  }

  const adminAuth = getAdminAuth();
  const db = getAdminDb();
  const existingUser = await adminAuth.getUserByEmail(emailLower).catch(() => null);

  if (existingUser) {
    await adminAuth.setCustomUserClaims(existingUser.uid, { role: 'admin' });
    await db
      .collection('roles')
      .doc(existingUser.uid)
      .set({
        role: 'admin',
        email: emailLower,
        name: existingUser.displayName || emailLower.split('@')[0],
        appointedBy: actorUid,
        createdAt: Date.now(),
      });
    await db.collection('adminInvites').doc(emailLower).delete().catch(() => {});
    invalidateSessionCache(existingUser.uid);
    invalidateStaffBadgesCache();

    await recordAdminHistory({
      action: 'appointed',
      targetEmail: emailLower,
      targetUid: existingUser.uid,
      actorEmail,
      summary: `Appointed ${emailLower} as admin`,
    });

    await writeAuditLog({
      actorId: actorUid,
      actorEmail,
      action: 'admin_appointed',
      targetType: 'user',
      targetId: existingUser.uid,
      meta: { email: emailLower, immediate: true },
    });

    return { status: 'appointed', uid: existingUser.uid, email: emailLower };
  }

  await db.collection('adminInvites').doc(emailLower).set({
    invitedBy: actorUid,
    createdAt: Date.now(),
  });

  await recordAdminHistory({
    action: 'invited',
    targetEmail: emailLower,
    actorEmail,
    summary: `Pre-approved ${emailLower} for admin on first sign-in`,
  });

  await writeAuditLog({
    actorId: actorUid,
    actorEmail,
    action: 'admin_invited',
    targetType: 'invite',
    targetId: emailLower,
    meta: { email: emailLower, immediate: false },
  });

  return { status: 'invited', email: emailLower };
}
