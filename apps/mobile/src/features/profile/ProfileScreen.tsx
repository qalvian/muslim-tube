import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  updateDoc,
  where,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  buildCloudinaryDeliveryUrl,
  formatRelativeTime,
  hasArabicScript,
  hasUrduSpecificChars,
  type DailyStreakSummary,
  type PostRecord,
  type ReelRecord,
} from '@muslimtube/shared';
import {
  AuthorBadgeName,
  Avatar,
  Button,
  Chip,
  Icon,
  IconButton,
  Input,
  Skeleton,
} from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import { CommentsSheet } from '@/features/home/CommentsSheet';
import { LegalDocumentSheet, type LegalDocType } from '@/features/legal/LegalDocumentSheet';
import { useUploads } from '@/features/upload/uploadContext';
import { apiRequest } from '@/lib/api';
import { getSavedReelIds, toggleSavedReel } from '@/lib/contentPrefs';
import { VideoSurface } from '@/features/reels/VideoSurface';
import { getMockMyPosts, MOCK_REELS, removeMockPost } from '@/lib/devPreview';
import { isDevPreviewEnabled, validateEnv } from '@/lib/env';
import { getFirebaseDb } from '@/lib/firebase';
import { haptics } from '@/lib/haptics';
import { BottomSheet, useDialog } from '@/overlays';
import {
  PROFILE_SECTION_META,
  PROFILE_THEME_OPTIONS,
  moveProfileSection,
  resetProfileCustomization,
  setProfileTheme,
  toggleProfileSection,
  useProfileCustomization,
  type ProfileSectionId,
} from './profilePrefs';
import { SettingsSheet } from './SettingsSheet';
import './profile.css';

const ImageViewer = lazy(() => import('@/features/home/ImageViewer'));

function ProgressRing({ percent }: { percent: number }) {
  const radius = 14;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (Math.min(100, Math.max(0, percent)) / 100) * circ;
  return (
    <svg width={36} height={36} viewBox="0 0 36 36" aria-label={`Uploading ${percent}%`}>
      <circle cx="18" cy="18" r={radius} fill="none" stroke="rgba(11,20,16,0.12)" strokeWidth="3.2" />
      <circle
        cx="18"
        cy="18"
        r={radius}
        fill="none"
        stroke="var(--emerald)"
        strokeWidth="3.2"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform="rotate(-90 18 18)"
      />
    </svg>
  );
}

function toUtcDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function addUtcDays(dayKey: string, delta: number): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  return toUtcDayKey(Date.UTC(y, m - 1, d + delta));
}

function deriveLocalStreak(posts: PostRecord[]): DailyStreakSummary {
  const approvedDays = new Set(
    posts.filter((p) => p.status === 'approved').map((p) => toUtcDayKey(p.createdAt)),
  );
  const now = Date.now();
  const todayKey = toUtcDayKey(now);
  const yesterdayKey = addUtcDays(todayKey, -1);
  const postedToday = approvedDays.has(todayKey);

  const weekDays: boolean[] = [];
  const utcDay = new Date(now).getUTCDay();
  const monOffset = (utcDay + 6) % 7;
  const mondayKey = addUtcDays(todayKey, -monOffset);
  for (let i = 0; i < 7; i++) {
    weekDays.push(approvedDays.has(addUtcDays(mondayKey, i)));
  }

  let current = 0;
  let cursor = postedToday ? todayKey : approvedDays.has(yesterdayKey) ? yesterdayKey : null;
  while (cursor && approvedDays.has(cursor)) {
    current += 1;
    cursor = addUtcDays(cursor, -1);
  }

  return { current, longest: current, postedToday, weekDays };
}

