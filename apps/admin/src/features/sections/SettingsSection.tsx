import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BROADCAST_FONT_OPTIONS,
  DEFAULT_APP_PUBLIC_CONFIG,
  MAINTENANCE_DESIGNS,
  POPUP_DESIGNS,
  PROMO_SLIDE_DESIGNS,
  TOP_BANNER_DESIGNS,
  findPreset,
  getBroadcastFontFamily,
  type AppFullScreenShowcaseConfig,
  type AppPromoSlide,
  type AppPublicConfig,
  type BroadcastFontKey,
  type MaintenanceDesignKey,
  type PopupDesignKey,
  type PostRecord,
  type PromoSlideThemeKey,
  type ReelRecord,
  type TopBannerDesignKey,
} from '@muslimtube/shared';
import { Button, Chip, Icon, Input, Skeleton, Toggle } from '@/design/components';
import { OtpCodeInput } from '@/features/auth/OtpCodeInput';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
import { adminApi, clearAdmin2faToken } from '@/lib/api';
import { isDevPreviewEnabled, validateAdminEnv } from '@/lib/env';
import { useDialog } from '@/overlays';

type ConfigSectionKey =
  | 'maintenance'
  | 'topBanner'
  | 'popupModal'
  | 'promoSlides'
  | 'fullScreenShowcase'
  | 'pins'
  | 'version';

const SPARKLE_COORDS = [
  { top: '12%', left: '10%', delay: '0s' },
  { top: '24%', left: '84%', delay: '0.5s' },
  { top: '65%', left: '18%', delay: '1.1s' },
  { top: '76%', left: '78%', delay: '0.7s' },
];

function PreviewSparkles({ active }: { active?: boolean }) {
  if (!active) return null;
  return (
    <div className="adm-sparkle-layer" aria-hidden="true">
      {SPARKLE_COORDS.map((dot, idx) => (
        <span
          key={idx}
          className="adm-sparkle-star"
          style={{ top: dot.top, left: dot.left, animationDelay: dot.delay }}
        >
          ✦
        </span>
      ))}
    </div>
  );
}

const BANNER_BUTTON_PRESETS = ['Learn More', 'Open Now', 'Read More', 'Watch Now', 'Update App'];

function normalizePins(arr?: string[], single?: string | null): string[] {
  if (Array.isArray(arr) && arr.length > 0) return arr;
  return single ? [single] : [];
}

