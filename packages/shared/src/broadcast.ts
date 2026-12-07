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
  | 'madinah_emerald'
  | 'kaaba_obsidian'
  | 'fajr_dawn'
  | 'andalus_ivory'
  | 'sapphire_moon'
  | 'oasis_teal'
  | 'oud_burgundy'
  | 'celestial_silver'
  | 'amber_sand'
  | 'diamond_sky'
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

export type BroadcastArtworkKey =
  | 'none'
  | 'crescent_stars'
  | 'mosque_dome'
  | 'lantern_glow'
  | 'islamic_star'
  | 'sparkles_burst'
  | 'book_noor'
  | 'megaphone_wave'
  | 'rocket_launch'
  | 'shield_lock'
  | 'hourglass'
  | 'gift_ribbon';

export type BroadcastPatternKey =
  | 'none'
  | 'islamic_lattice'
  | 'mihrab_arch'
  | 'radial_halo'
  | 'dot_matrix'
  | 'horizon_waves';

export type BroadcastButtonStyleKey = 'pill' | 'rounded' | 'glass_outline' | 'gold_foil';

export type FullScreenLayoutKey = 'centered_hero' | 'glass_card' | 'mihrab_arch';

export const BROADCAST_ARTWORK_OPTIONS: Array<{
  key: BroadcastArtworkKey;
  label: string;
}> = [
  { key: 'none', label: 'No Artwork' },
  { key: 'crescent_stars', label: 'Crescent & Stars' },
  { key: 'mosque_dome', label: 'Masjid Dome' },
  { key: 'lantern_glow', label: 'Fanous Lantern' },
  { key: 'islamic_star', label: 'Geometric Rose' },
  { key: 'book_noor', label: 'Luminous Book' },
  { key: 'sparkles_burst', label: 'Celebration Glow' },
  { key: 'rocket_launch', label: 'App Launch' },
  { key: 'megaphone_wave', label: 'Announcement' },
  { key: 'shield_lock', label: 'Security Shield' },
  { key: 'hourglass', label: 'Time / Pause' },
  { key: 'gift_ribbon', label: 'Special Feature' },
];

export const BROADCAST_PATTERN_OPTIONS: Array<{
  key: BroadcastPatternKey;
  label: string;
}> = [
  { key: 'none', label: 'Clean Smooth' },
  { key: 'islamic_lattice', label: 'Geometric Lattice' },
  { key: 'mihrab_arch', label: 'Mihrab Arch Glow' },
  { key: 'radial_halo', label: 'Soft Halo Spotlight' },
  { key: 'dot_matrix', label: 'Minimal Dots' },
  { key: 'horizon_waves', label: 'Silk Waves' },
];

export const BROADCAST_BUTTON_STYLE_OPTIONS: Array<{
  key: BroadcastButtonStyleKey;
  label: string;
}> = [
  { key: 'pill', label: 'Smooth Pill' },
  { key: 'rounded', label: 'Modern Rounded' },
  { key: 'glass_outline', label: 'Frosted Outline' },
  { key: 'gold_foil', label: 'Champagne Gold' },
];

export const FULLSCREEN_LAYOUT_OPTIONS: Array<{
  key: FullScreenLayoutKey;
  label: string;
}> = [
  { key: 'centered_hero', label: 'Medallion Hero' },
  { key: 'glass_card', label: 'Floating Glass Card' },
  { key: 'mihrab_arch', label: 'Arch Canopy Frame' },
];