export default function ProfileScreen() {
  const { user, profile, session, setProfile, signOut } = useAuth();
  const { items: optimisticUploads, retryUpload, discardUpload, onPostCreatedVersion } = useUploads();
  const { confirm, alert, toast } = useDialog();
  const devPreview = isDevPreviewEnabled();
  const { env } = validateEnv();

  const [posts, setPosts] = useState<PostRecord[]>(() => (devPreview ? getMockMyPosts() : []));
  const [loading, setLoading] = useState(!devPreview);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const lastDocRef = useRef<QueryDocumentSnapshot | null>(null);
  const loadingMoreRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const [contribTab, setContribTab] = useState<'posts' | 'reels' | 'saved'>('posts');
  const [myReels, setMyReels] = useState<ReelRecord[]>([]);
  const [loadingReels, setLoadingReels] = useState(false);
  const [hasMoreReels, setHasMoreReels] = useState(false);
  const [loadingMoreReels, setLoadingMoreReels] = useState(false);
  const reelsLoadedRef = useRef(false);
  const loadingMoreReelsRef = useRef(false);

  const [savedReels, setSavedReels] = useState<ReelRecord[]>([]);
  const [loadingSavedReels, setLoadingSavedReels] = useState(false);
  const [savedOffset, setSavedOffset] = useState(0);
  const [hasMoreSavedReels, setHasMoreSavedReels] = useState(false);
  const [previewReel, setPreviewReel] = useState<ReelRecord | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState(profile?.name ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const customPrefs = useProfileCustomization();
  const hiddenSections = useMemo(() => new Set(customPrefs.hiddenSections), [customPrefs.hiddenSections]);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);
  const [viewerPost, setViewerPost] = useState<PostRecord | null>(null);
  const [commentsPost, setCommentsPost] = useState<PostRecord | null>(null);

  const streak = useMemo<DailyStreakSummary>(() => {
    if (session?.streak) return session.streak;
    return deriveLocalStreak(posts);
  }, [posts, session]);

  const loadMyPosts = useCallback(
    async (reset = true) => {
      if (!user) return;
      if (devPreview) {
        setPosts(getMockMyPosts());
        setLoading(false);
        setHasMore(false);
        return;
      }

      if (!reset && loadingMoreRef.current) return;
      if (!reset) {
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }

      try {
        const db = getFirebaseDb();
        const PROFILE_PAGE_SIZE = 10;
        const base = query(
          collection(db, 'posts'),
          where('authorId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(PROFILE_PAGE_SIZE),
        );
        const q = !reset && lastDocRef.current ? query(base, startAfter(lastDocRef.current)) : base;

        if (reset) {
          const cached = await getDocsFromCache(base).catch(() => null);
          if (cached && !cached.empty) {
            setPosts(
              cached.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PostRecord, 'id'>) })),
            );
            setLoading(false);
          }
        }

        let next: PostRecord[] = [];
        let moreAvailable = false;
        try {
          const snap = await getDocs(q);
          next = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PostRecord, 'id'>) }));
          if (snap.docs.length > 0) {
            lastDocRef.current = snap.docs[snap.docs.length - 1];
          }
          moreAvailable = snap.docs.length === PROFILE_PAGE_SIZE;
        } catch (err) {
          if (import.meta.env.DEV) {
            console.error('[ProfileScreen] Indexed query failed, using fallback:', err);
          }
          const fallbackSnap = await getDocs(
            query(collection(db, 'posts'), where('authorId', '==', user.uid), limit(50)),
          ).catch(() => null);
          if (!fallbackSnap) return;
          next = fallbackSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<PostRecord, 'id'>) }))
            .sort((a, b) => b.createdAt - a.createdAt);
          moreAvailable = false;
        }

        setHasMore(moreAvailable);
        setPosts((prev) => {
          if (reset) return next;
          const seen = new Set(prev.map((p) => p.id));
          const unique = next.filter((p) => !seen.has(p.id));
          return unique.length > 0 ? [...prev, ...unique] : prev;
        });
      } finally {
        loadingMoreRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [devPreview, setPosts, user],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadMyPosts(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadMyPosts, onPostCreatedVersion]);

  const loadMyReels = useCallback(
    async (reset = true) => {
      if (!user) return;
      if (devPreview) {
        setMyReels([]);
        setHasMoreReels(false);
        reelsLoadedRef.current = true;
        return;
      }

      if (!reset && loadingMoreReelsRef.current) return;
      if (reset) {
        setLoadingReels(true);
      } else {
        loadingMoreReelsRef.current = true;
        setLoadingMoreReels(true);
      }

      try {
        const before =
          !reset && myReels.length > 0 ? myReels[myReels.length - 1]?.createdAt : null;
        const qs = before ? `?limit=10&before=${encodeURIComponent(String(before))}` : '?limit=10';
        const res = await apiRequest<{ reels: ReelRecord[]; hasMore: boolean }>(
          `/api/reels/mine${qs}`,
        );
        reelsLoadedRef.current = true;
        setHasMoreReels(Boolean(res.hasMore));
        setMyReels((prev) => {
          if (reset) return res.reels;
          const seen = new Set(prev.map((r) => r.id));
          const unique = res.reels.filter((r) => !seen.has(r.id));
          return unique.length > 0 ? [...prev, ...unique] : prev;
        });
      } catch {
        // leave current list intact if network fails
      } finally {
        loadingMoreReelsRef.current = false;
        setLoadingReels(false);
        setLoadingMoreReels(false);
      }
    },
    [devPreview, myReels, user],
  );

  const loadSavedReels = useCallback(
    async (reset = true) => {
      const ids = [...getSavedReelIds()].reverse();
      if (ids.length === 0) {
        setSavedReels([]);
        setSavedOffset(0);
        setHasMoreSavedReels(false);
        setLoadingSavedReels(false);
        return;
      }

      if (devPreview) {
        setSavedReels(MOCK_REELS.filter((r) => ids.includes(r.id)).slice(0, 10));
        setHasMoreSavedReels(false);
        setLoadingSavedReels(false);
        return;
      }

      const start = reset ? 0 : savedOffset;
      const chunkIds = ids.slice(start, start + 10);
      if (chunkIds.length === 0) {
        setHasMoreSavedReels(false);
        return;
      }

      if (reset) setLoadingSavedReels(true);
      try {
        const db = getFirebaseDb();
        const docs = await Promise.all(
          chunkIds.map((rid) => getDoc(doc(db, 'reels', rid)).catch(() => null)),
        );
        const loaded: ReelRecord[] = docs
          .filter((snap): snap is NonNullable<typeof snap> => Boolean(snap?.exists()))
          .map((snap) => ({ id: snap.id, ...(snap.data() as Omit<ReelRecord, 'id'>) }));

        const nextOffset = start + chunkIds.length;
        setSavedOffset(nextOffset);
        setHasMoreSavedReels(nextOffset < ids.length);
        setSavedReels((prev) => {
          if (reset) return loaded;
          const seen = new Set(prev.map((r) => r.id));
          return [...prev, ...loaded.filter((r) => !seen.has(r.id))];
        });
      } finally {
        setLoadingSavedReels(false);
      }
    },
    [devPreview, savedOffset],
  );

  useEffect(() => {
    const onSavedChanged = () => {
      if (contribTab === 'saved') {
        void loadSavedReels(true);
      }
    };
    window.addEventListener('muslimtube:saved-reels-changed', onSavedChanged);
    return () => window.removeEventListener('muslimtube:saved-reels-changed', onSavedChanged);
  }, [contribTab, loadSavedReels]);

  const handleSelectContribTab = (tab: 'posts' | 'reels' | 'saved') => {
    haptics.light();
    setContribTab(tab);
    if (tab === 'reels' && !reelsLoadedRef.current) {
      void loadMyReels(true);
    } else if (tab === 'saved') {
      void loadSavedReels(true);
    }
  };

  const handleSaveName = async () => {
    if (!user || !profile) return;
    const clean = editName.trim();
    if (clean.length < 2 || clean.length > 80) {
      await alert({ title: 'Invalid name', message: 'Please enter 2 to 80 characters.' });
      return;
    }

    setSavingProfile(true);
    try {
      if (!devPreview) {
        await updateDoc(doc(getFirebaseDb(), 'users', user.uid), {
          name: clean,
          age: profile.age,
          country: profile.country,
          countryCode: profile.countryCode,
        });
      }
      setProfile({
        ...profile,
        name: clean,
      });
      haptics.success();
      setEditOpen(false);
      toast({ message: 'Nickname updated', tone: 'success' });
    } catch (err) {
      await alert({
        title: 'Could not update name',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    const ok = await confirm({
      title: 'Delete this post?',
      message: 'This permanently deletes the post and its likes.',
      confirmText: 'Delete',
      destructive: true,
    });
    if (!ok) return;

    try {
      if (devPreview) {
        removeMockPost(postId);
      } else {
        await apiRequest(`/api/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' });
      }
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      haptics.light();
      toast({ message: 'Post deleted', tone: 'success' });
    } catch (err) {
      await alert({
        title: 'Could not delete post',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleSignOut = async () => {
    const ok = await confirm({
      title: 'Log out?',
      message: 'You can sign back in anytime with Google.',
      confirmText: 'Log out',
      destructive: true,
    });
    if (!ok) return;
    await signOut();
  };

  const todayMonIndex = (new Date().getDay() + 6) % 7;
  const weekInitials = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  const renderSection = (sectionId: ProfileSectionId) => {
    if (hiddenSections.has(sectionId)) return null;
    const sectionOrderStyle = { order: customPrefs.sectionOrder.indexOf(sectionId) };

    if (sectionId === 'identity') {
      return (
        <section
          key="identity"
          className="mt-card mt-profile-identity-card"
          style={{ gap: '12px', ...sectionOrderStyle }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '13px', minWidth: 0 }}>
              <Avatar src={profile?.photoURL ?? user?.photoURL} name={profile?.name ?? user?.displayName} size={56} />
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                  {session?.role === 'superadmin' ? (
                    <AuthorBadgeName
                      name={profile?.name ?? user?.displayName ?? 'Member'}
                      role="superadmin"
                      badgeSize={18}
                    />
                  ) : (
                    <>
                      <h1
                        style={{
                          fontSize: '19.5px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {profile?.name ?? user?.displayName ?? 'Member'}
                      </h1>
                      <AuthorBadgeName
                        name=""
                        role={session?.role}
                        badgeSize={18}
                      />
                    </>
                  )}
                </div>
                <p style={{ fontSize: '13px', color: 'var(--text-dim)' }}>
                  {profile?.country ?? ''} {profile?.countryCode ? `(${profile.countryCode})` : ''}
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              <IconButton
                icon="edit"
                label="Edit display name"
                surface
                onClick={() => {
                  setEditName(profile?.name ?? '');
                  setEditOpen(true);
                }}
              />
              <IconButton
                icon="settings"
                label="Settings"
                surface
                onClick={() => {
                  haptics.light();
                  setSettingsOpen(true);
                }}
              />
            </div>
          </div>

          {session?.suspended ? (
            <div>
              <Chip tone="danger">Account Suspended</Chip>
            </div>
          ) : null}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              onClick={() => {
                haptics.light();
                setCustomizeOpen(true);
              }}
            >
              Customize
            </Button>
            <Button variant="danger" size="sm" fullWidth onClick={() => void handleSignOut()}>
              <Icon name="logout" size={16} />
              Log out
            </Button>
          </div>
        </section>
      );
    }

    if (sectionId === 'streak') {
      return (
        <section key="streak" className="mt-card" style={{ gap: '10px', ...sectionOrderStyle }}>
          <div
            aria-label={`${streak.current} day streak, best ${streak.longest}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              padding: '8px 12px',
              borderRadius: '12px',
              background: 'var(--surface-tint)',
              border: '1px solid var(--stroke-hairline)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
              <span
                style={{
                  width: '22px',
                  height: '22px',
                  borderRadius: '7px',
                  background: streak.current > 0 ? 'var(--emerald)' : 'rgba(16, 25, 21, 0.08)',
                  color: streak.current > 0 ? '#ffffff' : 'var(--text-faint)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: 800,
                  flexShrink: 0,
                }}
                aria-hidden="true"
              >
                ★
              </span>
              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--ink)' }}>
                {streak.current}d streak
              </span>
              <span style={{ fontSize: '11.5px', color: 'var(--text-dim)', fontWeight: 600 }}>
                · Best {streak.longest}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
              {streak.weekDays.map((done, i) => {
                const isToday = i === todayMonIndex;
                return (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '2px',
                    }}
                  >
                    <span
                      style={{
                        width: isToday ? '12px' : '7px',
                        height: '7px',
                        borderRadius: '999px',
                        background: done
                          ? 'var(--emerald)'
                          : isToday
                            ? 'rgba(13, 148, 104, 0.28)'
                            : 'rgba(16, 25, 21, 0.12)',
                        boxShadow: isToday && !done ? 'inset 0 0 0 1px var(--emerald-deep)' : 'none',
                      }}
                    />
                    <span
                      style={{
                        fontSize: '8.5px',
                        lineHeight: 1,
                        fontWeight: isToday ? 800 : 600,
                        color: isToday ? 'var(--emerald-deep)' : 'var(--text-faint)',
                      }}
                    >
                      {weekInitials[i]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      );
    }

    if (sectionId === 'shortcuts') {
      return (
        <section
          key="shortcuts"
          className="mt-profile-shortcuts-grid"
          style={sectionOrderStyle}
          aria-label="Quick shortcuts"
        >
          <button
            type="button"
            className="mt-profile-shortcut-btn"
            onClick={() => handleSelectContribTab('saved')}
          >
            <span className="mt-profile-shortcut-icon">
              <Icon name="reels" size={19} />
            </span>
            <span>Saved Reels</span>
          </button>
          <button
            type="button"
            className="mt-profile-shortcut-btn"
            onClick={() => {
              haptics.light();
              setEditName(profile?.name ?? '');
              setEditOpen(true);
            }}
          >
            <span className="mt-profile-shortcut-icon">
              <Icon name="edit" size={19} />
            </span>
            <span>Edit Name</span>
          </button>
          <button
            type="button"
            className="mt-profile-shortcut-btn"
            onClick={() => {
              haptics.light();
              setSettingsOpen(true);
            }}
          >
            <span className="mt-profile-shortcut-icon">
              <Icon name="settings" size={19} />
            </span>
            <span>Settings</span>
          </button>
        </section>
      );
    }

    return null;
  };

  return (
    <div
      ref={rootRef}
      className="mt-page-content mt-page-content--safe-top mt-profile-root"
      data-profile-theme={customPrefs.theme}
    >
      {customPrefs.sectionOrder.map((secId) =>
        secId === 'contributions' ? null : renderSection(secId),
      )}

      {/* My Contributions (rendered in customPrefs order slot cleanly) */}
      {!hiddenSections.has('contributions') ? (
        <section
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            order: customPrefs.sectionOrder.indexOf('contributions'),
          }}
        >
          <div
            className="mt-profile-tablist"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: '6px',
              padding: '4px',
              borderRadius: '14px',
              background: 'var(--surface)',
              border: '1px solid rgba(16, 25, 21, 0.12)',
              boxShadow: 'var(--shadow-sm)',
            }}
            role="tablist"
            aria-label="My contributions"
          >
            <button
              type="button"
              role="tab"
              aria-selected={contribTab === 'posts'}
              onClick={() => handleSelectContribTab('posts')}
              className={contribTab === 'posts' ? 'mt-profile-tab--active' : ''}
              style={{
                minHeight: '40px',
                borderRadius: '10px',
                fontSize: '13px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                background: contribTab === 'posts' ? 'var(--emerald-soft)' : 'transparent',
                color: contribTab === 'posts' ? 'var(--emerald-deep)' : 'var(--text-dim)',
              }}
            >
              <span>My posts</span>
              {posts.length > 0 ? <span style={{ fontSize: '11.5px' }}>({posts.length})</span> : null}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={contribTab === 'reels'}
              onClick={() => handleSelectContribTab('reels')}
              className={contribTab === 'reels' ? 'mt-profile-tab--active' : ''}
              style={{
                minHeight: '40px',
                borderRadius: '10px',
                fontSize: '13px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                background: contribTab === 'reels' ? 'var(--emerald-soft)' : 'transparent',
                color: contribTab === 'reels' ? 'var(--emerald-deep)' : 'var(--text-dim)',
              }}
            >
              <span>My reels</span>
              {myReels.length > 0 ? <span style={{ fontSize: '11.5px' }}>({myReels.length})</span> : null}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={contribTab === 'saved'}
              onClick={() => handleSelectContribTab('saved')}
              className={contribTab === 'saved' ? 'mt-profile-tab--active' : ''}
              style={{
                minHeight: '40px',
                borderRadius: '10px',
                fontSize: '13px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                background: contribTab === 'saved' ? 'var(--emerald-soft)' : 'transparent',
                color: contribTab === 'saved' ? 'var(--emerald-deep)' : 'var(--text-dim)',
              }}
            >
              <span>Saved Reels</span>
            </button>
          </div>

        {optimisticUploads.map((item) => (
          <div key={item.localId} className="mt-card" style={{ padding: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <img
                src={item.previewUrl}
                alt=""
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '10px',
                  objectFit: 'cover',
                  flexShrink: 0,
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Chip tone={item.status === 'error' ? 'danger' : 'warning'}>
                    {item.status === 'error' ? 'Failed' : 'Pending approval'}
                  </Chip>
                </div>
                <p
                  style={{
                    marginTop: '4px',
                    fontSize: '13.5px',
                    color: 'var(--text-dim)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.caption || 'Photo upload'}
                </p>
              </div>
              {item.status === 'uploading' ? (
                <ProgressRing percent={item.progress} />
              ) : (
                <div style={{ display: 'flex', gap: '6px' }}>
                  <Button size="sm" variant="secondary" onClick={() => retryUpload(item.localId)}>
                    Retry
                  </Button>
                  <IconButton
                    icon="trash"
                    label="Discard failed upload"
                    onClick={() => discardUpload(item.localId)}
                  />
                </div>
              )}
            </div>
          </div>
        ))}

        {contribTab === 'reels' ? (
          loadingReels ? (
            <div className="mt-card">
              <Skeleton width="100%" height={76} radius={12} />
            </div>
          ) : myReels.length === 0 ? (
            <div className="mt-card" style={{ textAlign: 'center', padding: '24px' }}>
              <p style={{ fontSize: '14px', color: 'var(--text-dim)' }}>
                YouTube Shorts you submit will appear here with approval status.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {myReels.map((reel) => {
                const statusVal = reel.status ?? (reel.active ? 'approved' : 'pending');
                const rTone =
                  statusVal === 'approved'
                    ? 'emerald'
                    : statusVal === 'rejected'
                      ? 'danger'
                      : 'warning';
                const rLabel =
                  statusVal === 'approved'
                    ? 'Approved'
                    : statusVal === 'rejected'
                      ? 'Rejected'
                      : 'Pending';

                return (
                  <article
                    key={reel.id}
                    className="mt-card"
                    style={{
                      padding: '14px',
                      gap: '10px',
                      border: '1px solid rgba(16, 25, 21, 0.14)',
                      boxShadow: '0 2px 8px rgba(10, 20, 16, 0.06)',
                      cursor: statusVal === 'approved' ? 'pointer' : 'default',
                    }}
                    onClick={() => {
                      if (statusVal === 'approved') {
                        setPreviewReel(reel);
                      }
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        paddingBottom: '8px',
                        borderBottom: '1px solid var(--stroke-hairline)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <Chip tone={rTone}>{rLabel}</Chip>
                        <Chip>Short · {reel.durationSec}s</Chip>
                        <span style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 500 }}>
                          {formatRelativeTime(reel.createdAt)}
                        </span>
                      </div>
                      <Icon name="chevron-right" size={16} style={{ color: 'var(--text-faint)' }} />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <img
                        src={reel.thumbnailUrl}
                        alt={reel.title}
                        loading="lazy"
                        decoding="async"
                        style={{
                          width: '58px',
                          height: '78px',
                          borderRadius: '10px',
                          objectFit: 'cover',
                          flexShrink: 0,
                          border: '1px solid rgba(16, 25, 21, 0.16)',
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '14px',
                            fontWeight: 700,
                            color: 'var(--ink)',
                            lineHeight: 1.35,
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {reel.title}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '3px' }}>
                          {(reel.submittedByRole === 'superadmin' || session?.role === 'superadmin'
                            ? 'MuslimTube'
                            : reel.submittedByName?.trim() || 'You')}{' '}
                          · {reel.durationSec}s
                        </div>
                        {reel.caption ? (
                          <div
                            style={{
                              fontSize: '12.5px',
                              color: 'var(--ink)',
                              marginTop: '4px',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            “{reel.caption}”
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {statusVal === 'rejected' && reel.rejectReason ? (
                      <div
                        style={{
                          fontSize: '12px',
                          fontWeight: 600,
                          color: 'var(--danger)',
                          background: 'var(--danger-soft)',
                          padding: '6px 10px',
                          borderRadius: '8px',
                        }}
                      >
                        Reason: {reel.rejectReason}
                      </div>
                    ) : null}
                  </article>
                );
              })}

              {hasMoreReels ? (
                <div style={{ paddingBlock: '6px', textAlign: 'center' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={loadingMoreReels}
                    onClick={() => void loadMyReels(false)}
                  >
                    Load more
                  </Button>
                </div>
              ) : null}
            </div>
          )
        ) : contribTab === 'saved' ? (
          loadingSavedReels ? (
            <div className="mt-card">
              <Skeleton width="100%" height={76} radius={12} />
            </div>
          ) : savedReels.length === 0 ? (
            <div className="mt-card" style={{ textAlign: 'center', padding: '24px' }}>
              <p style={{ fontSize: '14px', color: 'var(--text-dim)' }}>
                No saved Reels yet. Tap the options button on any Reel and choose Save Reel.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {savedReels.map((reel) => (
                <article
                  key={reel.id}
                  className="mt-card"
                  style={{
                    padding: '14px',
                    gap: '10px',
                    border: '1px solid rgba(16, 25, 21, 0.14)',
                    boxShadow: '0 2px 8px rgba(10, 20, 16, 0.06)',
                  }}
                >
                  <div
                    style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}
                    onClick={() => setPreviewReel(reel)}
                  >
                    <img
                      src={reel.thumbnailUrl}
                      alt={reel.title}
                      loading="lazy"
                      decoding="async"
                      style={{
                        width: '58px',
                        height: '78px',
                        borderRadius: '10px',
                        objectFit: 'cover',
                        flexShrink: 0,
                        border: '1px solid rgba(16, 25, 21, 0.16)',
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: '14px',
                          fontWeight: 700,
                          color: 'var(--ink)',
                          lineHeight: 1.35,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {reel.title}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '3px' }}>
                        {reel.submittedByRole === 'superadmin'
                          ? 'MuslimTube'
                          : reel.submittedByName?.trim() || 'MuslimTube Member'}{' '}
                        · {reel.durationSec}s
                      </div>
                      {reel.caption ? (
                        <div
                          style={{
                            fontSize: '12.5px',
                            color: 'var(--ink)',
                            marginTop: '4px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          &ldquo;{reel.caption}&rdquo;
                        </div>
                      ) : null}
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSavedReel(reel.id);
                        setSavedReels((prev) => prev.filter((r) => r.id !== reel.id));
                        haptics.light();
                        toast({ message: 'Removed from saved Reels', tone: 'info' });
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </article>
              ))}

              {hasMoreSavedReels ? (
                <div style={{ paddingBlock: '6px', textAlign: 'center' }}>
                  <Button variant="secondary" size="sm" onClick={() => void loadSavedReels(false)}>
                    Load more
                  </Button>
                </div>
              ) : null}
            </div>
          )
        ) : loading ? (
          <div className="mt-card">
            <Skeleton width="100%" height={76} radius={12} />
          </div>
        ) : posts.length === 0 && optimisticUploads.length === 0 ? (
          <div className="mt-card" style={{ textAlign: 'center', padding: '24px' }}>
            <p style={{ fontSize: '14px', color: 'var(--text-dim)' }}>
              Your uploaded posts and approval status will appear here.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {posts.map((post) => {
              const isTextPost = post.postType === 'text';
              const hasPublicId =
                typeof post.publicId === 'string' && post.publicId.trim().length > 0 && !post.publicId.includes('..');
              let thumbUrl = post.imageUrl || '';
              if (!isTextPost && !devPreview && post.imageUrl && !post.imageUrl.startsWith('data:') && env.cloudinaryCloudName && hasPublicId) {
                try {
                  thumbUrl = buildCloudinaryDeliveryUrl(env.cloudinaryCloudName, post.publicId, 480, false);
                } catch {
                  thumbUrl = post.imageUrl || '';
                }
              }

              const chipTone =
                post.status === 'approved'
                  ? 'emerald'
                  : post.status === 'rejected'
                    ? 'danger'
                    : 'warning';
              const statusLabel =
                post.status === 'approved'
                  ? 'Approved'
                  : post.status === 'rejected'
                    ? 'Rejected'
                    : 'Pending';

              const textSnippet = (post.textContent || post.caption || '').trim();
              const isArabicSnippet =
                isTextPost && !hasUrduSpecificChars(textSnippet) && hasArabicScript(textSnippet);
              const commentCount = typeof post.commentCount === 'number' ? post.commentCount : 0;

              return (
                <article
                  key={post.id}
                  className="mt-card"
                  style={{
                    padding: '15px',
                    gap: '12px',
                    border: '1px solid rgba(16, 25, 21, 0.14)',
                    boxShadow: '0 2px 8px rgba(10, 20, 16, 0.06)',
                    cursor: 'pointer',
                  }}
                  onClick={() => setViewerPost({ ...post, authorRole: post.authorRole ?? session?.role })}
                >
                  {/* Top row with clear divider */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      paddingBottom: '9px',
                      borderBottom: '1px solid var(--stroke-hairline)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <Chip tone={chipTone}>{statusLabel}</Chip>
                      {isTextPost ? <Chip>Text</Chip> : <Chip>Photo</Chip>}
                      <span style={{ fontSize: '12px', color: 'var(--text-dim)', fontWeight: 500 }}>
                        {formatRelativeTime(post.createdAt)}
                      </span>
                      {commentCount > 0 ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            fontSize: '11.5px',
                            color: 'var(--text-dim)',
                            fontWeight: 600,
                          }}
                        >
                          <Icon name="comment" size={13} />
                          {commentCount}
                        </span>
                      ) : null}
                    </div>
                    <IconButton
                      icon="trash"
                      label="Delete post"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeletePost(post.id);
                      }}
                    />
                  </div>

                  {/* Content preview row */}
                  {isTextPost ? (
                    <div
                      dir="auto"
                      style={{
                        padding: '11px 13px',
                        borderRadius: '10px',
                        background: '#fafbf9',
                        border: '1px solid var(--stroke-hairline)',
                        borderTop: '2px solid rgba(13, 148, 104, 0.35)',
                        fontFamily: isArabicSnippet ? 'var(--font-arabic)' : 'var(--font-multi)',
                        fontSize: isArabicSnippet ? '17px' : '14px',
                        lineHeight: isArabicSnippet ? 1.88 : 1.55,
                        color: 'var(--ink)',
                        display: '-webkit-box',
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        textAlign: 'start',
                        unicodeBidi: 'plaintext',
                      }}
                    >
                      {textSnippet || 'Text post'}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <img
                        src={thumbUrl}
                        alt={post.caption || 'Uploaded photo'}
                        loading="lazy"
                        decoding="async"
                        style={{
                          width: '68px',
                          height: '68px',
                          borderRadius: '10px',
                          objectFit: 'cover',
                          flexShrink: 0,
                          background: 'var(--surface-tint)',
                          border: '1px solid rgba(16, 25, 21, 0.16)',
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p
                          dir="auto"
                          style={{
                            fontSize: '14px',
                            lineHeight: 1.45,
                            color: post.caption ? 'var(--ink)' : 'var(--text-faint)',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {post.caption || 'No caption added'}
                        </p>
                      </div>
                    </div>
                  )}

                  {post.status === 'rejected' && post.rejectReason ? (
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--danger)',
                        background: 'var(--danger-soft)',
                        padding: '6px 10px',
                        borderRadius: '8px',
                      }}
                    >
                      Reason: {post.rejectReason}
                    </div>
                  ) : null}
                </article>
              );
            })}

            {hasMore ? (
              <div style={{ paddingBlock: '6px', textAlign: 'center' }}>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={loadingMore}
                  onClick={() => void loadMyPosts(false)}
                >
                  Load more
                </Button>
              </div>
            ) : null}
          </div>
        )}
        </section>
      ) : null}

      {/* Profile Style & Layout Customizer */}
      <BottomSheet open={customizeOpen} onClose={() => setCustomizeOpen(false)} title="Customize profile">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--ink)' }}>
              Button &amp; card style
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {PROFILE_THEME_OPTIONS.map((opt) => {
                const active = customPrefs.theme === opt.id;
                const swatch =
                  opt.id === 'toy'
                    ? 'linear-gradient(135deg, #d1fae5 0%, #93c5fd 55%, #fde047 100%)'
                    : opt.id === 'liquid'
                      ? 'linear-gradient(135deg, #f3f7f5 0%, #dce4e0 100%)'
                      : opt.id === 'royal'
                        ? 'linear-gradient(135deg, #071913 0%, #eab308 100%)'
                        : 'linear-gradient(135deg, #ffffff 0%, #d1fae5 100%)';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      haptics.light();
                      setProfileTheme(opt.id);
                    }}
                    style={{
                      textAlign: 'start',
                      padding: '10px 12px',
                      borderRadius: opt.id === 'toy' ? '15px' : '12px',
                      borderTopWidth: active ? '2px' : '1px',
                      borderRightWidth: active ? '2px' : '1px',
                      borderLeftWidth: active ? '2px' : '1px',
                      borderBottomWidth: opt.id === 'toy' ? '4px' : active ? '2px' : '1px',
                      borderStyle: 'solid',
                      borderColor: active ? 'var(--emerald)' : 'var(--stroke)',
                      background: active ? 'var(--mint)' : 'var(--surface-tint)',
                      color: active ? 'var(--emerald-deep)' : 'var(--ink)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                      <span style={{ fontSize: '13.5px', fontWeight: 800 }}>{opt.label}</span>
                      <span
                        aria-hidden="true"
                        style={{
                          width: '16px',
                          height: '16px',
                          borderRadius: '999px',
                          background: swatch,
                          border: '1px solid rgba(16, 25, 21, 0.16)',
                          flexShrink: 0,
                        }}
                      />
                    </div>
                    <div style={{ fontSize: '11.5px', opacity: 0.78 }}>{opt.tagline}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--ink)' }}>
              Sections order &amp; visibility
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {customPrefs.sectionOrder.map((secId, idx) => {
                const meta = PROFILE_SECTION_META[secId];
                const isHidden = hiddenSections.has(secId);
                return (
                  <div
                    key={secId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '12px',
                      background: 'var(--surface-tint)',
                      border: '1px solid var(--stroke)',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--ink)' }}>
                        {meta.label}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-dim)' }}>
                        {meta.description}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                      <button
                        type="button"
                        aria-label={`Move ${meta.label} up`}
                        disabled={idx === 0}
                        onClick={() => {
                          haptics.light();
                          moveProfileSection(secId, -1);
                        }}
                        style={{
                          width: '30px',
                          height: '30px',
                          borderRadius: '8px',
                          background: 'var(--surface)',
                          border: '1px solid var(--stroke)',
                          fontSize: '11px',
                          fontWeight: 700,
                        }}
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${meta.label} down`}
                        disabled={idx === customPrefs.sectionOrder.length - 1}
                        onClick={() => {
                          haptics.light();
                          moveProfileSection(secId, 1);
                        }}
                        style={{
                          width: '30px',
                          height: '30px',
                          borderRadius: '8px',
                          background: 'var(--surface)',
                          border: '1px solid var(--stroke)',
                          fontSize: '11px',
                          fontWeight: 700,
                        }}
                      >
                        ▼
                      </button>
                      {!meta.required ? (
                        <button
                          type="button"
                          onClick={() => {
                            haptics.light();
                            toggleProfileSection(secId);
                          }}
                          style={{
                            minHeight: '30px',
                            paddingInline: '8px',
                            borderRadius: '8px',
                            background: isHidden ? 'var(--surface)' : 'var(--emerald-soft)',
                            color: isHidden ? 'var(--text-dim)' : 'var(--emerald-deep)',
                            border: '1px solid var(--stroke)',
                            fontSize: '11.5px',
                            fontWeight: 700,
                          }}
                        >
                          {isHidden ? 'Show' : 'Shown'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              haptics.light();
              resetProfileCustomization();
            }}
          >
            Reset Profile layout
          </Button>
        </div>
      </BottomSheet>

      {/* Edit display name ONLY */}
      <BottomSheet open={editOpen} onClose={() => setEditOpen(false)} title="Edit display name">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <Input
            label="Display nickname"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            maxLength={80}
            autoFocus
          />
          <p style={{ fontSize: '12.5px', color: 'var(--text-dim)', lineHeight: 1.45 }}>
            Only your display nickname can be changed here. Your Google-verified account name remains
            recorded for moderation integrity.
          </p>
          <Button variant="primary" fullWidth loading={savingProfile} onClick={() => void handleSaveName()}>
            Save name
          </Button>
        </div>
      </BottomSheet>

      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenLegal={(docType) => setLegalDoc(docType)}
      />

      <LegalDocumentSheet docType={legalDoc} onClose={() => setLegalDoc(null)} />

      <Suspense fallback={null}>
        {viewerPost ? (
          <ImageViewer
            post={viewerPost}
            onClose={() => setViewerPost(null)}
            onOpenComments={(p) => setCommentsPost(p)}
          />
        ) : null}
      </Suspense>

      <CommentsSheet
        post={commentsPost}
        onClose={() => setCommentsPost(null)}
        onCommentCountChange={(postId, nextCount) => {
          setPosts((prev) =>
            prev.map((p) => (p.id === postId ? { ...p, commentCount: nextCount } : p)),
          );
          setViewerPost((prev) =>
            prev && prev.id === postId ? { ...prev, commentCount: nextCount } : prev,
          );
        }}
      />

      {/* In-app Saved / My Reel preview modal (never leaves the app to YouTube) */}
      {previewReel ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewReel.title}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 92,
            background: 'rgba(8, 14, 11, 0.92)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewReel(null);
          }}
        >
          <div style={{ width: '100%', maxWidth: '380px', display: 'flex', justifyContent: 'flex-end', marginBottom: '10px' }}>
            <IconButton
              icon="close"
              label="Close Reel player"
              onClick={() => setPreviewReel(null)}
              style={{ color: '#fff', background: 'rgba(255,255,255,0.16)' }}
            />
          </div>
          <div
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: '380px',
              aspectRatio: '9 / 16',
              maxHeight: '76dvh',
              borderRadius: '22px',
              overflow: 'hidden',
              background: '#0c1410',
              border: '1px solid rgba(255,255,255,0.2)',
            }}
          >
            <VideoSurface
              youtubeId={previewReel.youtubeId}
              active
              preload={false}
              muted={false}
              loopSingle
              mode="direct"
              onState={() => undefined}
              onError={() => toast('Unable to load this Reel right now.')}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
