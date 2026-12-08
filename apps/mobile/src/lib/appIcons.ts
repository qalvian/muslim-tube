import classicIconUrl from '@/assets/muslimtube.png';
import emeraldArchUrl from '@/assets/app-icons/emerald_arch.png';
import royalObsidianUrl from '@/assets/app-icons/royal_obsidian.png';
import pearlGoldUrl from '@/assets/app-icons/pearl_gold.png';
import midnightPrismUrl from '@/assets/app-icons/midnight_prism.png';

export type AppIconId =
  | 'classic'
  | 'emerald_arch'
  | 'royal_obsidian'
  | 'pearl_gold'
  | 'midnight_prism';

export interface AppIconOption {
  id: AppIconId;
  label: string;
  tagline: string;
  previewUrl: string;
}

export const APP_ICON_OPTIONS: readonly AppIconOption[] = [
  {
    id: 'classic',
    label: 'Classic',
    tagline: 'Signature mark',
    previewUrl: classicIconUrl,
  },
  {
    id: 'emerald_arch',
    label: 'Emerald Arch',
    tagline: 'Velvet & gold',
    previewUrl: emeraldArchUrl,
  },
  {
    id: 'royal_obsidian',
    label: 'Obsidian',
    tagline: 'Jewel crest',
    previewUrl: royalObsidianUrl,
  },
  {
    id: 'pearl_gold',
    label: 'Pearl Gold',
    tagline: 'Bright luxury',
    previewUrl: pearlGoldUrl,
  },
  {
    id: 'midnight_prism',
    label: 'Midnight Glass',
    tagline: 'Liquid sapphire',
    previewUrl: midnightPrismUrl,
  },
];

export function getAppIconPreview(iconId: AppIconId): string {
  return APP_ICON_OPTIONS.find((opt) => opt.id === iconId)?.previewUrl ?? classicIconUrl;
}
