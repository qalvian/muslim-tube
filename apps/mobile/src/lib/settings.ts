import { useSyncExternalStore } from 'react';
import type { AppIconId } from './appIcons';
import {
  applyNativeAppIcon,
  applyNavStylePreference,
  type NavStylePreference,
} from './performance';

export interface AppSettings {
  doubleTapToLike: boolean;
  showCaptions: boolean;
  hapticFeedback: boolean;
  navStyle: NavStylePreference;
  appIconId: AppIconId;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  doubleTapToLike: true,
  showCaptions: true,
  hapticFeedback: true,
  navStyle: 'auto',
  appIconId: 'classic',
};

const STORAGE_KEY = 'mt_app_settings_v2';

let cachedSettings: AppSettings = loadInitialSettings();
const listeners = new Set<() => void>();

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const navStyle: NavStylePreference =
      parsed.navStyle === 'liquid' ||
      parsed.navStyle === 'glass' ||
      parsed.navStyle === 'solid' ||
      parsed.navStyle === 'auto'
        ? parsed.navStyle
        : DEFAULT_APP_SETTINGS.navStyle;
    const appIconId: AppIconId =
      parsed.appIconId === 'emerald_arch' ||
      parsed.appIconId === 'royal_obsidian' ||
      parsed.appIconId === 'pearl_gold' ||
      parsed.appIconId === 'midnight_prism' ||
      parsed.appIconId === 'classic'
        ? parsed.appIconId
        : DEFAULT_APP_SETTINGS.appIconId;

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
      navStyle,
      appIconId,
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
  if (patch.navStyle) {
    applyNavStylePreference(next.navStyle);
  }
  if (patch.appIconId) {
    void applyNativeAppIcon(next.appIconId);
  }
  return next;
}

export function resetAppSettings(): AppSettings {
  persistSettings(DEFAULT_APP_SETTINGS);
  applyNavStylePreference(DEFAULT_APP_SETTINGS.navStyle);
  void applyNativeAppIcon(DEFAULT_APP_SETTINGS.appIconId);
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
