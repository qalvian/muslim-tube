import { useSyncExternalStore } from 'react';
import { applyPerformancePreference, type PerformancePreference } from './performance';

export interface AppSettings {
  doubleTapToLike: boolean;
  showCaptions: boolean;
  hapticFeedback: boolean;
  performanceMode: PerformancePreference;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  doubleTapToLike: true,
  showCaptions: true,
  hapticFeedback: true,
  performanceMode: 'auto',
};

const STORAGE_KEY = 'mt_app_settings_v2';

let cachedSettings: AppSettings = loadInitialSettings();
const listeners = new Set<() => void>();

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      doubleTapToLike:
        typeof parsed.doubleTapToLike === 'boolean'
          ? parsed.doubleTapToLike
          : DEFAULT_APP_SETTINGS.doubleTapToLike,
      showCaptions:
        typeof parsed.showCaptions === 'boolean' ? parsed.showCaptions : DEFAULT_APP_SETTINGS.showCaptions,
      hapticFeedback:
        typeof parsed.hapticFeedback === 'boolean'
          ? parsed.hapticFeedback
          : DEFAULT_APP_SETTINGS.hapticFeedback,
      performanceMode:
        parsed.performanceMode === 'smooth' || parsed.performanceMode === 'fancy' || parsed.performanceMode === 'auto'
          ? parsed.performanceMode
          : DEFAULT_APP_SETTINGS.performanceMode,
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

function persistSettings(next: AppSettings): void {
  cachedSettings = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  listeners.forEach((fn) => fn());
}

export function getAppSettings(): AppSettings {
  return cachedSettings;
}

export function updateAppSettings(patch: Partial<AppSettings>): AppSettings {
  const next: AppSettings = { ...cachedSettings, ...patch };
  persistSettings(next);
  if (patch.performanceMode) {
    applyPerformancePreference(next.performanceMode);
  }
  return next;
}

export function resetAppSettings(): AppSettings {
  persistSettings(DEFAULT_APP_SETTINGS);
  applyPerformancePreference(DEFAULT_APP_SETTINGS.performanceMode);
  return DEFAULT_APP_SETTINGS;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppSettings(): AppSettings {
  return useSyncExternalStore(subscribe, getAppSettings, () => DEFAULT_APP_SETTINGS);
}
