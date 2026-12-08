import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type TouchEvent } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { doc, getDoc } from 'firebase/firestore';
import {
  STAFF_DAILY_POST_LIMIT,
  STAFF_DAILY_REEL_LIMIT,
  STAFF_DAILY_TEXT_LIMIT,
  USER_DAILY_POST_LIMIT,
  USER_DAILY_REEL_LIMIT,
  USER_DAILY_TEXT_LIMIT,
  type PostRecord,
} from '@muslimtube/shared';
import { Icon, Skeleton } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import HomeFeed from '@/features/home/HomeFeed';
import { UploadProvider } from '@/features/upload/UploadProvider';
import { getMockPostById } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { getFirebaseDb } from '@/lib/firebase';
import { haptics } from '@/lib/haptics';
import { dispatchTopBackHandler, useDialog } from '@/overlays';
import { ErrorBoundary } from './ErrorBoundary';
import './shell.css';

const ReelsFeed = lazy(() => import('@/features/reels/ReelsFeed'));
const ProfileScreen = lazy(() => import('@/features/profile/ProfileScreen'));
const UploadSheet = lazy(() => import('@/features/upload/UploadSheet'));

export type AppTab = 'home' | 'reels' | 'profile';
const TAB_SWIPE_ORDER: readonly AppTab[] = ['home', 'reels', 'profile'];

