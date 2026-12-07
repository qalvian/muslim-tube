import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  REJECT_REASONS,
  formatRelativeTime,
  matchesSearchFields,
  parseUniversalSearchQuery,
  resolveParagraphDir,
  toPostSearchFields,
  type AdminSortOrder,
  type AppPublicConfig,
  type PostRecord,
  type PostStatus,
  type SearchMeta,
} from '@muslimtube/shared';
import {
  AuthorBadgeName,
  Avatar,
  Button,
  Chip,
  CopyCodeChip,
  Icon,
  Skeleton,
  UniversalSearchBar,
  type QuickFilterOption,
} from '@/design/components';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
import { useAdminDeepSearch } from '@/features/shared/useAdminDeepSearch';
import { getCachedSection, invalidateAdminCache, setCachedSection } from '@/lib/adminCache';
import { adminApi } from '@/lib/api';
import { mockPosts } from '@/lib/devPreview';
import { isDevPreviewEnabled, validateAdminEnv } from '@/lib/env';
import { useDialog } from '@/overlays';
import { StaffPostUploadSheet } from './StaffPostUploadSheet';

const PAGE_SIZE = 8;

const POST_QUICK_FILTERS: QuickFilterOption[] = [
  { label: 'Photo', token: 'type:photo' },
  { label: 'Text', token: 'type:text' },
  { label: 'Pinned', token: 'status:pinned' },
  { label: 'Superadmin', token: 'type:superadmin' },
];

