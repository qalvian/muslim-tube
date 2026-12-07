export type BroadcastFontKey =
  | 'modern'
  | 'rounded'
  | 'geometric'
  | 'classic'
  | 'editorial'
  | 'serif'
  | 'arabic_inspired'
  | 'mono';

export interface BroadcastFontOption {
  key: BroadcastFontKey;
  label: string;
  previewLabel: string;
  cssFamily: string;
}

export const BROADCAST_FONT_OPTIONS: BroadcastFontOption[] = [
  {
    key: 'modern',
    label: 'Modern Clean',
    previewLabel: 'Aa Clean & crisp',
    cssFamily: "'Manrope Variable', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
  },
  {
    key: 'rounded',
    label: 'Friendly Soft',
    previewLabel: 'Aa Warm & rounded',
    cssFamily: "'Nunito', 'Manrope Variable', system-ui, sans-serif",
  },
  {
    key: 'geometric',
    label: 'Bold Geometric',
    previewLabel: 'Aa Sharp headline',
    cssFamily: "'Outfit', 'Manrope Variable', system-ui, sans-serif",
  },
  {
    key: 'classic',
    label: 'Everyday Sans',
    previewLabel: 'Aa Balanced sans',
    cssFamily: "'Plus Jakarta Sans', 'Manrope Variable', system-ui, sans-serif",
  },
  {
    key: 'editorial',
    label: 'Elegant Serif',
    previewLabel: 'Aa Magazine style',
    cssFamily: "'Playfair Display', Georgia, serif",
  },
  {
    key: 'serif',
    label: 'Book Serif',
    previewLabel: 'Aa Warm reading',
    cssFamily: "'Merriweather', Georgia, serif",
  },
  {
    key: 'arabic_inspired',
    label: 'Classic Traditional',
    previewLabel: 'Aa Heritage serif',
    cssFamily: "'Amiri', Georgia, serif",
  },
  {
    key: 'mono',
    label: 'Digital Mono',
    previewLabel: 'Aa Crisp fixed',
    cssFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  },
];

export function getBroadcastFontFamily(font?: BroadcastFontKey | null): string {
  const found = BROADCAST_FONT_OPTIONS.find((item) => item.key === font);
  return (found ?? BROADCAST_FONT_OPTIONS[0]).cssFamily;
}

export type TopBannerDesignKey =
  | 'navy'
  | 'emerald'
  | 'gold'
  | 'midnight'
  | 'sunset'
  | 'rose'
  | 'ocean'
  | 'pearl'
  | 'aurora'
  | 'festive';

export interface BroadcastDesignPreset<K extends string = string> {
  key: K;
  label: string;
  background: string;
  textColor: string;
  subTextColor: string;
  border: string;
  buttonBg: string;
  buttonText: string;
  badgeBg: string;
  badgeText: string;
  swatch: string;
  defaultSparkle?: boolean;
}

