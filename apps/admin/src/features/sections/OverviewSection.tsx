import { useEffect, useState } from 'react';
import { Button, Chip, Icon, Skeleton } from '@/design/components';
import { adminApi } from '@/lib/api';
import { mockPosts, mockReels, mockReports } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { useAdminAuth } from '@/features/auth/adminAuthContext';

export type AdminSectionId = 'overview' | 'reels' | 'posts' | 'reports' | 'team' | 'users' | 'settings';

interface OverviewSectionProps {
  onNavigate: (section: AdminSectionId) => void;
}

export default function OverviewSection({ onNavigate }: OverviewSectionProps) {
  const { user } = useAdminAuth();
  const devPreview = isDevPreviewEnabled();

  const [loading, setLoading] = useState(!devPreview);
  const [counts, setCounts] = useState(() => ({
    pendingPosts: devPreview ? mockPosts.filter((p) => p.status === 'pending').length : 0,
    pendingReels: devPreview ? mockReels.filter((r) => r.status === 'pending').length : 0,
    openReports: devPreview ? mockReports.filter((r) => r.status === 'open').length : 0,
    activeReels: devPreview ? mockReels.filter((r) => r.active).length : 0,
  }));

  useEffect(() => {
    if (devPreview) return;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await adminApi<{
          pendingPosts: number;
          pendingReels: number;
          openReports: number;
          activeReels: number;
        }>('/api/admin/overview');
        if (!cancelled) {
          setCounts(res);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [devPreview]);

  return (
    <div className="adm-stack">
      <div className="adm-page-head">
        <div>
          <h1 className="adm-page-title">Overview</h1>
          <p className="adm-page-sub">
            Signed in as {user?.email} ({user?.role}).
          </p>
        </div>
        <Chip tone={user?.role === 'superadmin' ? 'gold' : 'emerald'}>
          {user?.role === 'superadmin' ? 'Superadmin' : 'Admin'}
        </Chip>
      </div>

      <div className="adm-kpi-grid">
        <div className="adm-card">
          <div className="adm-kpi-label">Pending posts</div>
          {loading ? (
            <Skeleton width={70} height={34} radius={10} />
          ) : (
            <div className="adm-kpi-value">{counts.pendingPosts}</div>
          )}
          <Button variant="secondary" size="sm" onClick={() => onNavigate('posts')}>
            Review queue
          </Button>
        </div>

        <div className="adm-card">
          <div className="adm-kpi-label">Open reports</div>
          {loading ? (
            <Skeleton width={70} height={34} radius={10} />
          ) : (
            <div className="adm-kpi-value">{counts.openReports}</div>
          )}
          <Button variant="secondary" size="sm" onClick={() => onNavigate('reports')}>
            Inspect reports
          </Button>
        </div>

        <div className="adm-card">
          <div className="adm-kpi-label">Pending Reels</div>
          {loading ? (
            <Skeleton width={70} height={34} radius={10} />
          ) : (
            <div className="adm-kpi-value">{counts.pendingReels}</div>
          )}
          <Button variant="secondary" size="sm" onClick={() => onNavigate('reels')}>
            Review Shorts
          </Button>
        </div>

        <div className="adm-card">
          <div className="adm-kpi-label">Active Reels</div>
          {loading ? (
            <Skeleton width={70} height={34} radius={10} />
          ) : (
            <div className="adm-kpi-value">{counts.activeReels}</div>
          )}
          <Button variant="secondary" size="sm" onClick={() => onNavigate('reels')}>
            Manage Reels
          </Button>
        </div>
      </div>

      <div className="adm-card">
        <h2 style={{ fontSize: '18px' }}>Quick actions</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <Button variant="primary" size="sm" onClick={() => onNavigate('reels')}>
            <Icon name="reels" size={18} />
            Add Reels
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('posts')}>
            <Icon name="check" size={18} />
            Moderate posts
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('team')}>
            <Icon name="user" size={18} />
            Team
          </Button>
          {user?.role === 'superadmin' || user?.permissions.canViewUsers ? (
            <Button variant="secondary" size="sm" onClick={() => onNavigate('users')}>
              <Icon name="user" size={18} />
              Users
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" onClick={() => onNavigate('settings')}>
            <Icon name="settings" size={18} />
            Settings &amp; Pop-ups
          </Button>
        </div>
      </div>
    </div>
  );
}
