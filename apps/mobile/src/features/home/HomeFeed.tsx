import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type TouchEvent,
} from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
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
import { REPORT_REASONS, type PostRecord } from '@muslimtube/shared';
import { PromoSlidesCarousel } from '@/app/AppAnnouncementOverlays';
import { Avatar, Button, Icon, Skeleton } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import { useUploads } from '@/features/upload/uploadContext';
import { apiRequest } from '@/lib/api';
import { fetchAppPublicConfig, useAppPublicConfig } from '@/lib/appConfig';
import { getAppIconPreview } from '@/lib/appIcons';
import { getHiddenPostIds, hidePostLocal, isPostSaved, toggleSavedPost } from '@/lib/contentPrefs';
import { getMockFeedPosts, removeMockPost } from '@/lib/devPreview';
import { trackCost } from '@/lib/perfCostTracker';
import { buildApiFetchUrl, isDevPreviewEnabled, validateEnv } from '@/lib/env';
import { getFirebaseDb } from '@/lib/firebase';
import { haptics } from '@/lib/haptics';
import { useAppSettings } from '@/lib/settings';
import { useDialog } from '@/overlays';
import { PostCard } from './PostCard';
import { CommentsSheet } from './CommentsSheet';
import './home.css';

const ImageViewer = lazy(() => import('./ImageViewer'));

interface HomeFeedProps {
  isTabActive: boolean;
  onOpenProfile: () => void;
  onOpenUpload: () => void;
  onScrollSleekChange?: (sleek: boolean) => void;
  externalViewerPost: PostRecord | null;
  onClearExternalViewer: () => void;
}

const PAGE_SIZE = 12;
let cachedPublicFeed: { posts: PostRecord[]; hasMore: boolean; nextCursor: number | null; etag: string } | null = null;

function FeedSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {[0, 1].map((idx) => (
        <div key={idx} className="mt-post-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Skeleton width={40} height={40} radius={999} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <Skeleton width="44%" height={14} radius={8} />
              <Skeleton width="22%" height={11} radius={6} />
            </div>
          </div>
          <Skeleton width="100%" height={280} radius={22} />
          <div style={{ display: 'flex', gap: '8px' }}>
            <Skeleton width={74} height={44} radius={999} />
            <Skeleton width={88} height={44} radius={999} />
            <Skeleton width={104} height={44} radius={999} />
          </div>
          <Skeleton width="78%" height={15} radius={8} />
        </div>
      ))}
    </div>
  );
}

