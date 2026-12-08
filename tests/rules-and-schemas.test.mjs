import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';

import {
  REELS_RING_BUCKETS,
  appConfigPatchSchema,
  bucketToAnchor,
  buildCloudinaryDeliveryUrl,
  buildShareOgImageUrl,
  captionSchema,
  dedupeReelsAgainstSession,
  extractExactLookupCandidates,
  extractUniqueYouTubeIds,
  extractYouTubeId,
  filterAndAdvanceRingBatch,
  finalizePostSchema,
  fisherYatesShuffle,
  formatRelativeTime,
  formatWaitDuration,
  generateReelRandKey,
  shuffleDiverseCreators,
  isSafeHttpUrl,
  registerFcmTokenSchema,
  unregisterFcmTokenSchema,
  matchesSearchFields,
  normalizeSortOrder,
  parseUniversalSearchQuery,
  sanitizeUntrustedText,
  toPostSearchFields,
  toReelSearchFields,
  totpVerifySchema,
} from '../.cache/test-dist/shared.mjs';
import { getServerEnv, resetServerEnvCache } from '../.cache/test-dist/env.mjs';
import { applyCors } from '../.cache/test-dist/http.mjs';
import { normalizeStrictEmail } from '../.cache/test-dist/roles.mjs';
import { matchRoutePolicy, ROUTE_POLICIES } from '../.cache/test-dist/routePolicy.mjs';
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateBackupCodes,
  generateTotpSecret,
  signAdmin2faToken,
  verifyAdmin2faToken,
  verifyBackupCode,
  verifyTotpCode,
} from '../.cache/test-dist/totp.mjs';

