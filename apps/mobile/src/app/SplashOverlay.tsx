import { useEffect } from 'react';
import { m } from 'motion/react';
import logoUrl from '@/assets/muslimtube.png';
import './splash.css';

interface SplashOverlayProps {
  onDone: () => void;
}

export function SplashOverlay({ onDone }: SplashOverlayProps) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 1080);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="mt-splash" aria-hidden="true">
      <div className="mt-splash__blob mt-splash__blob--mint" />
      <div className="mt-splash__blob mt-splash__blob--emerald" />

      <div className="mt-splash__brand">
        <m.img
          src={logoUrl}
          alt=""
          className="mt-splash__logo"
          initial={{ scale: 0.74, opacity: 0 }}
          animate={{
            scale: 1,
            opacity: 1,
            transition: { type: 'spring', stiffness: 360, damping: 24, mass: 0.9 },
          }}
        />
        <m.span
          className="mt-splash__title"
          initial={{ opacity: 0, y: 8 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: { duration: 0.22, delay: 0.12, ease: [0.22, 1, 0.36, 1] },
          }}
        >
          MuslimTube
        </m.span>
      </div>
    </div>
  );
}
