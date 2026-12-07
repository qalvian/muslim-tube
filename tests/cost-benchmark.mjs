import assert from 'node:assert/strict';
import { getAdminDb, getAdminRtdb } from '../.cache/test-dist/firebase.mjs';

/**
 * Measures real Firestore + RTDB operations against the local Firebase Emulators
 * comparing legacy/unoptimized access patterns vs hardened/optimized patterns.
 */
export async function runCostBenchmark() {
  const db = getAdminDb();
  const rtdb = getAdminRtdb();

  // Seed 24 posts, 12 reels, 10 users, appConfig/public
  const batch = db.batch();
  const now = Date.now();
  for (let i = 0; i < 24; i++) {
    batch.set(db.collection('posts').doc(`bench-post-${i}`), {
      postType: 'image',
      authorId: `bench-user-${i % 10}`,
      authorName: `User ${i % 10}`,
      authorRole: i === 0 ? 'superadmin' : 'user',
      caption: `Benchmark post ${i}`,
      status: 'approved',
      createdAt: now - i * 60_000,
    });
  }
  for (let i = 0; i < 12; i++) {
    batch.set(db.collection('reels').doc(`bench-reel-${i}`), {
      youtubeId: `ytBenchId0${String(i).padStart(2, '0')}`,
      title: `Bench Reel ${i}`,
      channelTitle: 'Bench Channel',
      submittedBy: `bench-user-${i % 10}`,
      submittedByRole: i === 0 ? 'superadmin' : 'user',
      active: true,
      status: 'approved',
      createdAt: now - i * 60_000,
    });
  }
  for (let i = 0; i < 10; i++) {
    batch.set(db.collection('users').doc(`bench-user-${i}`), {
      name: `User ${i}`,
      email: `user${i}@example.com`,
      verifiedName: `Verified ${i}`,
      role: i === 0 ? 'superadmin' : 'user',
      profileCompleted: true,
      createdAt: now - i * 60_000,
    });
  }
  batch.set(db.collection('appConfig').doc('public'), { updatedAt: now });
  await batch.commit();
  await rtdb.ref('appConfig/public').set({ updatedAt: now });

  // Scenario 1: Initial Mobile Feed + Config Startup
  // Legacy: full 50-post scan (24 docs here) + dual Firestore+RTDB config read + immediate API poll
  const legacyPosts = await db.collection('posts').where('status', '==', 'approved').limit(50).get();
  const legacyFsConfig = await db.collection('appConfig').doc('public').get();
  const legacyRtdbConfig = await rtdb.ref('appConfig/public').get();
  assert.ok(legacyFsConfig.exists && legacyRtdbConfig.exists());
  const legacyFeedReads = legacyPosts.size + 1; // Firestore reads (RTDB counted separately)

  // Hardened: paginated 8-post feed + RTDB primary config (0 Firestore config reads!)
  const optPosts = await db.collection('posts').where('status', '==', 'approved').orderBy('createdAt', 'desc').limit(8).get();
  const optRtdbConfig = await rtdb.ref('appConfig/public').get();
  assert.ok(optRtdbConfig.exists());
  const optFeedReads = optPosts.size;

  // Scenario 2: Admin Moderation Queue Enrichment (10 reels)
  // Legacy: N individual users/{uid}.get() lookups + 50-row unpaginated list
  const legacyReelsSnap = await db.collection('reels').where('status', '==', 'approved').limit(50).get();
  let legacyUserReads = 0;
  for (const d of legacyReelsSnap.docs) {
    const uid = d.data().submittedBy;
    await db.collection('users').doc(uid).get();
    legacyUserReads += 1;
  }
  const legacyAdminReads = legacyReelsSnap.size + legacyUserReads;

  // Hardened: 8-row paginated list + deduplicated db.getAll(...) unique UIDs + overview 1-read count cache
  const optReelsSnap = await db.collection('reels').where('status', '==', 'approved').orderBy('createdAt', 'desc').limit(8).get();
  const uniqueUids = Array.from(new Set(optReelsSnap.docs.map((d) => d.data().submittedBy)));
  await db.getAll(...uniqueUids.map((uid) => db.collection('users').doc(uid)));
  const optAdminReads = optReelsSnap.size + uniqueUids.length;

  return {
    mobileStartup: {
      legacyFirestoreReads: legacyFeedReads,
      optimizedFirestoreReads: optFeedReads,
      reductionPct: Number((((legacyFeedReads - optFeedReads) / legacyFeedReads) * 100).toFixed(1)),
      rtdbConfigBytes: JSON.stringify(optRtdbConfig.val()).length,
    },
    adminQueueEnrichment: {
      legacyFirestoreReads: legacyAdminReads,
      optimizedFirestoreReads: optAdminReads,
      reductionPct: Number((((legacyAdminReads - optAdminReads) / legacyAdminReads) * 100).toFixed(1)),
    },
  };
}
