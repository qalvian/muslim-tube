import { useId, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { m } from 'motion/react';
import { useFocusTrap } from './useFocusTrap';
import './overlays.css';

export interface ActionSheetProps {
  title?: string;
  message?: string;
  actions: string[];
  destructiveIndex?: number;
  cancelText?: string;
  onSelect: (index: number | null) => void;
}

export function ActionSheet({
  title,
  message,
  actions,
  destructiveIndex,
  cancelText = 'Cancel',
  onSelect,
}: ActionSheetProps) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ y: number; t: number } | null>(null);
  const [dragY, setDragY] = useState(0);

  useFocusTrap(true, sheetRef, () => onSelect(null));

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragStart.current = { y: e.clientY, t: performance.now() };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    const dy = Math.max(0, e.clientY - dragStart.current.y);
    setDragY(dy);
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    const dy = Math.max(0, e.clientY - dragStart.current.y);
    const dt = Math.max(1, performance.now() - dragStart.current.t);
    const velocity = (dy / dt) * 1000;
    dragStart.current = null;
    if (dy > 70 || velocity > 420) {
      onSelect(null);
    } else {
      setDragY(0);
    }
  };

  return createPortal(
    <m.div
      className="mt-sheet-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onSelect(null);
        }
      }}
    >
      <m.div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : 'Actions'}
        tabIndex={-1}
        className="mt-action-sheet"
        initial={{ y: '100%' }}
        animate={{
          y: dragY,
          transition:
            dragY > 0 ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 32, mass: 1 },
        }}
        exit={{
          y: '100%',
          transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className="mt-action-sheet__group glass-dialog">
          {title || message ? (
            <div className="mt-action-sheet__header">
              {title ? (
                <div id={titleId} className="mt-action-sheet__title">
                  {title}
                </div>
              ) : null}
              {message ? <div className="mt-action-sheet__message">{message}</div> : null}
            </div>
          ) : null}

          {actions.map((label, index) => (
            <button
              key={`${label}-${index}`}
              type="button"
              onClick={() => onSelect(index)}
              className={[
                'mt-action-sheet__item',
                destructiveIndex === index ? 'mt-action-sheet__item--destructive' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onSelect(null)}
          className="mt-action-sheet__cancel glass-dialog"
        >
          {cancelText}
        </button>
      </m.div>
    </m.div>,
    document.body,
  );
}