export default function HomeFeed({
  isTabActive,
  onOpenProfile,
  onOpenUpload,
  onScrollSleekChange,
  externalViewerPost,
  onClearExternalViewer,
}: HomeFeedProps) {
  const { user, profile, session } = useAuth();
  const { onPostCreatedVersion } = useUploads();
  const { sheet, confirm, toast, alert } = useDialog();
  const appSettings = useAppSettings();
  const brandLogoUrl = getAppIconPreview(appSettings.appIconId);
  const devPreview = isDevPreviewEnabled();

  const [posts, setPosts] = useState<PostRecord[]>(() => (devPreview ? getMockFeedPosts() : []));
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => getHiddenPostIds());
  const [loading, setLoading] = useState(!devPreview);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(!devPreview);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewerPost, setViewerPost] = useState<PostRecord | null>(null);
  const [commentsPost, setCommentsPost] = useState<PostRecord | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [appActive, setAppActive] = useState(true);

  const lastDocRef = useRef<QueryDocumentSnapshot | null>(null);
  const lastCreatedAtRef = useRef<number | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const pullStartRef = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const pullDistanceRef = useRef(0);
  const pullHapticFiredRef = useRef(false);
  const pullRafRef = useRef<number | null>(null);
  const pullIndicatorRef = useRef<HTMLDivElement>(null);
  const pullArcRef = useRef<SVGCircleElement>(null);
  const pullGlyphRef = useRef<HTMLDivElement>(null);
  const pullFeedBodyRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const loadingMoreRef = useRef(false);
  const hasMoreRef = useRef(!devPreview);
  const sleekAnchorYRef = useRef(0);
  const lastDirectionRef = useRef<'up' | 'down' | null>(null);
  const lastFlipTimeRef = useRef(0);
  const sleekRef = useRef(false);
  const { config: appConfig } = useAppPublicConfig();
  const [pinnedPostDocs, setPinnedPostDocs] = useState<Record<string, PostRecord>>({});

  const isStaff = session?.role === 'admin' || session?.role === 'superadmin';

  const rawPinnedPostIds = appConfig?.pinnedPostIds;
  const rawLegacyPostPin = appConfig?.pinnedPostId;
  const pinnedPostIds = useMemo(() => {
    if (Array.isArray(rawPinnedPostIds) && rawPinnedPostIds.length > 0) return rawPinnedPostIds;
    return rawLegacyPostPin ? [rawLegacyPostPin] : [];
  }, [rawLegacyPostPin, rawPinnedPostIds]);

  // Fetch any pinned posts not yet loaded in the chronological feed
  useEffect(() => {
    if (devPreview || pinnedPostIds.length === 0) return;
    const missing = pinnedPostIds.filter(
      (id) => !posts.some((p) => p.id === id) && !pinnedPostDocs[id],
    );
    if (missing.length === 0) return;

    let cancelled = false;
    void Promise.all(
      missing.map((id) =>
        getDoc(doc(getFirebaseDb(), 'posts', id))
          .then((snap) => {
            if (!snap.exists()) return null;
            const data = snap.data() as Omit<PostRecord, 'id'>;
            return data.status === 'approved' ? ({ id: snap.id, ...data } as PostRecord) : null;
          })
          .catch(() => null),
      ),
    ).then((loadedDocs) => {
      if (cancelled) return;
      const valid = loadedDocs.filter((d): d is PostRecord => d !== null);
      if (valid.length === 0) return;
      setPinnedPostDocs((prev) => {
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
  }, [devPreview, pinnedPostDocs, pinnedPostIds, posts]);

  // Hysteresis + cooldown prevents flickering between normal and sleek sizes during momentum scrolls
  useEffect(() => {
    const scrollParent = scrollContainerRef.current?.closest('.mt-tab-layer') as HTMLElement | null;
    if (!scrollParent) return;

    let lastY = scrollParent.scrollTop;
    sleekAnchorYRef.current = lastY;

    const commitSleek = (next: boolean) => {
      if (sleekRef.current === next) return;
      const now = Date.now();
      if (now - lastFlipTimeRef.current < 340) return;
      lastFlipTimeRef.current = now;
      sleekRef.current = next;
      onScrollSleekChange?.(next);
    };

    const onScroll = () => {
      const current = scrollParent.scrollTop;

      if (current <= 28) {
        lastY = current;
        sleekAnchorYRef.current = current;
        lastDirectionRef.current = null;
        if (sleekRef.current) {
          lastFlipTimeRef.current = 0; // allow immediate expand right at top
          commitSleek(false);
        }
        return;
      }

      const stepDelta = current - lastY;
      lastY = current;
      if (Math.abs(stepDelta) < 1) return;

      const dir: 'up' | 'down' = stepDelta > 0 ? 'down' : 'up';
      if (dir !== lastDirectionRef.current) {
        lastDirectionRef.current = dir;
        sleekAnchorYRef.current = current;
      }

      const travel = current - sleekAnchorYRef.current;
      if (dir === 'down' && current > 110 && travel >= 28) {
        commitSleek(true);
      } else if (dir === 'up' && travel <= -36) {
        commitSleek(false);
      }
    };

    scrollParent.addEventListener('scroll', onScroll, { passive: true });
    return () => scrollParent.removeEventListener('scroll', onScroll);
  }, [onScrollSleekChange]);

  // Battery-conscious relative timestamp ticker: runs ONLY while Home tab is visible and app is foregrounded
  useEffect(() => {
    if (!isTabActive || !appActive) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [appActive, isTabActive]);

  // Network & App state tracking
  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => {
      setOffline(true);
      toast({ message: 'You are offline', tone: 'warning', icon: 'wifi-off' });
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    let removeAppListener: (() => void) | undefined;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener('appStateChange', ({ isActive }) => setAppActive(isActive)).then(
        (h) => {
          removeAppListener = () => void h.remove();
        },
      );
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      removeAppListener?.();
    };
  }, [toast]);

  const fetchFirstPage = useCallback(
    async (isPull = false) => {
      if (devPreview) {
        setPosts(getMockFeedPosts());
        setLoading(false);
        setRefreshing(false);
        setHasMore(false);
        return;
      }

      if (isPull) {
        setRefreshing(true);
        void fetchAppPublicConfig(true).catch(() => {});
      }

      try {
        const db = getFirebaseDb();
        const q = query(
          collection(db, 'posts'),
          where('status', '==', 'approved'),
          orderBy('createdAt', 'desc'),
          limit(PAGE_SIZE),
        );

        // Stale-while-revalidate: render persistent cache immediately on first load
        if (!isPull && posts.length === 0) {
          if (cachedPublicFeed && cachedPublicFeed.posts.length > 0) {
            setPosts(cachedPublicFeed.posts);
            hasMoreRef.current = cachedPublicFeed.hasMore;
            setHasMore(cachedPublicFeed.hasMore);
            lastCreatedAtRef.current = cachedPublicFeed.nextCursor;
            setLoading(false);
          } else {
            try {
              const cachedSnap = await getDocsFromCache(q);
              if (!cachedSnap.empty) {
                setPosts(
                  cachedSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PostRecord, 'id'>) })),
                );
                setLoading(false);
              }
            } catch {
              // cache miss is fine
            }
          }
        }

        const { env } = validateEnv();
        if (!isPull && onPostCreatedVersion === 0 && env.apiBaseUrl) {
          try {
            const headers: Record<string, string> = {};
            if (cachedPublicFeed?.etag) {
              headers['If-None-Match'] = cachedPublicFeed.etag;
            }
            const res = await fetch(buildApiFetchUrl('/api/feed/public', env.apiBaseUrl), { headers });
            trackCost('api_request', 'feed-public');
            if (res.status === 304 && cachedPublicFeed) {
              trackCost('api_cache_hit', 'feed-public');
              setPosts(cachedPublicFeed.posts);
              lastDocRef.current = null;
              lastCreatedAtRef.current = cachedPublicFeed.nextCursor;
              hasMoreRef.current = cachedPublicFeed.hasMore;
              setHasMore(cachedPublicFeed.hasMore);
              return;
            }
            if (res.ok) {
              const data = (await res.json()) as {
                posts?: PostRecord[];
                hasMore?: boolean;
                nextCursor?: number | null;
              };
              const nextPosts = Array.isArray(data.posts) ? data.posts : [];
              const nextMore = Boolean(data.hasMore);
              const nextCursor =
                typeof data.nextCursor === 'number'
                  ? data.nextCursor
                  : nextPosts.length > 0
                    ? nextPosts[nextPosts.length - 1].createdAt
                    : null;
              cachedPublicFeed = {
                posts: nextPosts,
                hasMore: nextMore,
                nextCursor,
                etag: res.headers.get('etag') ?? '',
              };
              lastDocRef.current = null;
              lastCreatedAtRef.current = nextCursor;
              hasMoreRef.current = nextMore;
              setHasMore(nextMore);
              setPosts(nextPosts);
              return;
            }
          } catch {
            // Fall through cleanly to direct Firestore query if API unavailable
          }
        }

        const snap = await getDocs(q);
        trackCost('firestore_read', 'posts:firstPage', Math.max(1, snap.docs.length));
        const nextPosts = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PostRecord, 'id'>),
        }));
        lastDocRef.current = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
        lastCreatedAtRef.current = nextPosts.length > 0 ? nextPosts[nextPosts.length - 1].createdAt : null;
        const moreAvailable = snap.docs.length === PAGE_SIZE;
        hasMoreRef.current = moreAvailable;
        setHasMore(moreAvailable);
        setPosts(nextPosts);
      } catch (err) {
        if (import.meta.env.DEV) {
          console.error('[HomeFeed] Failed to load posts:', err);
        }
        if (posts.length === 0) {
          const raw = err instanceof Error ? err.message : '';
          const isIndexError = raw.toLowerCase().includes('index');
          setErrorMsg(
            isIndexError
              ? import.meta.env.DEV
                ? 'Firestore index required. Check the browser console for the clickable link, or run: firebase deploy --only firestore,database'
                : 'Feed is getting ready. Please try again shortly.'
              : raw || 'Unable to load feed.',
          );
        } else {
          toast({ message: 'Showing cached posts', tone: 'info' });
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [devPreview, onPostCreatedVersion, posts.length, toast],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void fetchFirstPage(false);
    }, 0);
    return () => window.clearTimeout(id);
    // Refresh when staff publishes a post
  }, [onPostCreatedVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMore = useCallback(async () => {
    const cursor = lastDocRef.current ?? lastCreatedAtRef.current;
    if (devPreview || !hasMoreRef.current || loadingMoreRef.current || cursor === null) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const db = getFirebaseDb();
      const q = query(
        collection(db, 'posts'),
        where('status', '==', 'approved'),
        orderBy('createdAt', 'desc'),
        startAfter(cursor),
        limit(PAGE_SIZE),
      );
      const snap = await getDocs(q);
      const more = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PostRecord, 'id'>) }));
      if (snap.docs.length > 0) {
        lastDocRef.current = snap.docs[snap.docs.length - 1];
        lastCreatedAtRef.current = more[more.length - 1].createdAt;
      }
      const moreAvailable = snap.docs.length === PAGE_SIZE;
      hasMoreRef.current = moreAvailable;
      setHasMore(moreAvailable);
      if (more.length > 0) {
        setPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          const unique = more.filter((p) => !seen.has(p.id));
          return unique.length > 0 ? [...prev, ...unique] : prev;
        });
      }
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn('[HomeFeed] Pagination error:', err);
      }
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [devPreview]);

  // Preload next batch early both via IntersectionObserver (scoped to .mt-tab-layer) and scroll threshold
  useEffect(() => {
    const el = sentinelRef.current;
    const scrollParent = scrollContainerRef.current?.closest('.mt-tab-layer') as HTMLElement | null;
    if (!el || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { root: scrollParent ?? null, rootMargin: '900px 0px' },
    );
    observer.observe(el);

    const checkScrollPreload = () => {
      if (!scrollParent || !hasMoreRef.current || loadingMoreRef.current) return;
      const distanceFromBottom =
        scrollParent.scrollHeight - (scrollParent.scrollTop + scrollParent.clientHeight);
      if (distanceFromBottom < 950) {
        void loadMore();
      }
    };

    scrollParent?.addEventListener('scroll', checkScrollPreload, { passive: true });
    // Trigger immediately if initial content doesn't fill viewport
    const initTimer = window.setTimeout(checkScrollPreload, 120);

    return () => {
      window.clearTimeout(initTimer);
      observer.disconnect();
      scrollParent?.removeEventListener('scroll', checkScrollPreload);
    };
  }, [hasMore, loadMore, posts.length]);

  const handleMoreOptions = useCallback(async (post: PostRecord) => {
    const isMine = post.authorId === user?.uid;
    const saved = isPostSaved(post.id);
    const copyableText = (post.textContent || post.caption || '').trim();
    const publicBase = validateEnv().env.publicBaseUrl?.replace(/\/$/, '') || window.location.origin;
    const shareUrl = `${publicBase}/p/${encodeURIComponent(post.id)}`;

    type PostActionId =
      | 'view'
      | 'save'
      | 'copy_link'
      | 'copy_text'
      | 'hide'
      | 'report'
      | 'delete';

    const items: Array<{ id: PostActionId; label: string; destructive?: boolean }> = [
      { id: 'view', label: post.postType === 'text' ? 'Open full reader' : 'View full image' },
      { id: 'save', label: saved ? 'Remove from saved' : 'Save post' },
      { id: 'copy_link', label: 'Copy share link' },
    ];
    if (copyableText) {
      items.push({
        id: 'copy_text',
        label: post.postType === 'text' ? 'Copy post text' : 'Copy caption',
      });
    }
    if (!isMine) {
      items.push({ id: 'hide', label: 'Not interested · Hide post' });
    }
    items.push({ id: 'report', label: 'Report post', destructive: true });
    if (isMine) {
      items.push({ id: 'delete', label: 'Delete my post', destructive: true });
    } else if (isStaff) {
      items.push({ id: 'delete', label: 'Remove post', destructive: true });
    }

    const firstDestructive = items.findIndex((x) => x.destructive);
    const choiceIdx = await sheet({
      title: 'Post options',
      message: `${post.authorName} · ${post.postType === 'text' ? 'Text post' : 'Photo post'}`,
      actions: items.map((x) => x.label),
      destructiveIndex: firstDestructive >= 0 ? firstDestructive : undefined,
    });
    if (choiceIdx === null) return;
    const selected = items[choiceIdx];
    if (!selected) return;

    if (selected.id === 'view') {
      setViewerPost(post);
      return;
    }

    if (selected.id === 'save') {
      const nextSaved = toggleSavedPost(post.id);
      haptics.light();
      toast({
        message: nextSaved ? 'Post saved to device' : 'Removed from saved posts',
        tone: 'success',
      });
      return;
    }

    if (selected.id === 'copy_link') {
      await navigator.clipboard?.writeText(shareUrl).catch(() => {});
      haptics.light();
      toast({ message: 'Share link copied', tone: 'info' });
      return;
    }

    if (selected.id === 'copy_text') {
      await navigator.clipboard?.writeText(copyableText).catch(() => {});
      haptics.light();
      toast({ message: 'Copied to clipboard', tone: 'info' });
      return;
    }

    if (selected.id === 'hide') {
      hidePostLocal(post.id);
      setHiddenIds((prev) => new Set([...prev, post.id]));
      haptics.light();
      toast({ message: 'Post hidden from feed', tone: 'info' });
      return;
    }

    if (selected.id === 'report') {
      if (session?.suspended) {
        await alert({
          title: 'Account suspended',
          message: 'Suspended accounts cannot submit reports.',
        });
        return;
      }

      const reasonIdx = await sheet({
        title: 'Report reason',
        message: 'Why are you reporting this post?',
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
            targetType: 'post',
            targetId: post.id,
            reason,
          },
        });
      }
      toast({ message: 'Report submitted', tone: 'success' });
    } else if (selected.id === 'delete') {
      const ok = await confirm({
        title: isMine ? 'Delete this post?' : 'Remove this post?',
        message: 'This permanently deletes the post and its likes.',
        confirmText: isMine ? 'Delete' : 'Remove',
        destructive: true,
      });
      if (!ok) return;

      try {
        if (devPreview) {
          removeMockPost(post.id);
        } else {
          await apiRequest(`/api/posts/${encodeURIComponent(post.id)}`, { method: 'DELETE' });
        }
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
        haptics.light();
        toast({ message: isMine ? 'Post deleted' : 'Post removed', tone: 'success' });
      } catch (err) {
        await alert({
          title: 'Could not delete post',
          message: err instanceof Error ? err.message : 'Please try again.',
        });
      }
    }
  }, [alert, confirm, devPreview, isStaff, session?.suspended, sheet, toast, user]);

  const applyPullTransforms = useCallback((pull: number, animateReturn = false) => {
    const progress = Math.min(1, Math.max(0, pull / 44));
    const ready = pull >= 44;
    if (pullIndicatorRef.current) {
      if (animateReturn) {
        pullIndicatorRef.current.style.transition =
          'transform 200ms var(--ease-out), opacity 180ms var(--ease-out)';
      } else {
        pullIndicatorRef.current.style.transition = 'none';
      }
      const scale = ready ? 1.08 : 0.72 + progress * 0.28;
      pullIndicatorRef.current.style.transform = `translate3d(0, ${Math.round(pull - 36)}px, 0) scale(${scale.toFixed(3)})`;
      pullIndicatorRef.current.style.opacity = pull > 2 ? String(Math.min(1, pull / 22)) : '0';
      pullIndicatorRef.current.dataset.ready = ready ? 'true' : 'false';
    }
    if (pullArcRef.current) {
      const circumference = 75.4;
      pullArcRef.current.style.strokeDashoffset = String(
        Number((circumference * (1 - progress)).toFixed(2)),
      );
    }
    if (pullGlyphRef.current) {
      pullGlyphRef.current.style.transform = `rotate(${Math.round(progress * 210)}deg)`;
    }
    if (pullFeedBodyRef.current) {
      if (animateReturn) {
        pullFeedBodyRef.current.style.transition = 'transform 200ms var(--ease-out)';
      } else {
        pullFeedBodyRef.current.style.transition = 'none';
      }
      pullFeedBodyRef.current.style.transform =
        pull > 0 ? `translate3d(0, ${Math.round(pull * 0.56)}px, 0)` : '';
    }
  }, []);

  useEffect(() => {
    return () => {
      if (pullRafRef.current !== null) {
        window.cancelAnimationFrame(pullRafRef.current);
      }
    };
  }, []);

  // Zero-re-render GPU transform pull-to-refresh (60fps even on older Android WebViews)
  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (refreshing || e.touches.length !== 1) return;
    const scrollParent = scrollContainerRef.current?.closest('.mt-tab-layer');
    if (scrollParent && scrollParent.scrollTop > 2) {
      pullStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    pullStartRef.current = { x: t.clientX, y: t.clientY, active: false };
    pullDistanceRef.current = 0;
    pullHapticFiredRef.current = false;
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    const start = pullStartRef.current;
    if (!start || refreshing || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dy = t.clientY - start.y;
    const dx = t.clientX - start.x;

    if (!start.active) {
      if (dy < 6 || dy <= Math.abs(dx) * 1.15) {
        if (Math.abs(dx) > 10) pullStartRef.current = null;
        return;
      }
      start.active = true;
    }

    if (dy <= 0) {
      pullDistanceRef.current = 0;
    } else {
      pullDistanceRef.current = Math.min(72, (dy * 0.45) / (1 + dy / 280));
      if (pullDistanceRef.current >= 44 && !pullHapticFiredRef.current) {
        pullHapticFiredRef.current = true;
        haptics.light();
      } else if (pullDistanceRef.current < 40) {
        pullHapticFiredRef.current = false;
      }
    }

    if (pullRafRef.current === null) {
      pullRafRef.current = window.requestAnimationFrame(() => {
        pullRafRef.current = null;
        applyPullTransforms(pullDistanceRef.current, false);
      });
    }
  };

  const handleTouchEnd = () => {
    const start = pullStartRef.current;
    pullStartRef.current = null;
    const pulled = pullDistanceRef.current;
    pullDistanceRef.current = 0;
    pullHapticFiredRef.current = false;
    if (pullRafRef.current !== null) {
      window.cancelAnimationFrame(pullRafRef.current);
      pullRafRef.current = null;
    }

    if (!start?.active) return;
    applyPullTransforms(0, true);
    if (pulled >= 44 && !refreshing) {
      haptics.light();
      void fetchFirstPage(true);
    }
  };

  const activeViewerPost = viewerPost ?? externalViewerPost;

  const handleCommentCountChange = useCallback((postId: string, nextCount: number) => {
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, commentCount: nextCount } : p)),
    );
    setViewerPost((prev) =>
      prev && prev.id === postId ? { ...prev, commentCount: nextCount } : prev,
    );
    setCommentsPost((prev) =>
      prev && prev.id === postId ? { ...prev, commentCount: nextCount } : prev,
    );
  }, []);

  return (
    <div
      ref={scrollContainerRef}
      className="mt-pull-stage"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <header className="mt-topbar-wrap">
        <div className="mt-topbar glass">
          <div className="mt-topbar__brand">
            <img
              src={brandLogoUrl}
              alt=""
              width={26}
              height={26}
              style={{ objectFit: 'cover', borderRadius: appSettings.appIconId === 'classic' ? '6px' : '8px' }}
            />
            <span className="mt-topbar__title">MuslimTube</span>
          </div>
          <button
            type="button"
            aria-label="Open profile"
            className="mt-topbar__avatar-btn"
            onClick={onOpenProfile}
          >
            <Avatar src={profile?.photoURL ?? user?.photoURL} name={profile?.name ?? user?.displayName} size={34} />
          </button>
        </div>
      </header>

      <div ref={pullIndicatorRef} className="mt-pull-floating" aria-hidden="true">
        <div className="mt-pull-orb">
          <span className="mt-pull-orb__halo" />
          <svg className="mt-pull-orb__ring" width="32" height="32" viewBox="0 0 32 32">
            <circle
              cx="16"
              cy="16"
              r="12"
              fill="none"
              stroke="rgba(13, 148, 104, 0.16)"
              strokeWidth="2.6"
            />
            <circle
              ref={pullArcRef}
              cx="16"
              cy="16"
              r="12"
              fill="none"
              stroke="var(--emerald)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeDasharray="75.4"
              strokeDashoffset="75.4"
              transform="rotate(-90 16 16)"
            />
          </svg>
          <div ref={pullGlyphRef} className="mt-pull-orb__core">
            <Icon name="refresh" size={14} />
          </div>
        </div>
      </div>

      <div ref={pullFeedBodyRef} className="mt-page-content mt-pull-feed-body">
        {refreshing ? (
          <div style={{ display: 'flex', justifyContent: 'center', paddingBlock: '6px' }} aria-live="polite">
            <span className="mt-spinner" style={{ color: 'var(--emerald)' }} />
          </div>
        ) : null}

        {offline ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '12px 14px',
              borderRadius: 'var(--r-card)',
              background: 'var(--warning-soft)',
              color: '#935600',
              fontSize: '13px',
              fontWeight: 600,
            }}
          >
            <Icon name="wifi-off" size={18} />
            <span>Offline mode — showing cached posts</span>
          </div>
        ) : null}

        {loading ? (
          <FeedSkeleton />
        ) : errorMsg ? (
          <div
            className="mt-post-card"
            style={{ alignItems: 'center', textAlign: 'center', padding: '28px 20px' }}
          >
            <Icon name="alert" size={32} style={{ color: 'var(--warning)' }} />
            <h2 style={{ fontSize: '18px' }}>Could not load Home</h2>
            <p
              style={{
                fontSize: '14px',
                color: 'var(--text-dim)',
                overflowWrap: 'anywhere',
                maxWidth: '100%',
              }}
            >
              {errorMsg}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void fetchFirstPage(true)}>
              Try again
            </Button>
          </div>
        ) : posts.length === 0 ? (
          <div
            className="mt-post-card"
            style={{ alignItems: 'center', textAlign: 'center', padding: '32px 20px' }}
          >
            <Icon name="image" size={36} style={{ color: 'var(--emerald)' }} />
            <h2 style={{ fontSize: '20px' }}>No posts yet</h2>
            <p style={{ fontSize: '14px', color: 'var(--text-dim)', maxWidth: '280px' }}>
              Be the first to share a post with the community.
            </p>
            <Button variant="primary" size="sm" onClick={onOpenUpload}>
              Create a post
            </Button>
          </div>
        ) : (
          <>
            {appConfig?.promoSlidesEnabled && (appConfig.promoSlides?.length ?? 0) > 0 ? (
              <PromoSlidesCarousel slides={appConfig.promoSlides} />
            ) : null}
            {(() => {
              const pinnedSet = new Set(pinnedPostIds);
              const visibleList = posts.filter((post) => !hiddenIds.has(post.id));
              const orderedList = (() => {
                if (pinnedPostIds.length === 0) return visibleList;
                const pinnedItems: PostRecord[] = [];
                for (const pid of pinnedPostIds) {
                  if (hiddenIds.has(pid)) continue;
                  const found = visibleList.find((p) => p.id === pid) ?? pinnedPostDocs[pid];
                  if (found) pinnedItems.push(found);
                }
                const rest = visibleList.filter((p) => !pinnedSet.has(p.id));
                return [...pinnedItems, ...rest];
              })();
              return orderedList.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  isPinned={pinnedSet.has(post.id)}
                  nowTick={nowTick}
                  isAppActive={isTabActive && appActive}
                  onOpenViewer={setViewerPost}
                  onOpenComments={setCommentsPost}
                  onMoreOptions={handleMoreOptions}
                />
              ));
            })()}
            {hasMore ? (
              <div ref={sentinelRef} style={{ paddingBlock: '12px', textAlign: 'center' }}>
                {loadingMore ? <span className="mt-spinner" style={{ color: 'var(--emerald)' }} /> : null}
              </div>
            ) : null}
          </>
        )}
      </div>

      {activeViewerPost ? (
        <Suspense fallback={null}>
          <ImageViewer
            post={activeViewerPost}
            onClose={() => {
              setViewerPost(null);
              onClearExternalViewer();
            }}
            onOpenComments={(p) => setCommentsPost(p)}
          />
        </Suspense>
      ) : null}

      <CommentsSheet
        post={commentsPost}
        onClose={() => setCommentsPost(null)}
        onCommentCountChange={handleCommentCountChange}
      />
    </div>
  );
}
