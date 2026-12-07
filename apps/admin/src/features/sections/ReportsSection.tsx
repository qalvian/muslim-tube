import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  formatRelativeTime,
  matchesSearchFields,
  parseUniversalSearchQuery,
  resolveParagraphDir,
  toReportSearchFields,
  type AdminSortOrder,
  type CommentRecord,
  type ContactMessageRecord,
  type PostRecord,
  type ReelRecord,
  type ReportRecord,
  type SearchMeta,
} from '@muslimtube/shared';
import {
  AuthorBadgeName,
  Button,
  Chip,
  CopyCodeChip,
  Icon,
  IconButton,
  Skeleton,
  UniversalSearchBar,
  type QuickFilterOption,
} from '@/design/components';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
import { useAdminDeepSearch } from '@/features/shared/useAdminDeepSearch';
import { getCachedSection, invalidateAdminCache, setCachedSection } from '@/lib/adminCache';
import { adminApi } from '@/lib/api';
import { mockReports } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { useDialog } from '@/overlays';

interface ReelErrorSummary {
  reelId: string;
  count: number;
  lastAt: number;
}

interface InspectedTargetState {
  report?: ReportRecord;
  type: 'post' | 'reel';
  targetId: string;
  loading: boolean;
  exists?: boolean;
  item?: PostRecord | ReelRecord;
  authorMeta?: { email?: string; verifiedName?: string };
  comments?: CommentRecord[];
  error?: string;
}

const REPORTS_PAGE_SIZE = 8;

const REPORT_QUICK_FILTERS: QuickFilterOption[] = [
  { label: 'Posts', token: 'type:post' },
  { label: 'Reels', token: 'type:reel' },
];

