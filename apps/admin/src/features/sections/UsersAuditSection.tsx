import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatRelativeTime,
  matchesSearchFields,
  parseUniversalSearchQuery,
  toAuditSearchFields,
  toUserSearchFields,
  type AdminSortOrder,
  type AuditLogRecord,
  type SearchMeta,
  type UserProfile,
} from '@muslimtube/shared';
import {
  Button,
  Chip,
  CopyCodeChip,
  Skeleton,
  UniversalSearchBar,
  type QuickFilterOption,
} from '@/design/components';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
import { useAdminDeepSearch } from '@/features/shared/useAdminDeepSearch';
import { getCachedSection, invalidateAdminCache, setCachedSection } from '@/lib/adminCache';
import { adminApi } from '@/lib/api';
import { mockAuditLog, mockUsers } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { useDialog } from '@/overlays';

const USERS_PAGE_SIZE = 8;
const AUDIT_PAGE_SIZE = 8;

const USER_QUICK_FILTERS: QuickFilterOption[] = [
  { label: 'Active', token: 'status:active' },
  { label: 'Suspended', token: 'status:suspended' },
];

const AUDIT_QUICK_FILTERS: QuickFilterOption[] = [
  { label: 'Revokes', token: 'revoked' },
  { label: 'Suspensions', token: 'suspend' },
  { label: 'Moderation', token: 'moderate' },
  { label: 'Reports', token: 'report' },
];

