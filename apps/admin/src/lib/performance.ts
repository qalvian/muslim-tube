import { useSyncExternalStore } from 'react';

export type PerfTier = 'high' | 'mid' | 'low';

interface NavigatorWithCapabilities extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
}

const listeners = new Set<() => void>();
let probeDowngraded = false;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function resolveTier(): PerfTier {
  const nav = navigator as NavigatorWithCapabilities;
  const reducedMotion = prefersReducedMotion();
  const slowNet = Boolean(nav.connection?.effectiveType === 'slow-2g' || nav.connection?.effectiveType === '2g');
  const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 4;
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4;

  if (reducedMotion || nav.connection?.saveData || mem <= 2 || cores <= 2) return 'low';
  if (slowNet || mem <= 4 || cores <= 4) return probeDowngraded ? 'low' : 'mid';
  return probeDowngraded ? 'mid' : 'high';
}

function applyAttributes(tier: PerfTier): void {
  const root = document.documentElement;
  const reducedMotion = prefersReducedMotion();
  root.dataset.perf = tier;
  root.dataset.motion = reducedMotion || tier === 'low' ? 'reduced' : 'full';
  root.dataset.blur = tier === 'high' ? 'full' : tier === 'mid' ? 'lite' : 'none';
  root.classList.toggle('low-end', tier === 'low');
  listeners.forEach((fn) => fn());
}

export function getPerfTier(): PerfTier {
  if (typeof document !== 'undefined') {
    const val = document.documentElement.dataset.perf;
    if (val === 'high' || val === 'mid' || val === 'low') return val;
  }
  return resolveTier();
}

export function usePerfTier(): PerfTier {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    getPerfTier,
    () => 'high',
  );
}

export function initPerformanceDetection(): void {
  applyAttributes(resolveTier());
  if (getPerfTier() === 'low') return;

  const start = performance.now();
  let last = start;
  let frames = 0;
  let slow = 0;

  const step = (now: number) => {
    const dt = now - last;
    last = now;
    frames += 1;
    if (frames > 1 && dt > 40) slow += 1;
    if (now - start < 600 && frames < 36) {
      requestAnimationFrame(step);
    } else if (slow >= 3 && !probeDowngraded) {
      probeDowngraded = true;
      applyAttributes(resolveTier());
    }
  };
  requestAnimationFrame(step);
}
