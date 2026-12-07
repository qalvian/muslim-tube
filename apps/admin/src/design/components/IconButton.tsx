import type { ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from './Icon';
import './components.css';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  label: string;
  size?: number;
  surface?: boolean;
}

export function IconButton({
  icon,
  label,
  size = 22,
  surface = false,
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={['mt-icon-btn', surface ? 'mt-icon-btn--surface' : '', className]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}
