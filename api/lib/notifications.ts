import crypto from 'node:crypto';
import type { DocumentReference } from 'firebase-admin/firestore';
import { getAdminDb, getAdminMessaging } from './firebase.js';

const TOKEN_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
const MAX_TOKENS_PER_USER = 3;
const PERMANENT_TOKEN_ERRORS = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/mismatched-credential',
  'messaging/invalid-argument',
]);

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function deleteDocRefsInBatches(refs: DocumentReference[]): Promise<number> {
  if (refs.length === 0) return 0;
  const db = getAdminDb();
  let deleted = 0;
  for (let i = 0; i < refs.length; i += 400) {
    const chunk = refs.slice(i, i + 400);
    const batch = db.batch();
    for (const ref of chunk) {
      batch.delete(ref);
      deleted += 1;
    }
    await batch.commit();
  }
  return deleted;
}

export async function registerUserFcmToken(params: {
  uid: string;
  token: string;
  platform: 'android' | 'ios' | 'web';
  sdkInt?: number;
}): Promise<void> {
  const db = getAdminDb();
  const docId = hashToken(params.token);
  const now = Date.now();
  const ref = db.collection('fcmTokens').doc(docId);

  await ref.set({
    uid: params.uid,
    token: params.token,
    platform: params.platform,
    ...(typeof params.sdkInt === 'number' ? { sdkInt: params.sdkInt } : {}),
    updatedAt: now,
  });

  // Cap per-user devices cleanly so old reinstall/emulated tokens never pile up
  const existingSnap = await db.collection('fcmTokens').where('uid', '==', params.uid).get();
  if (existingSnap.size > MAX_TOKENS_PER_USER) {
    const sorted = existingSnap.docs
      .slice()
      .sort((a, b) => Number(b.data()?.updatedAt ?? 0) - Number(a.data()?.updatedAt ?? 0));
    const toRemove = sorted.slice(MAX_TOKENS_PER_USER).map((d) => d.ref);
    await deleteDocRefsInBatches(toRemove);
  }
}

export async function unregisterUserFcmToken(uid: string, token?: string): Promise<number> {
  const db = getAdminDb();
  if (token) {
    const ref = db.collection('fcmTokens').doc(hashToken(token));
    const snap = await ref.get();
    if (snap.exists && snap.data()?.uid === uid) {
      await ref.delete();
      return 1;
    }
    return 0;
  }

  const snap = await db.collection('fcmTokens').where('uid', '==', uid).get();
  return deleteDocRefsInBatches(snap.docs.map((d) => d.ref));
}

export interface NewPostNotificationPayload {
  id: string;
  authorId: string;
  authorName: string;
  postType: 'image' | 'text';
  caption?: string;
  imageUrl?: string;
}

/**
 * Sends a push notification to active subscribers when a new post becomes live,
 * and immediately deletes stale (>60d) or permanently failed/unregistered tokens.
 */
export async function notifyUsersOfNewPost(
  post: NewPostNotificationPayload,
): Promise<{ sent: number; cleaned: number }> {
  const db = getAdminDb();
  const messaging = getAdminMessaging();
  const now = Date.now();
  const staleCutoff = now - TOKEN_MAX_AGE_MS;

  const snap = await db.collection('fcmTokens').get();
  if (snap.empty) {
    return { sent: 0, cleaned: 0 };
  }

  const staleRefs: DocumentReference[] = [];
  const tokenToRef = new Map<string, DocumentReference>();
  const targets: string[] = [];

  for (const docSnap of snap.docs) {
    const data = docSnap.data() as { uid?: string; token?: string; updatedAt?: number };
    const token = typeof data.token === 'string' ? data.token.trim() : '';
    const updatedAt = typeof data.updatedAt === 'number' ? data.updatedAt : 0;

    if (!token || (updatedAt > 0 && updatedAt < staleCutoff)) {
      staleRefs.push(docSnap.ref);
      continue;
    }
    if (data.uid === post.authorId || tokenToRef.has(token)) {
      continue;
    }
    tokenToRef.set(token, docSnap.ref);
    targets.push(token);
  }

  const deadRefs: DocumentReference[] = [...staleRefs];
  let sentCount = 0;

  if (targets.length > 0) {
    const cleanAuthor = (post.authorName || 'MuslimTube').trim();
    const rawCaption = (post.caption || '').trim();
    const bodyText = rawCaption
      ? rawCaption.slice(0, 140)
      : post.postType === 'text'
        ? 'Shared a new post on MuslimTube.'
        : 'Shared a new photo on MuslimTube.';
    const safeImageUrl =
      post.postType === 'image' && post.imageUrl && post.imageUrl.startsWith('https://')
        ? post.imageUrl
        : undefined;

    for (let i = 0; i < targets.length; i += 500) {
      const chunk = targets.slice(i, i + 500);
      const batchRes = await messaging.sendEachForMulticast({
        tokens: chunk,
        notification: {
          title: `${cleanAuthor} shared a new post`,
          body: bodyText,
          ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
        },
        data: {
          type: 'new_post',
          postId: post.id,
          clickUrl: `muslimtube://p/${post.id}`,
        },
        android: {
          priority: 'normal',
          notification: {
            channelId: 'muslimtube_posts',
            tag: `new_post_${post.id}`,
            ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
          },
        },
      });

      batchRes.responses.forEach((resp, idx) => {
        if (resp.success) {
          sentCount += 1;
          return;
        }
        const code = resp.error?.code ?? '';
        if (PERMANENT_TOKEN_ERRORS.has(code)) {
          const ref = tokenToRef.get(chunk[idx]);
          if (ref) deadRefs.push(ref);
        }
      });
    }
  }

  const cleaned = await deleteDocRefsInBatches(deadRefs).catch(() => 0);
  return { sent: sentCount, cleaned };
}