export const PROMO_SLIDE_DESIGNS: BroadcastDesignPreset<PromoSlideThemeKey>[] = [
  {
    key: 'madinah_emerald',
    label: 'Madinah Emerald & Gold',
    background: 'radial-gradient(circle at 22% 18%, rgba(52, 211, 153, 0.24) 0%, transparent 52%), linear-gradient(155deg, #04241b 0%, #074736 52%, #0a5e47 100%)',
    textColor: '#f8faf8',
    subTextColor: 'rgba(236, 253, 245, 0.86)',
    border: '1px solid rgba(229, 193, 88, 0.38)',
    buttonBg: 'linear-gradient(135deg, #f3d98b 0%, #d4af37 100%)',
    buttonText: '#1a1404',
    badgeBg: 'rgba(229, 193, 88, 0.16)',
    badgeText: '#f3d98b',
    swatch: '#074736',
    defaultSparkle: true,
  },
  {
    key: 'kaaba_obsidian',
    label: 'Obsidian & Antique Brass',
    background: 'radial-gradient(circle at 50% 15%, rgba(212, 175, 55, 0.16) 0%, transparent 58%), linear-gradient(160deg, #090b10 0%, #131720 55%, #191d28 100%)',
    textColor: '#faf7f0',
    subTextColor: 'rgba(229, 224, 213, 0.8)',
    border: '1px solid rgba(212, 175, 55, 0.42)',
    buttonBg: 'linear-gradient(135deg, #ebd07e 0%, #c69a2b 100%)',
    buttonText: '#141004',
    badgeBg: 'rgba(212, 175, 55, 0.16)',
    badgeText: '#ebd07e',
    swatch: '#131720',
    defaultSparkle: true,
  },
  {
    key: 'fajr_dawn',
    label: 'Fajr Dawn Mist',
    background: 'radial-gradient(circle at 75% 15%, rgba(251, 207, 178, 0.28) 0%, transparent 55%), linear-gradient(160deg, #162040 0%, #2c2d59 52%, #68475c 100%)',
    textColor: '#fff8f3',
    subTextColor: 'rgba(255, 241, 232, 0.85)',
    border: '1px solid rgba(253, 213, 187, 0.34)',
    buttonBg: '#fde8d7',
    buttonText: '#2c1e2e',
    badgeBg: 'rgba(253, 232, 215, 0.18)',
    badgeText: '#fde8d7',
    swatch: '#2c2d59',
    defaultSparkle: true,
  },
  {
    key: 'andalus_ivory',
    label: 'Cordoba Ivory & Olive',
    background: 'radial-gradient(circle at 80% 10%, rgba(180, 120, 44, 0.1) 0%, transparent 50%), linear-gradient(160deg, #fdfbf6 0%, #f3ecdd 100%)',
    textColor: '#172e24',
    subTextColor: '#4c5f55',
    border: '1px solid rgba(166, 124, 62, 0.3)',
    buttonBg: '#174d38',
    buttonText: '#fdfbf6',
    badgeBg: 'rgba(166, 124, 62, 0.14)',
    badgeText: '#7c5319',
    swatch: '#f3ecdd',
  },
  {
    key: 'sapphire_moon',
    label: 'Sapphire Moonlight',
    background: 'radial-gradient(circle at 50% 12%, rgba(147, 197, 253, 0.22) 0%, transparent 55%), linear-gradient(160deg, #071329 0%, #0f2954 55%, #173f78 100%)',
    textColor: '#f8fbff',
    subTextColor: 'rgba(219, 234, 254, 0.84)',
    border: '1px solid rgba(191, 219, 254, 0.32)',
    buttonBg: '#e0f2fe',
    buttonText: '#0a2247',
    badgeBg: 'rgba(224, 242, 254, 0.16)',
    badgeText: '#e0f2fe',
    swatch: '#0f2954',
    defaultSparkle: true,
  },
  {
    key: 'oasis_teal',
    label: 'Oasis Teal & Pearl',
    background: 'radial-gradient(circle at 20% 20%, rgba(45, 212, 191, 0.2) 0%, transparent 50%), linear-gradient(160deg, #072c38 0%, #0d5863 55%, #0f766e 100%)',
    textColor: '#f4fffe',
    subTextColor: 'rgba(204, 251, 241, 0.86)',
    border: '1px solid rgba(153, 246, 228, 0.32)',
    buttonBg: '#ccfbf1',
    buttonText: '#08333a',
    badgeBg: 'rgba(204, 251, 241, 0.16)',
    badgeText: '#ccfbf1',
    swatch: '#0d5863',
  },
  {
    key: 'oud_burgundy',
    label: 'Royal Oud & Rose',
    background: 'radial-gradient(circle at 50% 20%, rgba(244, 194, 172, 0.18) 0%, transparent 52%), linear-gradient(160deg, #270b16 0%, #4b1429 55%, #661d37 100%)',
    textColor: '#fff7f8',
    subTextColor: 'rgba(255, 228, 232, 0.84)',
    border: '1px solid rgba(244, 194, 172, 0.35)',
    buttonBg: '#fae0d6',
    buttonText: '#380e1d',
    badgeBg: 'rgba(250, 224, 214, 0.16)',
    badgeText: '#fae0d6',
    swatch: '#4b1429',
  },
  {
    key: 'celestial_silver',
    label: 'Moonlight Silk Light',
    background: 'radial-gradient(circle at 50% 0%, rgba(16, 185, 129, 0.14) 0%, transparent 55%), linear-gradient(165deg, #ffffff 0%, #eef7f3 60%, #e1f0e8 100%)',
    textColor: '#0c231a',
    subTextColor: '#415c50',
    border: '1px solid rgba(13, 148, 104, 0.24)',
    buttonBg: '#0d7a56',
    buttonText: '#ffffff',
    badgeBg: '#d4f2e4',
    badgeText: '#075138',
    swatch: '#eef7f3',
  },
  {
    key: 'amber_sand',
    label: 'Arabian Sand & Jade',
    background: 'radial-gradient(circle at 25% 15%, rgba(217, 160, 91, 0.18) 0%, transparent 50%), linear-gradient(160deg, #fbf5ea 0%, #f1e3ca 100%)',
    textColor: '#291c0d',
    subTextColor: '#614a30',
    border: '1px solid rgba(180, 122, 56, 0.3)',
    buttonBg: '#14533c',
    buttonText: '#fbf5ea',
    badgeBg: 'rgba(180, 122, 56, 0.16)',
    badgeText: '#7a4b14',
    swatch: '#f1e3ca',
  },
  {
    key: 'diamond_sky',
    label: 'Clear Sky & Cobalt',
    background: 'radial-gradient(circle at 50% 0%, rgba(59, 130, 246, 0.15) 0%, transparent 55%), linear-gradient(165deg, #f8fbff 0%, #e6f0ff 100%)',
    textColor: '#0f2347',
    subTextColor: '#3f5985',
    border: '1px solid rgba(37, 99, 235, 0.22)',
    buttonBg: '#1d4ed8',
    buttonText: '#ffffff',
    badgeBg: '#dbeafe',
    badgeText: '#1e3a8a',
    swatch: '#e6f0ff',
  },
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

export function getBroadcastPatternBackground(
  pattern?: BroadcastPatternKey | null,
  lightSurface = false,
): { backgroundImage?: string; backgroundSize?: string; backgroundPosition?: string } {
  const stroke = lightSurface ? 'rgba(13,94,68,0.09)' : 'rgba(255,255,255,0.12)';
  const accent = lightSurface ? 'rgba(180,122,56,0.08)' : 'rgba(243,217,139,0.12)';
  switch (pattern) {
    case 'islamic_lattice': {
      const svg = encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M24 2L29.5 18.5L46 24L29.5 29.5L24 46L18.5 29.5L2 24L18.5 18.5Z" stroke="${stroke}" stroke-width="1"/><rect x="11" y="11" width="26" height="26" stroke="${accent}" stroke-width="0.9" transform="rotate(45 24 24)"/></svg>`,
      );
      return { backgroundImage: `url("data:image/svg+xml,${svg}")`, backgroundSize: '48px 48px' };
    }
    case 'mihrab_arch': {
      const svg = encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="420" viewBox="0 0 320 420" fill="none"><path d="M36 420V165C36 86 104 34 160 16C216 34 284 86 284 165V420" stroke="${stroke}" stroke-width="1.5"/><path d="M56 420V172C56 106 114 60 160 44C206 60 264 106 264 172V420" stroke="${accent}" stroke-width="1.2"/></svg>`,
      );
      return {
        backgroundImage: `url("data:image/svg+xml,${svg}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center top',
      };
    }
    case 'radial_halo':
      return {
        backgroundImage: `radial-gradient(circle at 50% 34%, ${accent} 0%, ${stroke} 28%, transparent 66%)`,
      };
    case 'dot_matrix': {
      const svg = encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><circle cx="4" cy="4" r="1.35" fill="${stroke}"/></svg>`,
      );
      return { backgroundImage: `url("data:image/svg+xml,${svg}")`, backgroundSize: '22px 22px' };
    }
    case 'horizon_waves': {
      const svg = encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="160" viewBox="0 0 360 160" fill="none"><path d="M0 96C80 54 150 124 235 84C290 58 330 74 360 92V160H0Z" fill="${stroke}"/><path d="M0 118C90 88 180 144 268 106C314 86 340 96 360 108V160H0Z" fill="${accent}"/></svg>`,
      );
      return {
        backgroundImage: `url("data:image/svg+xml,${svg}")`,
        backgroundSize: '100% auto',
        backgroundPosition: 'bottom center',
      };
    }
    default:
      return {};
  }
}