export default function ReportsSection() {
  const { user } = useAdminAuth();
  const { confirm, toast, alert } = useDialog();
  const devPreview = isDevPreviewEnabled();
  const isSuper = user?.role === 'superadmin';
  const canModerateReels = isSuper || user?.permissions.canModerateReels;

  const [tab, setTab] = useState<'reports' | 'contacts'>('reports');
  const [sortOrder, setSortOrder] = useState<AdminSortOrder>('desc');
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [hasMoreReports, setHasMoreReports] = useState(false);
  const [loadingMoreReports, setLoadingMoreReports] = useState(false);

  const [reelErrors, setReelErrors] = useState<ReelErrorSummary[]>([]);
  const [visibleErrorsCount, setVisibleErrorsCount] = useState(REPORTS_PAGE_SIZE);

  const [contacts, setContacts] = useState<ContactMessageRecord[]>([]);
  const [visibleContactsCount, setVisibleContactsCount] = useState(REPORTS_PAGE_SIZE);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [selectedReportIds, setSelectedReportIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [inspectState, setInspectState] = useState<InspectedTargetState | null>(null);

  const lastReportCreatedAtRef = useRef<number | null>(null);

  const fetchDeepReports = useCallback(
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
      const res = await adminApi<{ reports: ReportRecord[]; searchMeta?: SearchMeta }>(
        `/api/admin/reports?sort=${dir}&q=${encodeURIComponent(q)}${beforeParam}`,
      );
      return { items: res.reports ?? [], searchMeta: res.searchMeta };
    },
    [],
  );

  const deepSearch = useAdminDeepSearch<ReportRecord>({
    fetchPage: fetchDeepReports,
    getKey: (r) => r.id,
    sortOrder,
    devPreview,
    onError: (err) => {
      void alert({
        title: 'Search failed',
        message: err instanceof Error ? err.message : 'Could not search reports.',
      });
    },
  });

  const loadReports = useCallback(async (force = false) => {
    if (devPreview) {
      setReports([...mockReports]);
      setReelErrors([]);
      setHasMoreReports(false);
      setLoading(false);
      return;
    }

    const cacheKey = `reports:main:${sortOrder}`;
    if (!force) {
      const cached = getCachedSection<{
        reports: ReportRecord[];
        hasMoreReports: boolean;
        reelErrors: ReelErrorSummary[];
      }>(cacheKey);
      if (cached) {
        setReports(cached.reports);
        setHasMoreReports(cached.hasMoreReports);
        setReelErrors(cached.reelErrors);
        lastReportCreatedAtRef.current =
          cached.reports.length > 0 ? cached.reports[cached.reports.length - 1].createdAt ?? null : null;
        setLoading(false);
        return;
      }
    }

    setLoading(true);
    try {
      const [repRes, errRes] = await Promise.all([
        adminApi<{ reports: ReportRecord[]; hasMore: boolean }>(
          `/api/admin/reports?sort=${sortOrder}&limit=${REPORTS_PAGE_SIZE}`,
        ),
        adminApi<{ errors: Array<{ id: string; reelId: string; createdAt: number }> }>(
          '/api/admin/reel-errors',
        ).catch(() => ({ errors: [] })),
      ]);

      const nextReports = repRes.reports ?? [];
      lastReportCreatedAtRef.current =
        nextReports.length > 0 ? nextReports[nextReports.length - 1].createdAt ?? null : null;
      const moreReports = repRes.hasMore === true;

      const grouped = new Map<string, ReelErrorSummary>();
      for (const data of errRes.errors ?? []) {
        const cur = grouped.get(data.reelId);
        if (cur) {
          cur.count += 1;
          cur.lastAt = Math.max(cur.lastAt, data.createdAt);
        } else {
          grouped.set(data.reelId, { reelId: data.reelId, count: 1, lastAt: data.createdAt });
        }
      }
      const nextErrors = Array.from(grouped.values()).sort((a, b) => b.count - a.count);

      setReports(nextReports);
      setHasMoreReports(moreReports);
      setReelErrors(nextErrors);
      setCachedSection(cacheKey, {
        reports: nextReports,
        hasMoreReports: moreReports,
        reelErrors: nextErrors,
      });
    } finally {
      setLoading(false);
    }
  }, [devPreview, sortOrder]);

  const loadMoreReports = async () => {
    if (lastReportCreatedAtRef.current === null || loadingMoreReports) return;
    setLoadingMoreReports(true);
    try {
      const res = await adminApi<{ reports: ReportRecord[]; hasMore: boolean }>(
        `/api/admin/reports?sort=${sortOrder}&limit=${REPORTS_PAGE_SIZE}&before=${encodeURIComponent(String(lastReportCreatedAtRef.current))}`,
      );
      const more = res.reports ?? [];
      if (more.length > 0) {
        lastReportCreatedAtRef.current = more[more.length - 1].createdAt ?? null;
      }
      setHasMoreReports(res.hasMore === true);
      setReports((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...more.filter((m) => !seen.has(m.id))];
      });
    } finally {
      setLoadingMoreReports(false);
    }
  };

  const loadContacts = useCallback(
    async (force = false) => {
      if (!isSuper) return;
      if (devPreview) {
        setContacts([]);
        setContactsLoaded(true);
        return;
      }

      if (!force) {
        const cached = getCachedSection<ContactMessageRecord[]>('contacts:main');
        if (cached) {
          setContacts(cached);
          setContactsLoaded(true);
          return;
        }
      }

      setLoadingContacts(true);
      try {
        const res = await adminApi<{ contacts: ContactMessageRecord[] }>('/api/admin/contacts');
        const list = res.contacts ?? [];
        setContacts(list);
        setContactsLoaded(true);
        setCachedSection('contacts:main', list);
      } catch {
        toast({ message: 'Could not load contact messages', tone: 'warning' });
      } finally {
        setLoadingContacts(false);
      }
    },
    [devPreview, isSuper, toast],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadReports(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadReports]);

  const handleResolve = async (report: ReportRecord, action: 'dismiss' | 'remove_content') => {
    if (action === 'remove_content') {
      const ok = await confirm({
        title: 'Remove reported content?',
        message:
          report.targetType === 'post'
            ? 'This permanently deletes the post and its photo.'
            : 'This hides the Reel from the feed.',
        confirmText: 'Remove',
        destructive: true,
      });
      if (!ok) return;
    }

    try {
      await adminApi(`/api/reports/${encodeURIComponent(report.id)}/resolve`, {
        method: 'POST',
        body: { action },
      });
      invalidateAdminCache('reports:');
      setReports((prev) => prev.filter((r) => r.id !== report.id));
      deepSearch.removeServerItem(report.id);
      toast({
        message: action === 'dismiss' ? 'Report dismissed' : 'Content removed',
        tone: 'success',
      });
    } catch (err) {
      await alert({
        title: 'Action failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleBulkResolve = async (action: 'dismiss' | 'remove_content') => {
    const ids = (deepSearch.serverItems ?? reports)
      .filter((r) => selectedReportIds.has(r.id))
      .map((r) => r.id);
    if (ids.length === 0) return;
    if (action === 'remove_content') {
      const ok = await confirm({
        title: `Remove content for ${ids.length} report${ids.length === 1 ? '' : 's'}?`,
        message: 'Posts will be permanently deleted and Reels will be hidden.',
        confirmText: `Remove (${ids.length})`,
        destructive: true,
      });
      if (!ok) return;
    }
    setBulkBusy(true);
    try {
      if (!devPreview) {
        for (let i = 0; i < ids.length; i += 50) {
          await adminApi('/api/reports/bulk', {
            method: 'POST',
            body: { action, ids: ids.slice(i, i + 50) },
          });
        }
      }
      const idSet = new Set(ids);
      invalidateAdminCache('reports:');
      setReports((prev) => prev.filter((r) => !idSet.has(r.id)));
      ids.forEach((id) => deepSearch.removeServerItem(id));
      setSelectedReportIds(new Set());
      toast({
        message:
          action === 'dismiss'
            ? `Dismissed ${ids.length} report${ids.length === 1 ? '' : 's'}`
            : `Removed content for ${ids.length} report${ids.length === 1 ? '' : 's'}`,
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

  const handleHideBrokenReel = async (reelId: string) => {
    try {
      await adminApi(`/api/reels/${encodeURIComponent(reelId)}`, {
        method: 'PATCH',
        body: { active: false },
      });
      invalidateAdminCache('reels:');
      toast({ message: 'Reel hidden from feed', tone: 'success' });
    } catch (err) {
      await alert({
        title: 'Failed to hide Reel',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleInspectTarget = async (
    type: 'post' | 'reel',
    targetId: string,
    report?: ReportRecord,
  ) => {
    setInspectState({ type, targetId, report, loading: true });
    if (devPreview) {
      setInspectState({
        type,
        targetId,
        report,
        loading: false,
        exists: false,
        error: 'Preview item inspection unavailable in mock mode.',
      });
      return;
    }

    try {
      const res = await adminApi<{
        exists: boolean;
        type: 'post' | 'reel';
        item?: PostRecord | ReelRecord;
        authorMeta?: { email?: string; verifiedName?: string };
        comments?: CommentRecord[];
      }>(
        `/api/admin/reports/target?type=${encodeURIComponent(type)}&id=${encodeURIComponent(targetId)}`,
      );
      setInspectState({
        type,
        targetId,
        report,
        loading: false,
        exists: res.exists,
        item: res.item,
        authorMeta: res.authorMeta,
        comments: res.comments ?? [],
      });
    } catch (err) {
      setInspectState({
        type,
        targetId,
        report,
        loading: false,
        error: err instanceof Error ? err.message : 'Could not load reported content.',
      });
    }
  };

  const activeSourceReports = deepSearch.serverItems ?? reports;

  const filteredReports = useMemo(() => {
    const parsed = parseUniversalSearchQuery(deepSearch.searchText);
    const list = activeSourceReports.filter((r) =>
      matchesSearchFields(parsed, toReportSearchFields(r)),
    );
    return [...list].sort((a, b) =>
      sortOrder === 'asc' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    );
  }, [activeSourceReports, deepSearch.searchText, sortOrder]);

  const shownErrors = reelErrors.slice(0, visibleErrorsCount);
  const shownContacts = contacts.slice(0, visibleContactsCount);

  return (
    <div className="adm-stack">
      <div className="adm-page-head">
        <div>
          <h1 className="adm-page-title">Reports &amp; Inbox</h1>
          <p className="adm-page-sub">
            Review flagged posts/reels, playback failures, and urgent user contact messages.
          </p>
        </div>

        {isSuper ? (
          <div className="adm-tab-strip">
            <button
              type="button"
              className={`adm-tab-btn ${tab === 'reports' ? 'adm-tab-btn--active' : ''}`}
              onClick={() => setTab('reports')}
            >
              Content Reports ({reports.length})
            </button>
            <button
              type="button"
              className={`adm-tab-btn ${tab === 'contacts' ? 'adm-tab-btn--active' : ''}`}
              onClick={() => {
                setTab('contacts');
                if (!contactsLoaded) void loadContacts(false);
              }}
            >
              Contact Messages {contactsLoaded ? `(${contacts.length})` : ''}
            </button>
          </div>
        ) : null}
      </div>

      {tab === 'contacts' && isSuper ? (
        <section className="adm-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <h2 style={{ fontSize: '15.5px' }}>Urgent Contact Messages</h2>
            <Button size="sm" variant="ghost" onClick={() => void loadContacts(true)}>
              <Icon name="refresh" size={15} />
              Refresh
            </Button>
          </div>

          {loadingContacts ? (
            <Skeleton width="100%" height={100} radius={12} />
          ) : contacts.length === 0 ? (
            <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>No urgent support messages yet.</p>
          ) : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {shownContacts.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      padding: '12px',
                      borderRadius: '12px',
                      border: '1px solid var(--stroke)',
                      background: 'var(--surface-tint)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: '13.5px', color: 'var(--ink)' }}>
                        {c.legalName} · +91 {c.phone}
                      </span>
                      <span style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>
                        {formatRelativeTime(c.createdAt)}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--emerald-deep)', fontWeight: 700 }}>
                      {c.email}
                    </div>
                    <p style={{ fontSize: '13px', lineHeight: 1.45, color: 'var(--ink)', whiteSpace: 'pre-wrap' }}>
                      {c.message}
                    </p>
                  </div>
                ))}
              </div>
              {visibleContactsCount < contacts.length ? (
                <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '6px' }}>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setVisibleContactsCount((c) => c + REPORTS_PAGE_SIZE)}
                  >
                    Show next {REPORTS_PAGE_SIZE} messages
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </section>
      ) : (
        <>
          <section className="adm-card">
            <h2 style={{ fontSize: '15.5px' }}>Open content reports ({filteredReports.length})</h2>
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
              placeholder="Search report ID, target post/reel ID, reporter UID, reason, or uid: type:post after:"
              localCount={filteredReports.length}
              loadedCount={activeSourceReports.length}
              quickFilters={REPORT_QUICK_FILTERS}
              supportsDeepSearch={!devPreview}
              searching={deepSearch.searching}
              digging={deepSearch.digging}
              activeServerQuery={deepSearch.activeServerQuery}
              searchMeta={deepSearch.searchMeta}
              onDeepSearch={() => void deepSearch.triggerDeepSearch()}
              onDigDeeper={() => void deepSearch.triggerDigDeeper()}
              onClearSearch={deepSearch.resetDeepSearch}
            />
            {loading ? (
              <Skeleton width="100%" height={100} radius={12} />
            ) : filteredReports.length === 0 ? (
              <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>
                {deepSearch.searchText.trim() ? 'No reports match your search.' : 'No open reports right now.'}
              </p>
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                    padding: '9px 12px',
                    borderRadius: '12px',
                    background: selectedReportIds.size > 0 ? 'var(--mint)' : 'var(--surface-tint)',
                    border: '1px solid var(--stroke)',
                  }}
                >
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', fontWeight: 700, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={filteredReports.length > 0 && filteredReports.every((r) => selectedReportIds.has(r.id))}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedReportIds(new Set(filteredReports.map((r) => r.id)));
                        } else {
                          setSelectedReportIds(new Set());
                        }
                      }}
                    />
                    <span>
                      {selectedReportIds.size > 0
                        ? `${selectedReportIds.size} selected (of ${filteredReports.length})`
                        : `Select all shown (${filteredReports.length})`}
                    </span>
                  </label>
                  {selectedReportIds.size > 0 ? (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <Button size="sm" variant="secondary" loading={bulkBusy} onClick={() => void handleBulkResolve('dismiss')}>
                        Dismiss ({selectedReportIds.size})
                      </Button>
                      <Button size="sm" variant="danger" loading={bulkBusy} onClick={() => void handleBulkResolve('remove_content')}>
                        Remove content ({selectedReportIds.size})
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setSelectedReportIds(new Set())}>
                        Clear
                      </Button>
                    </div>
                  ) : null}
                </div>

                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th style={{ width: '36px' }} aria-label="Select" />
                        <th>Type</th>
                        <th>Target ID</th>
                        <th>Reason</th>
                        <th>Reported</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredReports.map((r) => (
                        <tr key={r.id}>
                          <td data-label="Select">
                            <input
                              type="checkbox"
                              aria-label={`Select report ${r.id}`}
                              checked={selectedReportIds.has(r.id)}
                              onChange={(e) => {
                                setSelectedReportIds((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(r.id);
                                  else next.delete(r.id);
                                  return next;
                                });
                              }}
                            />
                          </td>
                          <td data-label="Type">
                            <Chip tone={r.targetType === 'post' ? 'emerald' : 'gold'}>
                              {r.targetType}
                            </Chip>
                          </td>
                          <td data-label="Target ID">
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                              <code>{r.targetId}</code>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                <CopyCodeChip
                                  label="Reporter"
                                  value={r.reporterId}
                                  onCopied={(lbl) => toast({ message: `${lbl} UID copied`, tone: 'info' })}
                                />
                                <CopyCodeChip
                                  label="Report"
                                  value={r.id}
                                  onCopied={(lbl) => toast({ message: `${lbl} ID copied`, tone: 'info' })}
                                />
                              </div>
                            </div>
                          </td>
                          <td data-label="Reason" style={{ fontWeight: 600 }}>{r.reason}</td>
                          <td data-label="Reported">{formatRelativeTime(r.createdAt)}</td>
                          <td data-label="Actions">
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handleInspectTarget(r.targetType, r.targetId, r)}
                              >
                                <Icon name={r.targetType === 'reel' ? 'play' : 'image'} size={14} />
                                {r.targetType === 'reel' ? 'Watch Reel' : 'View Post'}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handleResolve(r, 'dismiss')}
                              >
                                Dismiss
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => void handleResolve(r, 'remove_content')}
                              >
                                Remove content
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {hasMoreReports && !deepSearch.serverItems ? (
                  <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '6px' }}>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={loadingMoreReports}
                      onClick={() => void loadMoreReports()}
                    >
                      Load next {REPORTS_PAGE_SIZE} reports
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </section>

          <section className="adm-card">
            <h2 style={{ fontSize: '15.5px' }}>Reels playback errors ({reelErrors.length})</h2>
            {reelErrors.length === 0 ? (
              <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>No Reel playback errors logged.</p>
            ) : (
              <>
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Reel ID</th>
                        <th>Failures</th>
                        <th>Last seen</th>
                        {canModerateReels ? <th>Action</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {shownErrors.map((item) => (
                        <tr key={item.reelId}>
                          <td data-label="Reel ID">
                            <code>{item.reelId}</code>
                          </td>
                          <td data-label="Failures">
                            <Chip tone="danger">{item.count}</Chip>
                          </td>
                          <td data-label="Last seen">{formatRelativeTime(item.lastAt)}</td>
                          {canModerateReels ? (
                            <td data-label="Action">
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => void handleInspectTarget('reel', item.reelId)}
                                >
                                  <Icon name="play" size={14} />
                                  Watch Reel
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => void handleHideBrokenReel(item.reelId)}
                                >
                                  <Icon name="alert" size={14} />
                                  Hide Reel
                                </Button>
                              </div>
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {visibleErrorsCount < reelErrors.length ? (
                  <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '6px' }}>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setVisibleErrorsCount((c) => c + REPORTS_PAGE_SIZE)}
                    >
                      Show next {REPORTS_PAGE_SIZE} alerts
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </section>
        </>
      )}

      {inspectState ? (
        <div
          className="adm-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Inspect reported content"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectState(null);
          }}
        >
          <div className="adm-modal-card" style={{ maxWidth: '640px' }}>
            <div className="adm-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Chip tone={inspectState.type === 'post' ? 'emerald' : 'gold'}>
                  {inspectState.type === 'post' ? 'Post' : 'Reel'}
                </Chip>
                <h3 style={{ fontSize: '16px' }}>Inspect &amp; Review</h3>
              </div>
              <IconButton icon="close" label="Close" onClick={() => setInspectState(null)} />
            </div>

            <div className="adm-modal-body">
              {inspectState.loading ? (
                <Skeleton width="100%" height={240} radius={14} />
              ) : inspectState.error ? (
                <p style={{ fontSize: '13.5px', color: 'var(--danger)' }}>{inspectState.error}</p>
              ) : !inspectState.exists || !inspectState.item ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <p style={{ fontSize: '14px', color: 'var(--text-dim)' }}>
                    This {inspectState.type} (<code>{inspectState.targetId}</code>) no longer exists (already removed).
                  </p>
                </div>
              ) : inspectState.type === 'post' ? (
                (() => {
                  const p = inspectState.item as PostRecord;
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <AuthorBadgeName
                          name={p.authorRole === 'superadmin' ? 'MuslimTube' : p.authorName}
                          role={p.authorRole}
                        />
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <Chip tone={p.status === 'approved' ? 'emerald' : p.status === 'rejected' ? 'danger' : 'warning'}>
                            {p.status}
                          </Chip>
                          <span style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                            {formatRelativeTime(p.createdAt)}
                          </span>
                        </div>
                      </div>

                      {p.authorRole !== 'superadmin' &&
                      (inspectState.authorMeta?.email || inspectState.authorMeta?.verifiedName) ? (
                        <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                          {inspectState.authorMeta?.verifiedName
                            ? `Google: ${inspectState.authorMeta.verifiedName} · `
                            : ''}
                          {inspectState.authorMeta?.email ?? ''}
                        </div>
                      ) : null}

                      {p.postType !== 'text' && p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.caption || 'Reported post image'}
                          style={{
                            width: '100%',
                            maxHeight: '420px',
                            objectFit: 'contain',
                            borderRadius: '14px',
                            background: '#0c1410',
                            border: '1px solid var(--stroke)',
                          }}
                        />
                      ) : null}

                      {p.postType === 'text' ? (
                        <div
                          style={{
                            padding: '16px',
                            borderRadius: '14px',
                            border: '1px solid var(--stroke)',
                            background: 'var(--surface-tint)',
                            lineHeight: 1.75,
                          }}
                        >
                          {p.textBlocks && p.textBlocks.length > 0 ? (
                            p.textBlocks.map((block, bi) => {
                              const pText = block.runs.map((r) => r.text).join('');
                              const dir = resolveParagraphDir(pText, block.dir ?? p.textDirection);
                              return (
                                <p key={bi} dir={dir} style={{ margin: '0 0 8px', textAlign: 'start' }}>
                                  {block.runs.map((r, ri) => {
                                    let node: ReactNode = r.text;
                                    if (r.bold) node = <strong>{node}</strong>;
                                    if (r.italic) node = <em>{node}</em>;
                                    if (r.underline) node = <u>{node}</u>;
                                    if (r.highlight) {
                                      node = (
                                        <mark style={{ background: '#fef08a', padding: '0 3px', borderRadius: '4px' }}>
                                          {node}
                                        </mark>
                                      );
                                    }
                                    return <span key={ri}>{node}</span>;
                                  })}
                                </p>
                              );
                            })
                          ) : (
                            <p dir="auto">{p.textContent || p.caption}</p>
                          )}
                        </div>
                      ) : p.caption ? (
                        <p dir="auto" style={{ fontSize: '14.5px', lineHeight: 1.55, color: 'var(--ink)' }}>
                          {p.caption}
                        </p>
                      ) : null}

                      {inspectState.comments && inspectState.comments.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <strong style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>
                            Recent comments ({inspectState.comments.length})
                          </strong>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '160px', overflowY: 'auto' }}>
                            {inspectState.comments.map((c) => (
                              <div
                                key={c.id}
                                style={{
                                  padding: '8px 10px',
                                  borderRadius: '10px',
                                  background: 'var(--surface-tint)',
                                  border: '1px solid var(--stroke)',
                                  fontSize: '12.5px',
                                }}
                              >
                                <strong>{c.authorRole === 'superadmin' ? 'MuslimTube' : c.authorName}</strong>:{' '}
                                <span>{c.text}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })()
              ) : (
                (() => {
                  const r = inspectState.item as ReelRecord;
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <AuthorBadgeName
                          name={r.submittedByRole === 'superadmin' ? 'MuslimTube' : r.submittedByName || 'MuslimTube Member'}
                          role={r.submittedByRole}
                        />
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <Chip tone={r.active ? 'emerald' : 'danger'}>
                            {r.active ? 'Visible' : 'Hidden'}
                          </Chip>
                          <Chip tone={r.status === 'rejected' ? 'danger' : 'emerald'}>
                            {r.status || 'approved'}
                          </Chip>
                          <span style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                            {r.durationSec}s
                          </span>
                        </div>
                      </div>

                      {r.submittedByRole !== 'superadmin' && (r.submittedByEmail || r.submittedByVerifiedName) ? (
                        <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                          {r.submittedByVerifiedName ? `Google: ${r.submittedByVerifiedName} · ` : ''}
                          {r.submittedByEmail ?? ''}
                        </div>
                      ) : null}

                      <div
                        style={{
                          width: '100%',
                          maxWidth: '300px',
                          aspectRatio: '9 / 16',
                          marginInline: 'auto',
                          borderRadius: '14px',
                          overflow: 'hidden',
                          background: '#0c1410',
                          border: '1px solid var(--stroke)',
                        }}
                      >
                        <iframe
                          title={r.title}
                          src={`https://www.youtube.com/embed/${encodeURIComponent(r.youtubeId)}?rel=0&playsinline=1`}
                          allow="autoplay; encrypted-media; picture-in-picture"
                          allowFullScreen
                          style={{ width: '100%', height: '100%', border: 0 }}
                        />
                      </div>

                      <div>
                        <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--ink)' }}>{r.title}</div>
                        {r.caption ? (
                          <p style={{ fontSize: '13.5px', color: 'var(--text-dim)', marginTop: '4px' }}>
                            &ldquo;{r.caption}&rdquo;
                          </p>
                        ) : null}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <code style={{ fontSize: '12px' }}>{r.youtubeId}</code>
                        <a
                          href={`https://www.youtube.com/shorts/${encodeURIComponent(r.youtubeId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--emerald)' }}
                        >
                          Open on YouTube &rarr;
                        </a>
                      </div>
                    </div>
                  );
                })()
              )}

              {inspectState.report ? (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    flexWrap: 'wrap',
                    paddingTop: '10px',
                    borderTop: '1px solid var(--stroke)',
                  }}
                >
                  <span style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>
                    Reason: <strong>{inspectState.report.reason}</strong>
                  </span>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const rep = inspectState.report!;
                        setInspectState(null);
                        void handleResolve(rep, 'dismiss');
                      }}
                    >
                      Dismiss Report
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        const rep = inspectState.report!;
                        setInspectState(null);
                        void handleResolve(rep, 'remove_content');
                      }}
                    >
                      Remove Content
                    </Button>
                  </div>
                </div>
              ) : inspectState.type === 'reel' && canModerateReels && inspectState.exists ? (
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '10px', borderTop: '1px solid var(--stroke)' }}>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      const rid = inspectState.targetId;
                      setInspectState(null);
                      void handleHideBrokenReel(rid);
                    }}
                  >
                    Hide Reel
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
