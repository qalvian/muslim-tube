import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import {
  collection,
  doc,
  endBefore,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  startAt,
  where,
} from 'firebase/firestore';
import {
  REELS_RING_BUCKETS,
  REPORT_REASONS,
  bucketToAnchor,
  dedupeReelsAgainstSession,
  fisherYatesShuffle,
  pickRandomBucket,
  shuffleDiverseCreators,
  type ReelRecord,
} from '@muslimtube/shared';
import { Button, Icon } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import { apiRequest } from '@/lib/api';
import { fetchAppPublicConfig, useAppPublicConfig } from '@/lib/appConfig';
import { clearHiddenReels, isReelSaved, toggleSavedReel } from '@/lib/contentPrefs';
import { MOCK_REELS } from '@/lib/devPreview';
import { buildApiFetchUrl, isDevPreviewEnabled, validateEnv } from '@/lib/env';
import { getFirebaseDb } from '@/lib/firebase';
import { haptics } from '@/lib/haptics';
import { getReelMountWindow, usePerfTier } from '@/lib/performance';
import {
  clearWeeklyWatchedHistory,
  isReelInWeeklyHistory,
  markReelWatchedInWeeklyHistory,
} from '@/lib/reelsHistory';
import { resolveAuthorBadgeRole, useStaffBadges } from '@/lib/staffBadges';
import { trackCost } from '@/lib/perfCostTracker';
import { useDialog } from '@/overlays';
import { ReelItem } from './ReelItem';
import { pauseAllReelPlayers, type SurfaceMode } from './VideoSurface';
import './reels.css';

interface ReelsFeedProps {
  isTabActive: boolean;
}

const PAGE_SIZE = 10;
const PUBLIC_BUCKET_CACHE_TTL_MS = 10_000;
const cachedPublicBucketMap = new Map<
  number,
  {
    reels: ReelRecord[];
    hasMore: boolean;
    mode: 'randKey' | 'createdAt_fallback';
    anchor: number;
    phase: 1 | 2;
    cursorRandKey: number | null;
    minCreatedAt: number | null;
    maxCreatedAt: number | null;
    etag: string;
    cachedAt: number;
  }
>();

interface RandKeyShard {
  start: number;
  end: number;
  cursor: number | null;
  done: boolean;
}

interface CreatedAtShard {
  highTs: number;
  lowTs: number;
  cursorTs: number | null;
  done: boolean;
}

const RAND_SHARD_COUNT = 48;
const CREATED_AT_SHARD_COUNT = 64;

function buildRandKeyShards(): RandKeyShard[] {
  const order = fisherYatesShuffle(Array.from({ length: RAND_SHARD_COUNT }, (_, i) => i));
  return order.map((idx) => ({
    start: idx / RAND_SHARD_COUNT,
    end: (idx + 1) / RAND_SHARD_COUNT,
    cursor: null,
    done: false,
  }));
}

function buildCreatedAtShards(minRaw?: number | null, maxRaw?: number | null): CreatedAtShard[] {
  const maxTs = typeof maxRaw === 'number' ? maxRaw : Date.now();
  const minTs = typeof minRaw === 'number' ? Math.min(minRaw, maxTs) : Math.max(0, maxTs - 365 * 24 * 3600_000);
  const span = Math.max(1, maxTs - minTs);
  const order = fisherYatesShuffle(Array.from({ length: CREATED_AT_SHARD_COUNT }, (_, i) => i));
  return order.map((idx) => {
    const lowTs = idx === 0 ? 0 : Math.floor(minTs + (idx / CREATED_AT_SHARD_COUNT) * span);
    const highTs = idx === CREATED_AT_SHARD_COUNT - 1 ? maxTs + 60_000 : Math.floor(minTs + ((idx + 1) / CREATED_AT_SHARD_COUNT) * span);
    return {
      highTs,
      lowTs,
      cursorTs: null,
      done: false,
    };
  });
}

