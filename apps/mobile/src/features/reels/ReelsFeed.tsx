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
  filterAndAdvanceRingBatch,
  fisherYatesShuffle,
  pickRandomBucket,
  type ReelRecord,
  type RingPhaseState,
} from '@muslimtube/shared';
import { Button, Icon } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import { apiRequest } from '@/lib/api';
import { fetchAppPublicConfig, useAppPublicConfig } from '@/lib/appConfig';
import { clearHiddenReels, isReelSaved, toggleSavedReel } from '@/lib/contentPrefs';
import { MOCK_REELS } from '@/lib/devPreview';
import { isDevPreviewEnabled, validateEnv } from '@/lib/env';
import { getFirebaseDb } from '@/lib/firebase';
import { haptics } from '@/lib/haptics';
import { getReelMountWindow, usePerfTier } from '@/lib/performance';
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

interface CreatedAtRingState {
  anchorTs: number;
  minTs: number;
  maxTs: number;
  phase: 1 | 2;
  cursorTs: number | null;
  exhausted: boolean;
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
  const [firstReelReady, setFirstReelReady] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const sessionBucketRef = useRef<number>(-1);
  const ringModeRef = useRef<'randKey' | 'createdAt_fallback'>('randKey');
  const ringStateRef = useRef<RingPhaseState>({
    anchor: 0,
    phase: 1,
    cursorRandKey: null,
    exhausted: false,
  });
  const createdAtRingRef = useRef<CreatedAtRingState>({
    anchorTs: 0,
    minTs: 0,
    maxTs: 0,
    phase: 1,
    cursorTs: null,
    exhausted: false,
  });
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

