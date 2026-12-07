import type { ReactNode } from 'react';
import './components.css';

export type ChipTone = 'neutral' | 'emerald' | 'warning' | 'danger' | 'gold';

interface ChipProps {
  tone?: ChipTone;
  children: ReactNode;
  className?: string;
}

export function Chip({ tone = 'neutral', children, className = '' }: ChipProps) {
  const toneClass = tone === 'neutral' ? '' : `mt-chip--${tone}`;
  return (
    <span className={['mt-chip', toneClass, className].filter(Boolean).join(' ')}>{children}</span>
  );
}
