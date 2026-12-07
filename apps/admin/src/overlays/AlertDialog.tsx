import { useId, useRef } from 'react';
import { m } from 'motion/react';
import { useFocusTrap } from './useFocusTrap';
import './overlays.css';

export interface AlertAction {
  label: string;
  variant?: 'default' | 'primary' | 'destructive' | 'cancel';
  onPress: () => void;
}

export interface AlertDialogProps {
  title: string;
  message?: string;
  actions: AlertAction[];
  onDismiss: () => void;
}

export function AlertDialog({ title, message, actions, onDismiss }: AlertDialogProps) {
  const titleId = useId();
  const descId = useId();
  const cardRef = useRef<HTMLDivElement>(null);

  useFocusTrap(true, cardRef, onDismiss);

  const stacked = actions.length !== 2;

  return (
    <m.div
      className="mt-overlay-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onDismiss();
        }
      }}
    >
      <m.div
        ref={cardRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? descId : undefined}
        tabIndex={-1}
        className="mt-alert glass-dialog"
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{
          opacity: 1,
          scale: 1,
          transition: { type: 'spring', stiffness: 380, damping: 32, mass: 1 },
        }}
        exit={{
          opacity: 0,
          scale: 0.96,
          transition: { duration: 0.15, ease: [0.22, 1, 0.36, 1] },
        }}
      >
        <div className="mt-alert__body">
          <h2 id={titleId} className="mt-alert__title">
            {title}
          </h2>
          {message ? (
            <p id={descId} className="mt-alert__message">
              {message}
            </p>
          ) : null}
        </div>

        <div
          className={['mt-alert__actions', stacked ? 'mt-alert__actions--stacked' : ''].join(' ')}
        >
          {actions.map((action, index) => {
            const variant = action.variant ?? 'default';
            return (
              <button
                key={`${action.label}-${index}`}
                type="button"
                onClick={action.onPress}
                className={['mt-alert__btn', `mt-alert__btn--${variant}`].join(' ')}
              >
                {action.label}
              </button>
            );
          })}
        </div>
      </m.div>
    </m.div>
  );
}
