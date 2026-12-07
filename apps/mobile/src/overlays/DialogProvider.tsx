import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { haptics } from '@/lib/haptics';
import { AlertDialog } from './AlertDialog';
import { ActionSheet } from './ActionSheet';
import { ToastHost, type ToastItem } from './Toast';
import {
  DialogContext,
  type AlertOptions,
  type ConfirmOptions,
  type DialogContextValue,
  type SheetOptions,
  type ToastOptions,
} from './dialogContext';

type OverlayEntry =
  | {
      kind: 'confirm';
      id: number;
      options: ConfirmOptions;
      resolve: (value: boolean) => void;
    }
  | {
      kind: 'alert';
      id: number;
      options: AlertOptions;
      resolve: () => void;
    }
  | {
      kind: 'sheet';
      id: number;
      options: SheetOptions;
      resolve: (index: number | null) => void;
    };

export function DialogProvider({ children }: { children: ReactNode }) {
  const nextId = useRef(1);
  const [stack, setStack] = useState<OverlayEntry[]>([]);

  const toastQueue = useRef<Array<ToastItem & { durationMs: number }>>([]);
  const [activeToast, setActiveToast] = useState<ToastItem | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showNextToast = useCallback(() => {
    const advance = () => {
      const next = toastQueue.current.shift() ?? null;
      if (!next) {
        setActiveToast(null);
        return;
      }
      setActiveToast({ id: next.id, message: next.message, tone: next.tone, icon: next.icon });
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current);
      }
      toastTimer.current = window.setTimeout(() => {
        toastTimer.current = null;
        advance();
      }, next.durationMs);
    };
    advance();
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current);
      }
    };
  }, []);

  const toast = useCallback(
    (options: ToastOptions | string) => {
      const normalized: ToastOptions = typeof options === 'string' ? { message: options } : options;
      const item: ToastItem & { durationMs: number } = {
        id: nextId.current++,
        message: normalized.message,
        tone: normalized.tone ?? 'info',
        icon: normalized.icon,
        durationMs: normalized.durationMs ?? 2200,
      };
      toastQueue.current.push(item);
      if (toastTimer.current === null) {
        showNextToast();
      }
    },
    [showNextToast],
  );

  const stackRef = useRef<OverlayEntry[]>([]);

  const updateStack = useCallback((updater: (prev: OverlayEntry[]) => OverlayEntry[]) => {
    setStack((prev) => {
      const next = updater(prev);
      stackRef.current = next;
      return next;
    });
  }, []);

  const confirm = useCallback(
    (options: ConfirmOptions) => {
      return new Promise<boolean>((resolve) => {
        const id = nextId.current++;
        updateStack((prev) => [...prev, { kind: 'confirm', id, options, resolve }]);
      });
    },
    [updateStack],
  );

  const alert = useCallback(
    (options: AlertOptions) => {
      const alreadyShowing = stackRef.current.some(
        (entry) =>
          entry.kind === 'alert' &&
          entry.options.title === options.title &&
          entry.options.message === options.message,
      );
      if (alreadyShowing) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        const id = nextId.current++;
        updateStack((prev) => [...prev, { kind: 'alert', id, options, resolve }]);
      });
    },
    [updateStack],
  );

  const sheet = useCallback(
    (options: SheetOptions) => {
      return new Promise<number | null>((resolve) => {
        const id = nextId.current++;
        updateStack((prev) => [...prev, { kind: 'sheet', id, options, resolve }]);
      });
    },
    [updateStack],
  );

  const closeTop = useCallback(
    (entry: OverlayEntry, result: boolean | number | null) => {
      updateStack((prev) => prev.filter((item) => item.id !== entry.id));
      if (entry.kind === 'confirm') {
        entry.resolve(Boolean(result));
      } else if (entry.kind === 'alert') {
        entry.resolve();
      } else {
        entry.resolve(typeof result === 'number' ? result : null);
      }
    },
    [updateStack],
  );

  const dismissTopOverlay = useCallback(() => {
    if (stack.length === 0) return false;
    const top = stack[stack.length - 1];
    closeTop(top, top.kind === 'confirm' ? false : null);
    return true;
  }, [stack, closeTop]);

  const value = useMemo<DialogContextValue>(
    () => ({ confirm, alert, sheet, toast, dismissTopOverlay }),
    [confirm, alert, sheet, toast, dismissTopOverlay],
  );

  const topOverlay = stack.length > 0 ? stack[stack.length - 1] : null;

  return (
    <DialogContext.Provider value={value}>
      {children}
      <ToastHost toast={activeToast} />
      <AnimatePresence>
        {topOverlay?.kind === 'confirm' ? (
          <AlertDialog
            key={`confirm-${topOverlay.id}`}
            title={topOverlay.options.title}
            message={topOverlay.options.message}
            onDismiss={() => closeTop(topOverlay, false)}
            actions={[
              {
                label: topOverlay.options.cancelText ?? 'Cancel',
                variant: 'cancel',
                onPress: () => closeTop(topOverlay, false),
              },
              {
                label: topOverlay.options.confirmText ?? 'Confirm',
                variant: topOverlay.options.destructive ? 'destructive' : 'primary',
                onPress: () => {
                  haptics.light();
                  closeTop(topOverlay, true);
                },
              },
            ]}
          />
        ) : null}

        {topOverlay?.kind === 'alert' ? (
          <AlertDialog
            key={`alert-${topOverlay.id}`}
            title={topOverlay.options.title}
            message={topOverlay.options.message}
            onDismiss={() => closeTop(topOverlay, null)}
            actions={[
              {
                label: topOverlay.options.buttonText ?? 'OK',
                variant: 'primary',
                onPress: () => closeTop(topOverlay, null),
              },
            ]}
          />
        ) : null}

        {topOverlay?.kind === 'sheet' ? (
          <ActionSheet
            key={`sheet-${topOverlay.id}`}
            title={topOverlay.options.title}
            message={topOverlay.options.message}
            actions={topOverlay.options.actions}
            destructiveIndex={topOverlay.options.destructiveIndex}
            cancelText={topOverlay.options.cancelText}
            onSelect={(index) => {
              if (index !== null) haptics.light();
              closeTop(topOverlay, index);
            }}
          />
        ) : null}
      </AnimatePresence>
    </DialogContext.Provider>
  );
}
