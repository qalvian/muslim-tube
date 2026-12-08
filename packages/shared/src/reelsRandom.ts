export const REELS_RING_BUCKETS = 32;

/**
 * Generates a uniformly distributed floating-point key strictly inside (0, 1)
 * using Web/Node crypto RNG so new and legacy Reels mix evenly around the circle.
 */
export function generateReelRandKey(): number {
  let unit = Math.random();
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const buf = new Uint32Array(2);
    cryptoApi.getRandomValues(buf);
    // Construct a 53-bit uniform value in [0, 1)
    const high = buf[0] >>> 5; // 27 bits
    const low = buf[1] >>> 6; // 26 bits
    unit = (high * 67108864 + low) / 9007199254740992;
  }
  // Keep strictly away from 0 and 1 so half-open [0, anchor) and [anchor, 1) bounds stay clean
  return Math.min(0.999999999, Math.max(0.000000001, unit));
}

export function normalizeBucket(rawBucket: number, bucketCount = REELS_RING_BUCKETS): number {
  if (!Number.isFinite(rawBucket)) return 0;
  const intVal = Math.trunc(rawBucket);
  const mod = intVal % bucketCount;
  return mod < 0 ? mod + bucketCount : mod;
}

export function pickRandomBucket(bucketCount = REELS_RING_BUCKETS): number {
  return Math.floor(generateReelRandKey() * bucketCount) % bucketCount;
}

export function bucketToAnchor(bucket: number, bucketCount = REELS_RING_BUCKETS): number {
  return normalizeBucket(bucket, bucketCount) / bucketCount;
}

/**
 * Unbiased Fisher-Yates shuffle returning a new array without mutating the input.
 */
export function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(generateReelRandKey() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export interface SessionDedupeItem {
  id: string;
  youtubeId?: string;
}

/**
 * Filters candidate Reels against session seen sets (by Firestore doc ID and YouTube ID),
 * mutating the provided seen sets with each newly accepted item. Guarantees zero repeats.
 */
export function dedupeReelsAgainstSession<T extends SessionDedupeItem>(
  items: readonly T[],
  seenIds: Set<string>,
  seenYoutubeIds: Set<string>,
  externalExcludeCheck?: (id: string, youtubeId?: string) => boolean,
): T[] {
  const accepted: T[] = [];
  for (const item of items) {
    if (!item || !item.id || seenIds.has(item.id)) continue;
    const yt = typeof item.youtubeId === 'string' ? item.youtubeId.trim() : '';
    if (yt && seenYoutubeIds.has(yt)) continue;
    if (externalExcludeCheck?.(item.id, yt)) continue;
    seenIds.add(item.id);
    if (yt) seenYoutubeIds.add(yt);
    accepted.push(item);
  }
  return accepted;
}

export interface CreatorTaggedItem {
  channelTitle?: string;
  submittedBy?: string;
  submittedByName?: string;
}

export function normalizeCreatorKey(item: CreatorTaggedItem): string {
  const ch = typeof item.channelTitle === 'string' ? item.channelTitle.trim().toLowerCase() : '';
  if (ch && ch !== 'youtube') return `ch:${ch}`;
  const sub = typeof item.submittedBy === 'string' ? item.submittedBy.trim().toLowerCase() : '';
  if (sub) return `sub:${sub}`;
  const name = typeof item.submittedByName === 'string' ? item.submittedByName.trim().toLowerCase() : '';
  if (name) return `name:${name}`;
  return 'unknown';
}

/**
 * Shuffles Reels randomly while preventing consecutive same-creator streaks whenever
 * multiple creators are present in the batch.
 */
export function shuffleDiverseCreators<T extends CreatorTaggedItem>(items: readonly T[]): T[] {
  if (items.length <= 2) return fisherYatesShuffle(items);

  const randomized = fisherYatesShuffle(items);
  const pools = new Map<string, T[]>();
  for (const item of randomized) {
    const key = normalizeCreatorKey(item);
    const list = pools.get(key);
    if (list) list.push(item);
    else pools.set(key, [item]);
  }

  if (pools.size <= 1) return randomized;

  const result: T[] = [];
  let lastCreator: string | null = null;
  let secondLastCreator: string | null = null;

  while (result.length < randomized.length) {
    const allKeys = Array.from(pools.keys()).filter((k) => (pools.get(k)?.length ?? 0) > 0);
    if (allKeys.length === 0) break;

    let candidates = allKeys.filter((k) => k !== lastCreator && k !== secondLastCreator);
    if (candidates.length === 0) {
      candidates = allKeys.filter((k) => k !== lastCreator);
    }
    if (candidates.length === 0) {
      candidates = allKeys;
    }

    // Random weighted choice proportional to remaining items keeps diversity smooth without tail clumping
    let totalWeight = 0;
    for (const k of candidates) {
      totalWeight += pools.get(k)!.length;
    }
    let roll = generateReelRandKey() * totalWeight;
    let chosenKey = candidates[0];
    for (const k of candidates) {
      roll -= pools.get(k)!.length;
      if (roll <= 0) {
        chosenKey = k;
        break;
      }
    }

    const bucket = pools.get(chosenKey)!;
    const picked = bucket.pop()!;
    if (bucket.length === 0) pools.delete(chosenKey);

    result.push(picked);
    secondLastCreator = lastCreator;
    lastCreator = chosenKey;
  }

  return result;
}

export interface RingPhaseState {
  anchor: number;
  phase: 1 | 2;
  cursorRandKey: number | null;
  exhausted: boolean;
}

/**
 * Advances a circular [anchor, 1) -> [0, anchor) random ring state given an ordered
 * ascending-by-randKey batch from Firestore. During Phase 2, any doc with randKey >= anchor
 * is excluded because it belongs to the already-visited [anchor, 1) segment.
 */
export function filterAndAdvanceRingBatch<T extends { randKey?: number }>(
  orderedBatch: readonly T[],
  pageSize: number,
  state: RingPhaseState,
): { items: T[]; nextState: RingPhaseState } {
  const validKeyed = orderedBatch.filter((item) => typeof item.randKey === 'number' && Number.isFinite(item.randKey));

  if (state.phase === 1) {
    const hitEndOfCircle = orderedBatch.length < pageSize;
    const lastKey =
      validKeyed.length > 0 ? (validKeyed[validKeyed.length - 1].randKey as number) : null;

    if (hitEndOfCircle) {
      // Transition cleanly to wrap-around Phase 2 covering [0, anchor)
      return {
        items: validKeyed,
        nextState: {
          anchor: state.anchor,
          phase: 2,
          cursorRandKey: null,
          exhausted: state.anchor <= 0,
        },
      };
    }

    return {
      items: validKeyed,
      nextState: {
        anchor: state.anchor,
        phase: 1,
        cursorRandKey: lastKey,
        exhausted: false,
      },
    };
  }

  // Phase 2 covers strictly [0, anchor)
  const bounded: T[] = [];
  let reachedAnchorBoundary = false;
  for (const item of validKeyed) {
    const rk = item.randKey as number;
    if (rk >= state.anchor) {
      reachedAnchorBoundary = true;
      break;
    }
    bounded.push(item);
  }

  const exhausted = reachedAnchorBoundary || orderedBatch.length < pageSize;
  const lastKey =
    bounded.length > 0 ? (bounded[bounded.length - 1].randKey as number) : state.cursorRandKey;

  return {
    items: bounded,
    nextState: {
      anchor: state.anchor,
      phase: 2,
      cursorRandKey: lastKey,
      exhausted,
    },
  };
}
