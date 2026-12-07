import { useCallback, useEffect, useRef, useState } from 'react';
import {
  formatRelativeTime,
  type ContactMessageRecord,
  type ReportRecord,
} from '@muslimtube/shared';
import { Button, Chip, Icon, Skeleton } from '@/design/components';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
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

const REPORTS_PAGE_SIZE = 8;

export default function ReportsSection() {
  const { user } = useAdminAuth();
  const { confirm, toast, alert } = useDialog();
  const devPreview = isDevPreviewEnabled();
  const isSuper = user?.role === 'superadmin';
  const canModerateReels = isSuper || user?.permissions.canModerateReels;

  const [tab, setTab] = useState<'reports' | 'contacts'>('reports');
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

  const lastReportCreatedAtRef = useRef<number | null>(null);

  const loadReports = useCallback(async (force = false) => {
    if (devPreview) {
      setReports([...mockReports]);
      setReelErrors([]);
      setHasMoreReports(false);
      setLoading(false);
      return;
    }

    if (!force) {
      const cached = getCachedSection<{
        reports: ReportRecord[];
        hasMoreReports: boolean;
        reelErrors: ReelErrorSummary[];
      }>('reports:main');
      if (cached) {
        setReports(cached.reports);
        setHasMoreReports(cached.hasMoreReports);
        setReelErrors(cached.reelErrors);
        setLoading(false);
        return;
      }
    }

    try {
      const [repRes, errRes] = await Promise.all([
        adminApi<{ reports: ReportRecord[]; hasMore: boolean }>(
          `/api/admin/reports?limit=${REPORTS_PAGE_SIZE}`,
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
      setCachedSection('reports:main', {
        reports: nextReports,
        hasMoreReports: moreReports,
        reelErrors: nextErrors,
      });
    } finally {
      setLoading(false);
    }
  }, [devPreview]);

  const loadMoreReports = async () => {
    if (lastReportCreatedAtRef.current === null || loadingMoreReports) return;
    setLoadingMoreReports(true);
    try {
      const res = await adminApi<{ reports: ReportRecord[]; hasMore: boolean }>(
        `/api/admin/reports?limit=${REPORTS_PAGE_SIZE}&before=${encodeURIComponent(String(lastReportCreatedAtRef.current))}`,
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
    const ids = reports.filter((r) => selectedReportIds.has(r.id)).map((r) => r.id);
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
            <h2 style={{ fontSize: '15.5px' }}>Open content reports ({reports.length})</h2>
            {loading ? (
              <Skeleton width="100%" height={100} radius={12} />
            ) : reports.length === 0 ? (
              <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>No open reports right now.</p>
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
                      checked={reports.length > 0 && reports.every((r) => selectedReportIds.has(r.id))}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedReportIds(new Set(reports.map((r) => r.id)));
                        } else {
                          setSelectedReportIds(new Set());
                        }
                      }}
                    />
                    <span>
                      {selectedReportIds.size > 0
                        ? `${selectedReportIds.size} selected (of ${reports.length})`
                        : `Select all shown (${reports.length})`}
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
                      {reports.map((r) => (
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
                            <code>{r.targetId}</code>
                          </td>
                          <td data-label="Reason" style={{ fontWeight: 600 }}>{r.reason}</td>
                          <td data-label="Reported">{formatRelativeTime(r.createdAt)}</td>
                          <td data-label="Actions">
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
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
                {hasMoreReports ? (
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
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handleHideBrokenReel(item.reelId)}
                              >
                                <Icon name="alert" size={14} />
                                Hide Reel
                              </Button>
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
    </div>
  );
}