export const TOP_BANNER_DESIGNS: BroadcastDesignPreset<TopBannerDesignKey>[] = [
  {
    key: 'navy',
    label: 'Royal Navy Glass',
    background: 'linear-gradient(135deg, rgba(10, 34, 72, 0.96) 0%, rgba(20, 62, 128, 0.96) 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(255,255,255,0.84)',
    border: '1px solid rgba(147, 197, 253, 0.32)',
    buttonBg: '#ffffff',
    buttonText: '#0a254d',
    badgeBg: 'rgba(255,255,255,0.18)',
    badgeText: '#ffffff',
    swatch: '#0f336b',
  },
  {
    key: 'emerald',
    label: 'Emerald Breeze',
    background: 'linear-gradient(135deg, rgba(6, 95, 70, 0.96) 0%, rgba(13, 148, 104, 0.96) 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(255,255,255,0.88)',
    border: '1px solid rgba(167, 243, 208, 0.35)',
    buttonBg: '#ffffff',
    buttonText: '#065f46',
    badgeBg: 'rgba(255,255,255,0.2)',
    badgeText: '#ffffff',
    swatch: '#0d9468',
  },
  {
    key: 'gold',
    label: 'Warm Gold',
    background: 'linear-gradient(135deg, #78350f 0%, #b45309 55%, #d97706 100%)',
    textColor: '#fffbeb',
    subTextColor: 'rgba(255, 251, 235, 0.86)',
    border: '1px solid rgba(253, 224, 71, 0.45)',
    buttonBg: '#fef3c7',
    buttonText: '#78350f',
    badgeBg: 'rgba(254, 243, 199, 0.2)',
    badgeText: '#fef3c7',
    swatch: '#b45309',
  },
  {
    key: 'midnight',
    label: 'Midnight Slate',
    background: 'linear-gradient(135deg, #090d16 0%, #172033 100%)',
    textColor: '#f8fafc',
    subTextColor: '#cbd5e1',
    border: '1px solid rgba(255, 255, 255, 0.16)',
    buttonBg: '#34d399',
    buttonText: '#06281e',
    badgeBg: 'rgba(255,255,255,0.12)',
    badgeText: '#e2e8f0',
    swatch: '#0f172a',
  },
  {
    key: 'sunset',
    label: 'Warm Sunset',
    background: 'linear-gradient(135deg, #9a3412 0%, #ea580c 52%, #f59e0b 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(255,255,255,0.9)',
    border: '1px solid rgba(254, 215, 170, 0.42)',
    buttonBg: '#ffffff',
    buttonText: '#9a3412',
    badgeBg: 'rgba(255,255,255,0.22)',
    badgeText: '#ffffff',
    swatch: '#ea580c',
  },
  {
    key: 'rose',
    label: 'Ruby Notice',
    background: 'linear-gradient(135deg, #881337 0%, #be123c 58%, #e11d48 100%)',
    textColor: '#fff1f2',
    subTextColor: 'rgba(255, 241, 242, 0.86)',
    border: '1px solid rgba(254, 205, 211, 0.35)',
    buttonBg: '#ffffff',
    buttonText: '#881337',
    badgeBg: 'rgba(255,255,255,0.2)',
    badgeText: '#ffffff',
    swatch: '#be123c',
  },
  {
    key: 'ocean',
    label: 'Ocean Wave',
    background: 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(255,255,255,0.88)',
    border: '1px solid rgba(186, 230, 253, 0.38)',
    buttonBg: '#ffffff',
    buttonText: '#0f766e',
    badgeBg: 'rgba(255,255,255,0.2)',
    badgeText: '#ffffff',
    swatch: '#0284c7',
  },
  {
    key: 'pearl',
    label: 'Crisp White Card',
    background: 'rgba(255, 255, 255, 0.97)',
    textColor: '#0b1410',
    subTextColor: '#475569',
    border: '1px solid rgba(13, 148, 104, 0.28)',
    buttonBg: '#0d9468',
    buttonText: '#ffffff',
    badgeBg: '#e6f7f0',
    badgeText: '#065f46',
    swatch: '#ffffff',
  },
  {
    key: 'aurora',
    label: 'Northern Lights',
    background: 'linear-gradient(135deg, #065f46 0%, #0f766e 45%, #1d4ed8 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(255,255,255,0.88)',
    border: '1px solid rgba(110, 231, 183, 0.42)',
    buttonBg: '#ecfdf5',
    buttonText: '#065f46',
    badgeBg: 'rgba(255,255,255,0.18)',
    badgeText: '#ffffff',
    swatch: '#0f766e',
    defaultSparkle: true,
  },
  {
    key: 'festive',
    label: 'Festive Sparkle',
    background: 'linear-gradient(135deg, #073b2c 0%, #0d7a57 48%, #b45309 100%)',
    textColor: '#ffffff',
    subTextColor: '#fef3c7',
    border: '1px solid rgba(250, 204, 21, 0.65)',
    buttonBg: '#fef08a',
    buttonText: '#422006',
    badgeBg: 'rgba(250, 204, 21, 0.25)',
    badgeText: '#fef9c3',
    swatch: '#0d7a57',
    defaultSparkle: true,
  },
];

export type MaintenanceDesignKey =
  | 'emerald_calm'
  | 'midnight_stars'
  | 'royal_gold'
  | 'clean_minimal'
  | 'amber_alert'
  | 'strict_blank';

