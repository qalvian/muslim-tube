import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  REJECT_REASONS,
  extractUniqueYouTubeIds,
  formatRelativeTime,
  matchesSearchFields,
  parseUniversalSearchQuery,
  toReelSearchFields,
  type AdminSortOrder,
  type AppPublicConfig,
  type PostStatus,
  type ReelCheckItem,
  type ReelRecord,
  type SearchMeta,
} from '@muslimtube/shared';
import {
  AuthorBadgeName,
  Button,
  Chip,
  CopyCodeChip,
  Icon,
  Skeleton,
  Toggle,
  UniversalSearchBar,
  type QuickFilterOption,
} from '@/design/components';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
import { useAdminDeepSearch } from '@/features/shared/useAdminDeepSearch';
import { getCachedSection, invalidateAdminCache, setCachedSection } from '@/lib/adminCache';
import { adminApi } from '@/lib/api';
import { mockReels } from '@/lib/devPreview';
import { isDevPreviewEnabled, validateAdminEnv } from '@/lib/env';
import { useDialog } from '@/overlays';
import { LiveReelPreviewCheck } from './LiveReelPreviewCheck';

interface CheckedCandidate extends ReelCheckItem {
  previewStatus: 'pending' | 'ok' | 'failed';
  previewReason?: string;
}

const PAGE_SIZE = 8;

const REEL_QUICK_FILTERS: QuickFilterOption[] = [
  { label: 'Visible', token: 'status:visible' },
  { label: 'Hidden', token: 'status:hidden' },
  { label: 'Pinned', token: 'status:pinned' },
  { label: 'Superadmin', token: 'type:superadmin' },
];

function getReelStatus(reel: ReelRecord): PostStatus {
  if (reel.status === 'pending' || reel.status === 'approved' || reel.status === 'rejected') {
    return reel.status;
  }
  return 'approved';
}

