import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  formatRelativeTime,
  matchesSearchFields,
  parseUniversalSearchQuery,
  resolveAdminPermissions,
  toAdminHistorySearchFields,
  toAdminRequestSearchFields,
  type AdminHistoryRecord,
  type AdminPermissions,
  type AdminRequestRecord,
  type AdminSortOrder,
  type RoleRecord,
} from '@muslimtube/shared';
import {
  AuthorBadgeName,
  Button,
  Chip,
  CopyCodeChip,
  Icon,
  IconButton,
  Input,
  Skeleton,
  UniversalSearchBar,
} from '@/design/components';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
import { getCachedSection, invalidateAdminCache, setCachedSection } from '@/lib/adminCache';
import { adminApi } from '@/lib/api';
import { mockAdminRequests, mockInvites, mockRoles } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { useDialog } from '@/overlays';

interface InviteItem {
  email: string;
  invitedBy: string;
  createdAt: number;
}

const TEAM_PAGE_SIZE = 8;

const PERMISSION_LABELS: Array<{
  key: keyof AdminPermissions;
  title: string;
  desc: string;
}> = [
  { key: 'canModeratePosts', title: 'Approve / Reject Posts', desc: 'Moderate pending community posts.' },
  { key: 'canModerateReels', title: 'Approve / Reject Reels', desc: 'Moderate Shorts & toggle active state.' },
  { key: 'canUploadReels', title: 'Upload Reels Directly', desc: 'Add verified YouTube Shorts live.' },
  { key: 'canCreatePosts', title: 'Create Official Posts', desc: 'Publish auto-approved image & text posts.' },
  { key: 'canDeletePosts', title: 'Delete Others Posts', desc: 'Remove any community post permanently.' },
  { key: 'canDeleteReels', title: 'Delete Reels', desc: 'Permanently delete Shorts from Reels.' },
  { key: 'canResolveReports', title: 'Resolve Reports', desc: 'Dismiss reports or take down reported content.' },
  { key: 'canRequestAdmins', title: 'Request New Admins', desc: 'Nominate new admin candidates for review.' },
  { key: 'canViewUsers', title: 'View User Directory', desc: 'View member directory (read-only).' },
  { key: 'canManagePopups', title: 'Manage Pop-ups & Pinning', desc: 'Pin featured posts/reels or post banners.' },
];