export const MAINTENANCE_DESIGNS: BroadcastDesignPreset<MaintenanceDesignKey>[] = [
  {
    key: 'emerald_calm',
    label: 'Sage Oasis Card',
    background: 'linear-gradient(160deg, #ecf7f1 0%, #d8efe2 100%)',
    textColor: '#0b1612',
    subTextColor: '#43584e',
    border: '1px solid rgba(13, 148, 104, 0.24)',
    buttonBg: '#0d9468',
    buttonText: '#ffffff',
    badgeBg: '#dcfce7',
    badgeText: '#065f46',
    swatch: '#d8efe2',
  },
  {
    key: 'midnight_stars',
    label: 'Midnight Starlight',
    background: 'linear-gradient(160deg, #071310 0%, #0d2620 55%, #111c2d 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(255,255,255,0.78)',
    border: '1px solid rgba(52, 211, 153, 0.25)',
    buttonBg: '#34d399',
    buttonText: '#06261d',
    badgeBg: 'rgba(52, 211, 153, 0.16)',
    badgeText: '#a7f3d0',
    swatch: '#0d2620',
    defaultSparkle: true,
  },
  {
    key: 'royal_gold',
    label: 'Royal Navy & Gold',
    background: 'linear-gradient(160deg, #071936 0%, #0f3064 60%, #173d78 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(241, 245, 249, 0.82)',
    border: '1px solid rgba(250, 204, 21, 0.45)',
    buttonBg: '#facc15',
    buttonText: '#1e1b08',
    badgeBg: 'rgba(250, 204, 21, 0.18)',
    badgeText: '#fef08a',
    swatch: '#0f3064',
    defaultSparkle: true,
  },
  {
    key: 'clean_minimal',
    label: 'Clean Crisp White',
    background: 'linear-gradient(160deg, #f8fafc 0%, #eef2f6 100%)',
    textColor: '#0f172a',
    subTextColor: '#475569',
    border: '1px solid rgba(15, 23, 42, 0.12)',
    buttonBg: '#0f172a',
    buttonText: '#ffffff',
    badgeBg: '#e2e8f0',
    badgeText: '#334155',
    swatch: '#f8fafc',
  },
  {
    key: 'amber_alert',
    label: 'Urgent Amber Alert',
    background: 'linear-gradient(160deg, #fffbeb 0%, #fef3c7 100%)',
    textColor: '#451a03',
    subTextColor: '#78350f',
    border: '1px solid rgba(217, 119, 6, 0.3)',
    buttonBg: '#b45309',
    buttonText: '#ffffff',
    badgeBg: '#fde68a',
    badgeText: '#78350f',
    swatch: '#fef3c7',
  },
  {
    key: 'strict_blank',
    label: 'Total Lock (No Buttons)',
    background: '#ffffff',
    textColor: '#0f172a',
    subTextColor: '#334155',
    border: '1px solid rgba(15, 23, 42, 0.08)',
    buttonBg: '#0f172a',
    buttonText: '#ffffff',
    badgeBg: '#f1f5f9',
    badgeText: '#334155',
    swatch: '#ffffff',
  },
];

export type PopupDesignKey =
  | 'clean'
  | 'emerald_header'
  | 'royal_gold'
  | 'midnight'
  | 'warm_cream'
  | 'sky_update'
  | 'festive_sparkle'
  | 'amber_alert';

