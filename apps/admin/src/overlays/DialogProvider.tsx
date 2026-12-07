import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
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
  | { kind: 'confirm'; id: number; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { kind: 'alert'; id: number; options: AlertOptions; resolve: () => void }
  | { kind: 'sheet'; id: number; options: SheetOptions; resolve: (index: number | null) => void };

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
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => {
        toastTimer.current = null;
        advance();
      }, next.durationMs);
    };
    advance();
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const toast = useCallback(
    (options: ToastOptions | string) => {
      const normalized: ToastOptions = typeof options === 'string' ? { message: options } : options;
      toastQueue.current.push({
        id: nextId.current++,
        message: normalized.message,
        tone: normalized.tone ?? 'info',
        icon: normalized.icon,
        durationMs: normalized.durationMs ?? 2400,
      });
      if (toastTimer.current === null) showNextToast();
    },
    [showNextToast],
  );

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setStack((prev) => [...prev, { kind: 'confirm', id: nextId.current++, options, resolve }]);
      }),
    [],
  );

  const alert = useCallback(
    (options: AlertOptions) =>
      new Promise<void>((resolve) => {
        setStack((prev) => [...prev, { kind: 'alert', id: nextId.current++, options, resolve }]);
      }),
    [],
  );

  const sheet = useCallback(
    (options: SheetOptions) =>
      new Promise<number | null>((resolve) => {
        setStack((prev) => [...prev, { kind: 'sheet', id: nextId.current++, options, resolve }]);
      }),
    [],
  );

  const closeTop = useCallback((entry: OverlayEntry, result: boolean | number | null) => {
    setStack((prev) => prev.filter((item) => item.id !== entry.id));
    if (entry.kind === 'confirm') entry.resolve(Boolean(result));
    else if (entry.kind === 'alert') entry.resolve();
    else entry.resolve(typeof result === 'number' ? result : null);
  }, []);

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
                onPress: () => closeTop(topOverlay, true),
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
            onSelect={(index) => closeTop(topOverlay, index)}
          />
        ) : null}
      </AnimatePresence>
    </DialogContext.Provider>
  );
}
