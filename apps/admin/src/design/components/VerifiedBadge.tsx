import { useId } from 'react';
import { OFFICIAL_SUPERADMIN_NAME, type Role } from '@muslimtube/shared';

interface VerifiedBadgeProps {
  role?: Role | null;
  size?: number;
}

export function VerifiedBadge({ role, size = 16 }: VerifiedBadgeProps) {
  const gradId = useId();
  if (role !== 'admin' && role !== 'superadmin') return null;

  const isSuper = role === 'superadmin';
  const title = isSuper ? 'Verified Official Account' : 'Verified Admin';

  return (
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
      }}
    >
      <title>{title}</title>
      <defs>
        {isSuper ? (
          <linearGradient id={gradId} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="45%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
        ) : (
          <linearGradient id={gradId} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="45%" stopColor="#1d9bf0" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>
        )}
      </defs>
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
    </svg>
  );
}

export function AuthorBadgeName({
  name,
  role,
  badgeSize = 15,
}: {
  name: string;
  role?: Role | null;
  badgeSize?: number;
}) {
  if (role === 'superadmin') {
    return (
      <span className="adm-official-pill" title={`${OFFICIAL_SUPERADMIN_NAME} Official`}>
        <span className="adm-official-pill__text">{OFFICIAL_SUPERADMIN_NAME}</span>
        <VerifiedBadge role="superadmin" size={badgeSize} />
      </span>
    );
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
      <span style={{ fontWeight: 700 }}>{name}</span>
      <VerifiedBadge role={role} size={badgeSize} />
    </span>
  );
}