export const POPUP_DESIGNS: BroadcastDesignPreset<PopupDesignKey>[] = [
  {
    key: 'clean',
    label: 'Clean White Card',
    background: '#ffffff',
    textColor: '#0b1612',
    subTextColor: '#52635b',
    border: '1px solid rgba(16, 25, 21, 0.12)',
    buttonBg: '#0b1410',
    buttonText: '#ffffff',
    badgeBg: '#e6f7f0',
    badgeText: '#065f46',
    swatch: '#ffffff',
  },
  {
    key: 'emerald_header',
    label: 'Emerald Spotlight',
    background: 'linear-gradient(180deg, #065f46 0%, #0d9468 42%, #ffffff 42.5%, #ffffff 100%)',
    textColor: '#0b1612',
    subTextColor: '#4b5d54',
    border: '1px solid rgba(13, 148, 104, 0.3)',
    buttonBg: '#0d9468',
    buttonText: '#ffffff',
    badgeBg: 'rgba(255,255,255,0.22)',
    badgeText: '#ffffff',
    swatch: '#0d9468',
  },
  {
    key: 'royal_gold',
    label: 'Royal Gold Seal',
    background: 'linear-gradient(155deg, #091d3e 0%, #133975 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(241, 245, 249, 0.85)',
    border: '1px solid rgba(250, 204, 21, 0.5)',
    buttonBg: '#facc15',
    buttonText: '#1e1b08',
    badgeBg: 'rgba(250, 204, 21, 0.2)',
    badgeText: '#fef08a',
    swatch: '#133975',
    defaultSparkle: true,
  },
  {
    key: 'midnight',
    label: 'Midnight Glow',
    background: 'linear-gradient(155deg, #090e14 0%, #13241d 100%)',
    textColor: '#f8fafc',
    subTextColor: '#cbd5e1',
    border: '1px solid rgba(52, 211, 153, 0.3)',
    buttonBg: '#34d399',
    buttonText: '#05281e',
    badgeBg: 'rgba(52, 211, 153, 0.16)',
    badgeText: '#6ee7b7',
    swatch: '#13241d',
  },
  {
    key: 'warm_cream',
    label: 'Warm Editorial Cream',
    background: 'linear-gradient(160deg, #fffdf7 0%, #fef6e4 100%)',
    textColor: '#292116',
    subTextColor: '#665642',
    border: '1px solid rgba(180, 83, 9, 0.22)',
    buttonBg: '#92400e',
    buttonText: '#ffffff',
    badgeBg: '#fde68a',
    badgeText: '#78350f',
    swatch: '#fef6e4',
  },
  {
    key: 'sky_update',
    label: 'Fresh Update Blue',
    background: 'linear-gradient(160deg, #eff6ff 0%, #dbeafe 100%)',
    textColor: '#0c2340',
    subTextColor: '#365173',
    border: '1px solid rgba(37, 99, 235, 0.25)',
    buttonBg: '#1d4ed8',
    buttonText: '#ffffff',
    badgeBg: '#bfdbfe',
    badgeText: '#1e3a8a',
    swatch: '#dbeafe',
  },
  {
    key: 'festive_sparkle',
    label: 'Sparkle Celebration',
    background: 'linear-gradient(145deg, #064e3b 0%, #0d9468 55%, #b45309 100%)',
    textColor: '#ffffff',
    subTextColor: '#fef9c3',
    border: '1px solid rgba(253, 224, 71, 0.55)',
    buttonBg: '#fef08a',
    buttonText: '#422006',
    badgeBg: 'rgba(254, 240, 138, 0.24)',
    badgeText: '#fef9c3',
    swatch: '#064e3b',
    defaultSparkle: true,
  },
  {
    key: 'amber_alert',
    label: 'Urgent Notice',
    background: 'linear-gradient(160deg, #fffbeb 0%, #fef3c7 100%)',
    textColor: '#451a03',
    subTextColor: '#78350f',
    border: '1px solid rgba(217, 119, 6, 0.35)',
    buttonBg: '#b45309',
    buttonText: '#ffffff',
    badgeBg: '#fde68a',
    badgeText: '#78350f',
    swatch: '#fef3c7',
  },
];

export type PromoSlideThemeKey =
  | 'emerald'
  | 'navy'
  | 'gold'
  | 'slate'
  | 'aurora'
  | 'sunset'
  | 'ruby'
  | 'pearl'
  | 'royal_plum'
  | 'festive_sparkle';

