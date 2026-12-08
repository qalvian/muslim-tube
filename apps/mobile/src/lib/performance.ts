import { useSyncExternalStore } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { resumeRtdbInForeground, suspendRtdbInBackground } from './rtdb';

export type PerfTier = 'high' | 'mid' | 'low';
export type GlassStyle = 'liquid' | 'frosted' | 'solid';
export type NavStylePreference = 'auto' | 'liquid' | 'glass' | 'solid';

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
  setAppIcon(opts: { iconId: string }): Promise<{ applied: string }>;
}

const DevicePerf = registerPlugin<DevicePerfPlugin>('DevicePerf');

const SETTINGS_STORAGE_KEY = 'mt_app_settings_v2';
const listeners = new Set<() => void>();
let probeDowngraded = false;
let nativeHardware: DevicePerfHardwareInfo | null = null;
let initialized = false;
let navPref: NavStylePreference = readStoredNavPreference();

function readStoredNavPreference(): NavStylePreference {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return 'auto';
    const parsed = JSON.parse(raw) as { navStyle?: unknown };
    if (
      parsed.navStyle === 'liquid' ||
      parsed.navStyle === 'glass' ||
      parsed.navStyle === 'solid' ||
      parsed.navStyle === 'auto'
    ) {
      return parsed.navStyle;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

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
 * Resolves effective Android SDK level (or web UA estimate) to select solid colors
 * (Android <= 10 / low-RAM / battery saver), crisp frosted glass (Android 11),
 * or tuned iOS-style Liquid Glass (Android 12+ / Android 15-17+ flagships like S25 Ultra).
 */
export function getDetectedAndroidSdk(): number | null {
  if (typeof nativeHardware?.sdkInt === 'number' && nativeHardware.sdkInt > 0) {
    return nativeHardware.sdkInt;
  }
  const major = parseAndroidMajorFromUA();
  if (major === null) return null;
  if (major >= 17) return 37;
  if (major === 16) return 36;
  if (major === 15) return 35;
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
  if (typeof nativeHardware?.totalMemMb === 'number' && nativeHardware.totalMemMb > 0) {
    if (nativeHardware.totalMemMb <= 3072) return true;
  } else if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) {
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

function computeResolvedTier(override = navPref): PerfTier {
  if (override === 'solid') return 'low';
  if (override === 'glass') return 'mid';
  if (override === 'liquid') return 'high';

  const reducedMotion = prefersReducedMotion();
  const nav = navigator as NavigatorWithCapabilities;
  const conn = nav.connection;
  const slowNet = Boolean(conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g');
  const sdkInt = getDetectedAndroidSdk();
  const hasKnownTotalRam = typeof nativeHardware?.totalMemMb === 'number' && nativeHardware.totalMemMb > 0;
  const physicalRamMb = hasKnownTotalRam ? nativeHardware!.totalMemMb! : (nav.deviceMemory ?? 8) * 1024;
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;

  // Battery saver, low-RAM Go devices, reduced-motion, or Android 10 & older -> bold solid colors
  if (isLowEndHardware() || reducedMotion || (sdkInt !== null && sdkInt < 30)) {
    return 'low';
  }

  // Flagship & healthy modern bypass: Android 12+ (API 31+) or high-spec desktop with >= 5.5 GB RAM -> always Liquid Glass!
  // Note: Do NOT check Dalvik getMemoryClass() <= 256 because S25 Ultra reports 256 MB per-process heap cap.
  if ((sdkInt === null || sdkInt >= 31) && physicalRamMb >= 5500 && cores >= 4) {
    return 'high';
  }

  // Android 11 (SDK 30), <= 4 GB real RAM, <= 4 CPU cores, slow cellular, or dropped startup frames -> crisp frosted
  const lowMidRam = hasKnownTotalRam ? physicalRamMb <= 4200 : physicalRamMb < 4096;
  if (
    (sdkInt !== null && sdkInt === 30) ||
    slowNet ||
    lowMidRam ||
    cores <= 4
  ) {
    return probeDowngraded ? 'low' : 'mid';
  }

  // Android 12+ (SDK >= 31) with healthy hardware or desktop -> tuned Liquid Glass
  return probeDowngraded ? 'mid' : 'high';
}

export function getResolvedGlassStyle(tier = getPerfTier(), override = navPref): GlassStyle {
  if (override === 'solid') return 'solid';
  if (override === 'glass') return 'frosted';
  if (override === 'liquid') return 'liquid';
  if (tier === 'low') return 'solid';
  const sdkInt = getDetectedAndroidSdk();
  if (tier === 'high' && (sdkInt === null || sdkInt >= 31)) {
    return 'liquid';
  }
  return 'frosted';
}

export function applyNavStylePreference(pref: NavStylePreference): PerfTier {
  navPref = pref;
  if (pref !== 'auto') {
    probeDowngraded = false;
  }
  const tier = computeResolvedTier(pref);
  applyAttributes(tier);
  return tier;
}

export async function applyNativeAppIcon(iconId: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await DevicePerf.setAppIcon({ iconId });
  } catch {
    // Best-effort when running on older builds or web preview
  }
}

export function getAdaptiveAppearanceSummary(): {
  tier: PerfTier;
  glassStyle: GlassStyle;
  label: string;
  detail: string;
} {
  const tier = getPerfTier();
  const glassStyle = getResolvedGlassStyle(tier, navPref);
  const sdk = getDetectedAndroidSdk();
  const osTag = nativeHardware?.androidRelease
    ? `Android ${nativeHardware.androidRelease}`
    : sdk !== null
      ? `Android API ${sdk}`
      : 'This device';

  if (navPref !== 'auto') {
    if (glassStyle === 'liquid') {
      return {
        tier,
        glassStyle,
        label: 'Liquid Morphism (Custom)',
        detail: 'iOS-style refractive liquid glass active with battery-safe GPU blur.',
      };
    }
    if (glassStyle === 'frosted') {
      return {
        tier,
        glassStyle,
        label: 'Glass Morphism (Custom)',
        detail: 'Balanced frosted glass enabled on navbars & overlays.',
      };
    }
    return {
      tier,
      glassStyle,
      label: 'Solid Colors (Custom)',
      detail: 'Zero-blur bold solid colors active for maximum battery life.',
    };
  }

  if (nativeHardware?.powerSaveMode) {
    return {
      tier,
      glassStyle,
      label: 'Solid Colors · Battery Saver',
      detail: 'OS Battery Saver is active — blur and heavy effects paused automatically.',
    };
  }
  if (glassStyle === 'liquid') {
    return {
      tier,
      glassStyle,
      label: `Liquid Glass · ${osTag}`,
      detail: 'Flagship iOS-style liquid morphism enabled automatically.',
    };
  }
  if (glassStyle === 'frosted') {
    return {
      tier,
      glassStyle,
      label: `Crisp Glass · ${osTag}`,
      detail: 'Lightweight frosted translucency tuned for steady battery.',
    };
  }
  return {
    tier,
    glassStyle,
    label: `Bold Solid · ${osTag}`,
    detail: 'Blur disabled automatically in favor of bold crisp colors and maximum battery.',
  };
}

function applyAttributes(tier: PerfTier): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const reducedMotion = prefersReducedMotion();
  const glassStyle = getResolvedGlassStyle(tier, navPref);

  root.dataset.perf = tier;
  root.dataset.glassStyle = glassStyle;
  root.dataset.motion = reducedMotion || tier === 'low' ? 'reduced' : 'full';
  root.dataset.blur = glassStyle === 'liquid' ? 'full' : glassStyle === 'frosted' ? 'lite' : 'none';
  root.classList.toggle('low-end', tier === 'low');

  listeners.forEach((fn) => fn());
}

export function getPerfTier(): PerfTier {
  if (typeof document !== 'undefined') {
    const val = document.documentElement.dataset.perf;
    if (val === 'high' || val === 'mid' || val === 'low') return val;
  }
  return computeResolvedTier(navPref);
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
      applyAttributes(computeResolvedTier(navPref));
    })
    .catch(() => {});
}