export default function UsersAuditSection() {
  const { user, runWithStepUp } = useAdminAuth();
  const { confirm, toast, alert } = useDialog();
  const devPreview = isDevPreviewEnabled();

  const isSuper = user?.role === 'superadmin';
  const canViewUsers = isSuper || user?.permissions.canViewUsers === true;

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usersSortOrder, setUsersSortOrder] = useState<AdminSortOrder>('desc');
  const [hasMoreUsers, setHasMoreUsers] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMoreUsers, setLoadingMoreUsers] = useState(false);

  const [audit, setAudit] = useState<AuditLogRecord[]>([]);
  const [auditSortOrder, setAuditSortOrder] = useState<AdminSortOrder>('desc');
  const [hasMoreAudit, setHasMoreAudit] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(isSuper);
  const [loadingMoreAudit, setLoadingMoreAudit] = useState(false);
  const lastAuditCreatedAtRef = useRef<number | null>(null);

  const fetchDeepUsers = useCallback(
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
      const res = await adminApi<{ users: UserProfile[]; searchMeta?: SearchMeta }>(
        `/api/admin/users?sort=${dir}&q=${encodeURIComponent(q)}${beforeParam}`,
      );
      return { items: res.users ?? [], searchMeta: res.searchMeta };
    },
    [],
  );

  const usersDeepSearch = useAdminDeepSearch<UserProfile>({
    fetchPage: fetchDeepUsers,
    getKey: (u) => u.uid,
    sortOrder: usersSortOrder,
    devPreview,
    onError: (err) => {
      void alert({
        title: 'User search failed',
        message: err instanceof Error ? err.message : 'Could not search users.',
      });
    },
  });

  const fetchDeepAudit = useCallback(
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
      const res = await adminApi<{ audit: AuditLogRecord[]; searchMeta?: SearchMeta }>(
        `/api/admin/audit-log?sort=${dir}&q=${encodeURIComponent(q)}${beforeParam}`,
      );
      return { items: res.audit ?? [], searchMeta: res.searchMeta };
    },
    [],
  );

  const auditDeepSearch = useAdminDeepSearch<AuditLogRecord>({
    fetchPage: fetchDeepAudit,
    getKey: (a) => a.id,
    sortOrder: auditSortOrder,
    devPreview,
    onError: (err) => {
      void alert({
        title: 'Audit search failed',
        message: err instanceof Error ? err.message : 'Could not search security log.',
      });
    },
  });

  const loadUsersFirst = useCallback(
    async (force = false) => {
      if (!canViewUsers) {
        setLoading(false);
        return;
      }
      if (devPreview) {
        setUsers([...mockUsers]);
        setHasMoreUsers(false);
        setLoading(false);
        return;
      }
      const cacheKey = `users:first:${usersSortOrder}`;
      if (!force) {
        const cached = getCachedSection<{ users: UserProfile[]; hasMore: boolean }>(cacheKey);
        if (cached) {
          setUsers(cached.users);
          setHasMoreUsers(cached.hasMore);
          setLoading(false);
          return;
        }
      }
      setLoading(true);
      try {
        const usersRes = await adminApi<{ users: UserProfile[]; hasMore: boolean }>(
          `/api/admin/users?sort=${usersSortOrder}&limit=${USERS_PAGE_SIZE}`,
        );
        setUsers(usersRes.users);
        setHasMoreUsers(usersRes.hasMore);
        setCachedSection(cacheKey, { users: usersRes.users, hasMore: usersRes.hasMore });
      } finally {
        setLoading(false);
      }
    },
    [canViewUsers, devPreview, usersSortOrder],
  );

  const loadAuditFirst = useCallback(
    async (force = false) => {
      if (!isSuper) {
        setLoadingAudit(false);
        return;
      }
      if (devPreview) {
        setAudit([...mockAuditLog]);
        setHasMoreAudit(false);
        setLoadingAudit(false);
        return;
      }
      const cacheKey = `audit:first:${auditSortOrder}`;
      if (!force) {
        const cached = getCachedSection<{ audit: AuditLogRecord[]; hasMore: boolean }>(cacheKey);
        if (cached) {
          setAudit(cached.audit);
          setHasMoreAudit(cached.hasMore);
          lastAuditCreatedAtRef.current =
            cached.audit.length > 0 ? cached.audit[cached.audit.length - 1].createdAt ?? null : null;
          setLoadingAudit(false);
          return;
        }
      }
      setLoadingAudit(true);
      try {
        const auditRes = await adminApi<{ audit: AuditLogRecord[]; hasMore?: boolean }>(
          `/api/admin/audit-log?sort=${auditSortOrder}&limit=${AUDIT_PAGE_SIZE}`,
        ).catch(() => null);
        if (auditRes) {
          const nextAudit = auditRes.audit ?? [];
          lastAuditCreatedAtRef.current =
            nextAudit.length > 0 ? nextAudit[nextAudit.length - 1].createdAt ?? null : null;
          const moreAudit = auditRes.hasMore === true;
          setAudit(nextAudit);
          setHasMoreAudit(moreAudit);
          setCachedSection(cacheKey, { audit: nextAudit, hasMore: moreAudit });
        }
      } finally {
        setLoadingAudit(false);
      }
    },
    [auditSortOrder, devPreview, isSuper],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadUsersFirst(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadUsersFirst]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAuditFirst(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAuditFirst]);

  const loadMoreUsers = async () => {
    if (loadingMoreUsers || users.length === 0) return;
    setLoadingMoreUsers(true);
    try {
      const lastTs = users[users.length - 1]?.createdAt;
      const res = await adminApi<{ users: UserProfile[]; hasMore: boolean }>(
        `/api/admin/users?sort=${usersSortOrder}&limit=${USERS_PAGE_SIZE}&before=${encodeURIComponent(String(lastTs))}`,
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
        `/api/admin/audit-log?sort=${auditSortOrder}&limit=${AUDIT_PAGE_SIZE}&before=${encodeURIComponent(String(lastAuditCreatedAtRef.current))}`,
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
      usersDeepSearch.updateServerItem(target.uid, (u) => ({ ...u, suspended: nextSuspended }));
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

  const activeSourceUsers = usersDeepSearch.serverItems ?? users;

  const filteredUsers = useMemo(() => {
    const parsed = parseUniversalSearchQuery(usersDeepSearch.searchText);
    const list = activeSourceUsers.filter((u) =>
      matchesSearchFields(parsed, toUserSearchFields(u)),
    );
    return [...list].sort((a, b) =>
      usersSortOrder === 'asc' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    );
  }, [activeSourceUsers, usersDeepSearch.searchText, usersSortOrder]);

  const activeSourceAudit = auditDeepSearch.serverItems ?? audit;

  const filteredAudit = useMemo(() => {
    const parsed = parseUniversalSearchQuery(auditDeepSearch.searchText);
    const list = activeSourceAudit.filter((entry) =>
      matchesSearchFields(parsed, toAuditSearchFields(entry)),
    );
    return [...list].sort((a, b) =>
      auditSortOrder === 'asc' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    );
  }, [activeSourceAudit, auditDeepSearch.searchText, auditSortOrder]);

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
        </div>

        <UniversalSearchBar
          value={usersDeepSearch.searchText}
          onChange={usersDeepSearch.setSearchText}
          sortOrder={usersSortOrder}
          onSortOrderChange={(nextDir) => {
            setUsersSortOrder(nextDir);
            if (usersDeepSearch.activeServerQuery) {
              void usersDeepSearch.triggerDeepSearch(usersDeepSearch.activeServerQuery, nextDir);
            }
          }}
          placeholder="Search UID, email, nickname, Google name, country, or uid: email: status:suspended after:"
          localCount={filteredUsers.length}
          loadedCount={activeSourceUsers.length}
          quickFilters={USER_QUICK_FILTERS}
          supportsDeepSearch={!devPreview}
          searching={usersDeepSearch.searching}
          digging={usersDeepSearch.digging}
          activeServerQuery={usersDeepSearch.activeServerQuery}
          searchMeta={usersDeepSearch.searchMeta}
          onDeepSearch={() => void usersDeepSearch.triggerDeepSearch()}
          onDigDeeper={() => void usersDeepSearch.triggerDigDeeper()}
          onClearSearch={usersDeepSearch.resetDeepSearch}
        />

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
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                          <div>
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
                          </div>
                          <CopyCodeChip
                            label="UID"
                            value={u.uid}
                            onCopied={(lbl) => toast({ message: `${lbl} copied`, tone: 'info' })}
                          />
                        </div>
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

        {hasMoreUsers && !usersDeepSearch.serverItems ? (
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
            <h2 style={{ fontSize: '15.5px' }}>Security activity log ({filteredAudit.length})</h2>
          </div>

          <UniversalSearchBar
            value={auditDeepSearch.searchText}
            onChange={auditDeepSearch.setSearchText}
            sortOrder={auditSortOrder}
            onSortOrderChange={(nextDir) => {
              setAuditSortOrder(nextDir);
              if (auditDeepSearch.activeServerQuery) {
                void auditDeepSearch.triggerDeepSearch(auditDeepSearch.activeServerQuery, nextDir);
              }
            }}
            placeholder="Search actor email, actor UID, action, target ID, or uid: id: after:"
            localCount={filteredAudit.length}
            loadedCount={activeSourceAudit.length}
            quickFilters={AUDIT_QUICK_FILTERS}
            supportsDeepSearch={!devPreview}
            searching={auditDeepSearch.searching}
            digging={auditDeepSearch.digging}
            activeServerQuery={auditDeepSearch.activeServerQuery}
            searchMeta={auditDeepSearch.searchMeta}
            onDeepSearch={() => void auditDeepSearch.triggerDeepSearch()}
            onDigDeeper={() => void auditDeepSearch.triggerDigDeeper()}
            onClearSearch={auditDeepSearch.resetDeepSearch}
          />

          {loadingAudit ? (
            <Skeleton width="100%" height={100} radius={12} />
          ) : filteredAudit.length === 0 ? (
            <p style={{ fontSize: '13.5px', color: 'var(--text-dim)' }}>
              {auditDeepSearch.searchText.trim()
                ? 'No security events match your search.'
                : 'No recent security events.'}
            </p>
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
                  {filteredAudit.map((entry) => (
                    <tr key={entry.id}>
                      <td data-label="Actor">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                          <span>{entry.actorEmail}</span>
                          {entry.actorId ? (
                            <CopyCodeChip
                              label="UID"
                              value={entry.actorId}
                              onCopied={(lbl) => toast({ message: `${lbl} copied`, tone: 'info' })}
                            />
                          ) : null}
                        </div>
                      </td>
                      <td data-label="Action">
                        <Chip>{entry.action}</Chip>
                      </td>
                      <td data-label="Target">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                          <code>
                            {entry.targetType}:{entry.targetId}
                          </code>
                          {entry.targetId ? (
                            <CopyCodeChip
                              label="Target"
                              value={entry.targetId}
                              onCopied={() => toast({ message: 'Target ID copied', tone: 'info' })}
                            />
                          ) : null}
                        </div>
                      </td>
                      <td data-label="When">{formatRelativeTime(entry.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {hasMoreAudit && !auditDeepSearch.serverItems ? (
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
