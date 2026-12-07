import { useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import { IconButton } from '@/design/components';
import { useFocusTrap } from './useFocusTrap';
import { useAndroidBackHandler } from './backNavigation';
import './overlays.css';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

export function BottomSheet({ open, onClose, title, children }: BottomSheetProps) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ y: number; t: number } | null>(null);
  const [dragY, setDragY] = useState(0);

  useFocusTrap(open, sheetRef, onClose);
  useAndroidBackHandler(open, onClose);

  const onHandlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragStart.current = { y: e.clientY, t: performance.now() };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onHandlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    const dy = Math.max(0, e.clientY - dragStart.current.y);
    setDragY(dy);
  };

  const onHandlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    const dy = Math.max(0, e.clientY - dragStart.current.y);
    const dt = Math.max(1, performance.now() - dragStart.current.t);
    const velocity = (dy / dt) * 1000;
    dragStart.current = null;
    if (dy > 90 || velocity > 460) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  };

  return createPortal(
    <AnimatePresence>
      {open ? (
        <m.div
          className="mt-bottom-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <m.div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            aria-label={title ? undefined : 'Sheet'}
            tabIndex={-1}
            className="mt-bottom-sheet glass-dialog"
            initial={{ y: '100%' }}
            animate={{
              y: dragY,
              transition:
                dragY > 0
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 380, damping: 32, mass: 1 },
            }}
            exit={{
              y: '100%',
              transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
            }}
          >
            <div
              className="mt-bottom-sheet__handle-area"
              onPointerDown={onHandlePointerDown}
              onPointerMove={onHandlePointerMove}
              onPointerUp={onHandlePointerUp}
              onPointerCancel={onHandlePointerUp}
            >
              <span className="mt-bottom-sheet__handle" aria-hidden="true" />
            </div>

            {title ? (
              <div className="mt-bottom-sheet__header">
                <h2 id={titleId} className="mt-bottom-sheet__title">
                  {title}
                </h2>
                <IconButton icon="close" label="Close" onClick={onClose} />
              </div>
            ) : null}

            <div className="mt-bottom-sheet__content no-scrollbar">{children}</div>
          </m.div>
        </m.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
