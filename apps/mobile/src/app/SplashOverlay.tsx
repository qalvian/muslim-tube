import { useEffect } from 'react';

interface SplashOverlayProps {
  onDone: () => void;
}

/**
 * Coordinates the zero-latency `#mt-boot-splash` rendered directly from Frame 0 in index.html
 * so the animated crest plays uninterrupted while JS/auth hydrate, then dissolves smoothly.
 */
export function SplashOverlay({ onDone }: SplashOverlayProps) {
  useEffect(() => {
    const bootEl = document.getElementById('mt-boot-splash');
    if (!bootEl) {
      onDone();
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const totalTargetMs = prefersReduced ? 360 : 1850;
    const elapsedMs = typeof performance !== 'undefined' ? performance.now() : 0;
    const waitMs = Math.max(220, totalTargetMs - elapsedMs);

    let removeTimer: number | null = null;
    const exitTimer = window.setTimeout(() => {
      bootEl.classList.add('mt-boot-splash--exit');
      removeTimer = window.setTimeout(() => {
        bootEl.remove();
        onDone();
      }, 430);
    }, waitMs);

    return () => {
      window.clearTimeout(exitTimer);
      if (removeTimer !== null) {
        window.clearTimeout(removeTimer);
      }
    };
  }, [onDone]);

  return null;
}
