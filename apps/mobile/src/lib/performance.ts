import { useSyncExternalStore } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { resumeRtdbInForeground, suspendRtdbInBackground } from './rtdb';

export type PerfTier = 'high' | 'mid' | 'low';
export type GlassStyle = 'liquid' | 'frosted' | 'solid';

interface NavigatorWithCapabilities extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
    addEventListener?: (type: string, listener: () => void) => void;
    removeEventListener?: (type: string, listener: () => void) => void;
  };
}

export interface DevicePerfHardwareInfo {
  isLowRamDevice?: boolean;
  memoryClassMb?: number;
  totalMemMb?: number;
  sdkInt?: number;
  androidRelease?: string;
  powerSaveMode?: boolean;
  webViewVersion?: string;
}

interface DevicePerfPlugin {
  getHardwareInfo(): Promise<DevicePerfHardwareInfo>;
}

const DevicePerf = registerPlugin<DevicePerfPlugin>('DevicePerf');

const listeners = new Set<() => void>();
let probeDowngraded = false;
let nativeHardware: DevicePerfHardwareInfo | null = null;
let initialized = false;

function parseAndroidMajorFromUA(): number | null {
  if (typeof navigator === 'undefined') return null;
  const match = /Android\s+(\d+)/i.exec(navigator.userAgent);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Resolves effective Android SDK level (or web UA estimate) to choose between
 * solid bold colors (Android <= 10 / low-RAM / battery saver), balanced frosted glass
 * (Android 11 / mid RAM), and tuned iOS-style Liquid Glass (Android 12+ / >= 4 GB RAM).
 */
export function getDetectedAndroidSdk(): number | null {
  if (typeof nativeHardware?.sdkInt === 'number' && nativeHardware.sdkInt > 0) {
    return nativeHardware.sdkInt;
  }
  const major = parseAndroidMajorFromUA();
  if (major === null) return null;
  if (major >= 15) return 35;
  if (major === 14) return 34;
  if (major === 13) return 33;
  if (major === 12) return 31;
  if (major === 11) return 30;
  if (major === 10) return 29;
  return 28;
}

export function isLowEndHardware(): boolean {
  const nav = navigator as NavigatorWithCapabilities;
  if (nativeHardware?.isLowRamDevice || nativeHardware?.powerSaveMode) return true;
  if (typeof nativeHardware?.memoryClassMb === 'number' && nativeHardware.memoryClassMb <= 128) {
    return true;
  }
  if (typeof nativeHardware?.totalMemMb === 'number' && nativeHardware.totalMemMb > 0 && nativeHardware.totalMemMb <= 3072) {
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

function computeResolvedTier(): PerfTier {
  const reducedMotion = prefersReducedMotion();
  const nav = navigator as NavigatorWithCapabilities;
  const conn = nav.connection;
  const slowNet = Boolean(conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g');
  const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 6;
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 6;
  const sdkInt = getDetectedAndroidSdk();

  // Battery saver, low-RAM Go devices, reduced-motion, or Android 10 and older -> bold solid mode
  if (isLowEndHardware() || reducedMotion || (sdkInt !== null && sdkInt < 30)) {
    return 'low';
  }

  // Android 11 (SDK 30), <= 4 GB RAM, <= 4 CPU cores, slow cellular, or dropped startup frames -> lite frosted
  if (
    (sdkInt !== null && sdkInt === 30) ||
    slowNet ||
    mem <= 4 ||
    cores <= 4 ||
    (typeof nativeHardware?.totalMemMb === 'number' &&
      nativeHardware.totalMemMb > 0 &&
      nativeHardware.totalMemMb <= 4200) ||
    (typeof nativeHardware?.memoryClassMb === 'number' && nativeHardware.memoryClassMb <= 256)
  ) {
    return probeDowngraded ? 'low' : 'mid';
  }

  // Android 12+ (SDK >= 31) with healthy memory & CPU (or desktop) -> tuned Liquid Glass
  return probeDowngraded ? 'mid' : 'high';
}

export function getResolvedGlassStyle(tier = getPerfTier()): GlassStyle {
  if (tier === 'low') return 'solid';
  const sdkInt = getDetectedAndroidSdk();
  if (tier === 'high' && (sdkInt === null || sdkInt >= 31)) {
    return 'liquid';
  }
  return 'frosted';
}

export function getAdaptiveAppearanceSummary(): {
  tier: PerfTier;
  glassStyle: GlassStyle;
  label: string;
  detail: string;
} {
  const tier = getPerfTier();
  const glassStyle = getResolvedGlassStyle(tier);
  const sdk = getDetectedAndroidSdk();
  const osTag = nativeHardware?.androidRelease
    ? `Android ${nativeHardware.androidRelease}`
    : sdk !== null
      ? `Android API ${sdk}`
      : 'This device';

  if (nativeHardware?.powerSaveMode) {
    return {
      tier,
      glassStyle,
      label: 'Bold Solid · Battery Saver',
      detail: 'OS Battery Saver is active — blur and heavy animations are paused to save power.',
    };
  }
  if (glassStyle === 'liquid') {
    return {
      tier,
      glassStyle,
      label: `Liquid Glass · ${osTag}`,
      detail: 'Balanced translucent depth enabled automatically with strict background power limits.',
    };
  }
  if (glassStyle === 'frosted') {
    return {
      tier,
      glassStyle,
      label: `Crisp Frosted · ${osTag}`,
      detail: 'Lightweight translucent surfaces tuned for steady battery and smooth scrolling.',
    };
  }
  return {
    tier,
    glassStyle,
    label: `Bold Solid Colors · ${osTag}`,
    detail: 'Blur disabled automatically in favor of bold crisp colors and maximum battery life.',
  };
}

function applyAttributes(tier: PerfTier): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const reducedMotion = prefersReducedMotion();
  const glassStyle = getResolvedGlassStyle(tier);

  root.dataset.perf = tier;
  root.dataset.glassStyle = glassStyle;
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
  return computeResolvedTier();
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

export function getAdaptiveImageWidth(tier = getPerfTier()): 800 | 640 | 480 {
  if (tier === 'low') return 480;
  if (tier === 'mid') return 640;
  return 800;
}

export function getReelMountWindow(tier = getPerfTier()): number {
  return tier === 'low' ? 0 : 1;
}

function refreshNativeHardwareInfo(): void {
  if (!Capacitor.isNativePlatform()) return;
  void DevicePerf.getHardwareInfo()
    .then((info) => {
      nativeHardware = info;
      applyAttributes(computeResolvedTier());
    })
    .catch(() => {});
}

/**
 * Automatically selects Liquid Glass, Frosted Lite, or Bold Solid appearance & battery tier
 * based on Android SDK version, RAM, OS Battery Saver status, network saver, and startup smoothness.
 */
export function initLowEndModeDetection(): void {
  applyAttributes(computeResolvedTier());
  refreshNativeHardwareInfo();

  if (initialized) return;
  initialized = true;

  const mql = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const onEnvChange = () => applyAttributes(computeResolvedTier());
  mql?.addEventListener?.('change', onEnvChange);

  const nav = navigator as NavigatorWithCapabilities;
  nav.connection?.addEventListener?.('change', onEnvChange);

  const updateBackgroundState = (isBg: boolean) => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('app-bg', isBg);
  };

  document.addEventListener('visibilitychange', () => {
    const isBg = document.visibilityState !== 'visible';
    updateBackgroundState(isBg);
    if (isBg) {
      suspendRtdbInBackground();
    } else {
      resumeRtdbInForeground();
      refreshNativeHardwareInfo();
    }
  });

  if (Capacitor.isNativePlatform()) {
    void CapApp.addListener('appStateChange', ({ isActive }) => {
      updateBackgroundState(!isActive);
      if (!isActive) {
        suspendRtdbInBackground();
      } else {
        resumeRtdbInForeground();
        refreshNativeHardwareInfo();
      }
    });
  }

  // Skip frame probe if already on lowest tier or battery saver
  if (getPerfTier() === 'low') {
    return;
  }

  const startMs = performance.now();
  let measuredStartMs = startMs;
  let lastMs = startMs;
  let totalFrames = 0;
  let slowFrames = 0;

  const probe = (now: number) => {
    if (document.visibilityState !== 'visible') return;
    const dt = now - lastMs;
    lastMs = now;
    totalFrames += 1;
    if (totalFrames === 1) {
      measuredStartMs = now;
    } else if (dt > 40) {
      slowFrames += 1;
    }

    const measuredFrames = Math.max(0, totalFrames - 1);
    const avgFrameMs = measuredFrames > 0 ? (now - measuredStartMs) / measuredFrames : 0;

    if (now - startMs < 600 && totalFrames < 36) {
      requestAnimationFrame(probe);
    } else if ((slowFrames >= 2 || (measuredFrames >= 2 && avgFrameMs > 40)) && !probeDowngraded) {
      probeDowngraded = true;
      applyAttributes(computeResolvedTier());
    }
  };

  requestAnimationFrame(probe);
}
