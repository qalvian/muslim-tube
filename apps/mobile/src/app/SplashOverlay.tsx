import { useEffect } from 'react';
import { m } from 'motion/react';
import logoUrl from '@/assets/muslimtube.png';
import './splash.css';

interface SplashOverlayProps {
  onDone: () => void;
}

export function SplashOverlay({ onDone }: SplashOverlayProps) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 1220);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="mt-splash" aria-hidden="true">
      <div className="mt-splash__blob mt-splash__blob--mint" />
      <div className="mt-splash__blob mt-splash__blob--emerald" />

      <div className="mt-splash__brand">
        <div className="mt-splash__mark-wrap">
          <span className="mt-splash__ring mt-splash__ring--outer" />
          <span className="mt-splash__ring mt-splash__ring--inner" />
          <span className="mt-splash__glow" />
          <m.img
            src={logoUrl}
            alt=""
            className="mt-splash__logo"
            initial={{ scale: 0.62, opacity: 0, y: 12, rotate: -6 }}
            animate={{
              scale: 1,
              opacity: 1,
              y: 0,
              rotate: 0,
              transition: { type: 'spring', stiffness: 320, damping: 20, mass: 0.85 },
            }}
          />
        </div>

        <m.div
          className="mt-splash__title-wrap"
          initial={{ opacity: 0, y: 12, scale: 0.96 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
            transition: { duration: 0.28, delay: 0.14, ease: [0.22, 1, 0.36, 1] },
          }}
        >
          <span className="mt-splash__title">MuslimTube</span>
          <span className="mt-splash__sheen" />
        </m.div>

        <m.span
          className="mt-splash__tagline"
          initial={{ opacity: 0, y: 6 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: { duration: 0.24, delay: 0.26, ease: [0.22, 1, 0.36, 1] },
          }}
        >
          Pure &bull; Verified &bull; Uplifting
        </m.span>
      </div>
    </div>
  );
}