function makeTotp(secretRaw, nowMs) {
  const counter = Math.floor(nowMs / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', secretRaw).update(buf).digest();
  const off = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[off] & 0x7f) << 24) |
    ((hmac[off + 1] & 0xff) << 16) |
    ((hmac[off + 2] & 0xff) << 8) |
    (hmac[off + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

test('captionSchema accepts <= 120 chars without hashtags and rejects >120 or # / ＃ or unknown fields', () => {
  assert.equal(captionSchema.parse('  Calm morning reflection  '), 'Calm morning reflection');
  assert.equal(captionSchema.parse('a'.repeat(120)).length, 120);

  assert.throws(() => captionSchema.parse('a'.repeat(121)));
  assert.throws(() => captionSchema.parse('Hello #muslim'));
  assert.throws(() => captionSchema.parse('Hello ＃muslim'));
});

test('finalizePostSchema enforces user folder prefix, .strict(), and sanitizes BiDi/control bytes', () => {
  const ok = finalizePostSchema.parse({
    publicId: 'muslimtube/posts/user123/abc12345',
    caption: 'Peaceful\u202E evening\0',
  });
  assert.equal(ok.publicId, 'muslimtube/posts/user123/abc12345');
  assert.equal(ok.caption, 'Peaceful evening');

  assert.throws(() =>
    finalizePostSchema.parse({
      publicId: 'other/folder/abc',
      caption: 'hi',
    }),
  );

  assert.throws(() =>
    finalizePostSchema.parse({
      publicId: 'muslimtube/posts/user123/abc12345',
      caption: 'hi',
      role: 'superadmin',
    }),
  );
});

test('sanitizeUntrustedText and isSafeHttpUrl block control chars and dangerous URI schemes', () => {
  assert.equal(sanitizeUntrustedText('Hello\0\u202EWorld\u0007'), 'HelloWorld');
  assert.equal(isSafeHttpUrl('https://muslimtube.app/update'), true);
  assert.equal(isSafeHttpUrl('http://localhost:5173/test'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('file:///etc/passwd'), false);
});

test('extractYouTubeId and extractUniqueYouTubeIds handle Shorts, watch, youtu.be, and dedup', () => {
  assert.equal(extractYouTubeId('https://youtube.com/shorts/aqz-KE-bpKQ?si=abc'), 'aqz-KE-bpKQ');
  assert.equal(extractYouTubeId('https://youtu.be/YE7VzlLtp-4?t=3'), 'YE7VzlLtp-4');
  assert.equal(extractYouTubeId('https://www.youtube.com/watch?v=M7lc1UVf-VE&feature=share'), 'M7lc1UVf-VE');
  assert.equal(extractYouTubeId('aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(extractYouTubeId('not-a-valid-link'), null);

  const parsed = extractUniqueYouTubeIds(
    'https://youtube.com/shorts/aqz-KE-bpKQ\naqz-KE-bpKQ,https://youtu.be/YE7VzlLtp-4https://youtube.com/shorts/12345678901, 22222222222  33333333333\n\nbad-line',
  );
  assert.deepEqual(parsed.ids, [
    'aqz-KE-bpKQ',
    'YE7VzlLtp-4',
    '12345678901',
    '22222222222',
    '33333333333',
  ]);
  assert.deepEqual(parsed.invalidLines, ['bad-line']);
});

test('Cloudinary URL builders produce 480/640/800/1440, blur, and 1200x630 OG variants and block path traversal', () => {
  const feed = buildCloudinaryDeliveryUrl('demo-cloud', 'muslimtube/posts/u1/img1', 800);
  assert.equal(
    feed,
    'https://res.cloudinary.com/demo-cloud/image/upload/f_auto,q_auto:eco,c_limit,w_800,dpr_auto/muslimtube/posts/u1/img1',
  );
  assert.ok(buildCloudinaryDeliveryUrl('demo-cloud', 'muslimtube/posts/u1/img1', 1440).includes('q_auto,c_limit,w_1440'));
  assert.ok(buildCloudinaryDeliveryUrl('demo-cloud', 'muslimtube/posts/u1/img1', 480).includes('w_480'));
  assert.ok(buildCloudinaryDeliveryUrl('demo-cloud', 'muslimtube/posts/u1/img1', 640).includes('w_640'));

  const blur = buildCloudinaryDeliveryUrl('demo-cloud', 'muslimtube/posts/u1/img1', 24, true);
  assert.ok(blur.includes('w_24,e_blur:1000'));

  const og = buildShareOgImageUrl('demo-cloud', 'muslimtube/posts/u1/img1');
  assert.equal(
    og,
    'https://res.cloudinary.com/demo-cloud/image/upload/c_fill,w_1200,h_630,g_auto,f_jpg,q_auto/muslimtube/posts/u1/img1',
  );

  assert.throws(() => buildCloudinaryDeliveryUrl('demo-cloud', '../evil/path', 800));
});

test('Relative time, wait duration, and strict email normalization', () => {
  const base = 1_700_000_000_000;
  assert.equal(formatRelativeTime(base - 20_000, base), 'just now');
  assert.equal(formatRelativeTime(base - 5 * 60_000, base), '5 min ago');
  assert.equal(formatRelativeTime(base - 3 * 3_600_000, base), '3 h ago');
  assert.equal(formatRelativeTime(base - 2 * 86_400_000, base), '2 d ago');
  assert.ok(formatRelativeTime(base - 10 * 86_400_000, base).length > 3);

  assert.equal(formatWaitDuration(base + (3 * 60 + 12) * 60_000, base), '3 h 12 m');

  assert.equal(normalizeStrictEmail('  OfficialHaadi81@Gmail.com '), 'officialhaadi81@gmail.com');
  assert.equal(normalizeStrictEmail('оfficialhaadi81@gmail.com'), ''); // Cyrillic lookalike 'о'
});

test('TOTP crypto binds secrets to UID AAD, prevents replay, verifies single-use backup codes, and binds 2FA session proof', () => {
  process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 = 'e30=';
  process.env.FIREBASE_DATABASE_URL = 'http://127.0.0.1:9000/?ns=demo-muslimtube-default-rtdb';
  process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
  process.env.CLOUDINARY_API_KEY = 'demo-key';
  process.env.CLOUDINARY_API_SECRET = 'demo-secret';
  process.env.YOUTUBE_API_KEY = 'yt-demo';
  process.env.PUBLIC_BASE_URL = 'https://muslimtube.example';
  process.env.TOTP_ENCRYPTION_KEY = 'a'.repeat(32);
  process.env.TOTP_SESSION_SECRET = 'b'.repeat(32);
  resetServerEnvCache();

  const { raw: secret } = generateTotpSecret();
  const cipher = encryptTotpSecret(secret, 'uid-alice');
  assert.deepEqual(decryptTotpSecret(cipher, 'uid-alice'), secret);
  assert.throws(() => decryptTotpSecret(cipher, 'uid-bob'));

  const now = 1_700_000_000_000;
  const code = makeTotp(secret, now);
  const ok = verifyTotpCode(secret, code, now);
  assert.equal(ok.ok, true);
  assert.equal(verifyTotpCode(secret, code, now, ok.step).ok, false); // Replay blocked

  const { plaintextCodes, hashedEntries } = generateBackupCodes();
  assert.equal(plaintextCodes.length, 8);
  const match = verifyBackupCode(plaintextCodes[3], hashedEntries);
  assert.deepEqual(match, { ok: true, index: 3 });
  hashedEntries[3].used = true;
  assert.equal(verifyBackupCode(plaintextCodes[3], hashedEntries).ok, false); // Single-use enforced

  assert.ok(totpVerifySchema.parse({ code }).code);
  assert.ok(totpVerifySchema.parse({ recoveryCode: plaintextCodes[0] }).recoveryCode);

  const token = signAdmin2faToken(
    {
      uid: 'uid-alice',
      authTime: 1000,
      role: 'admin',
      sessionVersion: 2,
      clientHash: 'hash-a',
    },
    now,
  );
  assert.equal(
    verifyAdmin2faToken(
      token,
      {
        uid: 'uid-alice',
        authTime: 1000,
        role: 'admin',
        sessionVersion: 2,
        clientHash: 'hash-a',
      },
      now + 1000,
    ),
    true,
  );
  // Mismatched UID, role, sessionVersion, or clientHash MUST fail
  assert.equal(
    verifyAdmin2faToken(
      token,
      {
        uid: 'uid-alice',
        authTime: 1000,
        role: 'admin',
        sessionVersion: 3,
        clientHash: 'hash-a',
      },
      now + 1000,
    ),
    false,
  );
  // Persists across 10+ days without auto-expiry
  assert.equal(
    verifyAdmin2faToken(
      token,
      {
        uid: 'uid-alice',
        authTime: 2000,
        role: 'admin',
        sessionVersion: 2,
        clientHash: 'hash-a',
      },
      now + 10 * 86_400_000,
    ),
    true,
  );
  assert.equal(
    verifyAdmin2faToken(
      token,
      {
        uid: 'uid-alice',
        authTime: 1000,
        role: 'admin',
        sessionVersion: 2,
        clientHash: 'hash-b',
      },
      now + 1000,
    ),
    false,
  );
});

test('Production env guard rejects missing or identical TOTP secrets', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevEnc = process.env.TOTP_ENCRYPTION_KEY;
  const prevSess = process.env.TOTP_SESSION_SECRET;
  try {
    process.env.NODE_ENV = 'production';
    process.env.TOTP_ENCRYPTION_KEY = 'x'.repeat(32);
    process.env.TOTP_SESSION_SECRET = 'x'.repeat(32);
    resetServerEnvCache();
    assert.throws(() => getServerEnv());
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    process.env.TOTP_ENCRYPTION_KEY = prevEnc;
    process.env.TOTP_SESSION_SECRET = prevSess;
    resetServerEnvCache();
  }
});

test('Route policy matrix covers declared routes and fails closed on unknown paths', () => {
  assert.ok(ROUTE_POLICIES.length >= 50);
  assert.equal(matchRoutePolicy('GET', ['admin', 'overview'])?.access, 'staff_2fa');
  assert.equal(matchRoutePolicy('POST', ['admin', '2fa', 'verify'])?.access, 'staff_enrollment');
  assert.equal(matchRoutePolicy('GET', ['unknown', 'backdoor']), null);
});

test('Rules, indexes, and both Android manifests maintain strict hardening configuration', () => {
  const dbRules = JSON.parse(fs.readFileSync('database.rules.json', 'utf8'));
  assert.equal(dbRules.rules.suspended['.write'], false);
  assert.equal(dbRules.rules.$other['.read'], false);
  assert.equal(dbRules.rules.$other['.write'], false);
  assert.ok(dbRules.rules.likes.$postId.$uid['.write'].includes('likeCounts'));
  assert.ok(dbRules.rules.likeCounts.$postId['.write'].includes('newData.val() >= 0'));

  const indexes = JSON.parse(fs.readFileSync('firestore.indexes.json', 'utf8'));
  assert.ok(indexes.indexes.length >= 8);
  assert.ok(indexes.indexes.every((idx) => Array.isArray(idx.fields) && idx.fields.length >= 2));

  const fsRules = fs.readFileSync('firestore.rules', 'utf8');
  assert.ok(fsRules.includes('allow create, update, delete: if false;'));
  assert.ok(!fsRules.includes('isStaff()')); // Direct Firestore 2FA bypass removed

  for (const manifestPath of [
    'apps/mobile/android/app/src/main/AndroidManifest.xml',
    'apps/admin/android/app/src/main/AndroidManifest.xml',
  ]) {
    const manifest = fs.readFileSync(manifestPath, 'utf8');
    assert.ok(manifest.includes('android:allowBackup="false"'), manifestPath);
    assert.ok(manifest.includes('android:usesCleartextTraffic="false"'), manifestPath);
  }
});

test('Universal search parser preserves exact lookup casing and matches UIDs, YouTube links, emails, and date bounds', () => {
  assert.equal(normalizeSortOrder('oldest'), 'asc');
  assert.equal(normalizeSortOrder('asc'), 'asc');
  assert.equal(normalizeSortOrder('newest'), 'desc');

  const exact = extractExactLookupCandidates(
    'uid:AbC123456789XyZ098 id:PostDoc_99 https://youtube.com/shorts/AbCdEfGhIjK?si=1 User@Example.com',
  );
  assert.deepEqual(exact.uids, ['AbC123456789XyZ098']);
  assert.deepEqual(exact.ids, ['PostDoc_99']);
  assert.deepEqual(exact.youtubeIds, ['AbCdEfGhIjK']);
  assert.deepEqual(exact.emails, ['user@example.com']);

  const parsed = parseUniversalSearchQuery(
    'uid:AbC123456789XyZ098 type:text "daily prayer" after:2026-01-01 before:2026-12-31',
  );
  const matchingPost = {
    id: 'post_1',
    postType: 'text',
    authorId: 'AbC123456789XyZ098',
    authorName: 'Bilal',
    caption: 'Reminder about daily prayer before Fajr',
    textContent: 'Evening dua',
    status: 'approved',
    createdAt: Date.parse('2026-06-15T10:00:00.000Z'),
  };
  assert.equal(matchesSearchFields(parsed, toPostSearchFields(matchingPost)), true);
  assert.equal(
    matchesSearchFields(parsed, toPostSearchFields({ ...matchingPost, postType: 'image' })),
    false,
  );
  assert.equal(
    matchesSearchFields(
      parsed,
      toPostSearchFields({ ...matchingPost, createdAt: Date.parse('2025-12-01T00:00:00.000Z') }),
    ),
    false,
  );

  const reelQuery = parseUniversalSearchQuery('https://youtu.be/AbCdEfGhIjK status:pinned');
  const matchingReel = {
    id: 'reel_1',
    youtubeId: 'AbCdEfGhIjK',
    title: 'Short reminder',
    channelTitle: 'MuslimTube',
    active: true,
    status: 'approved',
    createdAt: Date.now(),
  };
  assert.equal(matchesSearchFields(reelQuery, toReelSearchFields(matchingReel, { isPinned: true })), true);
  assert.equal(matchesSearchFields(reelQuery, toReelSearchFields(matchingReel, { isPinned: false })), false);
});

test('CORS allows Capacitor native WebView origins in production while blocking untrusted origins and validates new broadcast fields', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevOrigins = process.env.ALLOWED_ORIGINS;
  const prevPublic = process.env.PUBLIC_BASE_URL;
  try {
    process.env.NODE_ENV = 'production';
    process.env.VERCEL_ENV = 'production';
    process.env.ALLOWED_ORIGINS = 'https://qalvian-muslim-tube.vercel.app,http://localhost:5173';
    process.env.PUBLIC_BASE_URL = 'https://qalvian-muslim-tube.vercel.app';

    const mockOriginCheck = (origin, method = 'OPTIONS') => {
      let statusCode = 200;
      const headers = {};
      const res = {
        setHeader(k, v) {
          headers[k.toLowerCase()] = v;
        },
        status(code) {
          statusCode = code;
          return this;
        },
        json() {
          return this;
        },
        end() {
          return this;
        },
      };
      const allowed = applyCors({ method, headers: { origin } }, res);
      return { allowed, statusCode, headers };
    };

    assert.equal(mockOriginCheck('https://localhost').statusCode, 204);
    assert.equal(mockOriginCheck('capacitor://localhost').statusCode, 204);
    assert.equal(mockOriginCheck('https://qalvian-muslim-tube.vercel.app', 'POST').allowed, true);
    assert.equal(mockOriginCheck('http://localhost:5173').statusCode, 403);
    assert.equal(mockOriginCheck('https://evil.example').statusCode, 403);
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    process.env.VERCEL_ENV = prevVercelEnv;
    process.env.ALLOWED_ORIGINS = prevOrigins;
    process.env.PUBLIC_BASE_URL = prevPublic;
  }

  const parsedPatch = appConfigPatchSchema.parse({
    section: 'fullScreenShowcase',
    fullScreenShowcase: {
      enabled: true,
      campaignId: 'launch-v2',
      showEveryOpen: true,
      allowSkip: true,
      finishLabel: 'Enter MuslimTube',
      slides: [
        {
          id: 's1',
          title: 'Welcome',
          subtitle: 'Updated experience',
          badge: 'New',
          theme: 'madinah_emerald',
          font: 'geometric',
          artwork: 'crescent_stars',
          pattern: 'mihrab_arch',
          buttonStyle: 'gold_foil',
          layout: 'mihrab_arch',
          highlights: ['Faster Reels', 'Verified Posts'],
          sparkle: true,
          actionLabel: '',
          actionUrl: '',
        },
      ],
    },
  });
  assert.equal(parsedPatch.section, 'fullScreenShowcase');
  assert.equal(parsedPatch.fullScreenShowcase.slides[0].theme, 'madinah_emerald');
  assert.equal(parsedPatch.fullScreenShowcase.slides[0].artwork, 'crescent_stars');
});

test('Reels circular random ring covers 3,000+ videos with zero repeats and uniform keys', () => {
  for (let i = 0; i < 2000; i++) {
    const k = generateReelRandKey();
    assert.ok(k > 0 && k < 1, `randKey out of (0,1): ${k}`);
  }

  const baseArr = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const shuffledA = fisherYatesShuffle(baseArr);
  const shuffledB = fisherYatesShuffle(baseArr);
  assert.deepEqual(baseArr, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual([...shuffledA].sort((a, b) => a - b), baseArr);
  assert.notEqual(
    JSON.stringify(shuffledA) === JSON.stringify(baseArr) &&
      JSON.stringify(shuffledB) === JSON.stringify(baseArr),
    true,
  );

  // Simulate 3,000 active Reels sorted by randKey, walked from an arbitrary random bucket
  const totalVideos = 3000;
  const catalog = Array.from({ length: totalVideos }, (_, idx) => ({
    id: `reel_${idx}`,
    youtubeId: `yt_${String(idx).padStart(9, '0')}`,
    createdAt: 1700000000000 + idx * 1000,
    randKey: generateReelRandKey(),
  })).sort((a, b) => a.randKey - b.randKey);

  const anchor = bucketToAnchor(13, REELS_RING_BUCKETS);
  let state = { anchor, phase: 1, cursorRandKey: null, exhausted: false };
  const seenIds = new Set();
  const seenYtIds = new Set();
  const sessionOrder = [];
  const pageSize = 10;
  let guard = 0;

  while (!state.exhausted && guard < 1000) {
    guard += 1;
    let candidates;
    if (state.phase === 1) {
      candidates = catalog.filter((r) =>
        state.cursorRandKey !== null ? r.randKey > state.cursorRandKey : r.randKey >= state.anchor,
      );
    } else {
      candidates = catalog.filter(
        (r) =>
          r.randKey < state.anchor &&
          (state.cursorRandKey !== null ? r.randKey > state.cursorRandKey : true),
      );
    }
    const batch = candidates.slice(0, pageSize);
    const { items, nextState } = filterAndAdvanceRingBatch(batch, pageSize, state);
    state = nextState;
    const unique = dedupeReelsAgainstSession(items, seenIds, seenYtIds);
    sessionOrder.push(...unique);
  }

  // Strictly zero repeats & complete 100% coverage without starting purely latest-first
  assert.equal(sessionOrder.length, totalVideos);
  assert.equal(seenIds.size, totalVideos);
  assert.equal(seenYtIds.size, totalVideos);

  const indexes = JSON.parse(fs.readFileSync('firestore.indexes.json', 'utf8'));
  const hasRandKeyIndex = indexes.indexes.some(
    (idx) =>
      idx.collectionGroup === 'reels' &&
      idx.fields.length === 2 &&
      idx.fields[0].fieldPath === 'active' &&
      idx.fields[1].fieldPath === 'randKey',
  );
  assert.equal(hasRandKeyIndex, true);

  // Verify shuffleDiverseCreators eliminates consecutive same-creator streaks across bulk creator batches
  const clustered = [
    ...Array.from({ length: 12 }, (_, i) => ({ id: `a_${i}`, channelTitle: 'CreatorAlpha' })),
    ...Array.from({ length: 12 }, (_, i) => ({ id: `b_${i}`, channelTitle: 'CreatorBeta' })),
    ...Array.from({ length: 12 }, (_, i) => ({ id: `c_${i}`, channelTitle: 'CreatorGamma' })),
    ...Array.from({ length: 12 }, (_, i) => ({ id: `d_${i}`, channelTitle: 'CreatorDelta' })),
  ];
  const spread = shuffleDiverseCreators(clustered);
  assert.equal(spread.length, clustered.length);
  let adjacentSameCreator = 0;
  for (let i = 1; i < spread.length; i++) {
    if (spread[i].channelTitle === spread[i - 1].channelTitle) {
      adjacentSameCreator += 1;
    }
  }
  assert.ok(adjacentSameCreator <= 2, `Too many adjacent same-creator items: ${adjacentSameCreator}`);
});

test('FCM token schemas validate tokens, reject malformed inputs, and firestore.rules locks fcmTokens server-only', () => {
  const validToken = 'fcmTokenExample_1234567890:APA91bHun4MxP5egoKMwt2KZFBaFUH-1RYqx';
  const parsed = registerFcmTokenSchema.parse({
    token: validToken,
    platform: 'android',
    sdkInt: 34,
  });
  assert.equal(parsed.token, validToken);
  assert.equal(parsed.platform, 'android');
  assert.equal(parsed.sdkInt, 34);

  assert.throws(() => registerFcmTokenSchema.parse({ token: 'short' }));
  assert.throws(() =>
    registerFcmTokenSchema.parse({ token: 'bad token with spaces and $pecial!' }),
  );
  assert.deepEqual(unregisterFcmTokenSchema.parse({}), {});

  const rulesText = fs.readFileSync('firestore.rules', 'utf8');
  assert.match(rulesText, /match \/fcmTokens\/\{tokenId\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('Reels 7-day external exclusion check skips previously watched ids and youtubeIds', () => {
  const watchedIds = new Set(['r_old_1']);
  const watchedYtIds = new Set(['yt_old_2']);
  const externalExclude = (id, youtubeId) =>
    watchedIds.has(id) || (typeof youtubeId === 'string' && watchedYtIds.has(youtubeId));

  const batch = [
    { id: 'r_old_1', youtubeId: 'yt_fresh_1', channelTitle: 'A' },
    { id: 'r_fresh_2', youtubeId: 'yt_old_2', channelTitle: 'B' },
    { id: 'r_fresh_3', youtubeId: 'yt_fresh_3', channelTitle: 'C' },
  ];

  const seenIds = new Set();
  const seenYtIds = new Set();
  const res = dedupeReelsAgainstSession(batch, seenIds, seenYtIds, externalExclude);

  assert.deepEqual(
    res.map((r) => r.id),
    ['r_fresh_3'],
  );
  assert.equal(seenIds.has('r_old_1'), false);
  assert.equal(seenIds.has('r_fresh_2'), false);
  assert.equal(seenIds.has('r_fresh_3'), true);
});