function extractSharedPostId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'muslimtube:' && parsed.hostname === 'p') {
      return parsed.pathname.replace(/^\/+/, '').split('/')[0] || null;
    }
    const match = /^\/p\/([A-Za-z0-9_-]+)/.exec(parsed.pathname);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function Shell() {
  const { session } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [reelsEverOpened, setReelsEverOpened] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [navSleek, setNavSleek] = useState(false);
  const [deepLinkPost, setDeepLinkPost] = useState<PostRecord | null>(null);
  const lastBackPressRef = useRef(0);
  const homeLayerRef = useRef<HTMLElement>(null);
  const swipeGestureRef = useRef<{ x: number; y: number; ts: number; blocked: boolean } | null>(null);
  const { alert, toast, dismissTopOverlay } = useDialog();

  // Warm Reel #1 quickly in background (480p first -> +1/+2 sequentially), skipped on Save-Data
  useEffect(() => {
    if (reelsEverOpened) return;
    const navConn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (navConn?.saveData) return;

    const timer = window.setTimeout(() => {
      setReelsEverOpened(true);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [reelsEverOpened]);

  const handleOpenUpload = useCallback(() => {
    haptics.light();
    if (session?.suspended) {
      void alert({
        title: 'Account suspended',
        message: 'Your account is currently suspended and cannot upload posts.',
      });
      return;
    }

    const isStaff = session?.role === 'admin' || session?.role === 'superadmin';
    const dailyLimit = session?.dailyLimit ?? (isStaff ? STAFF_DAILY_POST_LIMIT : USER_DAILY_POST_LIMIT);
    const remainingToday = session?.remainingToday ?? dailyLimit;
    const dailyTextLimit =
      session?.dailyTextLimit ?? (isStaff ? STAFF_DAILY_TEXT_LIMIT : USER_DAILY_TEXT_LIMIT);
    const remainingTextToday = session?.remainingTextToday ?? dailyTextLimit;
    const dailyReelLimit =
      session?.dailyReelLimit ?? (isStaff ? STAFF_DAILY_REEL_LIMIT : USER_DAILY_REEL_LIMIT);
    const remainingReelsToday = session?.remainingReelsToday ?? dailyReelLimit;

    if (remainingToday <= 0 && remainingTextToday <= 0 && remainingReelsToday <= 0) {
      void alert({
        title: 'Daily limits reached',
        message: 'You have used all daily photo, text, and reel uploads. Please check back later.',
      });
      return;
    }

    setUploadOpen(true);
  }, [alert, session]);

  const handleCloseUpload = useCallback(() => {
    setUploadOpen(false);
  }, []);

  const switchTab = useCallback(
    (tab: AppTab) => {
      if (tab === activeTab) {
        if (tab === 'home' && homeLayerRef.current && homeLayerRef.current.scrollTop > 40) {
          homeLayerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
        }
        setNavSleek(false);
        return;
      }
      haptics.light();
      if (tab === 'reels') setReelsEverOpened(true);
      setNavSleek(false);
      setActiveTab(tab);
    },
    [activeTab],
  );

  // Keep native status bar light-theme consistent across all tabs (single unified light theme)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  }, [activeTab]);

  // Open a deep-linked post /p/:id or muslimtube://p/:id
  const openDeepLinkedPost = useCallback(
    async (postId: string) => {
      try {
        let post: PostRecord | null = null;
        if (isDevPreviewEnabled()) {
          post = getMockPostById(postId);
        } else {
          const snap = await getDoc(doc(getFirebaseDb(), 'posts', postId));
          if (snap.exists()) {
            post = { id: snap.id, ...(snap.data() as Omit<PostRecord, 'id'>) };
          }
        }

        if (!post || post.status !== 'approved') {
          await alert({
            title: 'Post unavailable',
            message: 'This shared post may have been removed or is not yet approved.',
          });
          return;
        }
        setActiveTab('home');
        setDeepLinkPost(post);
      } catch {
        await alert({
          title: 'Could not open post',
          message: 'Please check your connection and try again.',
        });
      }
    },
    [alert],
  );

  // Handle initial web /p/:id URL and Capacitor appUrlOpen deep links
  useEffect(() => {
    const initialId = extractSharedPostId(window.location.href);
    let deepLinkTimer: number | undefined;
    if (initialId) {
      window.history.replaceState({}, '', '/');
      deepLinkTimer = window.setTimeout(() => {
        void openDeepLinkedPost(initialId);
      }, 0);
    }

    const onOpenNotificationPost = (ev: Event) => {
      const postId = (ev as CustomEvent<{ postId?: string }>).detail?.postId;
      if (postId) void openDeepLinkedPost(postId);
    };
    window.addEventListener('mt:open-post', onOpenNotificationPost);

    if (!Capacitor.isNativePlatform()) {
      return () => {
        window.removeEventListener('mt:open-post', onOpenNotificationPost);
        if (deepLinkTimer !== undefined) window.clearTimeout(deepLinkTimer);
      };
    }

    const urlListener = CapApp.addListener('appUrlOpen', ({ url }) => {
      const id = extractSharedPostId(url);
      if (id) void openDeepLinkedPost(id);
    });

    const backListener = CapApp.addListener('backButton', () => {
      if (dismissTopOverlay()) return;
      if (dispatchTopBackHandler()) return;
      if (deepLinkPost) {
        setDeepLinkPost(null);
        return;
      }
      if (uploadOpen) {
        setUploadOpen(false);
        return;
      }
      if (activeTab !== 'home') {
        setNavSleek(false);
        setActiveTab('home');
        return;
      }
      if (homeLayerRef.current && homeLayerRef.current.scrollTop > 140) {
        homeLayerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
        setNavSleek(false);
        return;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        void CapApp.exitApp();
      } else {
        lastBackPressRef.current = now;
        toast({ message: 'Press back again to exit', tone: 'info' });
      }
    });

    return () => {
      window.removeEventListener('mt:open-post', onOpenNotificationPost);
      if (deepLinkTimer !== undefined) window.clearTimeout(deepLinkTimer);
      void urlListener.then((h) => h.remove());
      void backListener.then((h) => h.remove());
    };
  }, [activeTab, deepLinkPost, dismissTopOverlay, openDeepLinkedPost, toast, uploadOpen]);

  const activeIndexMap: Record<AppTab, number> = {
    home: 0,
    reels: 1,
    profile: 3,
  };

  const navStyle = {
    '--nav-cols': 4,
    '--active-index': activeIndexMap[activeTab],
  } as CSSProperties;

  const isReels = activeTab === 'reels';

  const handleShellTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1 || uploadOpen || deepLinkPost) {
      swipeGestureRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const blocked = Boolean(
      target?.closest('input, textarea, select, [contenteditable="true"], [data-no-tab-swipe]') ||
        document.querySelector('.dlg-backdrop, .mt-viewer, .mt-sheet'),
    );
    const t = e.touches[0];
    swipeGestureRef.current = { x: t.clientX, y: t.clientY, ts: performance.now(), blocked };
  };

  const handleShellTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = swipeGestureRef.current;
    swipeGestureRef.current = null;
    if (!start || start.blocked || e.changedTouches.length !== 1) return;
    if (uploadOpen || deepLinkPost) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = performance.now() - start.ts;
    if (dt > 700 || Math.abs(dx) < 54 || Math.abs(dx) <= Math.abs(dy) * 1.4) {
      return;
    }

    const idx = TAB_SWIPE_ORDER.indexOf(activeTab);
    if (idx === -1) return;
    const nextIdx = dx < 0 ? idx + 1 : idx - 1;
    const nextTab = TAB_SWIPE_ORDER[nextIdx];
    if (nextTab) {
      switchTab(nextTab);
    }
  };

  return (
    <UploadProvider>
      <div
        className="mt-shell"
        onTouchStart={handleShellTouchStart}
        onTouchEnd={handleShellTouchEnd}
        onTouchCancel={() => {
          swipeGestureRef.current = null;
        }}
      >
        {/* Keep-alive Home tab */}
        <section
          ref={homeLayerRef}
          aria-label="Home"
          aria-hidden={activeTab !== 'home'}
          className={[
            'mt-tab-layer no-scrollbar',
            activeTab === 'home' ? 'mt-tab-layer--active' : 'mt-tab-layer--inactive',
          ].join(' ')}
        >
          <ErrorBoundary name="Home">
            <HomeFeed
              isTabActive={activeTab === 'home'}
              onOpenProfile={() => switchTab('profile')}
              onOpenUpload={handleOpenUpload}
              onScrollSleekChange={setNavSleek}
              externalViewerPost={deepLinkPost}
              onClearExternalViewer={() => setDeepLinkPost(null)}
            />
          </ErrorBoundary>
        </section>

        {/* Keep-alive Reels tab (mounted on first visit and kept alive) */}
        <section
          aria-label="Reels"
          aria-hidden={activeTab !== 'reels'}
          className={[
            'mt-tab-layer mt-tab-layer--reels',
            activeTab === 'reels' ? 'mt-tab-layer--active' : 'mt-tab-layer--inactive',
          ].join(' ')}
        >
          {reelsEverOpened ? (
            <ErrorBoundary name="Reels">
              <Suspense fallback={null}>
                <ReelsFeed isTabActive={activeTab === 'reels' && !uploadOpen && !deepLinkPost} />
              </Suspense>
            </ErrorBoundary>
          ) : null}
        </section>

        {/* Lazy Profile tab */}
        {activeTab === 'profile' ? (
          <section aria-label="Profile" className="mt-tab-layer mt-tab-layer--active no-scrollbar">
            <ErrorBoundary name="Profile">
              <Suspense
                fallback={
                  <div className="mt-page-content mt-page-content--safe-top">
                    <div className="mt-card">
                      <Skeleton width="100%" height={120} radius={22} />
                    </div>
                  </div>
                }
              >
                <ProfileScreen />
              </Suspense>
            </ErrorBoundary>
          </section>
        ) : null}

        {/* Floating bottom navigation bar (always visible; slightly sleeker while scrolling down) */}
        <nav
          aria-label="Primary navigation"
          className={[
            'mt-nav-wrap',
            isReels ? 'mt-nav-wrap--reels' : 'mt-nav-wrap--fog',
          ].join(' ')}
        >
          <div
            style={navStyle}
            className={[
              'mt-nav',
              isReels ? 'mt-nav--compact glass-compact' : 'glass',
              !isReels && activeTab === 'home' && navSleek ? 'mt-nav--sleek' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <div className="mt-nav__indicator-track" aria-hidden="true">
              <div className="mt-nav__indicator" />
            </div>

            <button
              type="button"
              aria-label="Home"
              aria-current={activeTab === 'home' ? 'page' : undefined}
              className={['mt-nav__item', activeTab === 'home' ? 'mt-nav__item--active' : ''].join(
                ' ',
              )}
              onClick={() => switchTab('home')}
            >
              <Icon name="home" size={22} filled={activeTab === 'home'} />
              <span className="mt-nav__label">Home</span>
            </button>

            <button
              type="button"
              aria-label="Reels"
              aria-current={activeTab === 'reels' ? 'page' : undefined}
              className={[
                'mt-nav__item',
                activeTab === 'reels' ? 'mt-nav__item--active' : '',
              ].join(' ')}
              onClick={() => switchTab('reels')}
            >
              <Icon name="reels" size={22} />
              <span className="mt-nav__label">Reels</span>
            </button>

            <div className="mt-nav__upload-slot">
              <button
                type="button"
                aria-label="Create post"
                className="mt-nav__upload-btn"
                onClick={handleOpenUpload}
              >
                <Icon name="plus" size={22} />
              </button>
            </div>

            <button
              type="button"
              aria-label="Profile"
              aria-current={activeTab === 'profile' ? 'page' : undefined}
              className={[
                'mt-nav__item',
                activeTab === 'profile' ? 'mt-nav__item--active' : '',
              ].join(' ')}
              onClick={() => switchTab('profile')}
            >
              <Icon name="user" size={22} filled={activeTab === 'profile'} />
              <span className="mt-nav__label">Profile</span>
            </button>
          </div>
        </nav>

        <Suspense fallback={null}>
          {uploadOpen ? (
            <UploadSheet open={uploadOpen} onClose={handleCloseUpload} />
          ) : null}
        </Suspense>
      </div>
    </UploadProvider>
  );
}
