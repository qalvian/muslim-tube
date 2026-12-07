import type { SVGProps } from 'react';

export type IconName =
  | 'home'
  | 'reels'
  | 'plus'
  | 'user'
  | 'shield'
  | 'more'
  | 'close'
  | 'check'
  | 'alert'
  | 'info'
  | 'camera'
  | 'image'
  | 'play'
  | 'pause'
  | 'mute'
  | 'volume'
  | 'trash'
  | 'flag'
  | 'logout'
  | 'search'
  | 'refresh'
  | 'chevron-right'
  | 'arrow-left'
  | 'heart'
  | 'share'
  | 'copy'
  | 'wifi-off'
  | 'edit'
  | 'comment'
  | 'settings'
  | 'expand'
  | 'zoom-in'
  | 'zoom-out'
  | 'send'
  | 'file-text'
  | 'reply';

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
  filled?: boolean;
}

export function Icon({ name, size = 24, filled = false, ...rest }: IconProps) {
  const strokeWidth = 1.75;
  const common: SVGProps<SVGSVGElement> = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    ...rest,
  };

  switch (name) {
    case 'home':
      return (
        <svg {...common}>
          <path
            d="M3.5 10.5L12 3.5l8.5 7v9.2a1.8 1.8 0 0 1-1.8 1.8h-4.2v-5.7a2.5 2.5 0 0 0-5 0v5.7H5.3a1.8 1.8 0 0 1-1.8-1.8v-9.2Z"
            fill={filled ? 'currentColor' : 'none'}
          />
        </svg>
      );
    case 'reels':
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
          <path
            d="M10 9.2a.7.7 0 0 1 1.06-.6l4.6 2.8a.7.7 0 0 1 0 1.2l-4.6 2.8A.7.7 0 0 1 10 14.8V9.2Z"
            fill="currentColor"
            stroke="none"
          />
        </svg>
      );
    case 'plus':
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" strokeWidth={2.1} />
        </svg>
      );
    case 'user':
      return (
        <svg {...common}>
          <circle cx="12" cy="8.2" r="3.7" fill={filled ? 'currentColor' : 'none'} />
          <path d="M4.8 19.6a7.4 7.4 0 0 1 14.4 0" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...common}>
          <path
            d="M12 3.2 4.8 6.2v5.4c0 4.6 3.1 8.4 7.2 9.4 4.1-1 7.2-4.8 7.2-9.4V6.2L12 3.2Z"
            fill={filled ? 'currentColor' : 'none'}
          />
        </svg>
      );
    case 'more':
      return (
        <svg {...common}>
          <circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'close':
      return (
        <svg {...common}>
          <path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5" />
        </svg>
      );
    case 'check':
      return (
        <svg {...common}>
          <path d="M5 12.6 9.6 17 19 7.5" strokeWidth={2} />
        </svg>
      );
    case 'alert':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v4.5M12 16h.01" strokeWidth={2} />
        </svg>
      );
    case 'info':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11.5v4.5M12 8h.01" strokeWidth={2} />
        </svg>
      );
    case 'camera':
      return (
        <svg {...common}>
          <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2l1.4-2h4.2l1.4 2h2A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-9Z" />
          <circle cx="12" cy="13" r="3.3" />
        </svg>
      );
    case 'image':
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
          <circle cx="9" cy="9.5" r="1.4" fill="currentColor" stroke="none" />
          <path d="M4.5 17.5 10 12.2l3.4 3.4 2.6-2.4 3.8 4.3" />
        </svg>
      );
    case 'play':
      return (
        <svg {...common}>
          <path
            d="M7.5 5.4a1 1 0 0 1 1.52-.85l10.2 6.6a1 1 0 0 1 0 1.7l-10.2 6.6a1 1 0 0 1-1.52-.85V5.4Z"
            fill="currentColor"
            stroke="none"
          />
        </svg>
      );
    case 'pause':
      return (
        <svg {...common}>
          <rect x="6.5" y="5" width="4" height="14" rx="1.4" fill="currentColor" stroke="none" />
          <rect x="13.5" y="5" width="4" height="14" rx="1.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'mute':
      return (
        <svg {...common}>
          <path d="M11 5.5 6.5 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5L11 18.5V5.5Z" />
          <path d="M15.5 9.5 20 14M20 9.5 15.5 14" />
        </svg>
      );
    case 'volume':
      return (
        <svg {...common}>
          <path d="M11 5.5 6.5 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5L11 18.5V5.5Z" />
          <path d="M15.5 8.8a4.8 4.8 0 0 1 0 6.4M18.3 6.2a8.5 8.5 0 0 1 0 11.6" />
        </svg>
      );
    case 'trash':
      return (
        <svg {...common}>
          <path d="M4.5 7h15M9.5 7V4.8a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7M6.5 7l1 12a1.8 1.8 0 0 0 1.8 1.6h5.4a1.8 1.8 0 0 0 1.8-1.6l1-12" />
        </svg>
      );
    case 'flag':
      return (
        <svg {...common}>
          <path d="M5.5 4v16M5.5 5h10.2l-1.6 3.5 1.6 3.5H5.5" />
        </svg>
      );
    case 'logout':
      return (
        <svg {...common}>
          <path d="M15 16.5v1.3A2.2 2.2 0 0 1 12.8 20H6.7A2.2 2.2 0 0 1 4.5 17.8V6.2A2.2 2.2 0 0 1 6.7 4h6.1A2.2 2.2 0 0 1 15 6.2v1.3M10 12h9.5m0 0-3-3m3 3-3 3" />
        </svg>
      );
    case 'search':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4 4" />
        </svg>
      );
    case 'refresh':
      return (
        <svg {...common}>
          <path d="M20 11a8 8 0 0 0-14.6-4.2M4 4v4h4M4 13a8 8 0 0 0 14.6 4.2M20 20v-4h-4" />
        </svg>
      );
    case 'chevron-right':
      return (
        <svg {...common}>
          <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />
        </svg>
      );
    case 'arrow-left':
      return (
        <svg {...common}>
          <path d="M19 12H5m0 0 5.5-5.5M5 12l5.5 5.5" />
        </svg>
      );
    case 'heart':
      return (
        <svg {...common}>
          <path
            d="M12 20.2s-7-4.5-8.9-8.8C1.7 8.3 3.4 4.8 6.9 4.5c2-.2 3.7.9 5.1 2.7 1.4-1.8 3.1-2.9 5.1-2.7 3.5.3 5.2 3.8 3.8 6.9-1.9 4.3-8.9 8.8-8.9 8.8Z"
            fill={filled ? 'currentColor' : 'none'}
          />
        </svg>
      );
    case 'share':
      return (
        <svg {...common}>
          <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
        </svg>
      );
    case 'copy':
      return (
        <svg {...common}>
          <rect x="9" y="9" width="11" height="11" rx="2.5" />
          <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5V4.5A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
        </svg>
      );
    case 'wifi-off':
      return (
        <svg {...common}>
          <path d="m2 2 20 20M8.5 16.5a5 5 0 0 1 7 0M5 12.6a10 10 0 0 1 5.2-2.4M19 12.6a10 10 0 0 0-3.3-1.8M12 20h.01" />
        </svg>
      );
    case 'edit':
      return (
        <svg {...common}>
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z" />
        </svg>
      );
    case 'comment':
      return (
        <svg {...common}>
          <path d="M20.5 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3.5 20.5l1.4-4.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 7.5 7.5v.5Z" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      );
    case 'expand':
      return (
        <svg {...common}>
          <path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" />
        </svg>
      );
    case 'zoom-in':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4M11 8v6M8 11h6" />
        </svg>
      );
    case 'zoom-out':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4M8 11h6" />
        </svg>
      );
    case 'send':
      return (
        <svg {...common}>
          <path d="m21 3-9.5 9.5M21 3l-6.5 18-3.5-8-8-3.5L21 3Z" />
        </svg>
      );
    case 'file-text':
      return (
        <svg {...common}>
          <path d="M14.5 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-4.5-4.5Z" />
          <path d="M14 3.5V8h4.5M9 12.5h6M9 16h4" />
        </svg>
      );
    case 'reply':
      return (
        <svg {...common}>
          <path d="m9 14-5-5 5-5M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v.5" />
        </svg>
      );
  }
}
