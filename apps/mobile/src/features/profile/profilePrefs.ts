import { useSyncExternalStore } from 'react';

export type ProfileThemeStyle = 'classic' | 'liquid';

export interface ProfileCustomization {
  theme: ProfileThemeStyle;
}

export const PROFILE_THEME_OPTIONS: ReadonlyArray<{
  id: ProfileThemeStyle;
  label: string;
  tagline: string;
}> = [
  { id: 'classic', label: 'Studio Clean', tagline: 'Crisp layered surface' },
  { id: 'liquid', label: 'Neumorph', tagline: 'Sculpted matte depth' },
];

const STORAGE_KEY = 'mt_profile_custom_v1';

const DEFAULT_CUSTOMIZATION: ProfileCustomization = {
  theme: 'classic',
};

let cachedCustom: ProfileCustomization = loadCustomization();
const listeners = new Set<() => void>();

function loadCustomization(): ProfileCustomization {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CUSTOMIZATION;
    const parsed = JSON.parse(raw) as Partial<{ theme?: string }>;
    const theme: ProfileThemeStyle = parsed.theme === 'liquid' ? 'liquid' : 'classic';
    return { theme };
  } catch {
    return DEFAULT_CUSTOMIZATION;
  }
}

function saveCustomization(next: ProfileCustomization): void {
  cachedCustom = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  listeners.forEach((cb) => cb());
}

export function setProfileTheme(theme: ProfileThemeStyle): void {
  saveCustomization({ theme });
}

export function useProfileCustomization(): ProfileCustomization {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => cachedCustom,
    () => DEFAULT_CUSTOMIZATION,
  );
}
