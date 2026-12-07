import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  MAINTENANCE_DESIGNS,
  POPUP_DESIGNS,
  PROMO_SLIDE_DESIGNS,
  TOP_BANNER_DESIGNS,
  findPreset,
  getBroadcastFontFamily,
  isSafeHttpUrl,
  type AppFullScreenShowcaseConfig,
  type AppPromoSlide,
} from '@muslimtube/shared';
import logoUrl from '@/assets/muslimtube.png';
import { Button, Icon } from '@/design/components';
import { useAuth } from '@/features/auth/authContext';
import { fetchAppPublicConfig, useAppPublicConfig } from '@/lib/appConfig';

const POPUP_DISMISS_PREFIX = 'mt_popup_dismissed_';
const SHOWCASE_DISMISS_PREFIX = 'mt_fs_showcase_seen_';

function isDismissedKey(prefix: string, id: string): boolean {
  try {
    return localStorage.getItem(`${prefix}${id}`) === '1';
  } catch {
    return false;
  }
}

function markDismissedKey(prefix: string, id: string) {
  try {
    localStorage.setItem(`${prefix}${id}`, '1');
  } catch {
    // ignore storage errors
  }
}

const SPARKLE_COORDS = [
  { top: '14%', left: '12%', delay: '0s', size: 12 },
  { top: '26%', left: '84%', delay: '0.5s', size: 15 },
  { top: '62%', left: '18%', delay: '1.1s', size: 10 },
  { top: '76%', left: '78%', delay: '0.7s', size: 13 },
  { top: '42%', left: '52%', delay: '1.4s', size: 11 },
];

function SparkleLayer({ active }: { active?: boolean }) {
  if (!active) return null;
  return (
    <div className="mt-sparkle-layer" aria-hidden="true">
      {SPARKLE_COORDS.map((dot, idx) => (
        <span
          key={idx}
          className="mt-sparkle-star"
          style={{
            top: dot.top,
            left: dot.left,
            animationDelay: dot.delay,
            fontSize: `${dot.size}px`,
          }}
        >
          ✦
        </span>
      ))}
    </div>
  );
}

function MaintenanceGlyph({ icon }: { icon?: 'wrench' | 'sparkles' | 'crescent' | 'shield' | 'clock' }) {
  if (icon === 'sparkles') return <span style={{ fontSize: '26px', lineHeight: 1 }} aria-hidden="true">✨</span>;
  if (icon === 'crescent') return <span style={{ fontSize: '26px', lineHeight: 1 }} aria-hidden="true">🌙</span>;
  if (icon === 'shield') return <Icon name="shield" size={26} />;
  if (icon === 'clock') return <span style={{ fontSize: '26px', lineHeight: 1 }} aria-hidden="true">⏳</span>;
  return <span style={{ fontSize: '24px', lineHeight: 1 }} aria-hidden="true">🛠️</span>;
}