export default function ReelsFeed({ isTabActive }: ReelsFeedProps) {
  const { user, session } = useAuth();
  const { sheet, confirm, toast, alert } = useDialog();
  const devPreview = isDevPreviewEnabled();
  const perfTier = usePerfTier();
  const mountWindow = getReelMountWindow(perfTier);

  const [reels, setReels] = useState<ReelRecord[]>(() => (devPreview ? MOCK_REELS : []));
  const [loading, setLoading] = useState(!devPreview);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(!devPreview);
  const [activeSlot, setActiveSlot] = useState(0);
  const [appForeground, setAppForeground] = useState(true);
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>('direct');
  const [settledPreloadIds, setSettledPreloadIds] = useState<Set<string>>(() => new Set());
  const [playedOrReadyIds, setPlayedOrReadyIds] = useState<Set<string>>(() => new Set());
  const [releasedSlotKey, setReleasedSlotKey] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const sessionBucketRef = useRef<number>(-1);
  const ringModeRef = useRef<'randKey' | 'createdAt_fallback'>('randKey');
  const randShardsRef = useRef<RandKeyShard[]>([]);
  const createdAtShardsRef = useRef<CreatedAtShard[]>([]);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const seenYoutubeIdsRef = useRef<Set<string>>(new Set());
  const loadingMoreRef = useRef(false);
  const reportedErrorsSession = useRef<Set<string>>(new Set());
  const debounceTimer = useRef<number | null>(null);
  const { config: appConfig } = useAppPublicConfig();
  const { badges: staffBadges, loaded: badgesLoaded } = useStaffBadges();
  const [pinnedReelDocs, setPinnedReelDocs] = useState<Record<string, ReelRecord>>({});

  useEffect(() => {
    clearHiddenReels();
  }, []);

  const rawPinnedReelIds = appConfig?.pinnedReelIds;
  const rawLegacyReelPin = appConfig?.pinnedReelId;
  const pinnedReelIds = useMemo(() => {
    if (Array.isArray(rawPinnedReelIds) && rawPinnedReelIds.length > 0) return rawPinnedReelIds;
    return rawLegacyReelPin ? [rawLegacyReelPin] : [];
  }, [rawLegacyReelPin, rawPinnedReelIds]);

  const pinnedReelSet = useMemo(() => new Set(pinnedReelIds), [pinnedReelIds]);

  useEffect(() => {
    if (devPreview || pinnedReelIds.length === 0) return;
    const missing = pinnedReelIds.filter(
      (id) => !reels.some((r) => r.id === id) && !pinnedReelDocs[id],
    );
    if (missing.length === 0) return;

    let cancelled = false;
    void Promise.all(
      missing.map((id) =>
        getDoc(doc(getFirebaseDb(), 'reels', id))
          .then((snap) => {
            if (!snap.exists()) return null;
            const data = snap.data() as Omit<ReelRecord, 'id'>;
            return data.active ? ({ id: snap.id, ...data } as ReelRecord) : null;
          })
          .catch(() => null),
      ),
    ).then((loadedDocs) => {
      if (cancelled) return;
      const valid = loadedDocs.filter((d): d is ReelRecord => d !== null);
      if (valid.length === 0) return;
      setPinnedReelDocs((prev) => {
        const next = { ...prev };
        valid.forEach((d) => {
          next[d.id] = d;
        });
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [devPreview, pinnedReelDocs, pinnedReelIds, reels]);

  const pinnedYoutubeSet = useMemo(() => {
    const out = new Set<string>();
    for (const pid of pinnedReelIds) {
      const found = reels.find((r) => r.id === pid) ?? pinnedReelDocs[pid];
      if (found?.youtubeId) out.add(found.youtubeId);
    }
    return out;
  }, [pinnedReelDocs, pinnedReelIds, reels]);

  const visibleReels = useMemo(() => {
    if (pinnedReelIds.length === 0) return reels;
    const pinnedItems: ReelRecord[] = [];
    for (const pid of pinnedReelIds) {
      const found = reels.find((r) => r.id === pid) ?? pinnedReelDocs[pid];
      if (found) pinnedItems.push(found);
    }
    const rest = reels.filter(
      (r) => !pinnedReelSet.has(r.id) && (!r.youtubeId || !pinnedYoutubeSet.has(r.youtubeId)),
    );
    return [...pinnedItems, ...rest];
  }, [pinnedReelDocs, pinnedReelIds, pinnedReelSet, pinnedYoutubeSet, reels]);

  type FeedSlot =
    | { kind: 'reel'; reel: ReelRecord; key: string }
    | { kind: 'end'; key: string };

  const slots = useMemo<FeedSlot[]>(() => {
    const base: FeedSlot[] = visibleReels.map((reel) => ({ kind: 'reel', reel, key: reel.id }));
    if (!devPreview && !hasMore && visibleReels.length > 0) {
      base.push({ kind: 'end', key: '__session_end__' });
    }
    return base;
  }, [devPreview, hasMore, visibleReels]);

  const loadPage = useCallback(
    async (reset = false) => {
      if (devPreview) {
        setReels(MOCK_REELS);
        setLoading(false);
        setHasMore(false);
        return;
      }

      if (loadingMoreRef.current) return;
      loadingMoreRef.current = true;
      if (reset) {
        setErrorMsg(null);
      }

      try {
        const db = getFirebaseDb();
        const reelsCol = collection(db, 'reels');

        const queryRandKeyShardsStep = async (): Promise<ReelRecord[]> => {
          if (randShardsRef.current.length === 0) {
            randShardsRef.current = buildRandKeyShards();
          }
          const collected: ReelRecord[] = [];
          const perShardLimit = 6;

          for (let round = 0; round < 8; round++) {
            const activeShards = randShardsRef.current.filter((s) => !s.done).slice(0, 6);
            if (activeShards.length === 0) break;

            const snaps = await Promise.all(
              activeShards.map((shard) => {
                const base = query(
                  reelsCol,
                  where('active', '==', true),
                  orderBy('randKey', 'asc'),
                  endBefore(shard.end),
                  limit(perShardLimit),
                );
                const q =
                  shard.cursor !== null
                    ? query(base, startAfter(shard.cursor))
                    : query(base, startAt(shard.start));
                return getDocs(q);
              }),
            );

            let totalReads = 0;
            const roundItems: ReelRecord[] = [];
            snaps.forEach((snap, idx) => {
              totalReads += Math.max(1, snap.docs.length);
              const shard = activeShards[idx];
              const batch: ReelRecord[] = snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<ReelRecord, 'id'>),
              }));
              const lastKey =
                batch.length > 0 && typeof batch[batch.length - 1].randKey === 'number'
                  ? (batch[batch.length - 1].randKey as number)
                  : null;
              if (snap.docs.length < perShardLimit || (lastKey !== null && lastKey >= shard.end)) {
                shard.done = true;
              } else {
                shard.cursor = lastKey;
              }
              roundItems.push(...batch);
            });
            trackCost('firestore_read', reset ? 'reels:randShards1' : 'reels:randShardsN', totalReads);

            const uniqueNew = dedupeReelsAgainstSession(
              roundItems,
              seenIdsRef.current,
              seenYoutubeIdsRef.current,
              isReelInWeeklyHistory,
            );
            collected.push(...uniqueNew);
            if (collected.length >= PAGE_SIZE) break;
          }

          return shuffleDiverseCreators(collected);
        };

        const queryCreatedAtShardsStep = async (): Promise<ReelRecord[]> => {
          if (createdAtShardsRef.current.length === 0) {
            createdAtShardsRef.current = buildCreatedAtShards(null, Date.now());
          }
          const collected: ReelRecord[] = [];
          const perShardLimit = 6;

          for (let round = 0; round < 8; round++) {
            const activeShards = createdAtShardsRef.current.filter((s) => !s.done).slice(0, 6);
            if (activeShards.length === 0) break;

            const snaps = await Promise.all(
              activeShards.map((shard) => {
                const base = query(
                  reelsCol,
                  where('active', '==', true),
                  orderBy('createdAt', 'desc'),
                  limit(perShardLimit),
                );
                const q =
                  shard.cursorTs !== null
                    ? query(base, startAfter(shard.cursorTs))
                    : query(base, startAt(shard.highTs));
                return getDocs(q);
              }),
            );

            let totalReads = 0;
            const roundItems: ReelRecord[] = [];
            snaps.forEach((snap, idx) => {
              totalReads += Math.max(1, snap.docs.length);
              const shard = activeShards[idx];
              const rawBatch: ReelRecord[] = snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<ReelRecord, 'id'>),
              }));
              const bounded = rawBatch.filter((item) => item.createdAt >= shard.lowTs);
              const lastTs = bounded.length > 0 ? bounded[bounded.length - 1].createdAt : null;
              if (snap.docs.length < perShardLimit || bounded.length < rawBatch.length || lastTs === null) {
                shard.done = true;
              } else {
                shard.cursorTs = lastTs;
              }
              roundItems.push(...bounded);
            });
            trackCost('firestore_read', reset ? 'reels:fallbackShards1' : 'reels:fallbackShardsN', totalReads);

            const uniqueNew = dedupeReelsAgainstSession(
              roundItems,
              seenIdsRef.current,
              seenYoutubeIdsRef.current,
              isReelInWeeklyHistory,
            );
            collected.push(...uniqueNew);
            if (collected.length >= PAGE_SIZE) break;
          }

          return shuffleDiverseCreators(collected);
        };

        let publicSeedItems: ReelRecord[] = [];
        if (reset) {
          seenIdsRef.current = new Set();
          seenYoutubeIdsRef.current = new Set();
          if (sessionBucketRef.current < 0) {
            sessionBucketRef.current = pickRandomBucket(REELS_RING_BUCKETS);
          }
          const bucket = sessionBucketRef.current;
          const anchor = bucketToAnchor(bucket, REELS_RING_BUCKETS);
          ringModeRef.current = 'randKey';
          randShardsRef.current = buildRandKeyShards();
          createdAtShardsRef.current = [];

          const { env } = validateEnv();
          if (env.apiBaseUrl) {
            try {
              const cachedBucket = cachedPublicBucketMap.get(bucket);
              const headers: Record<string, string> = {};
              if (cachedBucket && Date.now() - cachedBucket.cachedAt < PUBLIC_BUCKET_CACHE_TTL_MS) {
                const uniqueFromCache = dedupeReelsAgainstSession(
                  shuffleDiverseCreators(cachedBucket.reels),
                  seenIdsRef.current,
                  seenYoutubeIdsRef.current,
                  isReelInWeeklyHistory,
                );
                ringModeRef.current = cachedBucket.mode;
                if (cachedBucket.mode === 'createdAt_fallback') {
                  createdAtShardsRef.current = buildCreatedAtShards(
                    cachedBucket.minCreatedAt,
                    cachedBucket.maxCreatedAt,
                  );
                }
                if (uniqueFromCache.length >= 6 || !cachedBucket.hasMore) {
                  setHasMore(cachedBucket.hasMore);
                  setReels(uniqueFromCache);
                  return;
                }
                publicSeedItems = uniqueFromCache;
              } else {
                if (cachedBucket?.etag) {
                  headers['If-None-Match'] = cachedBucket.etag;
                }

                const res = await fetch(
                  buildApiFetchUrl(`/api/reels/public?bucket=${bucket}`, env.apiBaseUrl),
                  {
                    headers,
                  },
                );
                trackCost('api_request', 'reels-public');
                if (res.status === 304 && cachedBucket) {
                  trackCost('api_cache_hit', 'reels-public');
                  cachedBucket.cachedAt = Date.now();
                  const uniqueFromCache = dedupeReelsAgainstSession(
                    shuffleDiverseCreators(cachedBucket.reels),
                    seenIdsRef.current,
                    seenYoutubeIdsRef.current,
                    isReelInWeeklyHistory,
                  );
                  ringModeRef.current = cachedBucket.mode;
                  if (cachedBucket.mode === 'createdAt_fallback') {
                    createdAtShardsRef.current = buildCreatedAtShards(
                      cachedBucket.minCreatedAt,
                      cachedBucket.maxCreatedAt,
                    );
                  }
                  if (uniqueFromCache.length >= 6 || !cachedBucket.hasMore) {
                    setHasMore(cachedBucket.hasMore);
                    setReels(uniqueFromCache);
                    return;
                  }
                  publicSeedItems = uniqueFromCache;
                } else if (res.ok) {
                  const data = (await res.json()) as {
                    reels?: ReelRecord[];
                    hasMore?: boolean;
                    mode?: 'randKey' | 'createdAt_fallback';
                    anchor?: number;
                    phase?: 1 | 2;
                    cursorRandKey?: number | null;
                    minCreatedAt?: number | null;
                    maxCreatedAt?: number | null;
                  };
                  const rawReels = Array.isArray(data.reels) ? data.reels : [];
                  const nextMore = Boolean(data.hasMore);
                  const nextMode = data.mode === 'createdAt_fallback' ? 'createdAt_fallback' : 'randKey';
                  const nextAnchor = typeof data.anchor === 'number' ? data.anchor : anchor;
                  const nextPhase = data.phase === 2 ? 2 : 1;
                  const nextCursorRandKey =
                    typeof data.cursorRandKey === 'number' ? data.cursorRandKey : null;
                  const minCreatedAt =
                    typeof data.minCreatedAt === 'number' ? data.minCreatedAt : null;
                  const maxCreatedAt =
                    typeof data.maxCreatedAt === 'number' ? data.maxCreatedAt : null;

                  cachedPublicBucketMap.set(bucket, {
                    reels: rawReels,
                    hasMore: nextMore,
                    mode: nextMode,
                    anchor: nextAnchor,
                    phase: nextPhase,
                    cursorRandKey: nextCursorRandKey,
                    minCreatedAt,
                    maxCreatedAt,
                    etag: res.headers.get('etag') ?? '',
                    cachedAt: Date.now(),
                  });

                  const uniquePage = dedupeReelsAgainstSession(
                    shuffleDiverseCreators(rawReels),
                    seenIdsRef.current,
                    seenYoutubeIdsRef.current,
                    isReelInWeeklyHistory,
                  );
                  ringModeRef.current = nextMode;
                  if (nextMode === 'createdAt_fallback') {
                    createdAtShardsRef.current = buildCreatedAtShards(minCreatedAt, maxCreatedAt);
                  }
                  if (uniquePage.length >= 6 || !nextMore) {
                    setHasMore(nextMore);
                    setReels(uniquePage);
                    return;
                  }
                  publicSeedItems = uniquePage;
                }
              }
            } catch {
              // Fall through cleanly to direct Firestore multi-shard discovery
            }
          }
        }

        let nextItems: ReelRecord[] = [];
        let stillHasMore = false;

        if (ringModeRef.current === 'randKey') {
          try {
            nextItems = await queryRandKeyShardsStep();
            stillHasMore = randShardsRef.current.some((s) => !s.done);
            if (nextItems.length === 0) {
              // Fall back cleanly if legacy docs have not finished receiving randKey or shards skipped unkeyed regions
              ringModeRef.current = 'createdAt_fallback';
              createdAtShardsRef.current = buildCreatedAtShards(null, Date.now());
            }
          } catch (randErr) {
            const msg = randErr instanceof Error ? randErr.message.toLowerCase() : '';
            if (!msg.includes('index') && !msg.includes('failed-precondition')) {
              throw randErr;
            }
            ringModeRef.current = 'createdAt_fallback';
            createdAtShardsRef.current = buildCreatedAtShards(null, Date.now());
          }
        }

        if (ringModeRef.current === 'createdAt_fallback') {
          nextItems = await queryCreatedAtShardsStep();
          stillHasMore = createdAtShardsRef.current.some((s) => !s.done);
        }

        const mergedBatch = shuffleDiverseCreators([...publicSeedItems, ...nextItems]);
        setHasMore(stillHasMore);
        setReels((prev) => (reset ? mergedBatch : [...prev, ...mergedBatch]));
      } catch (err) {
        if (import.meta.env.DEV) {
          console.error('[ReelsFeed] Failed to load reels:', err);
        }
        const raw = err instanceof Error ? err.message : '';
        const isIndexError = raw.toLowerCase().includes('index');
        setErrorMsg(
          isIndexError
            ? import.meta.env.DEV
              ? 'Firestore index required. Check the browser console for the clickable link, or run: firebase deploy --only firestore,database'
              : 'Reels are getting ready. Please try again shortly.'
            : raw || 'Unable to load Reels right now.',
        );
      } finally {
        setLoading(false);
        loadingMoreRef.current = false;
      }
    },
    [devPreview],
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadPage(true);
    });
    return () => {
      active = false;
    };
  }, [loadPage]);

  // Pause active video when app goes to background
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) {
      const onVis = () => setAppForeground(document.visibilityState === 'visible');
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }

    const listenerPromise = CapApp.addListener('appStateChange', ({ isActive }) => {
      setAppForeground(isActive);
    });
    return () => {
      void listenerPromise.then((h) => h.remove());
    };
  }, []);

  // Pause & mute every Reel player immediately whenever leaving Reels tab, backgrounding app, or viewing the end card
  useEffect(() => {
    const viewingEndCard = slots[activeSlot]?.kind === 'end';
    if (!isTabActive || !appForeground || viewingEndCard) {
      pauseAllReelPlayers();
    }
  }, [activeSlot, appForeground, isTabActive, slots]);

  // Record active foreground Reel in persistent 7-day history so watched/tapped Reels never repeat for a week
  useEffect(() => {
    if (!isTabActive || !appForeground || devPreview) return;
    const slot = slots[activeSlot];
    if (slot?.kind === 'reel') {
      markReelWatchedInWeeklyHistory(slot.reel.id, slot.reel.youtubeId);
    }
  }, [activeSlot, appForeground, devPreview, isTabActive, slots]);

  // Cleanup all players on unmount
  useEffect(() => () => pauseAllReelPlayers(), []);

  const handleStartFreshMix = useCallback(() => {
    pauseAllReelPlayers();
    haptics.light();
    sessionBucketRef.current = pickRandomBucket(REELS_RING_BUCKETS);
    setActiveSlot(0);
    setPlayedOrReadyIds(new Set());
    setReleasedSlotKey('');
    setSettledPreloadIds(new Set());
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
    setLoading(true);
    setHasMore(true);
    void loadPage(true);
  }, [loadPage]);

  const handleResetWeeklyHistory = useCallback(() => {
    clearWeeklyWatchedHistory();
    handleStartFreshMix();
  }, [handleStartFreshMix]);

  const handleSlotReady = useCallback(
    (slotIndex: number) => {
      const slot = slots[slotIndex];
      if (!slot || slot.kind !== 'reel') return;
      const vidId = slot.reel.youtubeId;
      setPlayedOrReadyIds((prev) => {
        if (prev.has(vidId)) return prev;
        const next = new Set(prev);
        if (next.size > 40) {
          const first = next.values().next().value;
          if (first) next.delete(first);
        }
        next.add(vidId);
        return next;
      });
      if (slotIndex === activeSlot) {
        setReleasedSlotKey(`${slotIndex}:${vidId}`);
      }
    },
    [activeSlot, slots],
  );

  const handlePreloadComplete = useCallback((youtubeId: string) => {
    setSettledPreloadIds((prev) => {
      if (prev.has(youtubeId)) return prev;
      const next = new Set(prev);
      if (next.size > 40) {
        const first = next.values().next().value;
        if (first) next.delete(first);
      }
      next.add(youtubeId);
      return next;
    });
  }, []);

  // Give 100% network priority to the currently active Reel until it plays or buffers (~1.7s failsafe),
  // then immediately unlock predictive sequential preloading of the next 3-4 upcoming videos!
  const currentActiveSlotObj = slots[activeSlot];
  const currentActiveYoutubeId =
    currentActiveSlotObj?.kind === 'reel' ? currentActiveSlotObj.reel.youtubeId : '';
  const activeSlotKey = `${activeSlot}:${currentActiveYoutubeId}`;
  const isCurrentActiveReady = Boolean(
    currentActiveYoutubeId &&
      (playedOrReadyIds.has(currentActiveYoutubeId) ||
        settledPreloadIds.has(currentActiveYoutubeId) ||
        releasedSlotKey === activeSlotKey),
  );

  useEffect(() => {
    if (!isTabActive || !appForeground || !currentActiveYoutubeId || isCurrentActiveReady) {
      return;
    }
    const timer = window.setTimeout(() => setReleasedSlotKey(activeSlotKey), 1100);
    return () => window.clearTimeout(timer);
  }, [activeSlotKey, appForeground, currentActiveYoutubeId, isCurrentActiveReady, isTabActive]);

  const prewarmDepth = perfTier === 'low' ? 2 : perfTier === 'high' ? 4 : 3;
  const activePreloadSlotIdx = useMemo(() => {
    if (!appForeground || slots.length === 0) return -1;

    // While on Home tab before user taps Reels: warm Reel #1 fully, then Reel #2, then Reel #3
    if (!isTabActive) {
      for (let idx = 0; idx < Math.min(3, slots.length); idx++) {
        const slot = slots[idx];
        if (
          slot &&
          slot.kind === 'reel' &&
          !settledPreloadIds.has(slot.reel.id) &&
          !settledPreloadIds.has(slot.reel.youtubeId)
        ) {
          return idx;
        }
      }
      return -1;
    }

    // Active tab rule: if the Reel the user is watching hasn't finished loading yet, give IT 100% bandwidth
    if (!isCurrentActiveReady) {
      return -1;
    }

    // Predictive queue: immediately buffer +1 (next 4-5s), then +2 (3s), then +3 (2s)...
    for (let offset = 1; offset <= prewarmDepth; offset++) {
      const idx = activeSlot + offset;
      if (idx >= slots.length) break;
      const slot = slots[idx];
      if (
        slot &&
        slot.kind === 'reel' &&
        !settledPreloadIds.has(slot.reel.id) &&
        !settledPreloadIds.has(slot.reel.youtubeId)
      ) {
        return idx;
      }
    }
    return -1;
  }, [activeSlot, appForeground, isCurrentActiveReady, isTabActive, prewarmDepth, settledPreloadIds, slots]);

  // Safety watchdog so a stalled preload slot never blocks the predictive queue
  useEffect(() => {
    if (activePreloadSlotIdx < 0) return;
    const slot = slots[activePreloadSlotIdx];
    if (!slot || slot.kind !== 'reel') return;
    const timeoutMs = activePreloadSlotIdx === 0 && !isTabActive ? 2800 : 1500;
    const timer = window.setTimeout(() => {
      handlePreloadComplete(slot.reel.youtubeId);
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [activePreloadSlotIdx, handlePreloadComplete, isTabActive, slots]);

  // Fast snap tracker combining IntersectionObserver + scroll settle fallback
  useEffect(() => {
    const root = containerRef.current;
    if (!root || slots.length === 0) return;

    const commitSlot = (idx: number) => {
      if (idx < 0 || idx >= slots.length) return;
      if (debounceTimer.current !== null) {
        window.clearTimeout(debounceTimer.current);
      }
      debounceTimer.current = window.setTimeout(() => {
        setActiveSlot((prev) => (prev === idx ? prev : idx));
      }, 16);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            const rawIdx = (entry.target as HTMLElement).dataset.reelIndex;
            const idx = rawIdx ? Number.parseInt(rawIdx, 10) : -1;
            if (idx >= 0) commitSlot(idx);
          }
        }
      },
      { root, threshold: [0.55, 0.75] },
    );

    const onScrollSettle = () => {
      if (root.clientHeight <= 0) return;
      const idx = Math.round(root.scrollTop / root.clientHeight);
      if (idx >= 0 && idx < slots.length) commitSlot(idx);
    };
    root.addEventListener('scrollend', onScrollSettle, { passive: true });

    const slotEls = root.querySelectorAll<HTMLElement>('[data-reel-index]');
    slotEls.forEach((slot) => observer.observe(slot));

    return () => {
      observer.disconnect();
      root.removeEventListener('scrollend', onScrollSettle);
      if (debounceTimer.current !== null) {
        window.clearTimeout(debounceTimer.current);
      }
    };
  }, [slots.length]);

  // Prefetch next page when 6 items from the end + preload next 5 poster thumbnails (never wrapping past end)
  useEffect(() => {
    if (hasMore && reels.length > 0 && activeSlot >= reels.length - 6) {
      const id = window.setTimeout(() => void loadPage(false), 0);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [activeSlot, reels.length, hasMore, loadPage]);

  useEffect(() => {
    if (isTabActive) {
      void fetchAppPublicConfig(false).catch(() => {});
    }
  }, [isTabActive]);

  useEffect(() => {
    if (!appForeground || visibleReels.length === 0) return;
    const aheadCount = perfTier === 'low' ? 2 : 3;
    for (let offset = 1; offset <= aheadCount; offset++) {
      const nextIdx = activeSlot + offset;
      if (nextIdx >= visibleReels.length) break;
      const nextItem = visibleReels[nextIdx];
      if (!nextItem) continue;
      const src = nextItem.thumbnailUrl || `https://i.ytimg.com/vi/${nextItem.youtubeId}/hqdefault.jpg`;
      const img = new Image();
      img.src = src;
    }
  }, [activeSlot, appForeground, perfTier, visibleReels]);

  const handleReelEnded = useCallback(() => {
    // Keep the focused video looping smoothly when user stays on it; never repeat older watched videos.
  }, []);

  const handlePlaybackError = useCallback(
    (reel: ReelRecord, code: number) => {
      if (
        (code === 153 || code === 101 || code === 150) &&
        surfaceMode === 'direct' &&
        Capacitor.isNativePlatform() &&
        validateEnv().env.publicBaseUrl
      ) {
        setSurfaceMode('hosted-fallback');
        return;
      }

      if (!devPreview && user && !reportedErrorsSession.current.has(reel.id)) {
        reportedErrorsSession.current.add(reel.id);
        void apiRequest('/api/reels/error', {
          method: 'POST',
          body: { reelId: reel.id },
        }).catch(() => {});
      }

      const container = containerRef.current;
      if (!container) return;
      const nextIdx = activeSlot + 1;
      if (nextIdx < slots.length) {
        const nextEl = container.querySelector<HTMLElement>(`[data-reel-index="${nextIdx}"]`);
        nextEl?.scrollIntoView({ behavior: 'smooth' });
      }
    },
    [activeSlot, devPreview, slots.length, surfaceMode, user],
  );

    const handleReportReel = useCallback(
    async (reel: ReelRecord) => {
      const saved = isReelSaved(reel.id);
      const shortUrl = `https://youtube.com/shorts/${reel.youtubeId}`;
      const options: Array<{ id: 'save' | 'copy' | 'report'; label: string }> = [
        { id: 'save', label: saved ? 'Remove from saved' : 'Save Reel' },
        { id: 'copy', label: 'Copy Short link' },
        { id: 'report', label: 'Report reel' },
      ];

      const effectiveRole = resolveAuthorBadgeRole({
        authorId: reel.submittedBy || reel.createdBy || '',
        fallbackRole: reel.submittedByRole,
        badges: staffBadges,
        loaded: badgesLoaded,
      });
      const uploaderLabel =
        effectiveRole === 'superadmin'
          ? 'MuslimTube'
          : reel.submittedByName?.trim() || 'MuslimTube Member';

      const menuIdx = await sheet({
        title: 'Reel options',
        message: `${reel.title} · ${uploaderLabel}`,
        actions: options.map((o) => o.label),
        destructiveIndex: 2,
      });
      if (menuIdx === null) return;
      const chosen = options[menuIdx];
      if (!chosen) return;

      if (chosen.id === 'save') {
        const nextSaved = toggleSavedReel(reel.id);
        haptics.light();
        toast({
          message: nextSaved ? 'Reel saved to Profile' : 'Removed from saved Reels',
          tone: 'success',
        });
        return;
      }

      if (chosen.id === 'copy') {
        await navigator.clipboard?.writeText(shortUrl).catch(() => {});
        haptics.light();
        toast({ message: 'Short link copied', tone: 'info' });
        return;
      }

      if (session?.suspended) {
        await alert({
          title: 'Account suspended',
          message: 'Suspended accounts cannot submit reports.',
        });
        return;
      }

      const reasonIdx = await sheet({
        title: 'Report reason',
        message: 'Why are you reporting this video?',
        actions: [...REPORT_REASONS],
      });
      if (reasonIdx === null) return;

      const reason = REPORT_REASONS[reasonIdx];
      const ok = await confirm({
        title: 'Submit report?',
        message: `Reason: ${reason}`,
        confirmText: 'Submit',
      });
      if (!ok) return;

      if (!devPreview && user) {
        await apiRequest('/api/reports', {
          method: 'POST',
          body: {
            targetType: 'reel',
            targetId: reel.id,
            reason,
          },
        });
      }
      toast({ message: 'Report submitted', tone: 'success' });
    },
    [alert, badgesLoaded, confirm, devPreview, session?.suspended, sheet, staffBadges, toast, user],
  );

  if (loading) {
    return (
      <div className="mt-reel-slot">
        <div
          className="mt-reel-frame"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'rgba(255,255,255,0.68)',
          }}
        >
          <span className="mt-spinner" />
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="mt-reel-slot">
        <div
          className="mt-reel-frame"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '12px',
            padding: '24px',
            textAlign: 'center',
            color: '#FFFFFF',
          }}
        >
          <Icon name="alert" size={32} style={{ color: '#FFB547' }} />
          <p
            style={{
              fontSize: '14px',
              color: 'rgba(255,255,255,0.74)',
              overflowWrap: 'anywhere',
              maxWidth: '100%',
            }}
          >
            {errorMsg}
          </p>
          <Button size="sm" variant="secondary" onClick={() => void loadPage(true)}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  if (visibleReels.length === 0) {
    return (
      <div className="mt-reel-slot">
        <div
          className="mt-reel-frame"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            padding: '24px',
            textAlign: 'center',
            color: '#FFFFFF',
          }}
        >
          <Icon name="reels" size={36} style={{ color: 'var(--emerald)' }} />
          <h2 style={{ fontSize: '20px', color: '#FFFFFF' }}>All Reels watched</h2>
          <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.72)', maxWidth: '280px' }}>
            Every unseen Reel from the past 7 days has been watched. Fresh uploads appear here automatically.
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <Button size="sm" variant="primary" onClick={handleStartFreshMix}>
              Check for new Reels
            </Button>
            <Button size="sm" variant="secondary" onClick={handleResetWeeklyHistory}>
              Reset 7-day history
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="mt-reels-stage no-scrollbar">
      {slots.map((slot, slotIdx) => {
        if (slot.kind === 'end') {
          return (
            <div key={slot.key} className="mt-reel-slot" data-reel-index={slotIdx}>
              <div
                className="mt-reel-frame"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '14px',
                  padding: '28px',
                  textAlign: 'center',
                  color: '#FFFFFF',
                }}
              >
                <Icon name="reels" size={38} style={{ color: 'var(--emerald)' }} />
                <h2 style={{ fontSize: '20px', color: '#FFFFFF' }}>You&apos;ve watched every Reel</h2>
                <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.72)', maxWidth: '280px' }}>
                  No videos were repeated during this scroll session ({visibleReels.length} watched).
                </p>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                  <Button size="sm" variant="primary" onClick={handleStartFreshMix}>
                    Shuffle fresh mix
                  </Button>
                  <Button size="sm" variant="secondary" onClick={handleResetWeeklyHistory}>
                    Reset 7-day history
                  </Button>
                </div>
              </div>
            </div>
          );
        }

        const forwardWindow = isTabActive
          ? isCurrentActiveReady
            ? Math.max(prewarmDepth, mountWindow + 2)
            : 1
          : playedOrReadyIds.size > 0 || settledPreloadIds.size > 0
            ? 2
            : 0;
        const backWindow = perfTier === 'low' ? 1 : 2;
        const inWindow =
          (!isTabActive && slotIdx <= forwardWindow) ||
          (isTabActive && slotIdx >= activeSlot - backWindow && slotIdx <= activeSlot + forwardWindow);
        const isActive = isTabActive && appForeground && slotIdx === activeSlot;
        const preloadNext = !isActive && slotIdx === activePreloadSlotIdx;
        const preloadRank = isTabActive ? slotIdx - activeSlot : slotIdx;
        const targetBufferFraction =
          slotIdx === 0 && !isTabActive
            ? 0.65
            : preloadRank <= 1
              ? 0.42
              : preloadRank === 2
                ? 0.28
                : 0.2;

        return (
          <ReelItem
            key={slot.key}
            reel={slot.reel}
            isPinned={pinnedReelSet.has(slot.reel.id)}
            slotIndex={slotIdx}
            shouldMountPlayer={inWindow}
            isActive={isActive}
            preload={preloadNext}
            targetBufferFraction={targetBufferFraction}
            muted={false}
            loopSingle
            surfaceMode={surfaceMode}
            onReady={handleSlotReady}
            onEnded={handleReelEnded}
            onPreloadComplete={handlePreloadComplete}
            onReport={(item) => void handleReportReel(item)}
            onPlaybackError={handlePlaybackError}
          />
        );
      })}
    </div>
  );
}
