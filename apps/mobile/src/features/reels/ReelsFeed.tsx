import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { AnimatePresence, m } from 'motion/react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromCache,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { REPORT_REASONS, type ReelRecord } from '@muslimtube/shared';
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
let cachedPublicReels: { reels: ReelRecord[]; hasMore: boolean; nextCursor: number | null; etag: string } | null = null;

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
  const [endNoticeVisible, setEndNoticeVisible] = useState(false);
  const [settledPreloadIds, setSettledPreloadIds] = useState<Set<string>>(() => new Set());

  const containerRef = useRef<HTMLDivElement>(null);
  const lastDocRef = useRef<QueryDocumentSnapshot | null>(null);
  const lastCreatedAtRef = useRef<number | null>(null);
  const loadingMoreRef = useRef(false);
  const cacheHydratedRef = useRef(false);
  const reportedErrorsSession = useRef<Set<string>>(new Set());
  const debounceTimer = useRef<number | null>(null);
  const endNoticeTimer = useRef<number | null>(null);
  const ringResetTimer = useRef<number | null>(null);
  const wrapNoticeCooldownRef = useRef(0);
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

  const visibleReels = useMemo(() => {
    if (pinnedReelIds.length === 0) return reels;
    const pinnedItems: ReelRecord[] = [];
    for (const pid of pinnedReelIds) {
      const found = reels.find((r) => r.id === pid) ?? pinnedReelDocs[pid];
      if (found) pinnedItems.push(found);
    }
    const rest = reels.filter((r) => !pinnedReelSet.has(r.id));
    return [...pinnedItems, ...rest];
  }, [pinnedReelDocs, pinnedReelIds, pinnedReelSet, reels]);

  // Ring list: when all reels are loaded and > 1 reel exists, place Reel #1 directly after the last reel
  // so continuous downward scrolling never slides backward across all watched reels.
  const hasRingClone = !hasMore && visibleReels.length > 1;
  const slots = useMemo(() => {
    const base = visibleReels.map((reel, idx) => ({ reel, key: reel.id, isWrapClone: false, realIndex: idx }));
    if (hasRingClone) {
      base.push({ reel: visibleReels[0], key: `${visibleReels[0].id}-ring-clone`, isWrapClone: true, realIndex: 0 });
    }
    return base;
  }, [hasRingClone, visibleReels]);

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
        const base = query(
          collection(db, 'reels'),
          where('active', '==', true),
          orderBy('createdAt', 'desc'),
          limit(PAGE_SIZE),
        );
        const cursor = lastDocRef.current ?? lastCreatedAtRef.current;
        const q = !reset && cursor !== null ? query(base, startAfter(cursor)) : base;

        if (reset && !cacheHydratedRef.current) {
          cacheHydratedRef.current = true;
          if (cachedPublicReels && cachedPublicReels.reels.length > 0) {
            setReels(cachedPublicReels.reels);
            lastCreatedAtRef.current = cachedPublicReels.nextCursor;
            setHasMore(cachedPublicReels.hasMore);
            setLoading(false);
          } else {
            const cached = await getDocsFromCache(base).catch(() => null);
            if (cached && !cached.empty) {
              setReels(
                cached.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReelRecord, 'id'>) })),
              );
              setLoading(false);
            }
          }
        }

        const { env } = validateEnv();
        if (reset && env.apiBaseUrl) {
          try {
            const headers: Record<string, string> = {};
            if (cachedPublicReels?.etag) {
              headers['If-None-Match'] = cachedPublicReels.etag;
            }
            const res = await fetch(`${env.apiBaseUrl}/api/reels/public`, { headers });
            trackCost('api_request', 'reels-public');
            if (res.status === 304 && cachedPublicReels) {
              trackCost('api_cache_hit', 'reels-public');
              lastDocRef.current = null;
              lastCreatedAtRef.current = cachedPublicReels.nextCursor;
              setHasMore(cachedPublicReels.hasMore);
              setReels(cachedPublicReels.reels);
              return;
            }
            if (res.ok) {
              const data = (await res.json()) as {
                reels?: ReelRecord[];
                hasMore?: boolean;
                nextCursor?: number | null;
              };
              const nextItems = Array.isArray(data.reels) ? data.reels : [];
              const nextMore = Boolean(data.hasMore);
              const nextCursor =
                typeof data.nextCursor === 'number'
                  ? data.nextCursor
                  : nextItems.length > 0
                    ? nextItems[nextItems.length - 1].createdAt
                    : null;
              cachedPublicReels = {
                reels: nextItems,
                hasMore: nextMore,
                nextCursor,
                etag: res.headers.get('etag') ?? '',
              };
              lastDocRef.current = null;
              lastCreatedAtRef.current = nextCursor;
              setHasMore(nextMore);
              setReels(nextItems);
              return;
            }
          } catch {
            // Fall through cleanly to direct Firestore query
          }
        }

        const snap = await getDocs(q);
        trackCost('firestore_read', reset ? 'reels:firstPage' : 'reels:nextPage', Math.max(1, snap.docs.length));

        const nextItems: ReelRecord[] = snap.docs.map((doc) => ({
          id: doc.id,
          ...(doc.data() as Omit<ReelRecord, 'id'>),
        }));

        if (snap.docs.length > 0) {
          lastDocRef.current = snap.docs[snap.docs.length - 1];
          lastCreatedAtRef.current = nextItems[nextItems.length - 1].createdAt;
        }
        setHasMore(snap.docs.length === PAGE_SIZE);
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

  const showEndNotice = useCallback(() => {
    const now = Date.now();
    if (now - wrapNoticeCooldownRef.current < 1500) return;
    wrapNoticeCooldownRef.current = now;
    setEndNoticeVisible(true);
    if (endNoticeTimer.current !== null) {
      window.clearTimeout(endNoticeTimer.current);
    }
    endNoticeTimer.current = window.setTimeout(() => {
      setEndNoticeVisible(false);
    }, 2800);
  }, []);

  // Pause & mute every Reel player immediately whenever leaving Reels tab or backgrounding app
  useEffect(() => {
    if (!isTabActive || !appForeground) {
      pauseAllReelPlayers();
    }
  }, [appForeground, isTabActive]);

  // Cleanup all players on unmount
  useEffect(() => () => pauseAllReelPlayers(), []);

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

  // Priority-ordered preload selection: only the highest-priority non-settled slot buffers at a time,
  // guaranteeing Next Reel (+1) gets 50% first, then +2 (32%), then +3/+4/+5 (25%).
  const prewarmDepth = perfTier === 'low' ? 3 : 5;
  const activePreloadSlotIdx = useMemo(() => {
    if (!appForeground || slots.length === 0) return -1;
    const candidates: number[] = [];
    if (isTabActive) {
      for (let offset = 1; offset <= prewarmDepth; offset++) {
        const idx = activeSlot + offset;
        if (idx < slots.length) candidates.push(idx);
      }
    } else {
      for (let idx = 0; idx < Math.min(prewarmDepth, slots.length); idx++) {
        candidates.push(idx);
      }
    }
    for (const idx of candidates) {
      const slot = slots[idx];
      if (slot && !settledPreloadIds.has(slot.reel.id) && !settledPreloadIds.has(slot.reel.youtubeId)) {
        return idx;
      }
    }
    return -1;
  }, [activeSlot, appForeground, isTabActive, prewarmDepth, settledPreloadIds, slots]);

  // Safety watchdog so a stalled preload slot never blocks lower-priority preloads
  useEffect(() => {
    if (activePreloadSlotIdx < 0) return;
    const slot = slots[activePreloadSlotIdx];
    if (!slot) return;
    const timer = window.setTimeout(() => {
      handlePreloadComplete(slot.reel.youtubeId);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [activePreloadSlotIdx, handlePreloadComplete, slots]);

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

  // Instant silent reset from ring clone slot (last slot === Reel #1) back to real slot 0 with zero backward animation
  useEffect(() => {
    if (!hasRingClone || activeSlot !== slots.length - 1) return;

    haptics.light();
    showEndNotice();

    ringResetTimer.current = window.setTimeout(() => {
      const container = containerRef.current;
      if (!container) return;
      container.style.scrollSnapType = 'none';
      container.scrollTop = 0;
      setActiveSlot(0);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (containerRef.current) {
            containerRef.current.style.scrollSnapType = 'y mandatory';
          }
        });
      });
    }, 180);

    return () => {
      if (ringResetTimer.current !== null) {
        window.clearTimeout(ringResetTimer.current);
      }
    };
  }, [activeSlot, hasRingClone, showEndNotice, slots.length]);

  useEffect(() => {
    return () => {
      if (endNoticeTimer.current !== null) window.clearTimeout(endNoticeTimer.current);
      if (ringResetTimer.current !== null) window.clearTimeout(ringResetTimer.current);
    };
  }, []);

  // Prefetch next page when 6 items from the end + preload next 5 poster thumbnails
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
    if (visibleReels.length === 0) return;
    const aheadCount = perfTier === 'low' ? 3 : 5;
    for (let offset = 1; offset <= aheadCount; offset++) {
      const nextItem = visibleReels[(activeSlot + offset) % visibleReels.length];
      if (!nextItem) continue;
      const src = nextItem.thumbnailUrl || `https://i.ytimg.com/vi/${nextItem.youtubeId}/hqdefault.jpg`;
      const img = new Image();
      img.src = src;
    }
  }, [activeSlot, perfTier, visibleReels]);

  // When the final real reel ends naturally, step just 1 slot forward into the ring clone of Reel #1
  const handleReelEnded = useCallback(
    (slotIndex: number) => {
      if (!hasRingClone) return;
      if (slotIndex === visibleReels.length - 1) {
        const nextEl = containerRef.current?.querySelector<HTMLElement>(
          `[data-reel-index="${slotIndex + 1}"]`,
        );
        nextEl?.scrollIntoView({ behavior: 'smooth' });
      }
    },
    [hasRingClone, visibleReels.length],
  );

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
      <AnimatePresence>
        {endNoticeVisible ? (
          <div className="mt-reels-end-pill-wrap" aria-live="polite">
            <m.div
              className="mt-reels-end-pill"
              initial={{ opacity: 0, y: -18, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <Icon name="refresh" size={15} style={{ color: 'var(--emerald)' }} />
              <span>You&apos;ve watched up to the end · Repeating</span>
            </m.div>
          </div>
        ) : null}
      </AnimatePresence>

      {slots.map((slot, slotIdx) => {
        const forwardWindow = perfTier === 'low' ? Math.max(3, mountWindow) : 5;
        const backWindow = perfTier === 'low' ? 1 : 2;
        const isLastRealNearWrap = hasRingClone && activeSlot >= visibleReels.length - 1 && slotIdx === 0;
        const inWindow =
          (!isTabActive && slotIdx < prewarmDepth) ||
          (slotIdx >= activeSlot - backWindow && slotIdx <= activeSlot + forwardWindow) ||
          (mountWindow > 0 && isLastRealNearWrap);
        const isActive = isTabActive && appForeground && slotIdx === activeSlot;
        const preloadNext = !isActive && slotIdx === activePreloadSlotIdx;
        const preloadRank = isTabActive ? slotIdx - activeSlot : slotIdx + 1;
        const targetBufferFraction = preloadRank <= 1 ? 0.5 : preloadRank === 2 ? 0.32 : 0.25;
        // Loop current reel unless it's the final real reel in a ring (so finishing advances 1 slot to ring clone)
        const loopCurrent = !(hasRingClone && slotIdx === visibleReels.length - 1);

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
            loopSingle={loopCurrent}
            surfaceMode={surfaceMode}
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