function moveItem<T>(list: T[], idx: number, dir: -1 | 1): T[] {
  const nextIdx = idx + dir;
  if (nextIdx < 0 || nextIdx >= list.length) return list;
  const copy = [...list];
  [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
  return copy;
}

export default function SettingsSection() {
  const { user, refreshSession, signOut } = useAdminAuth();
  const { toast, alert, confirm } = useDialog();
  const devPreview = isDevPreviewEnabled();

  const canManageApp =
    user?.role === 'superadmin' || user?.permissions.canManagePopups === true;

  const [tab, setTab] = useState<'security' | 'app'>(() =>
    canManageApp ? 'app' : 'security',
  );

  // Security / 2FA key rotation state
  const [totpBusy, setTotpBusy] = useState(false);
  const [disableCode, setDisableCode] = useState('');
  const [totpError, setTotpError] = useState<string | null>(null);
  const [totpShakeKey, setTotpShakeKey] = useState(0);

  // App controls state
  const [config, setConfig] = useState<AppPublicConfig>(DEFAULT_APP_PUBLIC_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState(canManageApp);
  const [savingSection, setSavingSection] = useState<ConfigSectionKey | null>(null);
  const [fsPreviewIdx, setFsPreviewIdx] = useState(0);

  // Friendly pickers for multiple ordered pins
  const [recentPosts, setRecentPosts] = useState<PostRecord[]>([]);
  const [recentReels, setRecentReels] = useState<ReelRecord[]>([]);
  const [manualPostId, setManualPostId] = useState('');
  const [manualReelId, setManualReelId] = useState('');

  const loadConfig = useCallback(async () => {
    if (!canManageApp || devPreview) {
      setLoadingConfig(false);
      return;
    }
    try {
      const { env } = validateAdminEnv();
      const res = await fetch(`${env.apiBaseUrl}/api/app-config`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as AppPublicConfig;
        setConfig({
          ...DEFAULT_APP_PUBLIC_CONFIG,
          ...data,
          maintenance: { ...DEFAULT_APP_PUBLIC_CONFIG.maintenance, ...data.maintenance },
          topBanner: { ...DEFAULT_APP_PUBLIC_CONFIG.topBanner, ...data.topBanner },
          popupModal: { ...DEFAULT_APP_PUBLIC_CONFIG.popupModal, ...data.popupModal },
          fullScreenShowcase: {
            ...DEFAULT_APP_PUBLIC_CONFIG.fullScreenShowcase!,
            ...(data.fullScreenShowcase ?? {}),
            slides: data.fullScreenShowcase?.slides ?? [],
          },
          pinnedPostIds: normalizePins(data.pinnedPostIds, data.pinnedPostId),
          pinnedReelIds: normalizePins(data.pinnedReelIds, data.pinnedReelId),
        });
      }
    } catch {
      // keep defaults
    } finally {
      setLoadingConfig(false);
    }
  }, [canManageApp, devPreview]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadConfig();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadConfig]);

  // Load recent approved posts & reels so admin can pick pins without copying IDs
  useEffect(() => {
    if (!canManageApp || devPreview || tab !== 'app') return;
    void Promise.all([
      adminApi<{ posts: PostRecord[] }>('/api/admin/posts?status=approved&limit=25').catch(() => null),
      adminApi<{ reels: ReelRecord[] }>('/api/admin/reels?status=approved&limit=25').catch(() => null),
    ]).then(([postRes, reelRes]) => {
      if (postRes?.posts) {
        setRecentPosts(postRes.posts);
      }
      if (reelRes?.reels) {
        setRecentReels(reelRes.reels);
      }
    });
  }, [canManageApp, devPreview, tab]);

  if (!user) return null;

  const handleDisable2fa = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = disableCode.replace(/\D+/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setTotpError('Enter your current 6-digit authenticator code.');
      setTotpShakeKey((k) => k + 1);
      return;
    }
    const ok = await confirm({
      title: 'Rotate Authenticator 2FA Key?',
      message:
        '2FA is compulsory for all staff. Clearing your current key will immediately open the QR setup wizard and issue 8 new backup codes.',
      confirmText: 'Rotate Key',
      destructive: true,
    });
    if (!ok) return;

    setTotpError(null);
    setTotpBusy(true);
    try {
      await adminApi('/api/admin/2fa/disable', {
        method: 'POST',
        body: { code: cleaned },
      });
      await clearAdmin2faToken();
      setDisableCode('');
      await refreshSession();
      toast({ message: 'Existing key cleared — complete new 2FA setup now.', tone: 'info' });
    } catch (err) {
      setTotpError(err instanceof Error ? err.message : 'Could not rotate 2FA key.');
      setTotpShakeKey((k) => k + 1);
    } finally {
      setTotpBusy(false);
    }
  };

  const fsShowcase: AppFullScreenShowcaseConfig =
    config.fullScreenShowcase ?? DEFAULT_APP_PUBLIC_CONFIG.fullScreenShowcase!;
  const pinnedPostIds = normalizePins(config.pinnedPostIds, config.pinnedPostId);
  const pinnedReelIds = normalizePins(config.pinnedReelIds, config.pinnedReelId);

  const pushSection = async (section: ConfigSectionKey, label: string) => {
    setSavingSection(section);
    try {
      let body: Record<string, unknown> = { section };
      if (section === 'maintenance') {
        body = { section, maintenance: config.maintenance };
      } else if (section === 'topBanner') {
        body = { section, topBanner: config.topBanner };
      } else if (section === 'popupModal') {
        body = { section, popupModal: config.popupModal };
      } else if (section === 'promoSlides') {
        body = {
          section,
          promoSlidesEnabled: config.promoSlidesEnabled,
          promoSlides: config.promoSlides,
        };
      } else if (section === 'fullScreenShowcase') {
        body = {
          section,
          fullScreenShowcase: fsShowcase,
        };
      } else if (section === 'pins') {
        body = {
          section,
          pinnedPostIds,
          pinnedReelIds,
          pinnedPostId: pinnedPostIds[0] ?? null,
          pinnedReelId: pinnedReelIds[0] ?? null,
        };
      } else if (section === 'version') {
        body = {
          section,
          latestVersion: config.latestVersion.trim() || '1.0.0',
          forceUpdate: config.forceUpdate,
          updateUrl: config.updateUrl,
          releaseNotes: config.releaseNotes,
        };
      }

      if (!devPreview) {
        const saved = await adminApi<AppPublicConfig>('/api/admin/app-config', {
          method: 'PATCH',
          body,
        });
        setConfig((prev) => ({ ...prev, ...saved }));
      }
      toast({ message: `${label} updated live for all app users`, tone: 'success' });
    } catch (err) {
      await alert({
        title: 'Could not save changes',
        message: err instanceof Error ? err.message : 'Please check your fields and try again.',
      });
    } finally {
      setSavingSection(null);
    }
  };

  const addPromoSlide = () => {
    if (config.promoSlides.length >= 10) return;
    const nextSlide: AppPromoSlide = {
      id: `slide-${Date.now()}`,
      title: 'Important Announcement',
      subtitle: 'Write short highlights users can swipe through at the top of Home.',
      badge: 'Featured',
      theme: 'emerald',
      font: 'modern',
      sparkle: false,
      actionLabel: '',
      actionUrl: '',
    };
    setConfig((prev) => ({
      ...prev,
      promoSlidesEnabled: true,
      promoSlides: [...prev.promoSlides, nextSlide],
    }));
  };

  const addFullScreenSlide = () => {
    if (fsShowcase.slides.length >= 6) return;
    const nextSlide: AppPromoSlide = {
      id: `fs-${Date.now()}`,
      title: 'Welcome to What’s New',
      subtitle: 'Describe a major update or message before users enter MuslimTube.',
      badge: 'Major Update',
      theme: 'festive_sparkle',
      font: 'geometric',
      sparkle: true,
      actionLabel: '',
      actionUrl: '',
    };
    setConfig((prev) => ({
      ...prev,
      fullScreenShowcase: {
        ...fsShowcase,
        enabled: true,
        slides: [...fsShowcase.slides, nextSlide],
      },
    }));
    setFsPreviewIdx(fsShowcase.slides.length);
  };

  // Resolved visual presets for live previews
  const maintKey =
    config.maintenance.design ??
    (config.maintenance.mode === 'strict_blank'
      ? 'strict_blank'
      : config.maintenance.mode === 'dark_notice'
        ? 'midnight_stars'
        : 'emerald_calm');
  const maintPreset = findPreset(MAINTENANCE_DESIGNS, maintKey);
  const maintFont = getBroadcastFontFamily(config.maintenance.font);
  const maintSparkle = config.maintenance.sparkle ?? maintPreset.defaultSparkle;

  const bannerKey = config.topBanner.design ?? 'navy';
  const bannerPreset = findPreset(TOP_BANNER_DESIGNS, bannerKey);
  const bannerFont = getBroadcastFontFamily(config.topBanner.font);
  const bannerSparkle = config.topBanner.sparkle ?? bannerPreset.defaultSparkle;

  const popupKey = config.popupModal.design ?? 'clean';
  const popupPreset = findPreset(POPUP_DESIGNS, popupKey);
  const popupFont = getBroadcastFontFamily(config.popupModal.font);
  const popupSparkle = config.popupModal.sparkle ?? popupPreset.defaultSparkle;

  const activeFsSlide =
    fsShowcase.slides[Math.min(fsPreviewIdx, Math.max(0, fsShowcase.slides.length - 1))];
  const activeFsPreset = findPreset(PROMO_SLIDE_DESIGNS, activeFsSlide?.theme);

  const addPinnedPost = (id: string) => {
    const clean = id.trim();
    if (!clean || pinnedPostIds.includes(clean) || pinnedPostIds.length >= 15) return;
    const next = [...pinnedPostIds, clean];
    setConfig((prev) => ({ ...prev, pinnedPostIds: next, pinnedPostId: next[0] ?? null }));
  };

  const addPinnedReel = (id: string) => {
    const clean = id.trim();
    if (!clean || pinnedReelIds.includes(clean) || pinnedReelIds.length >= 15) return;
    const next = [...pinnedReelIds, clean];
    setConfig((prev) => ({ ...prev, pinnedReelIds: next, pinnedReelId: next[0] ?? null }));
  };

  return (
    <div className="adm-stack">
      <div className="adm-page-head">
        <div>
          <h1 className="adm-page-title">Settings</h1>
          <p className="adm-page-sub">
            {canManageApp
              ? 'Design live banners, full-screen showcases, pop-ups, pinned posts, and app updates.'
              : 'Manage your Google Authenticator 2-step verification and permissions.'}
          </p>
        </div>

        <div className="adm-tab-strip">
          {canManageApp ? (
            <button
              type="button"
              className={`adm-tab-btn ${tab === 'app' ? 'adm-tab-btn--active' : ''}`}
              onClick={() => setTab('app')}
            >
              Screens, Pop-ups &amp; Pins
            </button>
          ) : null}
          <button
            type="button"
            className={`adm-tab-btn ${tab === 'security' ? 'adm-tab-btn--active' : ''}`}
            onClick={() => setTab('security')}
          >
            Security &amp; 2FA
          </button>
        </div>
      </div>

      {tab === 'security' ? (
        <>
          <section className="adm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: '16px' }}>Google Authenticator (Mandatory 2-Step Verification)</h2>
                <p style={{ fontSize: '13px', color: 'var(--text-dim)', marginTop: '2px' }}>
                  Required for all admin &amp; superadmin accounts. Enforced on every staff request.
                </p>
              </div>
              <Chip tone="emerald">Compulsory · Active</Chip>
            </div>

            <form
              onSubmit={(e) => void handleDisable2fa(e)}
              style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '400px' }}
            >
              <p style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--ink)' }}>
                Rotate 2FA key &amp; regenerate 8 backup codes
              </p>
              <OtpCodeInput
                value={disableCode}
                onChange={(next) => {
                  setDisableCode(next);
                  if (totpError) setTotpError(null);
                }}
                disabled={totpBusy}
                hasError={Boolean(totpError)}
                shakeKey={totpShakeKey}
                autoFocus={false}
              />
              {totpError ? (
                <p className="adm-auth-alert" role="alert">
                  {totpError}
                </p>
              ) : null}
              <div>
                <Button
                  type="submit"
                  variant="danger"
                  size="sm"
                  loading={totpBusy}
                  disabled={disableCode.replace(/\D+/g, '').length !== 6}
                >
                  Rotate Key &amp; Re-enroll
                </Button>
              </div>
            </form>
          </section>

          <section className="adm-card">
            <h2 style={{ fontSize: '16px' }}>Your Permissions &amp; Account</h2>
            <p style={{ fontSize: '13px', color: 'var(--text-dim)' }}>
              {user.email} ({user.role})
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {Object.entries(user.permissions).map(([key, enabled]) => (
                <Chip key={key} tone={enabled ? 'emerald' : 'neutral'}>
                  {key.replace(/^can/, '')}: {enabled ? 'Allowed' : 'Off'}
                </Chip>
              ))}
            </div>
            <div>
              <Button variant="danger" size="sm" onClick={() => void signOut()}>
                <Icon name="logout" size={15} />
                Sign out
              </Button>
            </div>
          </section>
        </>
      ) : loadingConfig ? (
        <Skeleton width="100%" height={240} radius={14} />
      ) : (
        <>
          {/* 1. Maintenance & Full-Screen Lock */}
          <section className="adm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: '16px' }}>1. Maintenance &amp; App Lock Screen</h2>
                <p style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>
                  Pause access for regular users right away without needing an app update.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <Toggle
                  checked={config.maintenance.enabled}
                  label="Turn on lock screen"
                  onChange={(enabled) =>
                    setConfig((prev) => ({ ...prev, maintenance: { ...prev.maintenance, enabled } }))
                  }
                />
                <Button
                  size="sm"
                  variant="primary"
                  loading={savingSection === 'maintenance'}
                  onClick={() => void pushSection('maintenance', 'Maintenance screen')}
                >
                  Publish Live
                </Button>
              </div>
            </div>

            <div className="adm-swatch-strip">
              {MAINTENANCE_DESIGNS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  className={`adm-swatch-pill ${maintKey === preset.key ? 'adm-swatch-pill--active' : ''}`}
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      maintenance: {
                        ...prev.maintenance,
                        design: preset.key as MaintenanceDesignKey,
                        mode:
                          preset.key === 'strict_blank'
                            ? 'strict_blank'
                            : preset.key === 'midnight_stars' || preset.key === 'royal_gold'
                              ? 'dark_notice'
                              : 'card',
                        sparkle: preset.defaultSparkle ?? prev.maintenance.sparkle,
                      },
                    }))
                  }
                >
                  <span className="adm-swatch-dot" style={{ background: preset.swatch }} />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>

            <div className="adm-preview-grid">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div className="adm-perm-grid">
                  <label className="mt-field">
                    <span className="mt-field__label">Text Font</span>
                    <select
                      className="mt-input"
                      value={config.maintenance.font ?? 'modern'}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          maintenance: { ...prev.maintenance, font: e.target.value as BroadcastFontKey },
                        }))
                      }
                    >
                      {BROADCAST_FONT_OPTIONS.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="mt-field">
                    <span className="mt-field__label">Top Picture / Icon</span>
                    <select
                      className="mt-input"
                      value={config.maintenance.icon ?? 'wrench'}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          maintenance: {
                            ...prev.maintenance,
                            icon: e.target.value as 'wrench' | 'sparkles' | 'crescent' | 'shield' | 'clock',
                          },
                        }))
                      }
                    >
                      <option value="wrench">Tools / Maintenance</option>
                      <option value="sparkles">Sparkles / Celebration</option>
                      <option value="crescent">Crescent Moon</option>
                      <option value="shield">Safety Shield</option>
                      <option value="clock">Clock / Waiting</option>
                    </select>
                  </label>
                </div>

                <Input
                  label="Main Heading"
                  value={config.maintenance.title}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      maintenance: { ...prev.maintenance, title: e.target.value },
                    }))
                  }
                />
                <Input
                  label="Message for Users"
                  value={config.maintenance.message}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      maintenance: { ...prev.maintenance, message: e.target.value },
                    }))
                  }
                />
                <div className="adm-perm-grid">
                  <Input
                    label="Expected Time (optional)"
                    placeholder="e.g. Back online at 8 PM"
                    value={config.maintenance.etaText ?? ''}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        maintenance: { ...prev.maintenance, etaText: e.target.value },
                      }))
                    }
                  />
                  <Input
                    label="Button Text"
                    placeholder="Check again"
                    value={config.maintenance.buttonLabel ?? 'Check again'}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        maintenance: { ...prev.maintenance, buttonLabel: e.target.value },
                      }))
                    }
                  />
                </div>
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={config.maintenance.showButton !== false && maintKey !== 'strict_blank'}
                      disabled={maintKey === 'strict_blank'}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          maintenance: { ...prev.maintenance, showButton: e.target.checked },
                        }))
                      }
                    />
                    <span>Show refresh button</span>
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(maintSparkle)}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          maintenance: { ...prev.maintenance, sparkle: e.target.checked },
                        }))
                      }
                    />
                    <span>Add sparkle effect</span>
                  </label>
                </div>
              </div>

              <div className="adm-preview-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-dim)' }}>
                    SCREEN PREVIEW
                  </span>
                  <Chip tone={config.maintenance.enabled ? 'warning' : 'neutral'}>
                    {config.maintenance.enabled ? 'ACTIVE LIVE' : 'Off'}
                  </Chip>
                </div>
                <div
                  style={{
                    position: 'relative',
                    overflow: 'hidden',
                    borderRadius: '14px',
                    padding: '20px 14px',
                    textAlign: 'center',
                    background: maintPreset.background,
                    color: maintPreset.textColor,
                    border: maintPreset.border,
                    fontFamily: maintFont,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '7px',
                    alignItems: 'center',
                  }}
                >
                  <PreviewSparkles active={maintSparkle} />
                  {maintKey !== 'strict_blank' ? (
                    <span
                      style={{
                        position: 'relative',
                        zIndex: 1,
                        fontSize: '10px',
                        fontWeight: 800,
                        padding: '3px 9px',
                        borderRadius: '999px',
                        background: maintPreset.badgeBg,
                        color: maintPreset.badgeText,
                      }}
                    >
                      Scheduled Update
                    </span>
                  ) : null}
                  <div style={{ position: 'relative', zIndex: 1, fontSize: '15px', fontWeight: 800 }}>
                    {config.maintenance.title || 'Scheduled maintenance'}
                  </div>
                  <div style={{ position: 'relative', zIndex: 1, fontSize: '12px', color: maintPreset.subTextColor, lineHeight: 1.45 }}>
                    {config.maintenance.message || 'Your message appears here…'}
                  </div>
                  {config.maintenance.etaText ? (
                    <div style={{ position: 'relative', zIndex: 1, fontSize: '11px', fontWeight: 700, color: maintPreset.badgeText }}>
                      {config.maintenance.etaText}
                    </div>
                  ) : null}
                  {maintKey !== 'strict_blank' && config.maintenance.showButton !== false ? (
                    <span
                      style={{
                        position: 'relative',
                        zIndex: 1,
                        marginTop: '4px',
                        padding: '6px 14px',
                        borderRadius: '9px',
                        background: maintPreset.buttonBg,
                        color: maintPreset.buttonText,
                        fontSize: '11.5px',
                        fontWeight: 800,
                      }}
                    >
                      {config.maintenance.buttonLabel || 'Check again'}
                    </span>
                  ) : (
                    <span style={{ position: 'relative', zIndex: 1, fontSize: '10px', opacity: 0.65 }}>
                      (No buttons shown)
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 2. Floating Top Pop Bar (10 Designs + Selectable Fonts + Button Presets) */}
          <section className="adm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: '16px' }}>2. Floating Top Bar (10 Styles &amp; Fonts)</h2>
                <p style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>
                  Sleek bar floating near the top of the app with customizable look, font, and action button.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <Toggle
                  checked={config.topBanner.enabled}
                  label="Show top bar"
                  onChange={(enabled) =>
                    setConfig((prev) => ({ ...prev, topBanner: { ...prev.topBanner, enabled } }))
                  }
                />
                <Button
                  size="sm"
                  variant="primary"
                  loading={savingSection === 'topBanner'}
                  onClick={() => void pushSection('topBanner', 'Floating Top Bar')}
                >
                  Publish Top Bar
                </Button>
              </div>
            </div>

            <div className="adm-swatch-strip">
              {TOP_BANNER_DESIGNS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  className={`adm-swatch-pill ${bannerKey === preset.key ? 'adm-swatch-pill--active' : ''}`}
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      topBanner: {
                        ...prev.topBanner,
                        design: preset.key as TopBannerDesignKey,
                        sparkle: preset.defaultSparkle ?? prev.topBanner.sparkle,
                      },
                    }))
                  }
                >
                  <span className="adm-swatch-dot" style={{ background: preset.swatch }} />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>

            <div className="adm-preview-grid">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div className="adm-perm-grid">
                  <label className="mt-field">
                    <span className="mt-field__label">Text Font</span>
                    <select
                      className="mt-input"
                      value={config.topBanner.font ?? 'modern'}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          topBanner: { ...prev.topBanner, font: e.target.value as BroadcastFontKey },
                        }))
                      }
                    >
                      {BROADCAST_FONT_OPTIONS.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Input
                    label="Small Tag (optional)"
                    placeholder="e.g. New, Live, Important"
                    value={config.topBanner.badgeLabel ?? ''}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        topBanner: { ...prev.topBanner, badgeLabel: e.target.value },
                      }))
                    }
                  />
                </div>

                <Input
                  label="Message Text"
                  placeholder="Write a short message…"
                  value={config.topBanner.text}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      topBanner: { ...prev.topBanner, text: e.target.value },
                    }))
                  }
                />

                <div className="adm-perm-grid">
                  <Input
                    label="Button Label"
                    placeholder="e.g. Learn More"
                    value={config.topBanner.actionLabel ?? ''}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        topBanner: { ...prev.topBanner, actionLabel: e.target.value },
                      }))
                    }
                  />
                  <Input
                    label="Button Link (https://...)"
                    placeholder="https://muslimtube..."
                    value={config.topBanner.actionUrl ?? ''}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        topBanner: { ...prev.topBanner, actionUrl: e.target.value },
                      }))
                    }
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-dim)' }}>
                    Quick button labels:
                  </span>
                  {BANNER_BUTTON_PRESETS.map((lbl) => (
                    <button
                      key={lbl}
                      type="button"
                      className={`adm-swatch-pill ${config.topBanner.actionLabel === lbl ? 'adm-swatch-pill--active' : ''}`}
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          topBanner: { ...prev.topBanner, actionLabel: lbl },
                        }))
                      }
                    >
                      {lbl}
                    </button>
                  ))}
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, marginInlineStart: '6px' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(bannerSparkle)}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          topBanner: { ...prev.topBanner, sparkle: e.target.checked },
                        }))
                      }
                    />
                    <span>Sparkle effect</span>
                  </label>
                </div>
              </div>

              <div className="adm-preview-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-dim)' }}>
                    TOP BAR PREVIEW
                  </span>
                  <Chip tone={config.topBanner.enabled ? 'emerald' : 'neutral'}>
                    {config.topBanner.enabled ? 'LIVE' : 'Off'}
                  </Chip>
                </div>
                <div
                  style={{
                    position: 'relative',
                    overflow: 'hidden',
                    borderRadius: '14px',
                    padding: '10px 12px',
                    background: bannerPreset.background,
                    border: bannerPreset.border,
                    color: bannerPreset.textColor,
                    fontFamily: bannerFont,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                  }}
                >
                  <PreviewSparkles active={bannerSparkle} />
                  <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                    {config.topBanner.badgeLabel ? (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: '999px',
                          fontSize: '10px',
                          fontWeight: 800,
                          background: bannerPreset.badgeBg,
                          color: bannerPreset.badgeText,
                          flexShrink: 0,
                        }}
                      >
                        {config.topBanner.badgeLabel}
                      </span>
                    ) : null}
                    <span>{config.topBanner.text || 'Your floating message appears here…'}</span>
                  </div>
                  {config.topBanner.actionLabel ? (
                    <span
                      style={{
                        position: 'relative',
                        zIndex: 1,
                        padding: '4px 10px',
                        borderRadius: '999px',
                        background: bannerPreset.buttonBg,
                        color: bannerPreset.buttonText,
                        fontSize: '11px',
                        fontWeight: 800,
                        flexShrink: 0,
                      }}
                    >
                      {config.topBanner.actionLabel}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          {/* 3. Center Pop-up Window (8 Designs + Fonts + Sparkle) */}
          <section className="adm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: '16px' }}>3. Center Screen Pop-up Window</h2>
                <p style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>
                  Show an eye-catching pop-up card in the middle of users&apos; screens.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <Toggle
                  checked={config.popupModal.enabled}
                  label="Show pop-up"
                  onChange={(enabled) =>
                    setConfig((prev) => ({ ...prev, popupModal: { ...prev.popupModal, enabled } }))
                  }
                />
                <Button
                  size="sm"
                  variant="primary"
                  loading={savingSection === 'popupModal'}
                  onClick={() => void pushSection('popupModal', 'Center Pop-up')}
                >
                  Publish Pop-up
                </Button>
              </div>
            </div>

            <div className="adm-swatch-strip">
              {POPUP_DESIGNS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  className={`adm-swatch-pill ${popupKey === preset.key ? 'adm-swatch-pill--active' : ''}`}
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      popupModal: {
                        ...prev.popupModal,
                        design: preset.key as PopupDesignKey,
                        sparkle: preset.defaultSparkle ?? prev.popupModal.sparkle,
                      },
                    }))
                  }
                >
                  <span className="adm-swatch-dot" style={{ background: preset.swatch }} />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>

            <div className="adm-preview-grid">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div className="adm-perm-grid">
                  <label className="mt-field">
                    <span className="mt-field__label">Text Font</span>
                    <select
                      className="mt-input"
                      value={config.popupModal.font ?? 'modern'}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          popupModal: { ...prev.popupModal, font: e.target.value as BroadcastFontKey },
                        }))
                      }
                    >
                      {BROADCAST_FONT_OPTIONS.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Input
                    label="Small Top Tag"
                    placeholder="Announcement / New Update"
                    value={config.popupModal.badgeLabel ?? ''}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        popupModal: { ...prev.popupModal, badgeLabel: e.target.value },
                      }))
                    }
                  />
                </div>
                <Input
                  label="Pop-up Heading"
                  value={config.popupModal.title}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      popupModal: { ...prev.popupModal, title: e.target.value },
                    }))
                  }
                />
                <Input
                  label="Pop-up Message"
                  value={config.popupModal.message}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      popupModal: { ...prev.popupModal, message: e.target.value },
                    }))
                  }
                />
                <div className="adm-perm-grid">
                  <Input
                    label="Action Button Text (optional)"
                    placeholder="e.g. Read Details"
                    value={config.popupModal.ctaLabel ?? ''}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        popupModal: { ...prev.popupModal, ctaLabel: e.target.value },
                      }))
                    }
                  />
                  <Input
                    label="Action Link (https://...)"
                    value={config.popupModal.ctaUrl ?? ''}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        popupModal: { ...prev.popupModal, ctaUrl: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="adm-perm-grid">
                  <Input
                    label="Close Button Text"
                    placeholder="Got it"
                    value={config.popupModal.dismissLabel ?? 'Got it'}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        popupModal: { ...prev.popupModal, dismissLabel: e.target.value },
                      }))
                    }
                  />
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
                    <div style={{ flex: 1 }}>
                      <Input
                        label="Update Tag (change to re-show)"
                        value={config.popupModal.id}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            popupModal: { ...prev.popupModal, id: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          popupModal: { ...prev.popupModal, id: `notice-${Date.now()}` },
                        }))
                      }
                    >
                      Re-show All
                    </Button>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={config.popupModal.dismissible}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          popupModal: { ...prev.popupModal, dismissible: e.target.checked },
                        }))
                      }
                    />
                    <span>Let users close this pop-up</span>
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(popupSparkle)}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          popupModal: { ...prev.popupModal, sparkle: e.target.checked },
                        }))
                      }
                    />
                    <span>Add sparkle effect</span>
                  </label>
                </div>
              </div>

              <div className="adm-preview-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-dim)' }}>
                    POP-UP PREVIEW
                  </span>
                  <Chip tone={config.popupModal.enabled ? 'emerald' : 'neutral'}>
                    {config.popupModal.enabled ? 'LIVE' : 'Off'}
                  </Chip>
                </div>
                <div
                  style={{
                    position: 'relative',
                    overflow: 'hidden',
                    background: popupPreset.background,
                    borderRadius: '18px',
                    border: popupPreset.border,
                    padding: '18px 14px',
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    alignItems: 'center',
                    fontFamily: popupFont,
                  }}
                >
                  <PreviewSparkles active={popupSparkle} />
                  <span
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      padding: '3px 10px',
                      borderRadius: '999px',
                      fontSize: '10.5px',
                      fontWeight: 800,
                      background: popupPreset.badgeBg,
                      color: popupPreset.badgeText,
                    }}
                  >
                    {config.popupModal.badgeLabel || 'Announcement'}
                  </span>
                  <div
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      fontSize: '15.5px',
                      fontWeight: 800,
                      color: popupKey === 'emerald_header' ? '#ffffff' : popupPreset.textColor,
                    }}
                  >
                    {config.popupModal.title || 'Pop-up Heading'}
                  </div>
                  <div
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      fontSize: '12px',
                      color: popupPreset.subTextColor,
                      lineHeight: 1.45,
                      marginTop: popupKey === 'emerald_header' ? '8px' : undefined,
                    }}
                  >
                    {config.popupModal.message || 'Pop-up message appears here…'}
                  </div>
                  {config.popupModal.dismissible ? (
                    <span
                      style={{
                        position: 'relative',
                        zIndex: 1,
                        width: '100%',
                        padding: '7px 12px',
                        borderRadius: '10px',
                        background: popupPreset.buttonBg,
                        color: popupPreset.buttonText,
                        fontSize: '12px',
                        fontWeight: 800,
                      }}
                    >
                      {config.popupModal.ctaLabel || config.popupModal.dismissLabel || 'Got it'}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          {/* 4. Home Feed Sliding Cards (10 Designs + Sparkle + Fonts) */}
          <section className="adm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: '16px' }}>4. Home Feed Sliding Showcase Cards (10 Designs)</h2>
                <p style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>
                  Swipeable highlight cards displayed at the top of Home feed.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Toggle
                  checked={config.promoSlidesEnabled}
                  label="Show cards"
                  onChange={(promoSlidesEnabled) =>
                    setConfig((prev) => ({ ...prev, promoSlidesEnabled }))
                  }
                />
                <Button size="sm" variant="secondary" onClick={addPromoSlide} disabled={config.promoSlides.length >= 10}>
                  + Add Card
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  loading={savingSection === 'promoSlides'}
                  onClick={() => void pushSection('promoSlides', 'Sliding Showcase Cards')}
                >
                  Publish Cards
                </Button>
              </div>
            </div>

            {config.promoSlides.map((slide, idx) => {
              const preset = findPreset(PROMO_SLIDE_DESIGNS, slide.theme);
              const slideFont = getBroadcastFontFamily(slide.font);
              const showSparkle = slide.sparkle ?? preset.defaultSparkle;
              return (
                <div
                  key={slide.id}
                  className="adm-preview-grid"
                  style={{
                    padding: '12px',
                    borderRadius: '14px',
                    border: '1px solid var(--stroke)',
                    background: 'var(--surface-tint)',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <Chip tone="emerald">Card {idx + 1}</Chip>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={idx === 0}
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              promoSlides: moveItem(prev.promoSlides, idx, -1),
                            }))
                          }
                        >
                          ↑ Move
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={idx === config.promoSlides.length - 1}
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              promoSlides: moveItem(prev.promoSlides, idx, 1),
                            }))
                          }
                        >
                          ↓
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              promoSlides: prev.promoSlides.filter((s) => s.id !== slide.id),
                            }))
                          }
                        >
                          <Icon name="trash" size={14} />
                          Remove
                        </Button>
                      </div>
                    </div>

                    <div className="adm-perm-grid">
                      <label className="mt-field">
                        <span className="mt-field__label">Card Design (10 options)</span>
                        <select
                          className="mt-input"
                          value={slide.theme}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              promoSlides: prev.promoSlides.map((s) =>
                                s.id === slide.id
                                  ? { ...s, theme: e.target.value as PromoSlideThemeKey }
                                  : s,
                              ),
                            }))
                          }
                        >
                          {PROMO_SLIDE_DESIGNS.map((d) => (
                            <option key={d.key} value={d.key}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="mt-field">
                        <span className="mt-field__label">Text Font</span>
                        <select
                          className="mt-input"
                          value={slide.font ?? 'modern'}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              promoSlides: prev.promoSlides.map((s) =>
                                s.id === slide.id
                                  ? { ...s, font: e.target.value as BroadcastFontKey }
                                  : s,
                              ),
                            }))
                          }
                        >
                          {BROADCAST_FONT_OPTIONS.map((f) => (
                            <option key={f.key} value={f.key}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="adm-perm-grid">
                      <Input
                        label="Heading"
                        value={slide.title}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            promoSlides: prev.promoSlides.map((s) =>
                              s.id === slide.id ? { ...s, title: e.target.value } : s,
                            ),
                          }))
                        }
                      />
                      <Input
                        label="Top Badge"
                        value={slide.badge ?? ''}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            promoSlides: prev.promoSlides.map((s) =>
                              s.id === slide.id ? { ...s, badge: e.target.value } : s,
                            ),
                          }))
                        }
                      />
                    </div>
                    <Input
                      label="Details"
                      value={slide.subtitle}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          promoSlides: prev.promoSlides.map((s) =>
                            s.id === slide.id ? { ...s, subtitle: e.target.value } : s,
                          ),
                        }))
                      }
                    />
                    <div className="adm-perm-grid">
                      <Input
                        label="Button Text (optional)"
                        placeholder="Open"
                        value={slide.actionLabel ?? ''}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            promoSlides: prev.promoSlides.map((s) =>
                              s.id === slide.id ? { ...s, actionLabel: e.target.value } : s,
                            ),
                          }))
                        }
                      />
                      <Input
                        label="Link URL (optional)"
                        value={slide.actionUrl ?? ''}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            promoSlides: prev.promoSlides.map((s) =>
                              s.id === slide.id
                                ? { ...s, actionUrl: e.target.value, actionLabel: s.actionLabel || (e.target.value ? 'Open' : '') }
                                : s,
                            ),
                          }))
                        }
                      />
                    </div>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(showSparkle)}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            promoSlides: prev.promoSlides.map((s) =>
                              s.id === slide.id ? { ...s, sparkle: e.target.checked } : s,
                            ),
                          }))
                        }
                      />
                      <span>Add floating sparkle effect</span>
                    </label>
                  </div>

                  <div
                    style={{
                      position: 'relative',
                      overflow: 'hidden',
                      borderRadius: '16px',
                      padding: '16px',
                      color: preset.textColor,
                      background: preset.background,
                      border: preset.border,
                      fontFamily: slideFont,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <PreviewSparkles active={showSparkle} />
                    <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {slide.badge ? (
                        <span
                          style={{
                            alignSelf: 'flex-start',
                            fontSize: '10px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: preset.badgeBg,
                            color: preset.badgeText,
                          }}
                        >
                          {slide.badge}
                        </span>
                      ) : null}
                      <div style={{ fontSize: '15px', fontWeight: 800 }}>{slide.title}</div>
                      <div style={{ fontSize: '12.5px', color: preset.subTextColor, lineHeight: 1.45 }}>
                        {slide.subtitle}
                      </div>
                    </div>
                    {slide.actionLabel && slide.actionUrl ? (
                      <span
                        style={{
                          position: 'relative',
                          zIndex: 1,
                          alignSelf: 'flex-start',
                          padding: '5px 11px',
                          borderRadius: '999px',
                          background: preset.buttonBg,
                          color: preset.buttonText,
                          fontSize: '11.5px',
                          fontWeight: 800,
                        }}
                      >
                        {slide.actionLabel} →
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </section>

          {/* 5. Full-Screen Launch Showcase (Before App Loads) */}
          <section className="adm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: '16px' }}>5. Full-Screen App Launch Showcase (Before App Opens)</h2>
                <p style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>
                  Full-screen swipeable update slides shown right when users open the app, before entering Home.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Toggle
                  checked={fsShowcase.enabled}
                  label="Turn on launch showcase"
                  onChange={(enabled) =>
                    setConfig((prev) => ({
                      ...prev,
                      fullScreenShowcase: { ...fsShowcase, enabled },
                    }))
                  }
                />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={addFullScreenSlide}
                  disabled={fsShowcase.slides.length >= 6}
                >
                  + Add Full Slide
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  loading={savingSection === 'fullScreenShowcase'}
                  onClick={() => void pushSection('fullScreenShowcase', 'Full-Screen Showcase')}
                >
                  Publish Launch Showcase
                </Button>
              </div>
            </div>

            <div className="adm-preview-grid">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div className="adm-perm-grid">
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end' }}>
                    <div style={{ flex: 1 }}>
                      <Input
                        label="Update Tag (change to show again)"
                        value={fsShowcase.campaignId}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            fullScreenShowcase: { ...fsShowcase, campaignId: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          fullScreenShowcase: { ...fsShowcase, campaignId: `launch-${Date.now()}` },
                        }))
                      }
                    >
                      New Tag
                    </Button>
                  </div>
                  <Input
                    label="Final Button Label"
                    placeholder="Enter MuslimTube"
                    value={fsShowcase.finishLabel ?? 'Enter MuslimTube'}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        fullScreenShowcase: { ...fsShowcase, finishLabel: e.target.value },
                      }))
                    }
                  />
                </div>
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(fsShowcase.showEveryOpen)}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          fullScreenShowcase: { ...fsShowcase, showEveryOpen: e.target.checked },
                        }))
                      }
                    />
                    <span>Show every time user opens app (unchecked = once per Update Tag)</span>
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={fsShowcase.allowSkip !== false}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          fullScreenShowcase: { ...fsShowcase, allowSkip: e.target.checked },
                        }))
                      }
                    />
                    <span>Show Skip button</span>
                  </label>
                </div>
              </div>

              {/* Interactive Multi-Slide Preview */}
              <div className="adm-preview-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-dim)' }}>
                    FULL-SCREEN LAUNCH PREVIEW
                  </span>
                  <Chip tone={fsShowcase.enabled ? 'emerald' : 'neutral'}>
                    {fsShowcase.enabled ? `${fsShowcase.slides.length} slides` : 'Off'}
                  </Chip>
                </div>
                {activeFsSlide ? (
                  <div
                    style={{
                      position: 'relative',
                      overflow: 'hidden',
                      borderRadius: '18px',
                      padding: '22px 16px',
                      minHeight: '210px',
                      background: activeFsPreset.background,
                      border: activeFsPreset.border,
                      color: activeFsPreset.textColor,
                      fontFamily: getBroadcastFontFamily(activeFsSlide.font),
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      textAlign: 'center',
                      gap: '10px',
                    }}
                  >
                    <PreviewSparkles active={activeFsSlide.sparkle ?? activeFsPreset.defaultSparkle} />
                    <div style={{ position: 'relative', zIndex: 1, width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '11px', fontWeight: 800 }}>MuslimTube</span>
                      {fsShowcase.allowSkip !== false ? (
                        <span style={{ fontSize: '10px', padding: '2px 8px', borderRadius: '999px', background: activeFsPreset.badgeBg, color: activeFsPreset.badgeText }}>
                          Skip
                        </span>
                      ) : null}
                    </div>
                    <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                      {activeFsSlide.badge ? (
                        <span style={{ fontSize: '10px', fontWeight: 800, padding: '2px 9px', borderRadius: '999px', background: activeFsPreset.badgeBg, color: activeFsPreset.badgeText }}>
                          {activeFsSlide.badge}
                        </span>
                      ) : null}
                      <div style={{ fontSize: '17px', fontWeight: 800 }}>{activeFsSlide.title}</div>
                      <div style={{ fontSize: '12px', color: activeFsPreset.subTextColor, lineHeight: 1.45 }}>
                        {activeFsSlide.subtitle}
                      </div>
                    </div>
                    <div style={{ position: 'relative', zIndex: 1, width: '100%', display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'center' }}>
                      {fsShowcase.slides.length > 1 ? (
                        <div style={{ display: 'flex', gap: '5px' }}>
                          {fsShowcase.slides.map((s, sIdx) => (
                            <button
                              key={s.id}
                              type="button"
                              aria-label={`Preview slide ${sIdx + 1}`}
                              onClick={() => setFsPreviewIdx(sIdx)}
                              style={{
                                width: sIdx === fsPreviewIdx ? '18px' : '6px',
                                height: '6px',
                                borderRadius: '999px',
                                background: sIdx === fsPreviewIdx ? activeFsPreset.buttonBg : activeFsPreset.badgeBg,
                              }}
                            />
                          ))}
                        </div>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          setFsPreviewIdx((i) =>
                            i + 1 < fsShowcase.slides.length ? i + 1 : 0,
                          )
                        }
                        style={{
                          width: '100%',
                          padding: '8px 12px',
                          borderRadius: '10px',
                          background: activeFsPreset.buttonBg,
                          color: activeFsPreset.buttonText,
                          fontSize: '12px',
                          fontWeight: 800,
                        }}
                      >
                        {fsPreviewIdx === fsShowcase.slides.length - 1
                          ? fsShowcase.finishLabel || 'Enter MuslimTube'
                          : 'Next →'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p style={{ fontSize: '12px', color: 'var(--text-dim)', textAlign: 'center', paddingBlock: '24px' }}>
                    Click &ldquo;+ Add Full Slide&rdquo; to create a full-screen launch showcase.
                  </p>
                )}
              </div>
            </div>

            {fsShowcase.slides.map((slide, idx) => (
              <div
                key={slide.id}
                style={{
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid var(--stroke)',
                  background: 'var(--surface-tint)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <Chip tone="emerald">Full Slide {idx + 1}</Chip>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <Button size="sm" variant="ghost" onClick={() => setFsPreviewIdx(idx)}>
                      Preview
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={idx === 0}
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          fullScreenShowcase: {
                            ...fsShowcase,
                            slides: moveItem(fsShowcase.slides, idx, -1),
                          },
                        }))
                      }
                    >
                      ↑
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={idx === fsShowcase.slides.length - 1}
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          fullScreenShowcase: {
                            ...fsShowcase,
                            slides: moveItem(fsShowcase.slides, idx, 1),
                          },
                        }))
                      }
                    >
                      ↓
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          fullScreenShowcase: {
                            ...fsShowcase,
                            slides: fsShowcase.slides.filter((s) => s.id !== slide.id),
                          },
                        }))
                      }
                    >
                      <Icon name="trash" size={14} />
                      Remove
                    </Button>
                  </div>
                </div>
                <div className="adm-perm-grid">
                  <label className="mt-field">
                    <span className="mt-field__label">Full-Screen Design</span>
                    <select
                      className="mt-input"
                      value={slide.theme}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          fullScreenShowcase: {
                            ...fsShowcase,
                            slides: fsShowcase.slides.map((s) =>
                              s.id === slide.id
                                ? { ...s, theme: e.target.value as PromoSlideThemeKey }
                                : s,
                            ),
                          },
                        }))
                      }
                    >
                      {PROMO_SLIDE_DESIGNS.map((d) => (
                        <option key={d.key} value={d.key}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="mt-field">
                    <span className="mt-field__label">Text Font</span>
                    <select
                      className="mt-input"
                      value={slide.font ?? 'modern'}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          fullScreenShowcase: {
                            ...fsShowcase,
                            slides: fsShowcase.slides.map((s) =>
                              s.id === slide.id
                                ? { ...s, font: e.target.value as BroadcastFontKey }
                                : s,
                            ),
                          },
                        }))
                      }
                    >
                      {BROADCAST_FONT_OPTIONS.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="adm-perm-grid">
                  <Input
                    label="Big Title"
                    value={slide.title}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        fullScreenShowcase: {
                          ...fsShowcase,
                          slides: fsShowcase.slides.map((s) =>
                            s.id === slide.id ? { ...s, title: e.target.value } : s,
                          ),
                        },
                      }))
                    }
                  />
                  <Input
                    label="Top Badge"
                    value={slide.badge ?? ''}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        fullScreenShowcase: {
                          ...fsShowcase,
                          slides: fsShowcase.slides.map((s) =>
                            s.id === slide.id ? { ...s, badge: e.target.value } : s,
                          ),
                        },
                      }))
                    }
                  />
                </div>
                <Input
                  label="Main Story / Update Text"
                  value={slide.subtitle}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      fullScreenShowcase: {
                        ...fsShowcase,
                        slides: fsShowcase.slides.map((s) =>
                          s.id === slide.id ? { ...s, subtitle: e.target.value } : s,
                        ),
                      },
                    }))
                  }
                />
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(slide.sparkle)}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        fullScreenShowcase: {
                          ...fsShowcase,
                          slides: fsShowcase.slides.map((s) =>
                            s.id === slide.id ? { ...s, sparkle: e.target.checked } : s,
                          ),
                        },
                      }))
                    }
                  />
                  <span>Show floating sparkles on this slide</span>
                </label>
              </div>
            ))}
          </section>

          {/* 6. Multiple Pinned Posts & Reels with Custom Order */}
          <section className="adm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: '16px' }}>6. Pinned Posts &amp; Reels (Multiple &amp; Ordered)</h2>
                <p style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>
                  Pin as many posts or Reels as you want (up to 15 each) and arrange them #1, #2, #3…
                </p>
              </div>
              <Button
                size="sm"
                variant="primary"
                loading={savingSection === 'pins'}
                onClick={() => void pushSection('pins', 'Pinned Content Order')}
              >
                Save Pin Order
              </Button>
            </div>

            <div className="adm-perm-grid">
              {/* Pinned Posts Manager */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', borderRadius: '14px', border: '1px solid var(--stroke)', background: 'var(--surface-tint)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '14px' }}>Pinned Posts on Home ({pinnedPostIds.length})</strong>
                  {pinnedPostIds.length > 0 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfig((prev) => ({ ...prev, pinnedPostIds: [], pinnedPostId: null }))}
                    >
                      Clear all
                    </Button>
                  ) : null}
                </div>

                {recentPosts.length > 0 ? (
                  <label className="mt-field">
                    <span className="mt-field__label">Quick-add from approved posts</span>
                    <select
                      className="mt-input"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) addPinnedPost(e.target.value);
                      }}
                    >
                      <option value="">Choose an approved post to pin…</option>
                      {recentPosts
                        .filter((p) => !pinnedPostIds.includes(p.id))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.authorName}: {(p.caption || p.textContent || p.id).slice(0, 48)}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : null}

                <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end' }}>
                  <div style={{ flex: 1 }}>
                    <Input
                      label="Or add by Post ID"
                      placeholder="Paste post ID…"
                      value={manualPostId}
                      onChange={(e) => setManualPostId(e.target.value)}
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      addPinnedPost(manualPostId);
                      setManualPostId('');
                    }}
                    disabled={!manualPostId.trim()}
                  >
                    Add
                  </Button>
                </div>

                {pinnedPostIds.length === 0 ? (
                  <p style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>No posts pinned yet.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {pinnedPostIds.map((pid, idx) => {
                      const match = recentPosts.find((p) => p.id === pid);
                      return (
                        <div
                          key={pid}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '8px 10px',
                            borderRadius: '10px',
                            background: 'var(--surface)',
                            border: '1px solid var(--stroke)',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: '12.5px', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              #{idx + 1} · {match ? `${match.authorName}: ${(match.caption || match.textContent || 'Post').slice(0, 36)}` : pid}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={idx === 0}
                              onClick={() => {
                                const next = moveItem(pinnedPostIds, idx, -1);
                                setConfig((prev) => ({ ...prev, pinnedPostIds: next, pinnedPostId: next[0] ?? null }));
                              }}
                            >
                              ↑
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={idx === pinnedPostIds.length - 1}
                              onClick={() => {
                                const next = moveItem(pinnedPostIds, idx, 1);
                                setConfig((prev) => ({ ...prev, pinnedPostIds: next, pinnedPostId: next[0] ?? null }));
                              }}
                            >
                              ↓
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                const next = pinnedPostIds.filter((id) => id !== pid);
                                setConfig((prev) => ({ ...prev, pinnedPostIds: next, pinnedPostId: next[0] ?? null }));
                              }}
                            >
                              <Icon name="close" size={14} />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Pinned Reels Manager */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', borderRadius: '14px', border: '1px solid var(--stroke)', background: 'var(--surface-tint)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '14px' }}>Pinned Reels First ({pinnedReelIds.length})</strong>
                  {pinnedReelIds.length > 0 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfig((prev) => ({ ...prev, pinnedReelIds: [], pinnedReelId: null }))}
                    >
                      Clear all
                    </Button>
                  ) : null}
                </div>

                {recentReels.length > 0 ? (
                  <label className="mt-field">
                    <span className="mt-field__label">Quick-add from approved Reels</span>
                    <select
                      className="mt-input"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) addPinnedReel(e.target.value);
                      }}
                    >
                      <option value="">Choose a Reel to pin first…</option>
                      {recentReels
                        .filter((r) => !pinnedReelIds.includes(r.id))
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.title.slice(0, 52)}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : null}

                <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end' }}>
                  <div style={{ flex: 1 }}>
                    <Input
                      label="Or add by Reel ID"
                      placeholder="Paste Reel ID…"
                      value={manualReelId}
                      onChange={(e) => setManualReelId(e.target.value)}
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      addPinnedReel(manualReelId);
                      setManualReelId('');
                    }}
                    disabled={!manualReelId.trim()}
                  >
                    Add
                  </Button>
                </div>

                {pinnedReelIds.length === 0 ? (
                  <p style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>No Reels pinned yet.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {pinnedReelIds.map((rid, idx) => {
                      const match = recentReels.find((r) => r.id === rid);
                      return (
                        <div
                          key={rid}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '8px 10px',
                            borderRadius: '10px',
                            background: 'var(--surface)',
                            border: '1px solid var(--stroke)',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: '12.5px', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              #{idx + 1} · {match ? match.title.slice(0, 40) : rid}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={idx === 0}
                              onClick={() => {
                                const next = moveItem(pinnedReelIds, idx, -1);
                                setConfig((prev) => ({ ...prev, pinnedReelIds: next, pinnedReelId: next[0] ?? null }));
                              }}
                            >
                              ↑
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={idx === pinnedReelIds.length - 1}
                              onClick={() => {
                                const next = moveItem(pinnedReelIds, idx, 1);
                                setConfig((prev) => ({ ...prev, pinnedReelIds: next, pinnedReelId: next[0] ?? null }));
                              }}
                            >
                              ↓
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                const next = pinnedReelIds.filter((id) => id !== rid);
                                setConfig((prev) => ({ ...prev, pinnedReelIds: next, pinnedReelId: next[0] ?? null }));
                              }}
                            >
                              <Icon name="close" size={14} />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 7. App Update Checker */}
          <section className="adm-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: '15.5px' }}>7. App Update Version</h2>
                <p style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>
                  When a user taps &ldquo;Check for app updates&rdquo; in the mobile app, it compares against this version.
                </p>
              </div>
              <Button
                size="sm"
                variant="primary"
                loading={savingSection === 'version'}
                onClick={() => void pushSection('version', 'App Version Info')}
              >
                Save Version Info
              </Button>
            </div>
            <div className="adm-perm-grid">
              <Input
                label="Newest Version Number"
                value={config.latestVersion}
                onChange={(e) => setConfig((prev) => ({ ...prev, latestVersion: e.target.value }))}
              />
              <Input
                label="Download / Store Link"
                value={config.updateUrl}
                onChange={(e) => setConfig((prev) => ({ ...prev, updateUrl: e.target.value }))}
              />
            </div>
            <Input
              label="What's New Summary"
              value={config.releaseNotes}
              onChange={(e) => setConfig((prev) => ({ ...prev, releaseNotes: e.target.value }))}
            />
          </section>
        </>
      )}
    </div>
  );
}
