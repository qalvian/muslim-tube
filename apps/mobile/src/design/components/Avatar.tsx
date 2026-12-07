import { useState } from 'react';
import './components.css';

interface AvatarProps {
  src?: string | null;
  name?: string | null;
  size?: number;
  className?: string;
}

export function Avatar({ src, name, size = 36, className = '' }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const initial = (name?.trim()?.[0] ?? 'M').toUpperCase();
  const showImg = Boolean(src) && failedSrc !== src;

  return (
    <span
      className={['mt-avatar', className].filter(Boolean).join(' ')}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {showImg && src ? (
        <img
          src={src}
          alt={name ?? 'User avatar'}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </span>
  );
}