export default function ReelsSection() {
  const { user } = useAdminAuth();
  const { confirm, toast, alert, sheet } = useDialog();
  const devPreview = isDevPreviewEnabled();
  const perms = user?.permissions;
  const canUpload = user?.role === 'superadmin' || perms?.canUploadReels;
  const canModerate = user?.role === 'superadmin' || perms?.canModerateReels;
  const canDelete = user?.role === 'superadmin' || perms?.canDeleteReels;
  const canPin = user?.role === 'superadmin' || perms?.canManagePopups;
  const [pinnedReelIds, setPinnedReelIds] = useState<string[]>([]);

  const [pasteText, setPasteText] = useState('');
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [candidates, setCandidates] = useState<CheckedCandidate[]>([]);
  const [invalidLines, setInvalidLines] = useState<string[]>([]);

  const [reels, setReels] = useState<ReelRecord[]>(() => (devPreview ? mockReels : []));
  const [loadingList, setLoadingList] = useState(!devPreview);
  const [hasMore, setHasMore] = useState(false);
  const [queueTab, setQueueTab] = useState<PostStatus>('pending');
  const [sortOrder, setSortOrder] = useState<AdminSortOrder>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const lastCreatedAtRef = useRef<number | null>(null);

  const fetchDeepReels = useCallback(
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
      const res = await adminApi<{ reels: ReelRecord[]; searchMeta?: SearchMeta }>(
        `/api/admin/reels?status=${encodeURIComponent(queueTab)}&sort=${dir}&q=${encodeURIComponent(q)}${beforeParam}`,
      );
      return { items: res.reels ?? [], searchMeta: res.searchMeta };
    },
    [queueTab],
  );

  const deepSearch = useAdminDeepSearch<ReelRecord>({
    fetchPage: fetchDeepReels,
    getKey: (r) => r.id,
    sortOrder,
    devPreview,
    onError: (err) => {
      void alert({
        title: 'Search failed',
        message: err instanceof Error ? err.message : 'Could not search Shorts.',
      });
    },
  });

  const loadReels = useCallback(
    async (reset = true) => {
      if (devPreview) {
        setReels([...mockReels]);
        setLoadingList(false);
        setHasMore(false);
        return;
      }

      const cacheKey = `reels:${queueTab}:${sortOrder}`;
      if (reset) {
        const cached = getCachedSection<{ reels: ReelRecord[]; hasMore: boolean }>(cacheKey);
        if (cached) {
          setReels(cached.reels);
          setHasMore(cached.hasMore);
          lastCreatedAtRef.current =
            cached.reels.length > 0 ? cached.reels[cached.reels.length - 1].createdAt ?? null : null;
          setLoadingList(false);
          return;
        }
        lastCreatedAtRef.current = null;
        setLoadingList(true);
      } else {
        setLoadingMore(true);
      }

      try {
        const cursor = !reset && lastCreatedAtRef.current !== null ? `&before=${lastCreatedAtRef.current}` : '';
        const res = await adminApi<{ reels: ReelRecord[]; hasMore: boolean }>(
          `/api/admin/reels?status=${encodeURIComponent(queueTab)}&sort=${sortOrder}&limit=${PAGE_SIZE}${cursor}`,
        );
        const rows = res.reels ?? [];
        if (rows.length > 0) {
          lastCreatedAtRef.current = rows[rows.length - 1].createdAt ?? null;
        }
        const moreAvail = res.hasMore === true;

        setHasMore(moreAvail);
        setReels((prev) => {
          const next = reset
            ? rows
            : [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))];
          setCachedSection(cacheKey, { reels: next, hasMore: moreAvail });
          return next;
        });
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [devPreview, queueTab, sortOrder],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadReels(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadReels]);

  useEffect(() => {
    if (!canPin || devPreview) return;
    const { env } = validateAdminEnv();
    void fetch(`${env.apiBaseUrl}/api/app-config`)
      .then((r) => (r.ok ? (r.json() as Promise<AppPublicConfig>) : null))
      .then((cfg) => {
        if (!cfg) return;
        const nextIds =
          Array.isArray(cfg.pinnedReelIds) && cfg.pinnedReelIds.length > 0
            ? cfg.pinnedReelIds
            : cfg.pinnedReelId
              ? [cfg.pinnedReelId]
              : [];
        setPinnedReelIds(nextIds);
      })
      .catch(() => {});
  }, [canPin, devPreview]);

  const handleTogglePinReel = async (reel: ReelRecord) => {
    const isCurrentlyPinned = pinnedReelIds.includes(reel.id);
    try {
      if (!devPreview) {
        const updated = await adminApi<AppPublicConfig>('/api/admin/pin', {
          method: 'POST',
          body: { targetType: 'reel', targetId: reel.id, action: 'toggle' },
        });
        const nextIds =
          Array.isArray(updated.pinnedReelIds) && updated.pinnedReelIds.length > 0
            ? updated.pinnedReelIds
            : updated.pinnedReelId
              ? [updated.pinnedReelId]
              : [];
        setPinnedReelIds(nextIds);
      } else {
        setPinnedReelIds((prev) =>
          isCurrentlyPinned ? prev.filter((id) => id !== reel.id) : [...prev, reel.id],
        );
      }
      toast({
        message: isCurrentlyPinned ? 'Reel removed from pinned list' : 'Reel pinned first in feed',
        tone: 'success',
      });
    } catch (err) {
      await alert({
        title: 'Pin failed',
        message: err instanceof Error ? err.message : 'Could not update pinned Reel.',
      });
    }
  };

  const parsedPreview = useMemo(() => extractUniqueYouTubeIds(pasteText), [pasteText]);

  const handleCheckLinks = async () => {
    const { ids, invalidLines: bad } = extractUniqueYouTubeIds(pasteText);
    setInvalidLines(bad);

    if (ids.length === 0) {
      await alert({
        title: 'No valid YouTube links',
        message: 'Paste one or more YouTube Shorts, watch, youtu.be, or 11-character IDs.',
      });
      return;
    }

    setChecking(true);
    try {
      const allItems: ReelCheckItem[] = [];
      for (let i = 0; i < ids.length; i += 50) {
        const chunk = ids.slice(i, i + 50);
        const res = await adminApi<{ items: ReelCheckItem[] }>('/api/reels/check', {
          method: 'POST',
          body: { youtubeIds: chunk },
        });
        allItems.push(...res.items);
      }

      setCandidates(
        allItems.map((item) => ({
          ...item,
          previewStatus: item.ok ? 'pending' : 'failed',
          previewReason: item.ok ? undefined : item.reason,
        })),
      );
    } catch (err) {
      await alert({
        title: 'Verification failed',
        message: err instanceof Error ? err.message : 'Could not verify links.',
      });
    } finally {
      setChecking(false);
    }
  };

  const handlePreviewResult = useCallback((youtubeId: string, ok: boolean, reason?: string) => {
    setCandidates((prev) =>
      prev.map((c) =>
        c.youtubeId === youtubeId
          ? { ...c, previewStatus: ok ? 'ok' : 'failed', previewReason: reason }
          : c,
      ),
    );
  }, []);

  const readyToPublish = useMemo(
    () => candidates.filter((c) => c.ok && c.previewStatus === 'ok'),
    [candidates],
  );

  const serverVerifiedEmbeddable = useMemo(
    () => candidates.filter((c) => c.ok && c.previewStatus !== 'failed'),
    [candidates],
  );

  const publishCandidates = async (items: CheckedCandidate[]) => {
    if (items.length === 0) return;
    setSaving(true);
    try {
      const ids = items.map((r) => r.youtubeId);
      for (let i = 0; i < ids.length; i += 50) {
        await adminApi('/api/reels', {
          method: 'POST',
          body: { youtubeIds: ids.slice(i, i + 50) },
        });
      }
      toast({
        message: `Published ${items.length} Reel${items.length === 1 ? '' : 's'}`,
        tone: 'success',
      });
      invalidateAdminCache('reels:');
      setCandidates([]);
      setPasteText('');
      setInvalidLines([]);
      await loadReels(true);
    } catch (err) {
      await alert({
        title: 'Could not publish Reels',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (reel: ReelRecord, nextActive: boolean) => {
    setReels((prev) => prev.map((r) => (r.id === reel.id ? { ...r, active: nextActive } : r)));
    deepSearch.updateServerItem(reel.id, (r) => ({ ...r, active: nextActive }));
    try {
      await adminApi(`/api/reels/${encodeURIComponent(reel.id)}`, {
        method: 'PATCH',
        body: { active: nextActive },
      });
      invalidateAdminCache('reels:');
      toast({ message: nextActive ? 'Reel activated' : 'Reel hidden', tone: 'success' });
    } catch (err) {
      setReels((prev) => prev.map((r) => (r.id === reel.id ? { ...r, active: reel.active } : r)));
      deepSearch.updateServerItem(reel.id, (r) => ({ ...r, active: reel.active }));
      await alert({
        title: 'Update failed',
        message: err instanceof Error ? err.message : 'Could not update Reel.',
      });
    }
  };

  const handleDeleteReel = async (reel: ReelRecord) => {
    const ok = await confirm({
      title: 'Delete this Reel?',
      message: reel.title,
      confirmText: 'Delete',
      destructive: true,
    });
    if (!ok) return;

    try {
      await adminApi(`/api/reels/${encodeURIComponent(reel.id)}`, { method: 'DELETE' });
      invalidateAdminCache('reels:');
      setReels((prev) => prev.filter((r) => r.id !== reel.id));
      deepSearch.removeServerItem(reel.id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(reel.id);
        return next;
      });
      toast({ message: 'Reel deleted', tone: 'success' });
    } catch (err) {
      await alert({
        title: 'Delete failed',
        message: err instanceof Error ? err.message : 'Could not delete Reel.',
      });
    }
  };

  const handleModerateOne = async (reel: ReelRecord, decision: 'approved' | 'rejected') => {
    let reason: string | undefined;
    if (decision === 'rejected') {
      const idx = await sheet({
        title: 'Reject Short',
        message: `${reel.title} — uploaded by ${reel.submittedByName || 'Member'}`,
        actions: [...REJECT_REASONS],
        destructiveIndex: 0,
      });
      if (idx === null) return;
      reason = REJECT_REASONS[idx];
    }

    setModeratingId(reel.id);
    try {
      await adminApi(`/api/reels/${encodeURIComponent(reel.id)}/moderate`, {
        method: 'POST',
        body: { decision, reason },
      });
      invalidateAdminCache('reels:');
      setReels((prev) => prev.filter((r) => r.id !== reel.id));
      deepSearch.removeServerItem(reel.id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(reel.id);
        return next;
      });
      toast({
        message: decision === 'approved' ? 'Short approved and live' : 'Short rejected',
        tone: 'success',
      });
    } catch (err) {
      await alert({
        title: 'Moderation failed',
        message: err instanceof Error ? err.message : 'Could not moderate Short.',
      });
    } finally {
      setModeratingId(null);
    }
  };

  const activeSourceReels = deepSearch.serverItems ?? reels;

  const filteredReels = useMemo(() => {
    const parsed = parseUniversalSearchQuery(deepSearch.searchText);
    const list = activeSourceReels.filter((r) => {
      if (getReelStatus(r) !== queueTab) return false;
      return matchesSearchFields(
        parsed,
        toReelSearchFields(r, { isPinned: pinnedReelIds.includes(r.id) }),
      );
    });
    return [...list].sort((a, b) =>
      sortOrder === 'asc' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    );
  }, [activeSourceReels, deepSearch.searchText, pinnedReelIds, queueTab, sortOrder]);

  const handleBulkAction = async (
    action: 'approved' | 'rejected' | 'delete' | 'activate' | 'deactivate',
  ) => {
    const targetIds = Array.from(selectedIds).filter((id) =>
      filteredReels.some((r) => r.id === id),
    );
    if (targetIds.length === 0) return;

    let reason: string | undefined;
    if (action === 'rejected') {
      const idx = await sheet({
        title: `Reject ${targetIds.length} Short${targetIds.length === 1 ? '' : 's'}`,
        actions: [...REJECT_REASONS],
        destructiveIndex: 0,
      });
      if (idx === null) return;
      reason = REJECT_REASONS[idx];
    } else if (action === 'delete') {
      const ok = await confirm({
        title: `Delete ${targetIds.length} selected Short${targetIds.length === 1 ? '' : 's'}?`,
        message: 'Selected Reels will be permanently removed from MuslimTube.',
        confirmText: `Delete (${targetIds.length})`,
        destructive: true,
      });
      if (!ok) return;
    } else if (action === 'approved') {
      const ok = await confirm({
        title: `Approve ${targetIds.length} Short${targetIds.length === 1 ? '' : 's'}?`,
        message: 'Selected Shorts will immediately appear in the Reels feed.',
        confirmText: `Approve (${targetIds.length})`,
      });
      if (!ok) return;
    }

    setBulkBusy(true);
    try {
      if (!devPreview) {
        for (let i = 0; i < targetIds.length; i += 50) {
          await adminApi('/api/reels/bulk', {
            method: 'POST',
            body: { action, ids: targetIds.slice(i, i + 50), ...(reason ? { reason } : {}) },
          });
        }
      }
      const idSet = new Set(targetIds);
      invalidateAdminCache('reels:');
      if (action === 'delete' || action === 'approved' || action === 'rejected') {
        setReels((prev) => prev.filter((r) => !idSet.has(r.id)));
        targetIds.forEach((id) => deepSearch.removeServerItem(id));
      } else {
        const nextActive = action === 'activate';
        setReels((prev) =>
          prev.map((r) => (idSet.has(r.id) ? { ...r, active: nextActive } : r)),
        );
        targetIds.forEach((id) =>
          deepSearch.updateServerItem(id, (r) => ({ ...r, active: nextActive })),
        );
      }
      setSelectedIds(new Set());
      const msgMap = {
        approved: `Approved ${targetIds.length} Short${targetIds.length === 1 ? '' : 's'}`,
        rejected: `Rejected ${targetIds.length} Short${targetIds.length === 1 ? '' : 's'}`,
        delete: `Deleted ${targetIds.length} Short${targetIds.length === 1 ? '' : 's'}`,
        activate: `Shown ${targetIds.length} Short${targetIds.length === 1 ? '' : 's'} in feed`,
        deactivate: `Hidden ${targetIds.length} Short${targetIds.length === 1 ? '' : 's'} from feed`,
      };
      toast({ message: msgMap[action], tone: 'success' });
    } catch (err) {
      await alert({
        title: 'Bulk action failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkPinReels = async () => {
    const targetIds = Array.from(selectedIds).filter((id) =>
      filteredReels.some((r) => r.id === id),
    );
    if (targetIds.length === 0) return;
    const merged = Array.from(new Set([...pinnedReelIds, ...targetIds])).slice(0, 15);
    setBulkBusy(true);
    try {
      if (!devPreview) {
        const updated = await adminApi<AppPublicConfig>('/api/admin/app-config', {
          method: 'PATCH',
          body: {
            section: 'pins',
            pinnedReelIds: merged,
            pinnedReelId: merged[0] ?? null,
          },
        });
        setPinnedReelIds(updated.pinnedReelIds ?? merged);
      } else {
        setPinnedReelIds(merged);
      }
      setSelectedIds(new Set());
      toast({ message: `Pinned ${targetIds.length} Reel${targetIds.length === 1 ? '' : 's'}`, tone: 'success' });
    } catch (err) {
      await alert({
        title: 'Bulk pin failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const allVisibleSelected =
    filteredReels.length > 0 && filteredReels.every((r) => selectedIds.has(r.id));

  return (
    <div className="adm-stack">
      <div className="adm-page-head">
        <div>
          <h1 className="adm-page-title">Reels</h1>
          <p className="adm-page-sub">
            Verify YouTube Shorts via server API + live embed preview before publishing.
          </p>
        </div>
      </div>

      {/* Add / Verify Reels */}
      {canUpload ? (
        <section className="adm-card">
        <div className="mt-field">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <label htmlFor="adm-reel-paste" className="mt-field__label">
              Paste YouTube links (single or bulk — newline, space, or comma separated)
            </label>
            {parsedPreview.ids.length > 0 ? (
              <Chip tone="emerald">{parsedPreview.ids.length} valid links detected</Chip>
            ) : null}
          </div>
          <textarea
            id="adm-reel-paste"
            rows={2}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Paste YouTube Shorts / youtu.be links…"
            className="mt-input"
            style={{ resize: 'vertical', minHeight: '42px', paddingBlock: '8px' }}
          />
        </div>

        {invalidLines.length > 0 ? (
          <p style={{ fontSize: '13px', color: 'var(--warning)' }}>
            Skipped invalid lines: {invalidLines.join(', ')}
          </p>
        ) : null}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <Button variant="secondary" loading={checking} onClick={() => void handleCheckLinks()}>
            Verify links {parsedPreview.ids.length > 0 ? `(${parsedPreview.ids.length})` : ''}
          </Button>
          {readyToPublish.length > 0 ? (
            <Button
              variant="primary"
              loading={saving}
              onClick={() => void publishCandidates(readyToPublish)}
            >
              Save {readyToPublish.length} previewed
            </Button>
          ) : null}
          {serverVerifiedEmbeddable.length > readyToPublish.length ? (
            <Button
              variant="primary"
              loading={saving}
              onClick={() => void publishCandidates(serverVerifiedEmbeddable)}
            >
              Save all {serverVerifiedEmbeddable.length} embeddable
            </Button>
          ) : null}
          {candidates.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setCandidates([]);
                setInvalidLines([]);
              }}
            >
              Clear list
            </Button>
          ) : null}
        </div>

        {candidates.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '6px' }}>
            {candidates.map((c, idx) => (
              <div
                key={c.youtubeId}
                style={{
                  display: 'flex',
                  gap: '14px',
                  padding: '14px',
                  borderRadius: 'var(--r-card)',
                  border: '1px solid var(--stroke)',
                  background: 'var(--surface-tint)',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                }}
              >
                {c.ok && idx < 12 ? (
                  <LiveReelPreviewCheck
                    youtubeId={c.youtubeId}
                    onResult={(ok, reason) => handlePreviewResult(c.youtubeId, ok, reason)}
                  />
                ) : (
                  <img
                    src={c.thumbnailUrl || `https://i.ytimg.com/vi/${c.youtubeId}/hqdefault.jpg`}
                    alt=""
                    style={{
                      width: '96px',
                      height: '144px',
                      objectFit: 'cover',
                      borderRadius: '14px',
                      flexShrink: 0,
                    }}
                  />
                )}

                <div style={{ flex: 1, minWidth: '210px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div style={{ fontWeight: 700, fontSize: '15px' }}>{c.title || c.youtubeId}</div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setCandidates((prev) => prev.filter((item) => item.youtubeId !== c.youtubeId))
                      }
                    >
                      Remove
                    </Button>
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--text-dim)' }}>
                    {c.channelTitle || 'YouTube'} · {c.durationSec ?? 0}s · <code>{c.youtubeId}</code>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    <Chip tone={c.ok ? 'emerald' : 'danger'}>
                      {c.ok ? 'Embeddable' : `Can't be embedded`}
                    </Chip>
                    {c.privacyStatus ? <Chip>{c.privacyStatus}</Chip> : null}
                    {c.ok ? (
                      <Chip
                        tone={
                          c.previewStatus === 'ok'
                            ? 'emerald'
                            : c.previewStatus === 'failed'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {c.previewStatus === 'ok'
                          ? 'Plays OK'
                          : c.previewStatus === 'failed'
                            ? 'Preview failed'
                            : 'Testing preview…'}
                      </Chip>
                    ) : null}
                  </div>

                  {!c.ok || c.previewStatus === 'failed' ? (
                    <p style={{ fontSize: '12.5px', color: 'var(--danger)' }}>
                      {c.previewReason || c.reason || 'Verification failed.'}
                    </p>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : null}
        </section>
      ) : null}

      {/* Reels Moderation & Management */}
      <section className="adm-card" style={{ gap: '14px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="adm-tab-strip">
            <button
              type="button"
              className={`adm-tab-btn ${queueTab === 'pending' ? 'adm-tab-btn--active' : ''}`}
              onClick={() => {
                setQueueTab('pending');
                setSelectedIds(new Set());
                deepSearch.resetDeepSearch();
              }}
            >
              Pending{queueTab === 'pending' ? ` (${activeSourceReels.length})` : ''}
            </button>
            <button
              type="button"
              className={`adm-tab-btn ${queueTab === 'approved' ? 'adm-tab-btn--active' : ''}`}
              onClick={() => {
                setQueueTab('approved');
                setSelectedIds(new Set());
                deepSearch.resetDeepSearch();
              }}
            >
              Approved{queueTab === 'approved' ? ` (${activeSourceReels.length})` : ''}
            </button>
            <button
              type="button"
              className={`adm-tab-btn ${queueTab === 'rejected' ? 'adm-tab-btn--active' : ''}`}
              onClick={() => {
                setQueueTab('rejected');
                setSelectedIds(new Set());
                deepSearch.resetDeepSearch();
              }}
            >
              Rejected{queueTab === 'rejected' ? ` (${activeSourceReels.length})` : ''}
            </button>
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
          placeholder="Search UID, reel ID, YouTube link/ID, email, name, title, caption, or yt: uid: after:"
          localCount={filteredReels.length}
          loadedCount={activeSourceReels.length}
          quickFilters={REEL_QUICK_FILTERS}
          supportsDeepSearch={!devPreview}
          searching={deepSearch.searching}
          digging={deepSearch.digging}
          activeServerQuery={deepSearch.activeServerQuery}
          searchMeta={deepSearch.searchMeta}
          onDeepSearch={() => void deepSearch.triggerDeepSearch()}
          onDigDeeper={() => void deepSearch.triggerDigDeeper()}
          onClearSearch={deepSearch.resetDeepSearch}
        />

        {/* Bulk toolbar when items exist in queue */}
        {filteredReels.length > 0 ? (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '10px',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 12px',
              borderRadius: '12px',
              background: 'var(--surface-tint)',
              border: '1px solid var(--stroke)',
            }}
          >
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', fontWeight: 700, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={(e) => {
                  if (e.target.checked) {
                    setSelectedIds(new Set(filteredReels.map((r) => r.id)));
                  } else {
                    setSelectedIds(new Set());
                  }
                }}
              />
              <span>Select all shown ({filteredReels.length})</span>
            </label>

            {selectedIds.size > 0 && (canModerate || canDelete || canPin) ? (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {canModerate && queueTab !== 'approved' ? (
                  <Button
                    size="sm"
                    variant="primary"
                    loading={bulkBusy}
                    onClick={() => void handleBulkAction('approved')}
                  >
                    Approve ({selectedIds.size})
                  </Button>
                ) : null}
                {canModerate && queueTab !== 'rejected' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={bulkBusy}
                    onClick={() => void handleBulkAction('rejected')}
                  >
                    Reject ({selectedIds.size})
                  </Button>
                ) : null}
                {canModerate && queueTab === 'approved' ? (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={bulkBusy}
                      onClick={() => void handleBulkAction('deactivate')}
                    >
                      Hide ({selectedIds.size})
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={bulkBusy}
                      onClick={() => void handleBulkAction('activate')}
                    >
                      Show ({selectedIds.size})
                    </Button>
                  </>
                ) : null}
                {canPin && queueTab === 'approved' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={bulkBusy}
                    onClick={() => void handleBulkPinReels()}
                  >
                    <Icon name="pin" size={14} />
                    Pin ({selectedIds.size})
                  </Button>
                ) : null}
                {canDelete ? (
                  <Button
                    size="sm"
                    variant="danger"
                    loading={bulkBusy}
                    onClick={() => void handleBulkAction('delete')}
                  >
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

        {loadingList ? (
          <Skeleton width="100%" height={160} radius={16} />
        ) : filteredReels.length === 0 ? (
          <p style={{ fontSize: '14px', color: 'var(--text-dim)' }}>
            No {queueTab} Reels found.
          </p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th style={{ width: '36px' }} aria-label="Select" />
                  <th>Short &amp; Caption</th>
                  <th>Uploaded by</th>
                  <th>Submitted</th>
                  {queueTab === 'approved' ? <th>Active</th> : null}
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredReels.map((r) => {
                  const checked = selectedIds.has(r.id);
                  const isItemBusy = moderatingId === r.id || bulkBusy;
                  const pinIndex = pinnedReelIds.indexOf(r.id);
                  return (
                    <tr key={r.id}>
                      <td data-label="Select">
                        <input
                          type="checkbox"
                          aria-label={`Select ${r.title}`}
                          checked={checked}
                          onChange={(e) => {
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(r.id);
                              else next.delete(r.id);
                              return next;
                            });
                          }}
                        />
                      </td>
                      <td data-label="Short">
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                          <a
                            href={`https://www.youtube.com/shorts/${r.youtubeId}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Open Short on YouTube"
                            style={{ flexShrink: 0 }}
                          >
                            <img
                              src={r.thumbnailUrl}
                              alt=""
                              style={{
                                width: 48,
                                height: 64,
                                borderRadius: 10,
                                objectFit: 'cover',
                                border: '1px solid var(--stroke)',
                              }}
                            />
                          </a>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, fontSize: '14px' }}>{r.title}</span>
                              {pinIndex >= 0 ? <Chip tone="gold">Pinned #{pinIndex + 1}</Chip> : null}
                            </div>
                            <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>
                              {r.channelTitle} · {r.durationSec}s · <code>{r.youtubeId}</code>
                            </div>
                            {r.caption ? (
                              <div
                                style={{
                                  fontSize: '12.5px',
                                  color: 'var(--ink)',
                                  marginTop: '4px',
                                  padding: '4px 8px',
                                  borderRadius: '8px',
                                  background: 'var(--surface-tint)',
                                  display: 'inline-block',
                                }}
                              >
                                Caption: “{r.caption}”
                              </div>
                            ) : (
                              <div style={{ fontSize: '11.5px', color: 'var(--text-faint)', marginTop: '3px' }}>
                                No caption provided
                              </div>
                            )}
                            {r.rejectReason && queueTab === 'rejected' ? (
                              <div style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '4px' }}>
                                Rejected reason: {r.rejectReason}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td data-label="Uploaded by">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '12.5px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <AuthorBadgeName
                              name={r.submittedByName || 'Staff / Legacy'}
                              role={r.submittedByRole}
                              badgeSize={14}
                            />
                            {r.submittedByRole === 'user' ? (
                              <Chip tone="emerald">user</Chip>
                            ) : null}
                          </div>
                          {r.submittedByRole !== 'superadmin' && r.submittedByVerifiedName && r.submittedByVerifiedName !== r.submittedByName ? (
                            <span style={{ color: 'var(--text-dim)' }}>
                              Google name: {r.submittedByVerifiedName}
                            </span>
                          ) : null}
                          {r.submittedByRole !== 'superadmin' && r.submittedByEmail ? (
                            <span style={{ color: 'var(--text-dim)', wordBreak: 'break-all' }}>
                              {r.submittedByEmail}
                            </span>
                          ) : null}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '2px' }}>
                            <CopyCodeChip
                              label="UID"
                              value={r.submittedBy || r.createdBy}
                              onCopied={(lbl) => toast({ message: `${lbl} copied`, tone: 'info' })}
                            />
                            <CopyCodeChip
                              label="ID"
                              value={r.id}
                              onCopied={(lbl) => toast({ message: `${lbl} copied`, tone: 'info' })}
                            />
                          </div>
                        </div>
                      </td>
                      <td data-label="Submitted">
                        <div style={{ fontSize: '12.5px', fontWeight: 600 }}>
                          {formatRelativeTime(r.createdAt)}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-dim)' }}>
                          {new Date(r.createdAt).toLocaleString()}
                        </div>
                      </td>
                      {queueTab === 'approved' ? (
                        <td data-label="Active">
                          <Toggle
                            checked={r.active}
                            label={`Toggle ${r.title}`}
                            onChange={(next) => {
                              if (canModerate) void handleToggleActive(r, next);
                            }}
                          />
                        </td>
                      ) : null}
                      <td data-label="Actions">
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          {queueTab !== 'approved' && canModerate ? (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={isItemBusy}
                              onClick={() => void handleModerateOne(r, 'approved')}
                            >
                              Approve
                            </Button>
                          ) : null}
                          {queueTab !== 'rejected' && canModerate ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isItemBusy}
                              onClick={() => void handleModerateOne(r, 'rejected')}
                            >
                              Reject
                            </Button>
                          ) : null}
                          {queueTab === 'approved' && canPin ? (
                            <Button
                              size="sm"
                              variant={pinIndex >= 0 ? 'primary' : 'secondary'}
                              disabled={isItemBusy}
                              onClick={() => void handleTogglePinReel(r)}
                            >
                              <Icon name="pin" size={14} />
                              {pinIndex >= 0 ? `Pinned #${pinIndex + 1} · Unpin` : 'Pin'}
                            </Button>
                          ) : null}
                          {canDelete ? (
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={isItemBusy}
                              onClick={() => void handleDeleteReel(r)}
                            >
                              <Icon name="trash" size={15} />
                              Delete
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {hasMore && !deepSearch.serverItems ? (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '6px' }}>
            <Button variant="secondary" size="sm" loading={loadingMore} onClick={() => void loadReels(false)}>
              Load next {PAGE_SIZE} Reels
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
