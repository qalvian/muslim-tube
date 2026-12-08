import type { Database } from 'firebase/database';
import { getFirebaseApp } from './firebase';
import { trackCost } from './perfCostTracker';

let dbPromise: Promise<Database> | null = null;
let loadedRtdb: Database | null = null;
const LIKE_CACHE_TTL_MS = 20_000;
const postLikeCache = new Map<string, { liked: boolean; count: number; at: number }>();

/**
 * Lazy-loads firebase/database only when the first feed card needs likes,
 * keeping the initial bundle lean.
 */
async function getLazyRtdb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = import('firebase/database').then(({ getDatabase }) => {
      loadedRtdb = getDatabase(getFirebaseApp());
      return loadedRtdb;
    });
  }
  return dbPromise;
}

export function suspendRtdbInBackground(): void {
  if (!loadedRtdb) return;
  const db = loadedRtdb;
  void import('firebase/database').then(({ goOffline }) => goOffline(db)).catch(() => {});
}

export function resumeRtdbInForeground(): void {
  if (!loadedRtdb) return;
  const db = loadedRtdb;
  void import('firebase/database').then(({ goOnline }) => goOnline(db)).catch(() => {});
}

export interface LikeState {
  liked: boolean;
  count: number;
}

/**
 * Reads like state and count via short-lived one-shot RTDB gets (with 20s cache)
 * instead of holding persistent concurrent listeners on every mounted feed card.
 */
export async function subscribePostLike(
  postId: string,
  uid: string,
  onChange: (state: LikeState) => void,
): Promise<() => void> {
  let cancelled = false;
  const cacheKey = `${postId}:${uid}`;
  const cached = postLikeCache.get(cacheKey);
  if (cached) {
    onChange({ liked: cached.liked, count: cached.count });
    if (Date.now() - cached.at < LIKE_CACHE_TTL_MS) {
      return () => {
        cancelled = true;
      };
    }
  }

  try {
    const [rtdb, { ref, get }] = await Promise.all([
      getLazyRtdb(),
      import('firebase/database'),
    ]);
    if (cancelled) {
      return () => {
        cancelled = true;
      };
    }

    const [likeSnap, countSnap] = await Promise.all([
      get(ref(rtdb, `likes/${postId}/${uid}`)),
      get(ref(rtdb, `likeCounts/${postId}`)),
    ]);
    if (cancelled) {
      return () => {
        cancelled = true;
      };
    }

    trackCost('rtdb_event', `likes/${postId}`, 2);
    const liked = likeSnap.exists() && likeSnap.val() === true;
    const rawCount = countSnap.val();
    const count = typeof rawCount === 'number' && rawCount >= 0 ? rawCount : 0;
    postLikeCache.set(cacheKey, { liked, count, at: Date.now() });
    onChange({ liked, count });
  } catch {
    // Ignore transient offline errors; cached/optimistic UI stays intact
  }

  return () => {
    cancelled = true;
  };
}

export async function togglePostLikeAtomic(
  postId: string,
  uid: string,
  nextLiked: boolean,
  fallbackToggle: () => Promise<{ liked: boolean; count: number }>,
): Promise<void> {
  const cacheKey = `${postId}:${uid}`;
  const prevCached = postLikeCache.get(cacheKey);
  if (prevCached) {
    postLikeCache.set(cacheKey, {
      liked: nextLiked,
      count: Math.max(0, prevCached.count + (nextLiked ? 1 : -1)),
      at: Date.now(),
    });
  }

  try {
    const [rtdb, { ref, update, increment }] = await Promise.all([
      getLazyRtdb(),
      import('firebase/database'),
    ]);

    const updates: Record<string, unknown> = {
      [`likes/${postId}/${uid}`]: nextLiked ? true : null,
      [`likeCounts/${postId}`]: increment(nextLiked ? 1 : -1),
    };

    await update(ref(rtdb), updates);
    trackCost('rtdb_write', `like/${postId}`);
  } catch {
    // Fallback to server-side Admin SDK transaction if RTDB rule check conflicts with concurrent edit
    const result = await fallbackToggle();
    postLikeCache.set(cacheKey, { liked: result.liked, count: result.count, at: Date.now() });
  }
}
