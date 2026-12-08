import { useState } from 'react';
import { m } from 'motion/react';
import { Button, Icon } from '@/design/components';
import { haptics } from '@/lib/haptics';

const PENDING_KEY_PREFIX = 'mt_welcome_walkthrough_pending_v1_';

export function markWelcomeWalkthroughPending(uid: string): void {
  try {
    localStorage.setItem(`${PENDING_KEY_PREFIX}${uid}`, '1');
  } catch {
    // ignore storage errors
  }
}

export function isWelcomeWalkthroughPending(uid: string): boolean {
  try {
    return localStorage.getItem(`${PENDING_KEY_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export function clearWelcomeWalkthroughPending(uid: string): void {
  try {
    localStorage.removeItem(`${PENDING_KEY_PREFIX}${uid}`);
  } catch {
    // ignore storage errors
  }
}

interface SlideSpec {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  highlights: Array<{ icon: 'home' | 'reels' | 'plus' | 'heart' | 'shield'; label: string }>;
  accentBg: string;
  accentColor: string;
}

const SLIDES: SlideSpec[] = [
  {
    id: 'motto',
    badge: 'Our Motto',
    title: 'Guard your focus for what truly matters',
    subtitle:
      'Mainstream feeds are built to pull attention toward endless distractions, music, and idle noise. MuslimTube exists to filter all of that out and keep your screen dedicated solely to Islamic benefit.',
    highlights: [
      { icon: 'shield', label: '100% focused on Qur’an, reminders, and beneficial knowledge' },
      { icon: 'heart', label: 'A calm refuge free from immodesty, clickbait, and clutter' },
    ],
    accentBg: 'linear-gradient(145deg, #064e3b 0%, #0d9468 100%)',
    accentColor: '#a7f3d0',
  },
  {
    id: 'pure-feed',
    badge: 'Faith & Focus',
    title: 'Replace mindless scrolling with peace of heart',
    subtitle:
      'Spend your spare minutes with short reminders, uplifting reflections, and authentic Islamic clips—so every pause opens a door to remembrance rather than regret.',
    highlights: [
      { icon: 'reels', label: 'Curated Islamic Reels without distractions between clips' },
      { icon: 'home', label: 'Reviewed community posts that nourish faith daily' },
    ],
    accentBg: 'linear-gradient(145deg, #0b2e26 0%, #0d6e57 100%)',
    accentColor: '#99f6e4',
  },
  {
    id: 'contribute',
    badge: 'Share Goodness',
    title: 'Contribute reminders, photos & Islamic Reels',
    subtitle:
      'Tap the center + button whenever you want to benefit others. Every Text note, reflection Photo, or Islamic YouTube Short you submit helps replace worldly noise with lasting Kheir.',
    highlights: [
      { icon: 'plus', label: 'Share short Islamic reminders, clean photos, or YouTube Shorts' },
      { icon: 'heart', label: 'Inspire fellow Muslims and build a consistent daily streak' },
    ],
    accentBg: 'linear-gradient(145deg, #0b3a29 0%, #15803d 100%)',
    accentColor: '#fde68a',
  },
  {
    id: 'trust',
    badge: 'Our Shared Trust',
    title: 'Keep this sanctuary pure as Sadaqah Jariyah',
    subtitle:
      'All submissions are reviewed before going live so nothing distracting slips through. Share only modest, authentic, respectful Islamic content—a small reminder today can become ongoing reward.',
    highlights: [
      { icon: 'shield', label: 'Please submit only Islamic and respectful content' },
      { icon: 'heart', label: 'Every beneficial view or reflection shared is lasting good' },
    ],
    accentBg: 'linear-gradient(145deg, #091815 0%, #0e5a42 100%)',
    accentColor: '#fef08a',
  },
];

interface WelcomeWalkthroughProps {
  onComplete: () => void;
}

export function WelcomeWalkthrough({ onComplete }: WelcomeWalkthroughProps) {
  const [step, setStep] = useState(0);
  const current = SLIDES[step];
  const isLast = step === SLIDES.length - 1;

  const handleNext = () => {
    haptics.light();
    if (isLast) {
      haptics.success();
      onComplete();
      return;
    }
    setStep((prev) => Math.min(SLIDES.length - 1, prev + 1));
  };

  return (
    <main
      style={{
        position: 'relative',
        zIndex: 2,
        minHeight: '100dvh',
        padding: '20px',
        paddingTop: 'calc(24px + var(--sat))',
        paddingBottom: 'calc(24px + var(--sab))',
        maxWidth: '460px',
        marginInline: 'auto',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '18px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          {SLIDES.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Slide ${idx + 1}`}
              onClick={() => {
                haptics.light();
                setStep(idx);
              }}
              style={{
                width: idx === step ? '24px' : '8px',
                height: '8px',
                borderRadius: '999px',
                background: idx === step ? 'var(--emerald)' : 'rgba(13, 148, 104, 0.24)',
                transition: 'width 200ms ease, background-color 200ms ease',
              }}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            haptics.light();
            onComplete();
          }}
          style={{
            minHeight: '34px',
            paddingInline: '12px',
            borderRadius: '999px',
            fontSize: '13px',
            fontWeight: 700,
            color: 'var(--text-dim)',
          }}
        >
          Skip
        </button>
      </div>

      <m.section
        key={current.id}
        initial={{ opacity: 0, x: 18 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--stroke)',
          borderRadius: '24px',
          boxShadow: 'var(--shadow-lg)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            background: current.accentBg,
            padding: '28px 22px 24px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: '12px',
            color: '#ffffff',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 11px',
              borderRadius: '999px',
              background: 'rgba(255, 255, 255, 0.14)',
              border: '1px solid rgba(255, 255, 255, 0.24)',
              fontSize: '11.5px',
              fontWeight: 800,
              letterSpacing: '0.03em',
              color: current.accentColor,
            }}
          >
            {current.badge}
          </span>
          <h1
            style={{
              fontSize: '23px',
              fontWeight: 800,
              lineHeight: 1.2,
              letterSpacing: '-0.02em',
              color: '#ffffff',
            }}
          >
            {current.title}
          </h1>
        </div>

        <div style={{ padding: '20px 22px 22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <p style={{ fontSize: '14.5px', lineHeight: 1.55, color: 'var(--text-dim)' }}>
            {current.subtitle}
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
            {current.highlights.map((item, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '11px',
                  padding: '10px 12px',
                  borderRadius: '14px',
                  background: 'var(--surface-tint)',
                  border: '1px solid var(--stroke-hairline)',
                }}
              >
                <span
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '10px',
                    background: 'var(--mint)',
                    color: 'var(--emerald-deep)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Icon name={item.icon} size={17} />
                </span>
                <span style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--ink)', lineHeight: 1.35 }}>
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </m.section>

      <div style={{ display: 'flex', gap: '10px' }}>
        {step > 0 ? (
          <Button
            variant="secondary"
            onClick={() => {
              haptics.light();
              setStep((prev) => Math.max(0, prev - 1));
            }}
          >
            Back
          </Button>
        ) : null}
        <Button variant="primary" fullWidth onClick={handleNext}>
          {isLast ? 'Start Exploring MuslimTube' : 'Continue'}
        </Button>
      </div>
    </main>
  );
}
