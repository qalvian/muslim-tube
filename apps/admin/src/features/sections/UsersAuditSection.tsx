import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatRelativeTime,
  type AuditLogRecord,
  type UserProfile,
} from '@muslimtube/shared';
import { Button, Chip, Input, Skeleton } from '@/design/components';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
import { getCachedSection, invalidateAdminCache, setCachedSection } from '@/lib/adminCache';
import { adminApi } from '@/lib/api';
import { mockAuditLog, mockUsers } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { useDialog } from '@/overlays';

const USERS_PAGE_SIZE = 8;
const AUDIT_PAGE_SIZE = 8;

export default function UsersAuditSection() {
  const { user, runWithStepUp } = useAdminAuth();
  const { confirm, toast, alert } = useDialog();
  const devPreview = isDevPreviewEnabled();

  const isSuper = user?.role === 'superadmin';
  const canViewUsers = isSuper || user?.permissions.canViewUsers === true;

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [hasMoreUsers, setHasMoreUsers] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMoreUsers, setLoadingMoreUsers] = useState(false);
  const [search, setSearch] = useState('');

  const [audit, setAudit] = useState<AuditLogRecord[]>([]);
  const [hasMoreAudit, setHasMoreAudit] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(isSuper);
  const [loadingMoreAudit, setLoadingMoreAudit] = useState(false);
  const lastAuditCreatedAtRef = useRef<number | null>(null);

  const loadInitialData = useCallback(
    async (force = false) => {
      if (!canViewUsers) {
        setLoading(false);
        setLoadingAudit(false);
        return;
      }

      if (devPreview) {
        setUsers([...mockUsers]);
        setAudit([...mockAuditLog]);
        setHasMoreUsers(false);
        setHasMoreAudit(false);
        setLoading(false);
        setLoadingAudit(false);
        return;
      }

      if (!force) {
        const cachedUsers = getCachedSection<{ users: UserProfile[]; hasMore: boolean }>('users:first');
        const cachedAudit = isSuper
          ? getCachedSection<{ audit: AuditLogRecord[]; hasMore: boolean }>('audit:first')
          : null;
        if (cachedUsers && (!isSuper || cachedAudit)) {
          setUsers(cachedUsers.users);
          setHasMoreUsers(cachedUsers.hasMore);
          if (cachedAudit) {
            setAudit(cachedAudit.audit);
            setHasMoreAudit(cachedAudit.hasMore);
          }
          setLoading(false);
          setLoadingAudit(false);
          return;
        }
      }

      try {
        const [usersRes, auditRes] = await Promise.all([
          adminApi<{ users: UserProfile[]; hasMore: boolean }>(
            `/api/admin/users?limit=${USERS_PAGE_SIZE}`,
          ),
          isSuper
            ? adminApi<{ audit: AuditLogRecord[]; hasMore?: boolean }>(
                `/api/admin/audit-log?limit=${AUDIT_PAGE_SIZE}`,
              ).catch(() => null)
            : Promise.resolve(null),
        ]);

        setUsers(usersRes.users);
        setHasMoreUsers(usersRes.hasMore);
        setCachedSection('users:first', { users: usersRes.users, hasMore: usersRes.hasMore });

        if (auditRes) {
          const nextAudit = auditRes.audit ?? [];
          lastAuditCreatedAtRef.current =
            nextAudit.length > 0 ? nextAudit[nextAudit.length - 1].createdAt ?? null : null;
          const moreAudit = auditRes.hasMore === true;
          setAudit(nextAudit);
          setHasMoreAudit(moreAudit);
          setCachedSection('audit:first', { audit: nextAudit, hasMore: moreAudit });
        }
      } finally {
        setLoading(false);
        setLoadingAudit(false);
      }
    },
    [canViewUsers, devPreview, isSuper],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadInitialData(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadInitialData]);

  const loadMoreUsers = async () => {
    if (loadingMoreUsers || users.length === 0) return;
    setLoadingMoreUsers(true);
    try {
      const lastTs = users[users.length - 1]?.createdAt;
      const res = await adminApi<{ users: UserProfile[]; hasMore: boolean }>(
        `/api/admin/users?limit=${USERS_PAGE_SIZE}&before=${encodeURIComponent(String(lastTs))}`,
      );
      setHasMoreUsers(res.hasMore);
      setUsers((prev) => {
        const seen = new Set(prev.map((u) => u.uid));
        return [...prev, ...res.users.filter((u) => !seen.has(u.uid))];
      });
    } finally {
      setLoadingMoreUsers(false);
    }
  };

  const loadMoreAudit = async () => {
    if (!isSuper || lastAuditCreatedAtRef.current === null || loadingMoreAudit) return;
    setLoadingMoreAudit(true);
    try {
      const res = await adminApi<{ audit: AuditLogRecord[]; hasMore?: boolean }>(
        `/api/admin/audit-log?limit=${AUDIT_PAGE_SIZE}&before=${encodeURIComponent(String(lastAuditCreatedAtRef.current))}`,
      );
      const next = res.audit ?? [];
      if (next.length > 0) {
        lastAuditCreatedAtRef.current = next[next.length - 1].createdAt ?? null;
      }
      setHasMoreAudit(res.hasMore === true);
      setAudit((prev) => {
        const seen = new Set(prev.map((a) => a.id));
        return [...prev, ...next.filter((a) => !seen.has(a.id))];
      });
    } finally {
      setLoadingMoreAudit(false);
    }
  };

  const handleToggleSuspend = async (target: UserProfile) => {
    if (!isSuper) return;
    const nextSuspended = !target.suspended;
    const ok = await confirm({
      title: nextSuspended ? 'Suspend user?' : 'Unsuspend user?',
      message: `${target.name} (${target.email})`,
      confirmText: nextSuspended ? 'Suspend' : 'Unsuspend',
      destructive: nextSuspended,
    });
    if (!ok) return;

    try {
      await runWithStepUp(nextSuspended ? 'suspend user' : 'unsuspend user', (stepupCode) =>
        adminApi(`/api/admin/users/${encodeURIComponent(target.uid)}/suspend`, {
          method: 'POST',
          body: { suspended: nextSuspended },
          stepupCode,
        }),
      );
      invalidateAdminCache('users:');
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, suspended: nextSuspended } : u)),
      );
      toast({
        message: nextSuspended ? 'User suspended' : 'User unsuspended',
        tone: 'success',
      });
    } catch (err) {
      await alert({
        title: 'Action failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        (u.verifiedName ?? '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.country.toLowerCase().includes(q),
    );
  }, [users, search]);

  if (!canViewUsers) {
    return (
      <div className="adm-card">
        <p style={{ color: 'var(--text-dim)' }}>
          Permission required to view the user directory.
        </p>
      </div>
    );
  }

  return (
    <div className="adm-stack">
      <div className="adm-page-head">
        <div>
          <h1 className="adm-page-title">Users &amp; Activity</h1>
          <p className="adm-page-sub">
            Loaded 8 records at a time with 60s caching to keep Firestore Spark reads minimal.
          </p>
        </div>
      </div>

      <section className="adm-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: '15.5px' }}>Members ({filteredUsers.length})</h2>
          <div style={{ width: '240px', maxWidth: '100%' }}>
            <Input
              placeholder="Search name, email, country"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <Skeleton width="100%" height={120} radius={12} />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Nickname</th>
                  <th>Google name</th>
                  <th>Email</th>
                  <th>Country</th>
                  <th>Age</th>
                  <th>Joined</th>
                  <th>Status</th>
                  {isSuper ? <th>Action</th> : null}
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const verified = u.verifiedName?.trim();
                  const changedNickname = verified && verified !== u.name;
                  return (
                    <tr key={u.uid}>
                      <td data-label="Nickname" style={{ fontWeight: 700 }}>
                        <span>{u.name}</span>
                        {changedNickname ? (
                          <span
                            style={{
                              display: 'inline-block',
                              marginInlineStart: '6px',
                              fontSize: '11px',
                              fontWeight: 700,
                              color: 'var(--emerald-deep)',
                              background: 'var(--emerald-soft)',
                              padding: '1px 6px',
                              borderRadius: '999px',
                            }}
                          >
                            Edited
                          </span>
                        ) : null}
                      </td>
                      <td data-label="Google name" style={{ color: 'var(--text-dim)' }}>
                        {verified || '—'}
                      </td>
                      <td data-label="Email">{u.email}</td>
                      <td data-label="Country">
                        {u.country} ({u.countryCode})
                      </td>
                      <td data-label="Age">{u.age}</td>
                      <td data-label="Joined">{formatRelativeTime(u.createdAt)}</td>
                      <td data-label="Status">
                        <Chip tone={u.suspended ? 'danger' : 'emerald'}>
                          {u.suspended ? 'Suspended' : 'Active'}
                        </Chip>
                      </td>
                      {isSuper ? (
                        <td data-label="Action">
                          <Button
                            size="sm"
                            variant={u.suspended ? 'secondary' : 'danger'}
                            onClick={() => void handleToggleSuspend(u)}
                          >
                            {u.suspended ? 'Unsuspend' : 'Suspend'}
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {hasMoreUsers ? (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '4px' }}>
            <Button
              size="sm"
              variant="secondary"
              loading={loadingMoreUsers}
              onClick={() => void loadMoreUsers()}
            >
              Load next {USERS_PAGE_SIZE} users
            </Button>
          </div>
        ) : null}
      </section>

      {isSuper ? (
        <section className="adm-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <h2 style={{ fontSize: '15.5px' }}>Security activity log ({audit.length})</h2>
          </div>

          {loadingAudit ? (
            <Skeleton width="100%" height={100} radius={12} />
          ) : audit.length === 0 ? (
            <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>No recent security events.</p>
          ) : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Target</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.map((entry) => (
                    <tr key={entry.id}>
                      <td data-label="Actor">{entry.actorEmail}</td>
                      <td data-label="Action">
                        <Chip>{entry.action}</Chip>
                      </td>
                      <td data-label="Target">
                        <code>
                          {entry.targetType}:{entry.targetId}
                        </code>
                      </td>
                      <td data-label="When">{formatRelativeTime(entry.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {hasMoreAudit ? (
            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '4px' }}>
              <Button
                size="sm"
                variant="secondary"
                loading={loadingMoreAudit}
                onClick={() => void loadMoreAudit()}
              >
                Load next {AUDIT_PAGE_SIZE} events
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
