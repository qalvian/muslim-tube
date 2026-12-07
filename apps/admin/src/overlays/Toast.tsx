import { AnimatePresence, m } from 'motion/react';
import { Icon, type IconName } from '@/design/components';
import './overlays.css';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  icon?: IconName;
}

const DEFAULT_ICON: Record<ToastTone, IconName> = {
  info: 'info',
  success: 'check',
  warning: 'alert',
  danger: 'alert',
};

export function ToastHost({ toast }: { toast: ToastItem | null }) {
  return (
    <div className="mt-toast-host" aria-live="polite" aria-atomic="true">
      <AnimatePresence mode="wait">
        {toast ? (
          <m.div
            key={toast.id}
            role="status"
            className="mt-toast glass-dialog"
            initial={{ opacity: 0, y: -24, scale: 0.96 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { type: 'spring', stiffness: 380, damping: 32, mass: 1 },
            }}
            exit={{
              opacity: 0,
              y: -18,
              scale: 0.96,
              transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
            }}
          >
            <span className={['mt-toast__icon', `mt-toast__icon--${toast.tone}`].join(' ')}>
              <Icon name={toast.icon ?? DEFAULT_ICON[toast.tone]} size={18} />
            </span>
            <span>{toast.message}</span>
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