export const PROMO_SLIDE_DESIGNS: BroadcastDesignPreset<PromoSlideThemeKey>[] = [
  {
    key: 'emerald',
    label: 'Emerald Green',
    background: 'linear-gradient(135deg, #065f46 0%, #0d9468 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(255,255,255,0.9)',
    border: '1px solid rgba(167, 243, 208, 0.35)',
    buttonBg: '#ffffff',
    buttonText: '#065f46',
    badgeBg: 'rgba(255,255,255,0.2)',
    badgeText: '#ffffff',
    swatch: '#0d9468',
  },
  {
    key: 'navy',
    label: 'Official Navy',
    background: 'linear-gradient(135deg, #0b264d 0%, #1d4ed8 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(255,255,255,0.9)',
    border: '1px solid rgba(147, 197, 253, 0.32)',
    buttonBg: '#ffffff',
    buttonText: '#0b264d',
    badgeBg: 'rgba(255,255,255,0.2)',
    badgeText: '#ffffff',
    swatch: '#1d4ed8',
  },
  {
    key: 'gold',
    label: 'Warm Gold',
    background: 'linear-gradient(135deg, #78350f 0%, #d97706 100%)',
    textColor: '#fffbeb',
    subTextColor: 'rgba(255,251,235,0.92)',
    border: '1px solid rgba(253, 224, 71, 0.42)',
    buttonBg: '#fef3c7',
    buttonText: '#78350f',
    badgeBg: 'rgba(255,255,255,0.22)',
    badgeText: '#ffffff',
    swatch: '#d97706',
  },
  {
    key: 'slate',
    label: 'Dark Slate',
    background: 'linear-gradient(135deg, #111827 0%, #334155 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(241, 245, 249, 0.88)',
    border: '1px solid rgba(255,255,255,0.18)',
    buttonBg: '#ffffff',
    buttonText: '#111827',
    badgeBg: 'rgba(255,255,255,0.18)',
    badgeText: '#ffffff',
    swatch: '#334155',
  },
  {
    key: 'aurora',
    label: 'Northern Lights',
    background: 'linear-gradient(135deg, #042f2e 0%, #0f766e 48%, #2563eb 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(255,255,255,0.9)',
    border: '1px solid rgba(94, 234, 212, 0.4)',
    buttonBg: '#ecfdf5',
    buttonText: '#042f2e',
    badgeBg: 'rgba(255,255,255,0.2)',
    badgeText: '#ffffff',
    swatch: '#0f766e',
    defaultSparkle: true,
  },
  {
    key: 'sunset',
    label: 'Amber Sunset',
    background: 'linear-gradient(135deg, #7c2d12 0%, #ea580c 52%, #f59e0b 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(255,255,255,0.92)',
    border: '1px solid rgba(254, 215, 170, 0.42)',
    buttonBg: '#ffffff',
    buttonText: '#9a3412',
    badgeBg: 'rgba(255,255,255,0.22)',
    badgeText: '#ffffff',
    swatch: '#ea580c',
  },
  {
    key: 'ruby',
    label: 'Velvet Ruby',
    background: 'linear-gradient(135deg, #701a32 0%, #be123c 100%)',
    textColor: '#fff1f2',
    subTextColor: 'rgba(255,241,242,0.9)',
    border: '1px solid rgba(254, 205, 211, 0.35)',
    buttonBg: '#ffffff',
    buttonText: '#881337',
    badgeBg: 'rgba(255,255,255,0.2)',
    badgeText: '#ffffff',
    swatch: '#be123c',
  },
  {
    key: 'pearl',
    label: 'Crisp Light Pearl',
    background: 'linear-gradient(135deg, #ffffff 0%, #eaf6ef 100%)',
    textColor: '#0b1612',
    subTextColor: '#43584e',
    border: '1px solid rgba(13, 148, 104, 0.25)',
    buttonBg: '#0d9468',
    buttonText: '#ffffff',
    badgeBg: '#d1fae5',
    badgeText: '#065f46',
    swatch: '#eaf6ef',
  },
  {
    key: 'royal_plum',
    label: 'Royal Indigo',
    background: 'linear-gradient(135deg, #2e1065 0%, #5b21b6 55%, #7c3aed 100%)',
    textColor: '#ffffff',
    subTextColor: 'rgba(243, 232, 255, 0.9)',
    border: '1px solid rgba(216, 180, 254, 0.36)',
    buttonBg: '#ffffff',
    buttonText: '#4c1d95',
    badgeBg: 'rgba(255,255,255,0.2)',
    badgeText: '#ffffff',
    swatch: '#6d28d9',
    defaultSparkle: true,
  },
  {
    key: 'festive_sparkle',
    label: 'Celebration Sparkle',
    background: 'linear-gradient(135deg, #064e3b 0%, #0d9468 45%, #d97706 100%)',
    textColor: '#ffffff',
    subTextColor: '#fef3c7',
    border: '1px solid rgba(250, 204, 21, 0.65)',
    buttonBg: '#fef08a',
    buttonText: '#422006',
    badgeBg: 'rgba(254, 240, 138, 0.24)',
    badgeText: '#fef9c3',
    swatch: '#d97706',
    defaultSparkle: true,
  },
];

export function findPreset<K extends string>(
  list: BroadcastDesignPreset<K>[],
  key?: string | null,
): BroadcastDesignPreset<K> {
  return list.find((item) => item.key === key) ?? list[0];
}