export function getBroadcastButtonAppearance(
  styleKey: BroadcastButtonStyleKey | undefined,
  preset: BroadcastDesignPreset,
): { borderRadius: string; background: string; color: string; border: string; boxShadow: string } {
  switch (styleKey) {
    case 'rounded':
      return {
        borderRadius: '14px',
        background: preset.buttonBg,
        color: preset.buttonText,
        border: 'none',
        boxShadow: '0 8px 22px rgba(0, 0, 0, 0.16)',
      };
    case 'glass_outline':
      return {
        borderRadius: '999px',
        background: preset.badgeBg,
        color: preset.textColor,
        border: `1.5px solid ${preset.badgeText}`,
        boxShadow: '0 6px 18px rgba(0, 0, 0, 0.12)',
      };
    case 'gold_foil':
      return {
        borderRadius: '999px',
        background: 'linear-gradient(135deg, #f6e095 0%, #d4af37 58%, #b88b1e 100%)',
        color: '#1b1403',
        border: '1px solid rgba(255, 248, 220, 0.5)',
        boxShadow: '0 10px 26px rgba(212, 175, 55, 0.28)',
      };
    case 'pill':
    default:
      return {
        borderRadius: '999px',
        background: preset.buttonBg,
        color: preset.buttonText,
        border: 'none',
        boxShadow: '0 8px 22px rgba(0, 0, 0, 0.16)',
      };
  }
}