export function PromoSlidesCarousel({ slides }: { slides: AppPromoSlide[] }) {
  const [activeIdx, setActiveIdx] = useState(0);

  if (slides.length === 0) return null;

  return (
    <section aria-label="Featured announcements" style={{ marginBottom: '12px' }}>
      <div
        className="mt-promo-track no-scrollbar"
        data-no-tab-swipe="true"
        onScroll={(e) => {
          const el = e.currentTarget;
          const cardWidth = el.clientWidth * 0.88 + 12;
          if (cardWidth > 0) {
            const idx = Math.min(slides.length - 1, Math.max(0, Math.round(el.scrollLeft / cardWidth)));
            setActiveIdx(idx);
          }
        }}
      >
        {slides.map((slide) => {
          const preset = findPreset(PROMO_SLIDE_DESIGNS, slide.theme);
          const fontFamily = getBroadcastFontFamily(slide.font);
          const showSparkle = slide.sparkle ?? preset.defaultSparkle;
          return (
            <div
              key={slide.id}
              className="mt-promo-slide"
              style={{
                background: preset.background,
                border: preset.border,
                color: preset.textColor,
                fontFamily,
              }}
            >
              <SparkleLayer active={showSparkle} />
              <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {slide.badge ? (
                  <span
                    style={{
                      alignSelf: 'flex-start',
                      fontSize: '11px',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      padding: '3px 9px',
                      borderRadius: '999px',
                      background: preset.badgeBg,
                      color: preset.badgeText,
                    }}
                  >
                    {slide.badge}
                  </span>
                ) : null}
                <h2 style={{ fontSize: '17px', fontWeight: 800, color: preset.textColor, lineHeight: 1.3 }}>
                  {slide.title}
                </h2>
                <p style={{ fontSize: '13.5px', color: preset.subTextColor, lineHeight: 1.48 }}>
                  {slide.subtitle}
                </p>
              </div>
              {slide.actionLabel && slide.actionUrl && isSafeHttpUrl(slide.actionUrl) ? (
                <a
                  href={slide.actionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    alignSelf: 'flex-start',
                    padding: '6px 13px',
                    borderRadius: '999px',
                    background: preset.buttonBg,
                    color: preset.buttonText,
                    fontSize: '12.5px',
                    fontWeight: 800,
                    textDecoration: 'none',
                  }}
                >
                  {slide.actionLabel} →
                </a>
              ) : null}
            </div>
          );
        })}
      </div>

      {slides.length > 1 ? (
        <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginTop: '8px' }}>
          {slides.map((slide, idx) => (
            <span
              key={slide.id}
              style={{
                width: idx === activeIdx ? '18px' : '6px',
                height: '6px',
                borderRadius: '999px',
                background: idx === activeIdx ? '#0d9468' : 'rgba(16, 25, 21, 0.2)',
                transition: 'width 180ms ease',
              }}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function FullScreenShowcaseModal({
  showcase,
  onDone,
}: {
  showcase: AppFullScreenShowcaseConfig;
  onDone: () => void;
}) {
  const [slideIdx, setSlideIdx] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const slides = showcase.slides;
  if (slides.length === 0) return null;

  const safeIdx = Math.min(slides.length - 1, Math.max(0, slideIdx));
  const currentSlide = slides[safeIdx];
  const preset = findPreset(PROMO_SLIDE_DESIGNS, currentSlide.theme);
  const fontFamily = getBroadcastFontFamily(currentSlide.font);
  const showSparkle = currentSlide.sparkle ?? preset.defaultSparkle;
  const isLast = safeIdx === slides.length - 1;

  const goTo = (nextIdx: number) => {
    const clamped = Math.min(slides.length - 1, Math.max(0, nextIdx));
    setSlideIdx(clamped);
    const el = trackRef.current;
    if (el) {
      el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={currentSlide.title || 'What is new on MuslimTube'}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 95,
        background: preset.background,
        color: preset.textColor,
        fontFamily,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        transition: 'background 300ms ease',
      }}
    >
      <SparkleLayer active={showSparkle} />

      {/* Top skip & progress header */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          paddingTop: 'calc(16px + var(--sat))',
          paddingInline: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <img
            src={logoUrl}
            alt="MuslimTube"
            width={28}
            height={28}
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '999px',
              background: '#ffffff',
              padding: '3px',
              objectFit: 'contain',
            }}
          />
          <span style={{ fontSize: '14px', fontWeight: 800, color: preset.textColor }}>
            MuslimTube
          </span>
        </div>

        {showcase.allowSkip !== false ? (
          <button
            type="button"
            onClick={onDone}
            style={{
              padding: '6px 13px',
              borderRadius: '999px',
              background: preset.badgeBg,
              color: preset.badgeText,
              fontSize: '12.5px',
              fontWeight: 700,
            }}
          >
            Skip
          </button>
        ) : null}
      </div>

      {/* Swipeable full-screen slide track */}
      <div
        ref={trackRef}
        className="no-scrollbar"
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.clientWidth > 0) {
            const idx = Math.round(el.scrollLeft / el.clientWidth);
            if (idx !== safeIdx && idx >= 0 && idx < slides.length) {
              setSlideIdx(idx);
            }
          }
        }}
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          display: 'flex',
          overflowX: 'auto',
          scrollSnapType: 'x mandatory',
          alignItems: 'center',
        }}
      >
        {slides.map((slide) => {
          const sPreset = findPreset(PROMO_SLIDE_DESIGNS, slide.theme);
          const sFont = getBroadcastFontFamily(slide.font);
          return (
            <div
              key={slide.id}
              style={{
                flex: '0 0 100%',
                width: '100%',
                height: '100%',
                scrollSnapAlign: 'start',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                textAlign: 'center',
                padding: '28px 26px',
                gap: '16px',
                fontFamily: sFont,
              }}
            >
              {slide.badge ? (
                <span
                  style={{
                    padding: '5px 14px',
                    borderRadius: '999px',
                    fontSize: '12px',
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    background: sPreset.badgeBg,
                    color: sPreset.badgeText,
                  }}
                >
                  {slide.badge}
                </span>
              ) : null}

              <h1
                style={{
                  fontSize: '28px',
                  fontWeight: 800,
                  lineHeight: 1.2,
                  color: sPreset.textColor,
                  maxWidth: '360px',
                  margin: 0,
                }}
              >
                {slide.title}
              </h1>

              <p
                style={{
                  fontSize: '15.5px',
                  lineHeight: 1.6,
                  color: sPreset.subTextColor,
                  maxWidth: '340px',
                  whiteSpace: 'pre-line',
                  margin: 0,
                }}
              >
                {slide.subtitle}
              </p>

              {slide.actionLabel && slide.actionUrl && isSafeHttpUrl(slide.actionUrl) ? (
                <a
                  href={slide.actionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    marginTop: '6px',
                    padding: '9px 18px',
                    borderRadius: '999px',
                    background: sPreset.badgeBg,
                    color: sPreset.badgeText,
                    fontSize: '13.5px',
                    fontWeight: 800,
                    textDecoration: 'none',
                  }}
                >
                  {slide.actionLabel} ↗
                </a>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Bottom dots + Next / Enter App controls */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          paddingInline: '22px',
          paddingBottom: 'calc(24px + var(--sab))',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          alignItems: 'center',
        }}
      >
        {slides.length > 1 ? (
          <div style={{ display: 'flex', gap: '7px' }}>
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Go to slide ${idx + 1}`}
                onClick={() => goTo(idx)}
                style={{
                  width: idx === safeIdx ? '24px' : '8px',
                  height: '8px',
                  borderRadius: '999px',
                  background: idx === safeIdx ? preset.buttonBg : preset.badgeBg,
                  transition: 'width 200ms ease',
                }}
              />
            ))}
          </div>
        ) : null}

        <div style={{ display: 'flex', gap: '10px', width: '100%', maxWidth: '360px' }}>
          {safeIdx > 0 ? (
            <button
              type="button"
              onClick={() => goTo(safeIdx - 1)}
              style={{
                flex: '0 0 auto',
                minWidth: '84px',
                minHeight: '48px',
                borderRadius: '14px',
                background: preset.badgeBg,
                color: preset.badgeText,
                fontSize: '14px',
                fontWeight: 700,
              }}
            >
              Back
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              if (isLast) onDone();
              else goTo(safeIdx + 1);
            }}
            style={{
              flex: 1,
              minHeight: '48px',
              borderRadius: '14px',
              background: preset.buttonBg,
              color: preset.buttonText,
              fontSize: '15px',
              fontWeight: 800,
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.2)',
            }}
          >
            {isLast ? showcase.finishLabel || 'Enter MuslimTube' : 'Next →'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function AppAnnouncementOverlays() {
  const { session } = useAuth();
  const { config, refresh } = useAppPublicConfig();
  const [bannerDismissedText, setBannerDismissedText] = useState<string | null>(null);
  const [dismissedPopupId, setDismissedPopupId] = useState<string | null>(null);
  const [dismissedCampaignId, setDismissedCampaignId] = useState<string | null>(null);
  const [checkingMaintenance, setCheckingMaintenance] = useState(false);

  if (!config) return null;

  const isStaff = session?.role === 'admin' || session?.role === 'superadmin';

  // Derive effective maintenance visual preset from new `design` or legacy `mode`
  const resolvedMaintKey =
    config.maintenance.design ??
    (config.maintenance.mode === 'strict_blank'
      ? 'strict_blank'
      : config.maintenance.mode === 'dark_notice'
        ? 'midnight_stars'
        : 'emerald_calm');

  // 1) Full-screen maintenance / app lock (immediate real-time)
  if (config.maintenance.enabled && !isStaff) {
    const maintPreset = findPreset(MAINTENANCE_DESIGNS, resolvedMaintKey);
    const maintFont = getBroadcastFontFamily(config.maintenance.font);
    const showSparkle = config.maintenance.sparkle ?? maintPreset.defaultSparkle;
    const isStrictNoButtons =
      resolvedMaintKey === 'strict_blank' || config.maintenance.mode === 'strict_blank';

    if (isStrictNoButtons) {
      return createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={config.maintenance.title || 'Notice'}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99,
            background: maintPreset.background,
            fontFamily: maintFont,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '28px',
            textAlign: 'center',
          }}
        >
          <SparkleLayer active={showSparkle} />
          <div style={{ position: 'relative', zIndex: 1, maxWidth: '380px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {config.maintenance.title ? (
              <h1 style={{ fontSize: '22px', fontWeight: 800, color: maintPreset.textColor, margin: 0 }}>
                {config.maintenance.title}
              </h1>
            ) : null}
            <p style={{ fontSize: '15px', color: maintPreset.subTextColor, lineHeight: 1.65, margin: 0, whiteSpace: 'pre-line' }}>
              {config.maintenance.message}
            </p>
            {config.maintenance.etaText ? (
              <p style={{ fontSize: '13.5px', fontWeight: 700, color: '#0d9468', margin: 0 }}>
                {config.maintenance.etaText}
              </p>
            ) : null}
          </div>
        </div>,
        document.body,
      );
    }

    const isDarkSurface =
      resolvedMaintKey === 'midnight_stars' || resolvedMaintKey === 'royal_gold';
    const cardBg = isDarkSurface ? 'rgba(255, 255, 255, 0.08)' : '#ffffff';

    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Scheduled maintenance"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 98,
          background: maintPreset.background,
          fontFamily: maintFont,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
        }}
      >
        <SparkleLayer active={showSparkle} />
        <section
          style={{
            position: 'relative',
            zIndex: 1,
            width: '100%',
            maxWidth: '390px',
            background: cardBg,
            backdropFilter: isDarkSurface ? 'blur(14px)' : undefined,
            borderRadius: '26px',
            border: maintPreset.border,
            boxShadow: '0 24px 60px rgba(10, 32, 22, 0.22)',
            padding: '28px 22px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '16px',
              background: maintPreset.badgeBg,
              color: maintPreset.badgeText,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <MaintenanceGlyph icon={config.maintenance.icon} />
          </div>

          <span
            style={{
              padding: '4px 12px',
              borderRadius: '999px',
              fontSize: '11.5px',
              fontWeight: 800,
              background: maintPreset.badgeBg,
              color: maintPreset.badgeText,
            }}
          >
            Scheduled Update
          </span>

          <h1 style={{ fontSize: '20.5px', fontWeight: 800, color: maintPreset.textColor }}>
            {config.maintenance.title || 'Scheduled maintenance'}
          </h1>

          <p
            style={{
              fontSize: '14.5px',
              color: maintPreset.subTextColor,
              lineHeight: 1.58,
              whiteSpace: 'pre-line',
            }}
          >
            {config.maintenance.message}
          </p>

          {config.maintenance.etaText ? (
            <p style={{ fontSize: '12.5px', fontWeight: 700, color: maintPreset.badgeText }}>
              {config.maintenance.etaText}
            </p>
          ) : null}

          {config.maintenance.showButton !== false ? (
            <button
              type="button"
              disabled={checkingMaintenance}
              onClick={async () => {
                setCheckingMaintenance(true);
                await fetchAppPublicConfig(true).catch(() => {});
                setCheckingMaintenance(false);
              }}
              style={{
                marginTop: '4px',
                width: '100%',
                minHeight: '46px',
                borderRadius: '14px',
                background: maintPreset.buttonBg,
                color: maintPreset.buttonText,
                fontSize: '14.5px',
                fontWeight: 800,
              }}
            >
              {checkingMaintenance ? 'Checking…' : config.maintenance.buttonLabel || 'Check again'}
            </button>
          ) : null}
        </section>
      </div>,
      document.body,
    );
  }

  // 2) Full-screen pre-app Sliding Showcase (shown before entering app when enabled)
  const fsShowcase = config.fullScreenShowcase;
  const fsCampaignId = fsShowcase?.campaignId || 'launch-1';
  const showFullScreenShowcase =
    Boolean(fsShowcase?.enabled && fsShowcase.slides.length > 0) &&
    dismissedCampaignId !== fsCampaignId &&
    (fsShowcase?.showEveryOpen || !isDismissedKey(SHOWCASE_DISMISS_PREFIX, fsCampaignId));

  // Derive effective top banner design
  const bannerPresetKey =
    config.topBanner.design ??
    (config.topBanner.tone === 'warning'
      ? 'gold'
      : config.topBanner.tone === 'update'
        ? 'emerald'
        : config.topBanner.tone === 'success'
          ? 'emerald'
          : 'navy');
  const bannerPreset = findPreset(TOP_BANNER_DESIGNS, bannerPresetKey);
  const bannerFont = getBroadcastFontFamily(config.topBanner.font);
  const bannerSparkle = config.topBanner.sparkle ?? bannerPreset.defaultSparkle;
  const showBanner =
    config.topBanner.enabled &&
    config.topBanner.text &&
    bannerDismissedText !== config.topBanner.text;

  // Derive effective popup design
  const popup = config.popupModal;
  const popupPresetKey =
    popup.design ??
    (popup.kind === 'maintenance_warning'
      ? 'amber_alert'
      : popup.kind === 'update'
        ? 'sky_update'
        : 'clean');
  const popupPreset = findPreset(POPUP_DESIGNS, popupPresetKey);
  const popupFont = getBroadcastFontFamily(popup.font);
  const popupSparkle = popup.sparkle ?? popupPreset.defaultSparkle;
  const showPopup =
    !showFullScreenShowcase &&
    popup.enabled &&
    popup.title &&
    dismissedPopupId !== popup.id &&
    (!popup.dismissible || !isDismissedKey(POPUP_DISMISS_PREFIX, popup.id));

  const dismissPopup = () => {
    if (!popup.dismissible) return;
    markDismissedKey(POPUP_DISMISS_PREFIX, popup.id);
    setDismissedPopupId(popup.id);
  };

  return (
    <>
      {showFullScreenShowcase && fsShowcase ? (
        <FullScreenShowcaseModal
          showcase={fsShowcase}
          onDone={() => {
            if (!fsShowcase.showEveryOpen) {
              markDismissedKey(SHOWCASE_DISMISS_PREFIX, fsCampaignId);
            }
            setDismissedCampaignId(fsCampaignId);
          }}
        />
      ) : null}

      {config.maintenance.enabled && isStaff ? (
        <div className="mt-top-banner-wrap" style={{ pointerEvents: 'none' }}>
          <div className="mt-top-banner mt-top-banner--warning">
            <span style={{ fontSize: '12.5px', fontWeight: 700 }}>
              Maintenance lock active for users (Staff view bypassed)
            </span>
          </div>
        </div>
      ) : showBanner && !showFullScreenShowcase ? (
        <div className="mt-top-banner-wrap">
          <div
            className="mt-top-banner"
            style={{
              position: 'relative',
              overflow: 'hidden',
              background: bannerPreset.background,
              color: bannerPreset.textColor,
              border: bannerPreset.border,
              fontFamily: bannerFont,
            }}
          >
            <SparkleLayer active={bannerSparkle} />
            <div
              style={{
                position: 'relative',
                zIndex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flex: 1,
                minWidth: 0,
              }}
            >
              {config.topBanner.badgeLabel ? (
                <span
                  style={{
                    padding: '2px 8px',
                    borderRadius: '999px',
                    fontSize: '10.5px',
                    fontWeight: 800,
                    background: bannerPreset.badgeBg,
                    color: bannerPreset.badgeText,
                    flexShrink: 0,
                  }}
                >
                  {config.topBanner.badgeLabel}
                </span>
              ) : null}
              <div style={{ fontSize: '13px', fontWeight: 700, lineHeight: 1.38, flex: 1 }}>
                {config.topBanner.text}
              </div>
            </div>

            <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
              {config.topBanner.actionLabel && config.topBanner.actionUrl && isSafeHttpUrl(config.topBanner.actionUrl) ? (
                <a
                  href={config.topBanner.actionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    padding: '5px 12px',
                    borderRadius: '999px',
                    background: bannerPreset.buttonBg,
                    color: bannerPreset.buttonText,
                    fontSize: '12px',
                    fontWeight: 800,
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {config.topBanner.actionLabel}
                </a>
              ) : null}
              <button
                type="button"
                aria-label="Dismiss announcement"
                onClick={() => setBannerDismissedText(config.topBanner.text)}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '999px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: bannerPreset.textColor,
                  background: bannerPreset.badgeBg,
                }}
              >
                <Icon name="close" size={15} />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showPopup
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={popup.title}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 92,
                background: 'rgba(11, 22, 18, 0.56)',
                backdropFilter: 'blur(6px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '20px',
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget && popup.dismissible) {
                  dismissPopup();
                }
              }}
            >
              <section
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  width: '100%',
                  maxWidth: '390px',
                  background: popupPreset.background,
                  borderRadius: '26px',
                  border: popupPreset.border,
                  boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
                  padding: '26px 22px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                  textAlign: 'center',
                  fontFamily: popupFont,
                }}
              >
                <SparkleLayer active={popupSparkle} />

                <span
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    alignSelf: 'center',
                    padding: '4px 13px',
                    borderRadius: '999px',
                    fontSize: '11.5px',
                    fontWeight: 800,
                    background: popupPreset.badgeBg,
                    color: popupPreset.badgeText,
                  }}
                >
                  {popup.badgeLabel ||
                    (popup.kind === 'maintenance_warning'
                      ? 'Important Notice'
                      : popup.kind === 'update'
                        ? 'Update Available'
                        : popup.kind === 'welcome'
                          ? 'Notice'
                          : 'Announcement')}
                </span>

                <h2
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    fontSize: '20px',
                    fontWeight: 800,
                    color: popupPresetKey === 'emerald_header' ? '#ffffff' : popupPreset.textColor,
                  }}
                >
                  {popup.title}
                </h2>

                <p
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    fontSize: '14.5px',
                    color: popupPreset.subTextColor,
                    lineHeight: 1.58,
                    whiteSpace: 'pre-line',
                    marginTop: popupPresetKey === 'emerald_header' ? '14px' : undefined,
                  }}
                >
                  {popup.message}
                </p>

                <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                  {popup.ctaLabel && popup.ctaUrl && isSafeHttpUrl(popup.ctaUrl) ? (
                    <button
                      type="button"
                      onClick={() => {
                        window.open(popup.ctaUrl, '_blank', 'noopener,noreferrer');
                        if (popup.dismissible) dismissPopup();
                      }}
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '13px',
                        background: popupPreset.buttonBg,
                        color: popupPreset.buttonText,
                        fontSize: '14.5px',
                        fontWeight: 800,
                      }}
                    >
                      {popup.ctaLabel}
                    </button>
                  ) : null}

                  {popup.dismissible ? (
                    <Button
                      variant={popup.ctaLabel && popup.ctaUrl ? 'ghost' : 'primary'}
                      fullWidth
                      onClick={dismissPopup}
                      style={
                        popup.ctaLabel && popup.ctaUrl
                          ? { color: popupPreset.subTextColor }
                          : { background: popupPreset.buttonBg, color: popupPreset.buttonText }
                      }
                    >
                      {popup.dismissLabel || 'Got it'}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      fullWidth
                      onClick={() => {
                        void refresh();
                      }}
                    >
                      Refresh status
                    </Button>
                  )}
                </div>
              </section>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