/**
 * Automatically selects Liquid Glass, Crisp Glass, or Bold Solid appearance & battery tier
 * based on Android SDK version, physical RAM, OS Battery Saver status, or user override.
 */
export function initLowEndModeDetection(): void {
  navPref = readStoredNavPreference();
  applyAttributes(computeResolvedTier(navPref));
  refreshNativeHardwareInfo();

  if (initialized) return;
  initialized = true;

  const mql = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const onEnvChange = () => applyAttributes(computeResolvedTier(navPref));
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

  // Skip startup frame probe if already on lowest tier or user picked explicit mode
  if (getPerfTier() === 'low' || navPref !== 'auto') {
    return;
  }

  // Wait past cold startup hydration before sampling steady-state frame times
  window.setTimeout(() => {
    if (document.visibilityState !== 'visible' || getPerfTier() === 'low' || navPref !== 'auto') return;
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
      } else if (dt > 55) {
        slowFrames += 1;
      }

      const measuredFrames = Math.max(0, totalFrames - 1);
      const avgFrameMs = measuredFrames > 0 ? (now - measuredStartMs) / measuredFrames : 0;

      if (now - startMs < 900 && totalFrames < 45) {
        requestAnimationFrame(probe);
      } else if ((slowFrames >= 6 || (measuredFrames >= 12 && avgFrameMs > 55)) && !probeDowngraded) {
        probeDowngraded = true;
        applyAttributes(computeResolvedTier(navPref));
      }
    };

    requestAnimationFrame(probe);
  }, 1600);
}
