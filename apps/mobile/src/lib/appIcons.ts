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
    tagline: 'Emerald & gold',
    previewUrl: classicIconUrl,
  },
  {
    id: 'emerald_arch',
    label: 'Kinetic M',
    tagline: 'Folded ribbon',
    previewUrl: emeraldArchUrl,
  },
  {
    id: 'royal_obsidian',
    label: 'Obsidian Gold',
    tagline: 'Titanium dial',
    previewUrl: royalObsidianUrl,
  },
  {
    id: 'pearl_gold',
    label: 'Golden Seal',
    tagline: '24k crest',
    previewUrl: pearlGoldUrl,
  },
  {
    id: 'midnight_prism',
    label: 'Sapphire Crest',
    tagline: 'Diamond badge',
    previewUrl: midnightPrismUrl,
  },
];

export function getAppIconPreview(iconId: AppIconId): string {
  return APP_ICON_OPTIONS.find((opt) => opt.id === iconId)?.previewUrl ?? classicIconUrl;
}