export default function PostsSection() {
  const { user } = useAdminAuth();
  const { sheet, confirm, toast, alert } = useDialog();
  const devPreview = isDevPreviewEnabled();
  const perms = user?.permissions;
  const canCreate = user?.role === 'superadmin' || perms?.canCreatePosts;
  const canModerate = user?.role === 'superadmin' || perms?.canModeratePosts;
  const canDelete = user?.role === 'superadmin' || perms?.canDeletePosts;
  const canPin = user?.role === 'superadmin' || perms?.canManagePopups;

  const [statusFilter, setStatusFilter] = useState<PostStatus>('pending');
  const [sortOrder, setSortOrder] = useState<AdminSortOrder>('asc');
  const [pinnedPostIds, setPinnedPostIds] = useState<string[]>([]);
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const lastCreatedAtRef = useRef<number | null>(null);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const fetchDeepPosts = useCallback(
    async ({
      q,
      deepBefore,
      sortOrder: dir,
    }: {
      q: string;
      deepBefore?: number;
      sortOrder: AdminSortOrder;
    }) => {
      const beforeParam = deepBefore !== undefined ? `&deepBefore=${encodeURIComponent(String(deepBefore))}` : '';
      const res = await adminApi<{ posts: PostRecord[]; searchMeta?: SearchMeta }>(
        `/api/admin/posts?status=${encodeURIComponent(statusFilter)}&sort=${dir}&q=${encodeURIComponent(q)}${beforeParam}`,
      );
      return { items: res.posts ?? [], searchMeta: res.searchMeta };
    },
    [statusFilter],
  );

  const deepSearch = useAdminDeepSearch<PostRecord>({
    fetchPage: fetchDeepPosts,
    getKey: (p) => p.id,
    sortOrder,
    devPreview,
    onError: (err) => {
      void alert({
        title: 'Search failed',
        message: err instanceof Error ? err.message : 'Could not search posts.',
      });
    },
  });

  const loadPosts = useCallback(
    async (reset = true) => {
      if (devPreview) {
        setPosts(mockPosts.filter((p) => p.status === statusFilter));
        setLoading(false);
        setHasMore(false);
        setSelectedIds(new Set());
        setFocusedIndex(0);
        return;
      }

      const cacheKey = `posts:${statusFilter}:${sortOrder}`;
      if (reset) {
        const cached = getCachedSection<{ posts: PostRecord[]; hasMore: boolean }>(cacheKey);
        if (cached) {
          setPosts(cached.posts);
          setHasMore(cached.hasMore);
          lastCreatedAtRef.current =
            cached.posts.length > 0 ? cached.posts[cached.posts.length - 1].createdAt ?? null : null;
          setLoading(false);
          return;
        }
        lastCreatedAtRef.current = null;
        setLoading(true);
      }

      if (!reset && loadingMoreRef.current) return;
      if (!reset) {
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }

      try {
        setErrorMsg(null);
        const cursor = !reset && lastCreatedAtRef.current !== null ? `&before=${lastCreatedAtRef.current}` : '';
        const res = await adminApi<{ posts: PostRecord[]; hasMore: boolean }>(
          `/api/admin/posts?status=${encodeURIComponent(statusFilter)}&sort=${sortOrder}&limit=${PAGE_SIZE}${cursor}`,
        );
        const rows = res.posts ?? [];
        if (rows.length > 0) {
          lastCreatedAtRef.current = rows[rows.length - 1].createdAt ?? null;
        } else if (reset) {
          lastCreatedAtRef.current = null;
        }
        const moreAvail = res.hasMore === true;
        setHasMore(moreAvail);
        setPosts((prev) => {
          const next = reset
            ? rows
            : [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))];
          setCachedSection(cacheKey, { posts: next, hasMore: moreAvail });
          return next;
        });
      } catch (err) {
        if (import.meta.env.DEV) {
          console.error('[PostsSection] Failed to load posts:', err);
        }
        setErrorMsg(err instanceof Error ? err.message : 'Could not load posts.');
      } finally {
        loadingMoreRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [devPreview, sortOrder, statusFilter],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadPosts(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadPosts]);

  useEffect(() => {
    if (!canPin || devPreview) return;
    const { env } = validateAdminEnv();
    void fetch(`${env.apiBaseUrl}/api/app-config`)
      .then((r) => (r.ok ? (r.json() as Promise<AppPublicConfig>) : null))
      .then((cfg) => {
        if (!cfg) return;
        const nextIds =
          Array.isArray(cfg.pinnedPostIds) && cfg.pinnedPostIds.length > 0
            ? cfg.pinnedPostIds
            : cfg.pinnedPostId
              ? [cfg.pinnedPostId]
              : [];
        setPinnedPostIds(nextIds);
      })
      .catch(() => {});
  }, [canPin, devPreview]);

  const handleTogglePin = async (post: PostRecord) => {
    const isCurrentlyPinned = pinnedPostIds.includes(post.id);
    try {
      if (!devPreview) {
        const updated = await adminApi<AppPublicConfig>('/api/admin/pin', {
          method: 'POST',
          body: { targetType: 'post', targetId: post.id, action: 'toggle' },
        });
        const nextIds =
          Array.isArray(updated.pinnedPostIds) && updated.pinnedPostIds.length > 0
            ? updated.pinnedPostIds
            : updated.pinnedPostId
              ? [updated.pinnedPostId]
              : [];
        setPinnedPostIds(nextIds);
      } else {
        setPinnedPostIds((prev) =>
          isCurrentlyPinned ? prev.filter((id) => id !== post.id) : [...prev, post.id],
        );
      }
      toast({
        message: isCurrentlyPinned ? 'Post removed from pinned list' : 'Post pinned to top of Home',
        tone: 'success',
      });
    } catch (err) {
      await alert({
        title: 'Pin failed',
        message: err instanceof Error ? err.message : 'Could not update pinned post.',
      });
    }
  };

  // Auto-preload next batch when scrolling near the end in Admin Posts
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMoreRef.current) {
          void loadPosts(false);
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadPosts, posts.length]);

  const moderateSingle = useCallback(
    async (post: PostRecord, decision: 'approved' | 'rejected', reason?: string) => {
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      deepSearch.removeServerItem(post.id);
      try {
        await adminApi(`/api/posts/${encodeURIComponent(post.id)}/moderate`, {
          method: 'POST',
          body: { decision, reason },
        });
        invalidateAdminCache('posts:');
        toast({
          message: decision === 'approved' ? 'Post approved' : `Post rejected (${reason ?? 'Other'})`,
          tone: decision === 'approved' ? 'success' : 'info',
        });
      } catch (err) {
        setPosts((prev) => [post, ...prev]);
        await alert({
          title: 'Moderation failed',
          message: err instanceof Error ? err.message : 'Please try again.',
        });
      }
    },
    [alert, deepSearch, toast],
  );

  const handleRejectPrompt = useCallback(
    async (post: PostRecord) => {
      const idx = await sheet({
        title: 'Reject reason',
        message: `Post by ${post.authorName}`,
        actions: [...REJECT_REASONS],
        destructiveIndex: 0,
      });
      if (idx === null) return;
      await moderateSingle(post, 'rejected', REJECT_REASONS[idx]);
    },
    [moderateSingle, sheet],
  );

  const handleDeletePost = async (post: PostRecord) => {
    const ok = await confirm({
      title: 'Delete this post?',
      message: 'Removes Firestore record, Cloudinary photo, and likes.',
      confirmText: 'Delete',
      destructive: true,
    });
    if (!ok) return;

    try {
      await adminApi(`/api/posts/${encodeURIComponent(post.id)}`, { method: 'DELETE' });
      invalidateAdminCache('posts:');
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      deepSearch.removeServerItem(post.id);
      toast({ message: 'Post deleted', tone: 'success' });
    } catch (err) {
      await alert({
        title: 'Delete failed',
        message: err instanceof Error ? err.message : 'Could not delete post.',
      });
    }
  };

  const activeSourcePosts = deepSearch.serverItems ?? posts;

  const filteredPosts = useMemo(() => {
    const parsed = parseUniversalSearchQuery(deepSearch.searchText);
    const list = activeSourcePosts.filter((p) =>
      matchesSearchFields(
        parsed,
        toPostSearchFields(p, { isPinned: pinnedPostIds.includes(p.id) }),
      ),
    );
    return [...list].sort((a, b) =>
      sortOrder === 'asc' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    );
  }, [activeSourcePosts, deepSearch.searchText, pinnedPostIds, sortOrder]);

  // Keyboard shortcuts in pending queue: A approve, R reject, ArrowUp / ArrowDown
  useEffect(() => {
    if (statusFilter !== 'pending' || filteredPosts.length === 0) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        setFocusedIndex((i) => Math.min(filteredPosts.length - 1, i + 1));
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        setFocusedIndex((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const target = filteredPosts[focusedIndex];
        if (target) void moderateSingle(target, 'approved');
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        const target = filteredPosts[focusedIndex];
        if (target) void handleRejectPrompt(target);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filteredPosts, focusedIndex, handleRejectPrompt, moderateSingle, statusFilter]);

  const handleBulkDecision = async (decision: 'approved' | 'rejected' | 'delete') => {
    const chosen = filteredPosts.filter((p) => selectedIds.has(p.id));
    if (chosen.length === 0) return;

    let reason: string | undefined;
    if (decision === 'rejected') {
      const idx = await sheet({
        title: `Reject ${chosen.length} post${chosen.length === 1 ? '' : 's'}`,
        actions: [...REJECT_REASONS],
      });
      if (idx === null) return;
      reason = REJECT_REASONS[idx];
    } else if (decision === 'delete') {
      const ok = await confirm({
        title: `Delete ${chosen.length} selected post${chosen.length === 1 ? '' : 's'}?`,
        message: 'This permanently deletes the posts, their photos, and comments.',
        confirmText: `Delete (${chosen.length})`,
        destructive: true,
      });
      if (!ok) return;
    }

    setBulkBusy(true);
    try {
      const ids = chosen.map((c) => c.id);
      if (!devPreview) {
        for (let i = 0; i < ids.length; i += 50) {
          await adminApi('/api/posts/bulk', {
            method: 'POST',
            body: { action: decision, ids: ids.slice(i, i + 50), ...(reason ? { reason } : {}) },
          });
        }
      }
      const idSet = new Set(ids);
      invalidateAdminCache('posts:');
      setPosts((prev) => prev.filter((p) => !idSet.has(p.id)));
      ids.forEach((id) => deepSearch.removeServerItem(id));
      setSelectedIds(new Set());
      toast({
        message:
          decision === 'delete'
            ? `Deleted ${chosen.length} post${chosen.length === 1 ? '' : 's'}`
            : decision === 'approved'
              ? `Approved ${chosen.length} post${chosen.length === 1 ? '' : 's'}`
              : `Rejected ${chosen.length} post${chosen.length === 1 ? '' : 's'}`,
        tone: 'success',
      });
    } catch (err) {
      await alert({
        title: 'Bulk action failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkPin = async () => {
    const chosen = filteredPosts.filter((p) => selectedIds.has(p.id));
    if (chosen.length === 0) return;
    const merged = Array.from(new Set([...pinnedPostIds, ...chosen.map((c) => c.id)])).slice(0, 15);
    setBulkBusy(true);
    try {
      if (!devPreview) {
        const updated = await adminApi<AppPublicConfig>('/api/admin/app-config', {
          method: 'PATCH',
          body: {
            section: 'pins',
            pinnedPostIds: merged,
            pinnedPostId: merged[0] ?? null,
          },
        });
        setPinnedPostIds(updated.pinnedPostIds ?? merged);
      } else {
        setPinnedPostIds(merged);
      }
      setSelectedIds(new Set());
      toast({ message: `Pinned ${chosen.length} post${chosen.length === 1 ? '' : 's'}`, tone: 'success' });
    } catch (err) {
      await alert({
        title: 'Bulk pin failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const showSelectionTools = Boolean(canModerate || canDelete || canPin);
  const allVisibleSelected =
    filteredPosts.length > 0 && filteredPosts.every((r) => selectedIds.has(r.id));

  return (
    <div className="adm-stack">
      <div className="adm-page-head">
        <div>
          <h1 className="adm-page-title">Posts</h1>
          <p className="adm-page-sub">
            Review community uploads (oldest pending first). Shortcuts: <strong>A</strong> approve,{' '}
            <strong>R</strong> reject, <strong>↑/↓</strong> navigate.
          </p>
        </div>
        {canCreate ? (
          <Button variant="primary" size="sm" onClick={() => setUploadOpen(true)}>
            <Icon name="plus" size={18} />
            Create post
          </Button>
        ) : null}
      </div>

      <div className="adm-card">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div className="adm-tab-strip">
            {(['pending', 'approved', 'rejected'] as const).map((status) => (
              <button
                key={status}
                type="button"
                className={`adm-tab-btn ${statusFilter === status ? 'adm-tab-btn--active' : ''}`}
                onClick={() => {
                  setLoading(true);
                  setSelectedIds(new Set());
                  setFocusedIndex(0);
                  deepSearch.resetDeepSearch();
                  setSortOrder(status === 'pending' ? 'asc' : 'desc');
                  setStatusFilter(status);
                }}
              >
                {status.charAt(0).toUpperCase() + status.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <UniversalSearchBar
          value={deepSearch.searchText}
          onChange={deepSearch.setSearchText}
          sortOrder={sortOrder}
          onSortOrderChange={(nextDir) => {
            setSortOrder(nextDir);
            if (deepSearch.activeServerQuery) {
              void deepSearch.triggerDeepSearch(deepSearch.activeServerQuery, nextDir);
            }
          }}
          placeholder="Search UID, post ID, author email, name, caption, text, or uid: id: email: after:"
          localCount={filteredPosts.length}
          loadedCount={activeSourcePosts.length}
          quickFilters={POST_QUICK_FILTERS}
          supportsDeepSearch={!devPreview}
          searching={deepSearch.searching}
          digging={deepSearch.digging}
          activeServerQuery={deepSearch.activeServerQuery}
          searchMeta={deepSearch.searchMeta}
          onDeepSearch={() => void deepSearch.triggerDeepSearch()}
          onDigDeeper={() => void deepSearch.triggerDigDeeper()}
          onClearSearch={deepSearch.resetDeepSearch}
        />

        {showSelectionTools && filteredPosts.length > 0 ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 14px',
              borderRadius: '14px',
              background: selectedIds.size > 0 ? 'var(--mint)' : 'var(--surface-tint)',
              border: '1px solid var(--stroke)',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '13.5px', color: 'var(--ink)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={(e) => {
                  if (e.target.checked) {
                    setSelectedIds(new Set(filteredPosts.map((p) => p.id)));
                  } else {
                    setSelectedIds(new Set());
                  }
                }}
                style={{ width: 18, height: 18, accentColor: 'var(--emerald)' }}
              />
              <span>
                {selectedIds.size > 0
                  ? `${selectedIds.size} selected (of ${filteredPosts.length})`
                  : `Select all shown (${filteredPosts.length})`}
              </span>
            </label>
            {selectedIds.size > 0 ? (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {canModerate && statusFilter !== 'approved' ? (
                  <Button size="sm" variant="primary" loading={bulkBusy} onClick={() => void handleBulkDecision('approved')}>
                    Approve ({selectedIds.size})
                  </Button>
                ) : null}
                {canModerate && statusFilter !== 'rejected' ? (
                  <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => void handleBulkDecision('rejected')}>
                    Reject ({selectedIds.size})
                  </Button>
                ) : null}
                {canPin && statusFilter === 'approved' ? (
                  <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => void handleBulkPin()}>
                    <Icon name="pin" size={14} />
                    Pin ({selectedIds.size})
                  </Button>
                ) : null}
                {canDelete ? (
                  <Button size="sm" variant="danger" loading={bulkBusy} onClick={() => void handleBulkDecision('delete')}>
                    <Icon name="trash" size={14} />
                    Delete ({selectedIds.size})
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
                  Clear
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <Skeleton width="100%" height={200} radius={16} />
        ) : errorMsg ? (
          <div style={{ paddingBlock: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <p style={{ fontSize: '14px', color: 'var(--danger)', overflowWrap: 'anywhere' }}>
              {errorMsg}
            </p>
            <div>
              <Button size="sm" variant="secondary" onClick={() => void loadPosts(true)}>
                Retry
              </Button>
            </div>
          </div>
        ) : filteredPosts.length === 0 ? (
          <p style={{ fontSize: '14px', color: 'var(--text-dim)', paddingBlock: '12px' }}>
            No {statusFilter} posts right now.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {filteredPosts.map((post, idx) => {
              const isFocused = statusFilter === 'pending' && idx === focusedIndex;
              const isSelected = selectedIds.has(post.id);
              const pinIndex = pinnedPostIds.indexOf(post.id);
              return (
                <article
                  key={post.id}
                  onClick={() => setFocusedIndex(idx)}
                  style={{
                    display: 'flex',
                    gap: '14px',
                    padding: '14px',
                    borderRadius: 'var(--r-card)',
                    border: isFocused ? '2px solid var(--emerald)' : '1px solid var(--stroke)',
                    background: 'var(--surface)',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  {showSelectionTools ? (
                    <input
                      type="checkbox"
                      aria-label={`Select post by ${post.authorName}`}
                      checked={isSelected}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(post.id);
                          else next.delete(post.id);
                          return next;
                        });
                      }}
                      style={{ width: 20, height: 20, accentColor: 'var(--emerald)' }}
                    />
                  ) : null}

                  {post.postType === 'text' ? (
                    <div
                      aria-hidden="true"
                      style={{
                        width: '96px',
                        height: '96px',
                        borderRadius: '14px',
                        background: 'var(--emerald-soft)',
                        border: '1px solid rgba(13, 148, 104, 0.2)',
                        color: 'var(--emerald-deep)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: '22px',
                        flexShrink: 0,
                      }}
                    >
                      <span>Aa</span>
                      <span style={{ fontSize: '11px', fontWeight: 700 }}>TEXT</span>
                    </div>
                  ) : (
                    <img
                      src={post.imageUrl}
                      alt={post.caption || 'Submission'}
                      style={{
                        width: '96px',
                        height: '96px',
                        borderRadius: '14px',
                        objectFit: 'cover',
                        background: 'var(--surface-tint)',
                        flexShrink: 0,
                      }}
                    />
                  )}

                  <div style={{ flex: 1, minWidth: '210px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <Avatar src={post.authorPhoto} name={post.authorName} size={28} />
                      <AuthorBadgeName name={post.authorName} role={post.authorRole} badgeSize={15} />
                      <span style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                        {formatRelativeTime(post.createdAt)}
                      </span>
                      {pinIndex >= 0 ? <Chip tone="gold">Pinned #{pinIndex + 1}</Chip> : null}
                      <Chip
                        tone={
                          post.status === 'approved'
                            ? 'emerald'
                            : post.status === 'rejected'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {post.status}
                      </Chip>
                      {post.postType === 'text' ? <Chip>Text post</Chip> : null}
                      {post.authorEmail ? (
                        <span style={{ fontSize: '11.5px', color: 'var(--emerald-deep)', fontWeight: 600 }}>
                          {post.authorEmail}
                        </span>
                      ) : null}
                      <CopyCodeChip
                        label="UID"
                        value={post.authorId}
                        onCopied={(lbl) => toast({ message: `${lbl} copied`, tone: 'info' })}
                      />
                      <CopyCodeChip
                        label="ID"
                        value={post.id}
                        onCopied={(lbl) => toast({ message: `${lbl} copied`, tone: 'info' })}
                      />
                    </div>
                    {post.postType === 'text' ? (
                      <div
                        style={{
                          maxHeight: '220px',
                          overflowY: 'auto',
                          padding: '10px 12px',
                          borderRadius: '10px',
                          background: 'var(--surface-tint)',
                          border: '1px solid var(--stroke)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                          fontSize: '14px',
                          lineHeight: 1.75,
                        }}
                      >
                        {post.textBlocks && post.textBlocks.length > 0 ? (
                          post.textBlocks.map((b, bIdx) => {
                            const pText = b.runs.map((r) => r.text).join('');
                            return (
                              <p
                                key={bIdx}
                                dir={resolveParagraphDir(pText, b.dir ?? post.textDirection)}
                                style={{ margin: 0 }}
                              >
                                {b.runs.map((r, rIdx) => {
                                  let node: React.ReactNode = r.text;
                                  if (r.bold) node = <strong>{node}</strong>;
                                  if (r.italic) node = <em>{node}</em>;
                                  if (r.underline) node = <u>{node}</u>;
                                  if (r.highlight) {
                                    node = (
                                      <mark style={{ background: '#fef08a', padding: '1px 3px', borderRadius: '3px' }}>
                                        {node}
                                      </mark>
                                    );
                                  }
                                  return <span key={rIdx}>{node}</span>;
                                })}
                              </p>
                            );
                          })
                        ) : (
                          <p dir="auto" style={{ margin: 0 }}>
                            {post.textContent || post.caption}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p style={{ fontSize: '14px', color: 'var(--ink)' }}>
                        {post.caption || '(No caption)'}
                      </p>
                    )}
                    <span style={{ fontSize: '12px', color: 'var(--text-faint)' }}>
                      {post.postType === 'text'
                        ? `${(post.textContent ?? post.caption).length.toLocaleString()} characters`
                        : `${Math.round(post.bytes / 1024)} KB · ${post.width}×${post.height}`}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {statusFilter === 'pending' && canModerate ? (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void moderateSingle(post, 'approved')}
                        >
                          <Icon name="check" size={16} />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void handleRejectPrompt(post)}
                        >
                          <Icon name="close" size={16} />
                          Reject
                        </Button>
                      </>
                    ) : null}
                    {statusFilter === 'approved' && canPin ? (
                      <Button
                        size="sm"
                        variant={pinIndex >= 0 ? 'primary' : 'secondary'}
                        onClick={() => void handleTogglePin(post)}
                      >
                        <Icon name="pin" size={15} />
                        {pinIndex >= 0 ? `Pinned #${pinIndex + 1} · Unpin` : 'Pin'}
                      </Button>
                    ) : null}
                    {canDelete || post.authorId === user?.uid ? (
                      <Button size="sm" variant="ghost" onClick={() => void handleDeletePost(post)}>
                        <Icon name="trash" size={16} />
                        Delete
                      </Button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {hasMore && !deepSearch.serverItems ? (
          <div ref={sentinelRef} style={{ paddingBlock: '8px', display: 'flex', justifyContent: 'center' }}>
            <Button variant="secondary" size="sm" loading={loadingMore} onClick={() => void loadPosts(false)}>
              Load next {PAGE_SIZE} posts
            </Button>
          </div>
        ) : null}
      </div>

      <StaffPostUploadSheet
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onPublished={() => {
          invalidateAdminCache('posts:');
          void loadPosts(true);
        }}
      />
    </div>
  );
}
