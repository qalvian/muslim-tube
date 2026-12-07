import { useId, useState, type CSSProperties, type MouseEvent, type PointerEvent, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { OFFICIAL_SUPERADMIN_NAME, type Role } from '@muslimtube/shared';

interface VerifiedBadgeProps {
  role?: Role | null;
  size?: number;
  interactive?: boolean;
}

function BadgeInfoModal({
  role,
  onClose,
}: {
  role: 'admin' | 'superadmin';
  onClose: () => void;
}) {
  const isSuper = role === 'superadmin';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isSuper ? 'Official Superadmin Badge Info' : 'Verified Admin Badge Info'}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 96,
        background: 'rgba(11, 22, 18, 0.5)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '330px',
          background: 'var(--surface)',
          borderRadius: '20px',
          border: isSuper
            ? '1px solid rgba(245, 158, 11, 0.42)'
            : '1px solid rgba(29, 155, 240, 0.3)',
          boxShadow: '0 22px 54px rgba(10, 20, 16, 0.25)',
          padding: '20px 18px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '10px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            width: '48px',
            height: '48px',
            borderRadius: '14px',
            background: isSuper
              ? 'linear-gradient(135deg, #0a254d 0%, #14427a 100%)'
              : 'rgba(29, 155, 240, 0.12)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <VerifiedBadge role={role} size={28} interactive={false} />
        </div>

        <h3 style={{ fontSize: '16px', fontWeight: 800, color: 'var(--ink)', margin: 0 }}>
          {isSuper ? 'Official MuslimTube Superadmin' : 'Verified Community Admin'}
        </h3>

        <p style={{ fontSize: '13px', color: 'var(--text-dim)', lineHeight: 1.5, margin: 0 }}>
          {isSuper
            ? 'Highest official verification on MuslimTube. Managed by the platform founders and superadmin team for official posts, announcements, and community safety.'
            : 'Trusted moderator appointed by MuslimTube to review posts and YouTube Shorts. This blue badge remains active only while admin status is held.'}
        </p>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          style={{
            marginTop: '4px',
            width: '100%',
            minHeight: '38px',
            borderRadius: '11px',
            background: isSuper ? '#0b254d' : 'var(--emerald)',
            color: '#ffffff',
            fontSize: '13.5px',
            fontWeight: 700,
          }}
        >
          Got it
        </button>
      </div>
    </div>,
    document.body,
  );
}

export function VerifiedBadge({ role, size = 16, interactive = true }: VerifiedBadgeProps) {
  const gradId = useId();
  const ringGradId = useId();
  const [infoOpen, setInfoOpen] = useState(false);

  if (role !== 'admin' && role !== 'superadmin') return null;

  const isSuper = role === 'superadmin';
  const title = isSuper ? 'Official Superadmin · Tap for info' : 'Verified Admin · Tap for info';

  const stop = (e: MouseEvent | PointerEvent | TouchEvent) => {
    e.stopPropagation();
  };

  const svgNode = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      role="img"
      aria-label={title}
      style={{
        display: 'inline-block',
        verticalAlign: 'middle',
        flexShrink: 0,
        filter: isSuper ? 'drop-shadow(0 1px 4px rgba(245, 158, 11, 0.55))' : undefined,
      }}
    >
      <title>{title}</title>
      <defs>
        {isSuper ? (
          <>
            <linearGradient id={gradId} x1="2" y1="1" x2="22" y2="23" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fef9c3" />
              <stop offset="32%" stopColor="#facc15" />
              <stop offset="68%" stopColor="#eab308" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
            <linearGradient id={ringGradId} x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#fde047" stopOpacity="0.2" />
            </linearGradient>
          </>
        ) : (
          <linearGradient id={gradId} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="45%" stopColor="#1d9bf0" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>
        )}
      </defs>

      {isSuper ? (
        <>
          {/* Superior 12-point Royal Official Seal with inner luster ring */}
          <path
            d="M12 0.8 14.3 2.75 17.25 2.05 18.45 4.85 21.35 5.65 21.05 8.65 23.15 10.85 21.4 13.3 22.15 16.25 19.35 17.45 18.6 20.4 15.65 20.1 13.5 22.25 11.05 20.5 8.15 21.35 6.95 18.55 4.05 17.85 4.35 14.85 2.25 12.7 3.95 10.25 3.15 7.3 5.95 6.05 6.65 3.1 9.65 3.4 12 0.8Z"
            fill={`url(#${gradId})`}
          />
          <circle
            cx="12.6"
            cy="11.5"
            r="7.4"
            stroke={`url(#${ringGradId})`}
            strokeWidth="0.9"
            fill="none"
          />
          <path
            d="M8.8 11.8 11.15 14.2 16.35 8.85"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          {/* Standard 10-scallop Blue Admin Seal */}
          <path
            d="M12 1.75 14.55 3.3 17.5 3.05 18.65 5.8 21.3 7.15 20.85 10.1 22.4 12.6 20.5 14.95 20.65 17.95 17.85 18.95 16.45 21.55 13.5 21.05 11.05 22.6 8.65 20.9 5.7 21.25 4.45 18.55 1.75 17.25 2.15 14.3 0.65 11.8 2.5 9.45 2.3 6.45 5.1 5.4 6.45 2.8 9.4 3.25 12 1.75Z"
            fill={`url(#${gradId})`}
          />
          <path
            d="M8.6 12.35 10.95 14.7 15.65 9.65"
            stroke="#FFFFFF"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );

  if (!interactive) return svgNode;

  return (
    <>
      <button
        type="button"
        aria-label={title}
        onPointerDown={stop}
        onTouchStart={stop}
        onClick={(e) => {
          e.stopPropagation();
          setInfoOpen(true);
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2px',
          margin: '-2px',
          borderRadius: '999px',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        {svgNode}
      </button>
      {infoOpen ? <BadgeInfoModal role={role} onClose={() => setInfoOpen(false)} /> : null}
    </>
  );
}

interface AuthorBadgeNameProps {
  name: string;
  role?: Role | null;
  badgeSize?: number;
  nameClassName?: string;
  nameStyle?: CSSProperties;
}

export function AuthorBadgeName({
  name,
  role,
  badgeSize = 15,
  nameClassName,
  nameStyle,
}: AuthorBadgeNameProps) {
  const [infoOpen, setInfoOpen] = useState(false);

  if (role === 'superadmin') {
    const stop = (e: MouseEvent | PointerEvent | TouchEvent) => {
      e.stopPropagation();
    };

    return (
      <>
        <button
          type="button"
          className="mt-official-pill"
          title={`${OFFICIAL_SUPERADMIN_NAME} Official · Tap for info`}
          onPointerDown={stop}
          onTouchStart={stop}
          onClick={(e) => {
            e.stopPropagation();
            setInfoOpen(true);
          }}
          style={{ cursor: 'pointer' }}
        >
          <span className="mt-official-pill__text">{OFFICIAL_SUPERADMIN_NAME}</span>
          <VerifiedBadge role="superadmin" size={badgeSize} interactive={false} />
        </button>
        {infoOpen ? <BadgeInfoModal role="superadmin" onClose={() => setInfoOpen(false)} /> : null}
      </>
    );
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', minWidth: 0, maxWidth: '100%' }}>
      <span className={nameClassName} style={nameStyle}>
        {name}
      </span>
      <VerifiedBadge role={role} size={badgeSize} />
    </span>
  );
}
