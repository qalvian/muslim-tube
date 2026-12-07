import { useSyncExternalStore } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';

export type PerfTier = 'high' | 'mid' | 'low';
export type PerformancePreference = 'auto' | 'smooth' | 'fancy';

interface NavigatorWithCapabilities extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
    addEventListener?: (type: string, listener: () => void) => void;
    removeEventListener?: (type: string, listener: () => void) => void;
  };
}

interface DevicePerfHardwareInfo {
  isLowRamDevice?: boolean;
  memoryClassMb?: number;
  sdkInt?: number;
  powerSaveMode?: boolean;
  webViewVersion?: string;
}

interface DevicePerfPlugin {
  getHardwareInfo(): Promise<DevicePerfHardwareInfo>;
}

const DevicePerf = registerPlugin<DevicePerfPlugin>('DevicePerf');

const SETTINGS_STORAGE_KEY = 'mt_app_settings_v2';
const listeners = new Set<() => void>();

let probeDowngraded = false;
let nativeHardware: DevicePerfHardwareInfo | null = null;
let currentPref: PerformancePreference = readStoredPreference();

function readStoredPreference(): PerformancePreference {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return 'auto';
    const parsed = JSON.parse(raw) as { performanceMode?: unknown };
    if (parsed.performanceMode === 'smooth' || parsed.performanceMode === 'fancy' || parsed.performanceMode === 'auto') {
      return parsed.performanceMode;
    }
  } catch {
    // ignore storage read errors
  }
  return 'auto';
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function isLowEndHardware(): boolean {
  const nav = navigator as NavigatorWithCapabilities;
  if (nativeHardware?.isLowRamDevice || nativeHardware?.powerSaveMode) return true;
  if (typeof nativeHardware?.memoryClassMb === 'number' && nativeHardware.memoryClassMb <= 128) {
    return true;
  }
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) {
    return true;
  }
  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 2) {
    return true;
  }
  if (nav.connection?.saveData) {
    return true;
  }
  return false;
}

function computeResolvedTier(pref: PerformancePreference): PerfTier {
  const reducedMotion = prefersReducedMotion();
  const nav = navigator as NavigatorWithCapabilities;
  const conn = nav.connection;
  const slowNet = Boolean(conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g');
  const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 4;
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4;

  if (pref === 'smooth') return 'low';
  if (pref === 'fancy') {
    if (reducedMotion || probeDowngraded) return 'mid';
    return 'high';
  }

  // Automatic tier resolution
  if (isLowEndHardware() || reducedMotion) return 'low';

  if (
    slowNet ||
    mem <= 4 ||
    cores <= 4 ||
    (typeof nativeHardware?.memoryClassMb === 'number' && nativeHardware.memoryClassMb <= 256) ||
    (typeof nativeHardware?.sdkInt === 'number' && nativeHardware.sdkInt < 29)
  ) {
    return probeDowngraded ? 'low' : 'mid';
  }

  return probeDowngraded ? 'mid' : 'high';
}

function applyAttributes(tier: PerfTier): void {
  if (typeof document === 'undefined') return;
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
  return computeResolvedTier(currentPref);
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

export function applyPerformancePreference(pref: PerformancePreference): PerfTier {
  currentPref = pref;
  if (pref === 'auto') {
    probeDowngraded = false;
  }
  const tier = computeResolvedTier(pref);
  applyAttributes(tier);
  return tier;
}

export function getAdaptiveImageWidth(tier = getPerfTier()): 800 | 640 | 480 {
  if (tier === 'low') return 480;
  if (tier === 'mid') return 640;
  return 800;
}

export function getReelMountWindow(tier = getPerfTier()): number {
  return tier === 'low' ? 0 : 1;
}

/**
 * Queries native Android hardware bridge when inside Capacitor, binds media/network listeners,
 * and runs a 600ms non-blocking startup frame probe with downgrade-once jank protection.
 */
export function initLowEndModeDetection(): void {
  currentPref = readStoredPreference();
  applyAttributes(computeResolvedTier(currentPref));

  if (Capacitor.isNativePlatform()) {
    void DevicePerf.getHardwareInfo()
      .then((info) => {
        nativeHardware = info;
        applyAttributes(computeResolvedTier(currentPref));
      })
      .catch(() => {});
  }

  const mql = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const onMotionChange = () => applyAttributes(computeResolvedTier(currentPref));
  mql?.addEventListener?.('change', onMotionChange);

  const nav = navigator as NavigatorWithCapabilities;
  const onConnChange = () => applyAttributes(computeResolvedTier(currentPref));
  nav.connection?.addEventListener?.('change', onConnChange);

  // Skip frame probe if already on lowest tier or user explicitly selected Smooth
  if (getPerfTier() === 'low' || currentPref === 'smooth') {
    return;
  }

  const startMs = performance.now();
  let measuredStartMs = startMs;
  let lastMs = startMs;
  let totalFrames = 0;
  let slowFrames = 0;

  const probe = (now: number) => {
    const dt = now - lastMs;
    lastMs = now;
    totalFrames += 1;
    if (totalFrames === 1) {
      measuredStartMs = now;
    } else if (dt > 40) {
      // Ignore first hydration frame, count >40ms (~<25fps) frames over 600ms window
      slowFrames += 1;
    }

    const measuredFrames = Math.max(0, totalFrames - 1);
    const avgFrameMs = measuredFrames > 0 ? (now - measuredStartMs) / measuredFrames : 0;

    if (now - startMs < 600 && totalFrames < 36) {
      requestAnimationFrame(probe);
    } else if ((slowFrames >= 2 || (measuredFrames >= 2 && avgFrameMs > 40)) && !probeDowngraded) {
      probeDowngraded = true;
      applyAttributes(computeResolvedTier(currentPref));
    }
  };

  requestAnimationFrame(probe);
}
