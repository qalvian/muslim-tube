import { lazy, Suspense, useState } from 'react';
import type { AdminUser } from '@/features/auth/adminAuthContext';
import logoUrl from '@/assets/muslimtube.png';
import {
  AuthorBadgeName,
  Avatar,
  Button,
  Icon,
  Skeleton,
  type IconName,
} from '@/design/components';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
import { TotpSettingsModal } from '@/features/auth/TotpSettingsModal';
import type { AdminSectionId } from '@/features/sections/OverviewSection';
import { useDialog } from '@/overlays';
import './admin.css';

const OverviewSection = lazy(() => import('@/features/sections/OverviewSection'));
const ReelsSection = lazy(() => import('@/features/sections/ReelsSection'));
const PostsSection = lazy(() => import('@/features/sections/PostsSection'));
const ReportsSection = lazy(() => import('@/features/sections/ReportsSection'));
const TeamSection = lazy(() => import('@/features/sections/TeamSection'));
const UsersAuditSection = lazy(() => import('@/features/sections/UsersAuditSection'));
const SettingsSection = lazy(() => import('@/features/sections/SettingsSection'));

interface NavItem {
  id: AdminSectionId;
  label: string;
  icon: IconName;
  canView: (user: AdminUser | null) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: 'home', canView: () => true },
  {
    id: 'reels',
    label: 'Reels',
    icon: 'reels',
    canView: (u) =>
      u?.role === 'superadmin' ||
      Boolean(
        u?.permissions.canModerateReels ||
          u?.permissions.canUploadReels ||
          u?.permissions.canDeleteReels,
      ),
  },
  {
    id: 'posts',
    label: 'Posts',
    icon: 'image',
    canView: (u) =>
      u?.role === 'superadmin' ||
      Boolean(
        u?.permissions.canModeratePosts ||
          u?.permissions.canCreatePosts ||
          u?.permissions.canDeletePosts,
      ),
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: 'flag',
    canView: (u) => u?.role === 'superadmin' || Boolean(u?.permissions.canResolveReports),
  },
  {
    id: 'team',
    label: 'Team',
    icon: 'user',
    canView: (u) => u?.role === 'superadmin' || Boolean(u?.permissions.canRequestAdmins),
  },
  {
    id: 'users',
    label: 'Users',
    icon: 'shield',
    canView: (u) => u?.role === 'superadmin' || Boolean(u?.permissions.canViewUsers),
  },
  { id: 'settings', label: 'Settings', icon: 'settings', canView: () => true },
];

export function AdminShell() {
  const { user, signOut } = useAdminAuth();
  const { confirm } = useDialog();
  const [section, setSection] = useState<AdminSectionId>('overview');
  const [totpModalOpen, setTotpModalOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => item.canView(user));

  const handleSignOut = async () => {
    const ok = await confirm({
      title: 'Sign out?',
      message: 'You will need to sign in with Google again to access Admin.',
      confirmText: 'Sign out',
      destructive: true,
    });
    if (ok) await signOut();
  };

  return (
    <div className="adm-layout">
      <aside className="adm-sidebar" aria-label="Sidebar navigation">
        <div>
          <div className="adm-brand">
            <img src={logoUrl} alt="" width={28} height={34} style={{ objectFit: 'contain' }} />
            <div>
              <div className="adm-brand-title">MuslimTube</div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-dim)', fontWeight: 600 }}>
                Admin console
              </div>
            </div>
          </div>

          <nav className="adm-nav-list">
            {visibleNav.map((item) => (
              <button
                key={item.id}
                type="button"
                className={['adm-nav-btn', section === item.id ? 'adm-nav-btn--active' : ''].join(
                  ' ',
                )}
                onClick={() => setSection(item.id)}
              >
                <Icon name={item.icon} size={20} filled={section === item.id} />
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingInline: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
            <Avatar src={user?.photoURL} name={user?.name} size={32} />
            <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
              <AuthorBadgeName name={user?.name || 'Staff'} role={user?.role} badgeSize={14} />
              <span style={{ fontSize: '11px', color: 'var(--text-dim)', fontWeight: 600 }}>
                {user?.role === 'superadmin' ? 'Superadmin' : 'Admin'}
              </span>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setTotpModalOpen(true)}>
            <Icon name="shield" size={15} />
            2FA Active
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void handleSignOut()}>
            <Icon name="logout" size={16} />
            Sign out
          </Button>
        </div>
      </aside>

      <div className="adm-main">
        <header className="adm-topbar glass">
          <div className="adm-topbar-brand">
            <img src={logoUrl} alt="" width={22} height={26} style={{ objectFit: 'contain' }} />
            <span style={{ fontWeight: 800, fontSize: '14px' }}>
              {visibleNav.find((n) => n.id === section)?.label ?? 'Admin'}
            </span>
          </div>
          <div className="adm-topbar-section">
            {visibleNav.find((n) => n.id === section)?.label ?? 'Admin'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
            <AuthorBadgeName name={user?.name || 'Staff'} role={user?.role} badgeSize={14} />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setTotpModalOpen(true)}
              title="Two-Step Verification (Google Authenticator)"
            >
              <Icon name="shield" size={16} />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void handleSignOut()} title="Sign out">
              <Icon name="logout" size={16} />
            </Button>
          </div>
        </header>

        <main className="adm-content">
          <Suspense
            fallback={
              <div className="adm-card">
                <Skeleton width="100%" height={180} radius={16} />
              </div>
            }
          >
            {section === 'overview' ? <OverviewSection onNavigate={setSection} /> : null}
            {section === 'reels' ? <ReelsSection /> : null}
            {section === 'posts' ? <PostsSection /> : null}
            {section === 'reports' ? <ReportsSection /> : null}
            {section === 'team' ? <TeamSection /> : null}
            {section === 'users' ? <UsersAuditSection /> : null}
            {section === 'settings' ? <SettingsSection /> : null}
          </Suspense>
        </main>
      </div>

      <nav className="adm-mobile-nav glass" aria-label="Mobile navigation">
        {visibleNav.map((item) => (
          <button
            key={item.id}
            type="button"
            className={[
              'adm-mobile-nav__btn',
              section === item.id ? 'adm-mobile-nav__btn--active' : '',
            ].join(' ')}
            onClick={() => setSection(item.id)}
          >
            <Icon name={item.icon} size={20} filled={section === item.id} />
            <span>{item.label.split(' ')[0]}</span>
          </button>
        ))}
      </nav>
      <TotpSettingsModal open={totpModalOpen} onClose={() => setTotpModalOpen(false)} />
    </div>
  );
}