export default function TeamSection() {
  const { user, runWithStepUp } = useAdminAuth();
  const { confirm, toast, alert } = useDialog();
  const devPreview = isDevPreviewEnabled();
  const isSuper = user?.role === 'superadmin';

  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [invites, setInvites] = useState<InviteItem[]>([]);
  const [requests, setRequests] = useState<AdminRequestRecord[]>([]);
  const [hasMoreReq, setHasMoreReq] = useState(false);
  const [loadingMoreReq, setLoadingMoreReq] = useState(false);

  const [history, setHistory] = useState<AdminHistoryRecord[]>([]);
  const [hasMoreHist, setHasMoreHist] = useState(false);
  const [loadingMoreHist, setLoadingMoreHist] = useState(false);

  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'requests' | 'history'>('requests');
  const [staffSearch, setStaffSearch] = useState('');
  const [staffSortOrder, setStaffSortOrder] = useState<AdminSortOrder>('desc');
  const [reqHistSearch, setReqHistSearch] = useState('');
  const [reqHistSortOrder, setReqHistSortOrder] = useState<AdminSortOrder>('desc');

  const [appointEmail, setAppointEmail] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqNote, setReqNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingMember, setEditingMember] = useState<RoleRecord | null>(null);
  const [draftPerms, setDraftPerms] = useState<AdminPermissions | null>(null);
  const [savingPerms, setSavingPerms] = useState(false);

  const lastReqCreatedAtRef = useRef<number | null>(null);

  const loadData = useCallback(async (force = false) => {
    if (!user) return;
    if (devPreview) {
      setRoles([...mockRoles]);
      setInvites([...mockInvites]);
      setRequests([...mockAdminRequests]);
      setHistory([]);
      setLoading(false);
      return;
    }

    const cacheKey = `team:${user.uid}:${isSuper}:${reqHistSortOrder}`;
    if (!force) {
      const cached = getCachedSection<{
        roles: RoleRecord[];
        invites: InviteItem[];
        requests: AdminRequestRecord[];
        hasMoreReq: boolean;
        history: AdminHistoryRecord[];
        hasMoreHist: boolean;
      }>(cacheKey);
      if (cached) {
        setRoles(cached.roles);
        setInvites(cached.invites);
        setRequests(cached.requests);
        setHasMoreReq(cached.hasMoreReq);
        setHistory(cached.history);
        setHasMoreHist(cached.hasMoreHist);
        setLoading(false);
        return;
      }
    }

    try {
      if (isSuper) {
        const [rolesRes, reqRes, invRes, histRes] = await Promise.all([
          adminApi<{ roles: RoleRecord[] }>('/api/admin/roles'),
          adminApi<{ requests: AdminRequestRecord[]; hasMore?: boolean }>(
            `/api/admin/requests?limit=${TEAM_PAGE_SIZE}`,
          ),
          adminApi<{ invites: InviteItem[] }>('/api/admin/invites'),
          adminApi<{ history: AdminHistoryRecord[]; hasMore?: boolean }>(
            `/api/admin/history?sort=${reqHistSortOrder}&limit=${TEAM_PAGE_SIZE}`,
          ).catch(() => ({ history: [], hasMore: false })),
        ]);
        const nextRoles = rolesRes.roles ?? [];
        const nextReqs = reqRes.requests ?? [];
        lastReqCreatedAtRef.current =
          nextReqs.length > 0 ? nextReqs[nextReqs.length - 1].createdAt ?? null : null;
        const moreReq = reqRes.hasMore === true;
        const nextHist = histRes.history ?? [];
        const moreHist = histRes.hasMore === true;

        setRoles(nextRoles);
        setRequests(nextReqs);
        setHasMoreReq(moreReq);
        setInvites(invRes.invites);
        setHistory(nextHist);
        setHasMoreHist(moreHist);

        setCachedSection(cacheKey, {
          roles: nextRoles,
          invites: invRes.invites,
          requests: nextReqs,
          hasMoreReq: moreReq,
          history: nextHist,
          hasMoreHist: moreHist,
        });
      } else {
        const reqRes = await adminApi<{ requests: AdminRequestRecord[]; hasMore?: boolean }>(
          `/api/admin/requests?limit=${TEAM_PAGE_SIZE}`,
        );
        const nextReqs = reqRes.requests ?? [];
        lastReqCreatedAtRef.current =
          nextReqs.length > 0 ? nextReqs[nextReqs.length - 1].createdAt ?? null : null;
        const moreReq = reqRes.hasMore === true;
        setRequests(nextReqs);
        setHasMoreReq(moreReq);
        setCachedSection(cacheKey, {
          roles: [],
          invites: [],
          requests: nextReqs,
          hasMoreReq: moreReq,
          history: [],
          hasMoreHist: false,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [devPreview, isSuper, reqHistSortOrder, user]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  const loadMoreRequests = async () => {
    if (!user || lastReqCreatedAtRef.current === null || loadingMoreReq) return;
    setLoadingMoreReq(true);
    try {
      const res = await adminApi<{ requests: AdminRequestRecord[]; hasMore?: boolean }>(
        `/api/admin/requests?limit=${TEAM_PAGE_SIZE}&before=${encodeURIComponent(String(lastReqCreatedAtRef.current))}`,
      );
      const more = res.requests ?? [];
      if (more.length > 0) {
        lastReqCreatedAtRef.current = more[more.length - 1].createdAt ?? null;
      }
      setHasMoreReq(res.hasMore === true);
      setRequests((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...more.filter((m) => !seen.has(m.id))];
      });
    } finally {
      setLoadingMoreReq(false);
    }
  };

  const loadMoreHistory = async () => {
    if (!isSuper || loadingMoreHist || history.length === 0) return;
    setLoadingMoreHist(true);
    try {
      const lastTs = history[history.length - 1]?.createdAt;
      const res = await adminApi<{ history: AdminHistoryRecord[]; hasMore?: boolean }>(
        `/api/admin/history?sort=${reqHistSortOrder}&limit=${TEAM_PAGE_SIZE}&before=${encodeURIComponent(String(lastTs))}`,
      );
      setHasMoreHist(res.hasMore === true);
      setHistory((prev) => {
        const seen = new Set(prev.map((h) => h.id));
        return [...prev, ...(res.history ?? []).filter((h) => !seen.has(h.id))];
      });
    } finally {
      setLoadingMoreHist(false);
    }
  };

  const handleAppoint = async (e: FormEvent) => {
    e.preventDefault();
    const clean = appointEmail.trim().toLowerCase();
    if (!clean) return;
    setSubmitting(true);
    try {
      const res = await runWithStepUp('appoint admin', (stepupCode) =>
        adminApi<{ status: 'appointed' | 'invited'; email: string }>('/api/admin/appoint', {
          method: 'POST',
          body: { email: clean },
          stepupCode,
        }),
      );
      setAppointEmail('');
      invalidateAdminCache('team:');
      toast({
        message:
          res.status === 'appointed'
            ? `${res.email} appointed immediately`
            : `${res.email} pre-approved for admin on first sign-in`,
        tone: 'success',
      });
      await loadData(true);
    } catch (err) {
      await alert({
        title: 'Could not appoint admin',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (member: RoleRecord) => {
    const ok = await confirm({
      title: 'Revoke admin access?',
      message: `${member.name} (${member.email}) will lose admin access & blue badge immediately everywhere.`,
      confirmText: 'Revoke',
      destructive: true,
    });
    if (!ok) return;

    try {
      await runWithStepUp('revoke admin access', (stepupCode) =>
        adminApi('/api/admin/revoke', { method: 'POST', body: { uid: member.uid }, stepupCode }),
      );
      invalidateAdminCache('team:');
      toast({ message: 'Admin revoked and verified tick cleared', tone: 'success' });
      await loadData(true);
    } catch (err) {
      await alert({
        title: 'Revoke failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleReset2fa = async (member: RoleRecord) => {
    const ok = await confirm({
      title: 'Reset Google Authenticator 2FA?',
      message: `Confirm you verified ${member.name} (${member.email}) out-of-band. Their current 2FA key and sessions will be revoked and they must re-enroll before entering Admin.`,
      confirmText: 'Reset 2FA',
      destructive: true,
    });
    if (!ok) return;

    try {
      await runWithStepUp('reset admin 2FA', (stepupCode) =>
        adminApi('/api/admin/2fa/reset', { method: 'POST', body: { uid: member.uid }, stepupCode }),
      );
      toast({ message: `2FA reset for ${member.email}. Next login will require new QR setup.`, tone: 'success' });
    } catch (err) {
      await alert({
        title: '2FA reset failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleOpenPerms = (member: RoleRecord) => {
    setEditingMember(member);
    setDraftPerms(resolveAdminPermissions('admin', member.permissions));
  };

  const handleSavePerms = async () => {
    if (!editingMember || !draftPerms) return;
    setSavingPerms(true);
    try {
      await runWithStepUp('save admin powers', (stepupCode) =>
        adminApi('/api/admin/permissions', {
          method: 'POST',
          body: { uid: editingMember.uid, permissions: draftPerms },
          stepupCode,
        }),
      );
      setEditingMember(null);
      setDraftPerms(null);
      invalidateAdminCache('team:');
      toast({ message: `Updated permissions for ${editingMember.name}`, tone: 'success' });
      await loadData(true);
    } catch (err) {
      await alert({
        title: 'Could not save permissions',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSavingPerms(false);
    }
  };

  const handleRequestDecision = async (reqItem: AdminRequestRecord, decision: 'approved' | 'rejected') => {
    try {
      await runWithStepUp('approve or reject admin request', (stepupCode) =>
        adminApi(`/api/admin/requests/${encodeURIComponent(reqItem.id)}/decision`, {
          method: 'POST',
          body: { decision },
          stepupCode,
        }),
      );
      invalidateAdminCache('team:');
      toast({
        message: decision === 'approved' ? 'Request approved' : 'Request rejected',
        tone: 'success',
      });
      await loadData(true);
    } catch (err) {
      await alert({
        title: 'Decision failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!reqEmail.trim() || !reqNote.trim()) return;
    setSubmitting(true);
    try {
      await adminApi('/api/admin/requests', {
        method: 'POST',
        body: { targetEmail: reqEmail.trim().toLowerCase(), note: reqNote.trim() },
      });
      setReqEmail('');
      setReqNote('');
      invalidateAdminCache('team:');
      toast({ message: 'Admin request sent to superadmin', tone: 'success' });
      await loadData(true);
    } catch (err) {
      await alert({
        title: 'Request failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const activeStaffEmails = new Set(roles.map((r) => r.email.toLowerCase()));
  const pendingInviteEmails = new Set(invites.map((i) => i.email.toLowerCase()));

  const filteredRoles = useMemo(() => {
    const parsed = parseUniversalSearchQuery(staffSearch);
    const list = roles.filter((r) =>
      matchesSearchFields(parsed, {
        id: r.uid,
        uids: [r.uid, r.appointedBy],
        emails: [r.email],
        names: [r.name],
        statuses: [r.role],
        types: [r.role],
        createdAt: r.createdAt,
        extraText: [r.appointedBy],
      }),
    );
    return [...list].sort((a, b) =>
      staffSortOrder === 'asc' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    );
  }, [roles, staffSearch, staffSortOrder]);

  const filteredRequests = useMemo(() => {
    const parsed = parseUniversalSearchQuery(reqHistSearch);
    const list = requests.filter((reqItem) =>
      matchesSearchFields(parsed, toAdminRequestSearchFields(reqItem)),
    );
    return [...list].sort((a, b) =>
      reqHistSortOrder === 'asc' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    );
  }, [reqHistSearch, reqHistSortOrder, requests]);

  const filteredHistory = useMemo(() => {
    const parsed = parseUniversalSearchQuery(reqHistSearch);
    const list = history.filter((h) =>
      matchesSearchFields(parsed, toAdminHistorySearchFields(h)),
    );
    return [...list].sort((a, b) =>
      reqHistSortOrder === 'asc' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    );
  }, [history, reqHistSearch, reqHistSortOrder]);

  return (
    <div className="adm-stack">
      <div className="adm-page-head">
        <div>
          <h1 className="adm-page-title">Team &amp; Permissions</h1>
          <p className="adm-page-sub">
            {isSuper
              ? 'Appoint admins, customize granular powers, and review full approval/revocation history.'
              : 'Request a new admin for superadmin review.'}
          </p>
        </div>
      </div>

      {isSuper ? (
        <>
          <section className="adm-card">
            <h2 style={{ fontSize: '15.5px' }}>Appoint admin</h2>
            <form onSubmit={(e) => void handleAppoint(e)} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ flex: 1, minWidth: '220px' }}>
                <Input
                  type="email"
                  placeholder="Google email address"
                  value={appointEmail}
                  onChange={(e) => setAppointEmail(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" size="sm" variant="primary" loading={submitting}>
                Appoint / Invite
              </Button>
            </form>
          </section>

          <section className="adm-card">
            <h2 style={{ fontSize: '15.5px' }}>Staff members ({filteredRoles.length})</h2>
            <UniversalSearchBar
              value={staffSearch}
              onChange={setStaffSearch}
              sortOrder={staffSortOrder}
              onSortOrderChange={setStaffSortOrder}
              placeholder="Search staff UID, email, name, role, or uid: email:"
              localCount={filteredRoles.length}
              loadedCount={roles.length}
              quickFilters={[
                { label: 'Superadmin', token: 'type:superadmin' },
                { label: 'Admin', token: 'type:admin' },
              ]}
            />
            {loading ? (
              <Skeleton width="100%" height={90} radius={12} />
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Identity</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Joined</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRoles.map((r) => (
                      <tr key={r.uid}>
                        <td data-label="Identity">
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                            <AuthorBadgeName name={r.name} role={r.role} badgeSize={14} />
                            <CopyCodeChip
                              label="UID"
                              value={r.uid}
                              onCopied={(lbl) => toast({ message: `${lbl} copied`, tone: 'info' })}
                            />
                          </div>
                        </td>
                        <td data-label="Email">{r.email}</td>
                        <td data-label="Role">
                          <Chip tone={r.role === 'superadmin' ? 'gold' : 'emerald'}>{r.role}</Chip>
                        </td>
                        <td data-label="Joined">{formatRelativeTime(r.createdAt)}</td>
                        <td data-label="Actions">
                          {r.role === 'admin' ? (
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => handleOpenPerms(r)}
                              >
                                <Icon name="settings" size={14} />
                                Powers
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => void handleReset2fa(r)}
                              >
                                Reset 2FA
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => void handleRevoke(r)}
                              >
                                Revoke
                              </Button>
                            </div>
                          ) : (
                            <span style={{ fontSize: '12px', color: 'var(--text-faint)' }}>
                              Full Control
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {invites.length > 0 ? (
            <section className="adm-card">
              <h2 style={{ fontSize: '15.5px' }}>Pre-approved invites ({invites.length})</h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {invites.map((inv) => (
                  <Chip key={inv.email} tone="warning">
                    {inv.email}
                  </Chip>
                ))}
              </div>
            </section>
          ) : null}

          <section className="adm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div className="adm-tab-strip">
                <button
                  type="button"
                  className={`adm-tab-btn ${subTab === 'requests' ? 'adm-tab-btn--active' : ''}`}
                  onClick={() => setSubTab('requests')}
                >
                  Admin Requests ({filteredRequests.filter((r) => r.status === 'pending').length} pending)
                </button>
                <button
                  type="button"
                  className={`adm-tab-btn ${subTab === 'history' ? 'adm-tab-btn--active' : ''}`}
                  onClick={() => setSubTab('history')}
                >
                  Admin History ({filteredHistory.length})
                </button>
              </div>
            </div>

            <UniversalSearchBar
              value={reqHistSearch}
              onChange={setReqHistSearch}
              sortOrder={reqHistSortOrder}
              onSortOrderChange={setReqHistSortOrder}
              placeholder="Search UID, email, phone, name, action, note, or uid: status:pending after:"
              localCount={subTab === 'requests' ? filteredRequests.length : filteredHistory.length}
              loadedCount={subTab === 'requests' ? requests.length : history.length}
              quickFilters={
                subTab === 'requests'
                  ? [
                      { label: 'Pending', token: 'status:pending' },
                      { label: 'Approved', token: 'status:approved' },
                      { label: 'Rejected', token: 'status:rejected' },
                    ]
                  : [
                      { label: 'Revoked', token: 'revoked' },
                      { label: 'Appointed', token: 'appointed' },
                      { label: 'Powers', token: 'permissions_updated' },
                    ]
              }
            />

            {subTab === 'requests' ? (
              filteredRequests.length === 0 ? (
                <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>No admin requests match.</p>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {filteredRequests.map((reqItem) => {
                      const emailLower = reqItem.targetEmail.toLowerCase();
                      const isLaterRevoked =
                        Boolean(reqItem.revokedAt) ||
                        (reqItem.status === 'approved' &&
                          !activeStaffEmails.has(emailLower) &&
                          !pendingInviteEmails.has(emailLower));

                      return (
                        <div
                          key={reqItem.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '12px',
                            borderRadius: '12px',
                            border: '1px solid var(--stroke)',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: '1 1 240px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, fontSize: '14px' }}>{reqItem.targetEmail}</span>
                              {reqItem.source === 'user' || reqItem.phone ? (
                                <Chip tone="gold">User request</Chip>
                              ) : null}
                            </div>
                            {reqItem.phone ? (
                              <div style={{ fontSize: '12.5px', color: 'var(--ink)', fontWeight: 600, marginTop: '2px' }}>
                                Phone: +91 {reqItem.phone}
                                {reqItem.targetName ? ` · Name: ${reqItem.targetName}` : ''}
                                {reqItem.targetVerifiedName && reqItem.targetVerifiedName !== reqItem.targetName
                                  ? ` (Google: ${reqItem.targetVerifiedName})`
                                  : ''}
                              </div>
                            ) : null}
                            <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '2px' }}>
                              Requested {new Date(reqItem.createdAt).toLocaleString()} · {reqItem.note}
                              {reqItem.decidedAt
                                ? ` · ${reqItem.status === 'approved' ? 'Approved' : 'Rejected'} ${new Date(reqItem.decidedAt).toLocaleString()}`
                                : ''}
                              {reqItem.revokedAt
                                ? ` · Revoked ${new Date(reqItem.revokedAt).toLocaleString()}`
                                : ''}
                            </div>
                          </div>

                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <Chip
                              tone={
                                reqItem.status === 'approved'
                                  ? 'emerald'
                                  : reqItem.status === 'rejected'
                                    ? 'danger'
                                    : 'warning'
                              }
                            >
                              {reqItem.status}
                            </Chip>
                            {isLaterRevoked ? <Chip tone="danger">Later Revoked</Chip> : null}
                            {reqItem.status === 'pending' ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={() => void handleRequestDecision(reqItem, 'approved')}
                                >
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() => void handleRequestDecision(reqItem, 'rejected')}
                                >
                                  Reject
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {hasMoreReq ? (
                    <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '6px' }}>
                      <Button size="sm" variant="secondary" loading={loadingMoreReq} onClick={() => void loadMoreRequests()}>
                        Load next {TEAM_PAGE_SIZE} requests
                      </Button>
                    </div>
                  ) : null}
                </>
              )
            ) : filteredHistory.length === 0 ? (
              <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>No admin team history matches.</p>
            ) : (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {filteredHistory.map((h) => (
                    <div
                      key={h.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '10px 12px',
                        borderRadius: '12px',
                        border: '1px solid var(--stroke)',
                        background: 'var(--surface-tint)',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--ink)' }}>
                          {h.summary}
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-dim)', marginTop: '2px' }}>
                          By {h.actorEmail} · {new Date(h.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <Chip
                        tone={
                          h.action === 'revoked' || h.action === 'request_rejected'
                            ? 'danger'
                            : h.action === 'permissions_updated'
                              ? 'warning'
                              : 'emerald'
                        }
                      >
                        {h.action.replace('_', ' ')}
                      </Chip>
                    </div>
                  ))}
                </div>
                {hasMoreHist ? (
                  <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '6px' }}>
                    <Button size="sm" variant="secondary" loading={loadingMoreHist} onClick={() => void loadMoreHistory()}>
                      Load next {TEAM_PAGE_SIZE} history items
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </section>
        </>
      ) : (
        <>
          <section className="adm-card">
            <h2 style={{ fontSize: '15.5px' }}>Request a new admin</h2>
            <form onSubmit={(e) => void handleSubmitRequest(e)} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <Input
                label="Candidate Google email"
                type="email"
                value={reqEmail}
                onChange={(e) => setReqEmail(e.target.value)}
                required
              />
              <Input
                label="Reason / note"
                value={reqNote}
                onChange={(e) => setReqNote(e.target.value)}
                maxLength={240}
                required
              />
              <div>
                <Button type="submit" size="sm" variant="primary" loading={submitting}>
                  Submit request
                </Button>
              </div>
            </form>
          </section>

          <section className="adm-card">
            <h2 style={{ fontSize: '15.5px' }}>Your requests</h2>
            {requests.length === 0 ? (
              <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>
                You haven&apos;t submitted any admin requests yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {requests.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: '12px',
                      border: '1px solid var(--stroke)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '13.5px' }}>{r.targetEmail}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                        {r.note} · {new Date(r.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <Chip
                      tone={
                        r.status === 'approved'
                          ? 'emerald'
                          : r.status === 'rejected'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {r.status}
                    </Chip>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {editingMember && draftPerms
        ? createPortal(
            <div
              className="adm-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Customize admin permissions"
              onClick={(e) => {
                if (e.target === e.currentTarget && !savingPerms) setEditingMember(null);
              }}
            >
              <div className="adm-modal-card" style={{ maxWidth: '640px' }}>
                <div className="adm-modal-header">
                  <div>
                    <h2 style={{ fontSize: '16px', fontWeight: 800 }}>
                      Customize Powers · {editingMember.name}
                    </h2>
                    <p style={{ fontSize: '12px', color: 'var(--text-dim)' }}>{editingMember.email}</p>
                  </div>
                  <IconButton
                    icon="close"
                    label="Close permissions editor"
                    onClick={() => setEditingMember(null)}
                  />
                </div>
                <div className="adm-modal-body">
                  <div className="adm-perm-grid">
                    {PERMISSION_LABELS.map((item) => {
                      const enabled = draftPerms[item.key];
                      return (
                        <label
                          key={item.key}
                          style={{
                            display: 'flex',
                            gap: '10px',
                            alignItems: 'flex-start',
                            padding: '10px',
                            borderRadius: '12px',
                            border: enabled ? '1px solid rgba(13, 148, 104, 0.4)' : '1px solid var(--stroke)',
                            background: enabled ? 'rgba(13, 148, 104, 0.05)' : 'var(--surface-tint)',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(e) =>
                              setDraftPerms((prev) =>
                                prev ? { ...prev, [item.key]: e.target.checked } : prev,
                              )
                            }
                            style={{ marginTop: '2px', width: 16, height: 16, accentColor: 'var(--emerald)' }}
                          />
                          <div>
                            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--ink)' }}>
                              {item.title}
                            </div>
                            <div style={{ fontSize: '11.5px', color: 'var(--text-dim)', marginTop: '1px' }}>
                              {item.desc}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                    <Button size="sm" variant="ghost" onClick={() => setEditingMember(null)} disabled={savingPerms}>
                      Cancel
                    </Button>
                    <Button size="sm" variant="primary" loading={savingPerms} onClick={() => void handleSavePerms()}>
                      Save permissions
                    </Button>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