        const queryRandKeyRingStep = async (): Promise<ReelRecord[]> => {
          const collected: ReelRecord[] = [];
          for (let attempt = 0; attempt < 4; attempt++) {
            const state = ringStateRef.current;
            if (state.exhausted) break;

            let q;
            if (state.phase === 1) {
              const base = query(
                reelsCol,
                where('active', '==', true),
                orderBy('randKey', 'asc'),
                limit(PAGE_SIZE),
              );
              q =
                state.cursorRandKey !== null
                  ? query(base, startAfter(state.cursorRandKey))
                  : query(base, startAt(state.anchor));
            } else {
              if (state.anchor <= 0) {
                ringStateRef.current = { ...state, exhausted: true };
                break;
              }
              const base = query(
                reelsCol,
                where('active', '==', true),
                orderBy('randKey', 'asc'),
                endBefore(state.anchor),
                limit(PAGE_SIZE),
              );
              q =
                state.cursorRandKey !== null
                  ? query(base, startAfter(state.cursorRandKey))
                  : base;
            }

            const snap = await getDocs(q);
            trackCost(
              'firestore_read',
              reset ? 'reels:randRingFirst' : 'reels:randRingNext',
              Math.max(1, snap.docs.length),
            );
            const rawBatch: ReelRecord[] = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ReelRecord, 'id'>),
            }));

            const advanced = filterAndAdvanceRingBatch(rawBatch, PAGE_SIZE, state);
            ringStateRef.current = advanced.nextState;
            const uniqueNew = dedupeReelsAgainstSession(
              advanced.items,
              seenIdsRef.current,
              seenYoutubeIdsRef.current,
            );
            collected.push(...uniqueNew);

            if (collected.length >= 4 || ringStateRef.current.exhausted) {
              break;
            }
          }
          return fisherYatesShuffle(collected);
        };

        const queryCreatedAtRingStep = async (): Promise<ReelRecord[]> => {
          const collected: ReelRecord[] = [];
          for (let attempt = 0; attempt < 4; attempt++) {
            const cState = createdAtRingRef.current;
            if (cState.exhausted) break;

            const base = query(
              reelsCol,
              where('active', '==', true),
              orderBy('createdAt', 'desc'),
              limit(PAGE_SIZE),
            );
            const q =
              cState.phase === 1
                ? cState.cursorTs !== null
                  ? query(base, startAfter(cState.cursorTs))
                  : query(base, startAt(cState.anchorTs))
                : cState.cursorTs !== null
                  ? query(base, startAfter(cState.cursorTs))
                  : base;

            const snap = await getDocs(q);
            trackCost(
              'firestore_read',
              reset ? 'reels:fallbackFirst' : 'reels:fallbackNext',
              Math.max(1, snap.docs.length),
            );
            const rawBatch: ReelRecord[] = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ReelRecord, 'id'>),
            }));

            if (cState.phase === 1) {
              const lastTs = rawBatch.length > 0 ? rawBatch[rawBatch.length - 1].createdAt : null;
              if (snap.docs.length < PAGE_SIZE) {
                createdAtRingRef.current = {
                  ...cState,
                  phase: 2,
                  cursorTs: null,
                  exhausted: cState.anchorTs >= cState.maxTs,
                };
              } else {
                createdAtRingRef.current = {
                  ...cState,
                  cursorTs: lastTs,
                };
              }
              const uniqueNew = dedupeReelsAgainstSession(
                rawBatch,
                seenIdsRef.current,
                seenYoutubeIdsRef.current,
              );
              collected.push(...uniqueNew);
            } else {
              const bounded: ReelRecord[] = [];
              let hitAnchor = false;
              for (const item of rawBatch) {
                if (item.createdAt <= cState.anchorTs) {
                  hitAnchor = true;
                  break;
                }
                bounded.push(item);
              }
              const lastTs = bounded.length > 0 ? bounded[bounded.length - 1].createdAt : cState.cursorTs;
              createdAtRingRef.current = {
                ...cState,
                cursorTs: lastTs,
                exhausted: hitAnchor || snap.docs.length < PAGE_SIZE,
              };
              const uniqueNew = dedupeReelsAgainstSession(
                bounded,
                seenIdsRef.current,
                seenYoutubeIdsRef.current,
              );
              collected.push(...uniqueNew);
            }

            if (collected.length >= 4 || createdAtRingRef.current.exhausted) {
              break;
            }
          }
          return fisherYatesShuffle(collected);
        };

        const initFallbackRingBounds = (minRaw?: number | null, maxRaw?: number | null) => {
          const maxTs = typeof maxRaw === 'number' ? maxRaw : Date.now();
          const minTs = typeof minRaw === 'number' ? Math.min(minRaw, maxTs) : maxTs;
          const span = Math.max(0, maxTs - minTs);
          const frac = sessionBucketRef.current / REELS_RING_BUCKETS;
          const anchorTs = span > 0 ? Math.floor(maxTs - frac * span) : maxTs;
          createdAtRingRef.current = {
            anchorTs,
            minTs,
            maxTs,
            phase: 1,
            cursorTs: null,
            exhausted: false,
          };
        };

        if (reset) {
          seenIdsRef.current = new Set();
          seenYoutubeIdsRef.current = new Set();
          if (sessionBucketRef.current < 0) {
            sessionBucketRef.current = pickRandomBucket(REELS_RING_BUCKETS);
          }
          const bucket = sessionBucketRef.current;
          const anchor = bucketToAnchor(bucket, REELS_RING_BUCKETS);
          ringModeRef.current = 'randKey';
          ringStateRef.current = {
            anchor,
            phase: 1,
            cursorRandKey: null,
            exhausted: false,
          };

          const { env } = validateEnv();
          if (env.apiBaseUrl) {
            try {
              const cachedBucket = cachedPublicBucketMap.get(bucket);
              const headers: Record<string, string> = {};
              if (cachedBucket && Date.now() - cachedBucket.cachedAt < PUBLIC_BUCKET_CACHE_TTL_MS) {
                const uniqueFromCache = dedupeReelsAgainstSession(
                  fisherYatesShuffle(cachedBucket.reels),
                  seenIdsRef.current,
                  seenYoutubeIdsRef.current,
                );
                ringModeRef.current = cachedBucket.mode;
                ringStateRef.current = {
                  anchor: cachedBucket.anchor,
                  phase: cachedBucket.phase,
                  cursorRandKey: cachedBucket.cursorRandKey,
                  exhausted: !cachedBucket.hasMore,
                };
                if (cachedBucket.mode === 'createdAt_fallback') {
                  initFallbackRingBounds(cachedBucket.minCreatedAt, cachedBucket.maxCreatedAt);
                }
                setHasMore(cachedBucket.hasMore);
                setReels(uniqueFromCache);
                return;
              }
              if (cachedBucket?.etag) {
                headers['If-None-Match'] = cachedBucket.etag;
              }

              const res = await fetch(`${env.apiBaseUrl}/api/reels/public?bucket=${bucket}`, {
                headers,
              });
              trackCost('api_request', 'reels-public');
              if (res.status === 304 && cachedBucket) {
                trackCost('api_cache_hit', 'reels-public');
                cachedBucket.cachedAt = Date.now();
                const uniqueFromCache = dedupeReelsAgainstSession(
                  fisherYatesShuffle(cachedBucket.reels),
                  seenIdsRef.current,
                  seenYoutubeIdsRef.current,
                );
                ringModeRef.current = cachedBucket.mode;
                ringStateRef.current = {
                  anchor: cachedBucket.anchor,
                  phase: cachedBucket.phase,
                  cursorRandKey: cachedBucket.cursorRandKey,
                  exhausted: !cachedBucket.hasMore,
                };
                if (cachedBucket.mode === 'createdAt_fallback') {
                  initFallbackRingBounds(cachedBucket.minCreatedAt, cachedBucket.maxCreatedAt);
                }
                setHasMore(cachedBucket.hasMore);
                setReels(uniqueFromCache);
                return;
              }
              if (res.ok) {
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
                  fisherYatesShuffle(rawReels),
                  seenIdsRef.current,
                  seenYoutubeIdsRef.current,
                );
                ringModeRef.current = nextMode;
                ringStateRef.current = {
                  anchor: nextAnchor,
                  phase: nextPhase,
                  cursorRandKey: nextCursorRandKey,
                  exhausted: !nextMore,
                };
                if (nextMode === 'createdAt_fallback') {
                  initFallbackRingBounds(minCreatedAt, maxCreatedAt);
                }
                setHasMore(nextMore);
                setReels(uniquePage);
                return;
              }
            } catch {
              // Fall through cleanly to direct Firestore circular query
            }
          }
        }

        let nextItems: ReelRecord[] = [];
        let stillHasMore = false;

        if (ringModeRef.current === 'randKey') {
          try {
            nextItems = await queryRandKeyRingStep();
            stillHasMore = !ringStateRef.current.exhausted;
          } catch (randErr) {
            const msg = randErr instanceof Error ? randErr.message.toLowerCase() : '';
            if (!msg.includes('index') && !msg.includes('failed-precondition')) {
              throw randErr;
            }
            ringModeRef.current = 'createdAt_fallback';
            initFallbackRingBounds(null, Date.now());
          }
        }

        if (ringModeRef.current === 'createdAt_fallback') {
          nextItems = await queryCreatedAtRingStep();
          stillHasMore = !createdAtRingRef.current.exhausted;
        }

        setHasMore(stillHasMore);
        setReels((prev) => (reset ? nextItems : [...prev, ...nextItems]));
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

  // Cleanup all players on unmount
  useEffect(() => () => pauseAllReelPlayers(), []);

  const handleStartFreshMix = useCallback(() => {
    pauseAllReelPlayers();
    haptics.light();
    sessionBucketRef.current = pickRandomBucket(REELS_RING_BUCKETS);
    setActiveSlot(0);
    setFirstReelReady(false);
    setSettledPreloadIds(new Set());
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
    setLoading(true);
    setHasMore(true);
    void loadPage(true);
  }, [loadPage]);

  const handleSlotReady = useCallback((slotIndex: number) => {
    if (slotIndex === 0) {
      setFirstReelReady(true);
    }
  }, []);

  const handlePreloadComplete = useCallback(
    (youtubeId: string) => {
      const firstSlot = slots[0];
      if (firstSlot && firstSlot.kind === 'reel' && firstSlot.reel.youtubeId === youtubeId) {
        setFirstReelReady(true);
      }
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
    },
    [slots],
  );

  // Unlock lower-priority reels if user manually swipes past slot 0 or after safe timeout
  useEffect(() => {
    if (firstReelReady || slots.length === 0) return;
    if (activeSlot > 0) {
      const id = window.setTimeout(() => setFirstReelReady(true), 0);
      return () => window.clearTimeout(id);
    }
    const timer = window.setTimeout(() => setFirstReelReady(true), 4200);
    return () => window.clearTimeout(timer);
  }, [activeSlot, firstReelReady, slots.length]);

  // Strict priority sequential preload:
  // 1) Before Reel #1 is loaded & ready, give 100% network/CPU solely to slot 0 (full buffer).
  // 2) Once Reel #1 starts/loads cleanly, preload slot +1 (50%), then +2 (32%), then +3 (25% on mid/high only).
  const prewarmDepth = perfTier === 'low' ? 2 : 3;
  const activePreloadSlotIdx = useMemo(() => {
    if (!appForeground || slots.length === 0) return -1;

    if (!firstReelReady) {
      const first = slots[0];
      if (
        !isTabActive &&
        first &&
        first.kind === 'reel' &&
        !settledPreloadIds.has(first.reel.id) &&
        !settledPreloadIds.has(first.reel.youtubeId)
      ) {
        return 0;
      }
      return -1;
    }

    const candidates: number[] = [];
    if (isTabActive) {
      for (let offset = 1; offset <= prewarmDepth; offset++) {
        const idx = activeSlot + offset;
        if (idx < slots.length) candidates.push(idx);
      }
    } else {
      for (let idx = 0; idx < Math.min(prewarmDepth + 1, slots.length); idx++) {
        candidates.push(idx);
      }
    }
    for (const idx of candidates) {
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
  }, [activeSlot, appForeground, firstReelReady, isTabActive, prewarmDepth, settledPreloadIds, slots]);

  // Safety watchdog so a stalled preload slot never blocks lower-priority preloads
  useEffect(() => {
    if (activePreloadSlotIdx < 0) return;
    const slot = slots[activePreloadSlotIdx];
    if (!slot || slot.kind !== 'reel') return;
    const timeoutMs = activePreloadSlotIdx === 0 && !firstReelReady ? 4500 : 2600;
    const timer = window.setTimeout(() => {
      handlePreloadComplete(slot.reel.youtubeId);
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [activePreloadSlotIdx, firstReelReady, handlePreloadComplete, slots]);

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
          <h2 style={{ fontSize: '20px', color: '#FFFFFF' }}>No Reels yet</h2>
          <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.68)', maxWidth: '260px' }}>
            Curated short videos added by our team will appear here soon.
          </p>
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
                <Button size="sm" variant="primary" onClick={handleStartFreshMix}>
                  Shuffle fresh mix
                </Button>
              </div>
            </div>
          );
        }

        const forwardWindow = perfTier === 'low' ? 1 : Math.max(2, mountWindow + 1);
        const backWindow = perfTier === 'low' ? 1 : 2;
        const inWindow = !firstReelReady
          ? slotIdx === 0
          : (!isTabActive && slotIdx <= prewarmDepth) ||
            (slotIdx >= activeSlot - backWindow && slotIdx <= activeSlot + forwardWindow);
        const isActive = isTabActive && appForeground && slotIdx === activeSlot;
        const preloadNext = !isActive && slotIdx === activePreloadSlotIdx;
        const preloadRank = isTabActive ? slotIdx - activeSlot : slotIdx;
        const targetBufferFraction =
          slotIdx === 0 && !isTabActive
            ? 1.0
            : preloadRank <= 1
              ? 0.5
              : preloadRank === 2
                ? 0.32
                : 0.25;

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