export interface BroadcastSvgPrimitive {
  kind: 'path' | 'circle' | 'rect';
  d?: string;
  cx?: number;
  cy?: number;
  r?: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  rx?: number;
  opacity?: number;
  stroke?: boolean;
  strokeWidth?: number;
}

export const BROADCAST_ARTWORK_SPECS: Record<
  Exclude<BroadcastArtworkKey, 'none'>,
  BroadcastSvgPrimitive[]
> = {
  crescent_stars: [
    { kind: 'circle', cx: 32, cy: 32, r: 24, opacity: 0.16 },
    {
      kind: 'path',
      d: 'M36 14C25.5 14 17 22.5 17 33C17 43.5 25.5 52 36 52C41.2 52 45.9 49.9 49.3 46.5C47 47.4 44.5 47.8 41.8 47.8C31.9 47.8 24 39.9 24 30C24 22.8 28.2 16.6 34.4 13.8C34.9 13.9 35.5 14 36 14Z',
      opacity: 0.96,
    },
    { kind: 'path', d: 'M44 19L45.4 23.2L49.6 24.6L45.4 26L44 30.2L42.6 26L38.4 24.6L42.6 23.2Z', opacity: 0.95 },
    { kind: 'circle', cx: 51, cy: 36, r: 2, opacity: 0.78 },
  ],
  mosque_dome: [
    { kind: 'circle', cx: 32, cy: 32, r: 25, opacity: 0.14 },
    { kind: 'path', d: 'M32 11V16M30 12.5H34', stroke: true, strokeWidth: 2.2, opacity: 0.95 },
    { kind: 'path', d: 'M18 35C18 25 24 19 32 16C40 19 46 25 46 35H18Z', opacity: 0.9 },
    { kind: 'rect', x: 14, y: 35, w: 36, h: 15, rx: 3, opacity: 0.32 },
    { kind: 'path', d: 'M28 50V41C28 38.8 29.8 37 32 37C34.2 37 36 38.8 36 41V50', opacity: 0.95 },
    { kind: 'rect', x: 11, y: 24, w: 4, h: 26, rx: 1.5, opacity: 0.75 },
    { kind: 'rect', x: 49, y: 24, w: 4, h: 26, rx: 1.5, opacity: 0.75 },
  ],
  lantern_glow: [
    { kind: 'circle', cx: 32, cy: 34, r: 22, opacity: 0.18 },
    { kind: 'path', d: 'M32 10V15M26 16H38L41 22H23L26 16Z', opacity: 0.92 },
    { kind: 'path', d: 'M22 22H42L44 42L38 50H26L20 42L22 22Z', opacity: 0.35 },
    { kind: 'path', d: 'M22 22H42L44 42L38 50H26L20 42L22 22Z', stroke: true, strokeWidth: 2.2, opacity: 0.96 },
    { kind: 'path', d: 'M32 28C35 31.5 35.5 35.5 32 39C28.5 35.5 29 31.5 32 28Z', opacity: 0.98 },
    { kind: 'path', d: 'M27 50H37', stroke: true, strokeWidth: 2.6, opacity: 0.9 },
  ],
  islamic_star: [
    { kind: 'circle', cx: 32, cy: 32, r: 24, opacity: 0.14 },
    { kind: 'rect', x: 18, y: 18, w: 28, h: 28, rx: 3, stroke: true, strokeWidth: 2.2, opacity: 0.92 },
    { kind: 'path', d: 'M32 12L52 32L32 52L12 32Z', stroke: true, strokeWidth: 2.2, opacity: 0.92 },
    { kind: 'circle', cx: 32, cy: 32, r: 7, opacity: 0.85 },
  ],
  sparkles_burst: [
    { kind: 'circle', cx: 32, cy: 32, r: 23, opacity: 0.16 },
    { kind: 'path', d: 'M31 12L34.8 25.2L48 29L34.8 32.8L31 46L27.2 32.8L14 29L27.2 25.2Z', opacity: 0.96 },
    { kind: 'path', d: 'M48 13L49.8 18.2L55 20L49.8 21.8L48 27L46.2 21.8L41 20L46.2 18.2Z', opacity: 0.82 },
    { kind: 'path', d: 'M17 42L18.4 45.6L22 47L18.4 48.4L17 52L15.6 48.4L12 47L15.6 45.6Z', opacity: 0.72 },
  ],
  book_noor: [
    { kind: 'circle', cx: 32, cy: 32, r: 24, opacity: 0.15 },
    { kind: 'path', d: 'M14 20C21 20 27 22 32 25C37 22 43 20 50 20V44C43 44 37 46 32 49C27 46 21 44 14 44V20Z', opacity: 0.35 },
    { kind: 'path', d: 'M14 20C21 20 27 22 32 25C37 22 43 20 50 20V44C43 44 37 46 32 49C27 46 21 44 14 44V20Z', stroke: true, strokeWidth: 2.3, opacity: 0.95 },
    { kind: 'path', d: 'M32 25V49M20 28H26M20 34H26M38 28H44M38 34H44', stroke: true, strokeWidth: 2.1, opacity: 0.9 },
  ],
  megaphone_wave: [
    { kind: 'circle', cx: 32, cy: 32, r: 23, opacity: 0.15 },
    { kind: 'path', d: 'M16 28H24L40 18V46L24 36H16C14.3 36 13 34.7 13 33V31C13 29.3 14.3 28 16 28Z', opacity: 0.94 },
    { kind: 'path', d: 'M21 36L24 47H29L27 37.5', stroke: true, strokeWidth: 2.2, opacity: 0.9 },
    { kind: 'path', d: 'M46 25C49 28 49 36 46 39M51 21C56 26.5 56 37.5 51 43', stroke: true, strokeWidth: 2.4, opacity: 0.85 },
  ],
  rocket_launch: [
    { kind: 'circle', cx: 32, cy: 32, r: 23, opacity: 0.15 },
    { kind: 'path', d: 'M39 14C32 16 25 22 22 31L33 42C42 39 48 32 50 25L49 15L39 14Z', opacity: 0.94 },
    { kind: 'circle', cx: 37, cy: 27, r: 4, opacity: 0.28 },
    { kind: 'path', d: 'M22 31L14 34L19 39M33 42L30 50L25 45', stroke: true, strokeWidth: 2.2, opacity: 0.88 },
    { kind: 'path', d: 'M16 48C16 44 19 41 22 41C22 45 19 48 16 48Z', opacity: 0.9 },
  ],
  shield_lock: [
    { kind: 'circle', cx: 32, cy: 32, r: 23, opacity: 0.14 },
    { kind: 'path', d: 'M32 12L49 19V32C49 42.5 41.6 49.5 32 53C22.4 49.5 15 42.5 15 32V19L32 12Z', opacity: 0.34 },
    { kind: 'path', d: 'M32 12L49 19V32C49 42.5 41.6 49.5 32 53C22.4 49.5 15 42.5 15 32V19L32 12Z', stroke: true, strokeWidth: 2.4, opacity: 0.95 },
    { kind: 'path', d: 'M25 32.5L30 37.5L40 26.5', stroke: true, strokeWidth: 2.8, opacity: 0.98 },
  ],
  hourglass: [
    { kind: 'circle', cx: 32, cy: 32, r: 23, opacity: 0.14 },
    { kind: 'path', d: 'M20 15H44M20 49H44', stroke: true, strokeWidth: 2.6, opacity: 0.95 },
    { kind: 'path', d: 'M23 15V22C23 27 32 30 32 32C32 34 23 37 23 42V49H41V42C41 37 32 34 32 32C32 30 41 27 41 22V15', stroke: true, strokeWidth: 2.2, opacity: 0.92 },
    { kind: 'path', d: 'M26 45H38L32 39Z', opacity: 0.85 },
  ],
  gift_ribbon: [
    { kind: 'circle', cx: 32, cy: 32, r: 23, opacity: 0.15 },
    { kind: 'rect', x: 16, y: 27, w: 32, h: 21, rx: 4, opacity: 0.36 },
    { kind: 'rect', x: 14, y: 21, w: 36, h: 8, rx: 3, opacity: 0.88 },
    { kind: 'path', d: 'M32 21V48M22 21C19 21 17 18.5 18 16C19.2 13.5 24 14 32 21M42 21C45 21 47 18.5 46 16C44.8 13.5 40 14 32 21', stroke: true, strokeWidth: 2.3, opacity: 0.96 },
  ],
};
