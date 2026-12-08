import { useSyncExternalStore } from 'react';

export type ProfileThemeStyle = 'classic' | 'toy' | 'liquid' | 'royal';
export type ProfileSectionId = 'identity' | 'streak' | 'shortcuts' | 'contributions';

export interface ProfileCustomization {
  theme: ProfileThemeStyle;
  sectionOrder: ProfileSectionId[];
  hiddenSections: ProfileSectionId[];
}

export const PROFILE_THEME_OPTIONS: ReadonlyArray<{
  id: ProfileThemeStyle;
  label: string;
  tagline: string;
}> = [
  { id: 'classic', label: 'Studio Clean', tagline: 'One UI precision' },
  { id: 'toy', label: 'Toy Blocks', tagline: 'Tactile 3D hardware' },
  { id: 'liquid', label: 'Neumorph', tagline: 'Sculpted matte depth' },
  { id: 'royal', label: 'Midnight Ink', tagline: 'Obsidian & 24k gold' },
];

export const PROFILE_SECTION_META: Record<
  ProfileSectionId,
  { label: string; description: string; required?: boolean }
> = {
  identity: {
    label: 'Identity Banner',
    description: 'Avatar, verified badge, name & sign-out controls',
    required: true,
  },
  streak: {
    label: 'Daily Streak Tracker',
    description: 'Monday–Sunday activity dots & streak count',
  },
  shortcuts: {
    label: 'Quick Action Buttons',
    description: 'Fast tiles for Saved Reels, Edit Name & Settings',
  },
  contributions: {
    label: 'Posts, Reels & Saved',
    description: 'Your uploaded posts, Shorts status & saved collection',
  },
};

const STORAGE_KEY = 'mt_profile_custom_v1';
const DEFAULT_ORDER: ProfileSectionId[] = ['identity', 'streak', 'shortcuts', 'contributions'];

const DEFAULT_CUSTOMIZATION: ProfileCustomization = {
  theme: 'classic',
  sectionOrder: DEFAULT_ORDER,
  hiddenSections: [],
};

let cachedCustom: ProfileCustomization = loadCustomization();
const listeners = new Set<() => void>();

function loadCustomization(): ProfileCustomization {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CUSTOMIZATION;
    const parsed = JSON.parse(raw) as Partial<ProfileCustomization>;
    const theme: ProfileThemeStyle =
      parsed.theme === 'toy' ||
      parsed.theme === 'liquid' ||
      parsed.theme === 'royal' ||
      parsed.theme === 'classic'
        ? parsed.theme
        : 'classic';

    const validSet = new Set<ProfileSectionId>(DEFAULT_ORDER);
    const seen = new Set<ProfileSectionId>();
    const order: ProfileSectionId[] = [];
    if (Array.isArray(parsed.sectionOrder)) {
      for (const id of parsed.sectionOrder) {
        if (validSet.has(id) && !seen.has(id)) {
          seen.add(id);
          order.push(id);
        }
      }
    }
    for (const id of DEFAULT_ORDER) {
      if (!seen.has(id)) order.push(id);
    }

    const hidden: ProfileSectionId[] = Array.isArray(parsed.hiddenSections)
      ? parsed.hiddenSections.filter((id): id is ProfileSectionId => validSet.has(id) && id !== 'identity')
      : [];

    return { theme, sectionOrder: order, hiddenSections: hidden };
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
  saveCustomization({ ...cachedCustom, theme });
}

export function toggleProfileSection(id: ProfileSectionId): void {
  if (id === 'identity') return;
  const isHidden = cachedCustom.hiddenSections.includes(id);
  const nextHidden = isHidden
    ? cachedCustom.hiddenSections.filter((s) => s !== id)
    : [...cachedCustom.hiddenSections, id];
  saveCustomization({ ...cachedCustom, hiddenSections: nextHidden });
}

export function moveProfileSection(id: ProfileSectionId, direction: -1 | 1): void {
  const idx = cachedCustom.sectionOrder.indexOf(id);
  const targetIdx = idx + direction;
  if (idx < 0 || targetIdx < 0 || targetIdx >= cachedCustom.sectionOrder.length) return;
  const nextOrder = cachedCustom.sectionOrder.slice();
  const [moved] = nextOrder.splice(idx, 1);
  nextOrder.splice(targetIdx, 0, moved);
  saveCustomization({ ...cachedCustom, sectionOrder: nextOrder });
}

export function resetProfileCustomization(): void {
  saveCustomization(DEFAULT_CUSTOMIZATION);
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
