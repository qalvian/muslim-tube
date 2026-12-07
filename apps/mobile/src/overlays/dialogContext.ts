import { createContext, useContext } from 'react';
import type { IconName } from '@/design/components';
import type { ToastTone } from './Toast';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}

export interface AlertOptions {
  title: string;
  message?: string;
  buttonText?: string;
}

export interface SheetOptions {
  title?: string;
  message?: string;
  actions: string[];
  destructiveIndex?: number;
  cancelText?: string;
}

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  icon?: IconName;
  durationMs?: number;
}

export interface DialogContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  alert: (options: AlertOptions) => Promise<void>;
  sheet: (options: SheetOptions) => Promise<number | null>;
  toast: (options: ToastOptions | string) => void;
  dismissTopOverlay: () => boolean;
}

export const DialogContext = createContext<DialogContextValue | null>(null);

export function useDialog(): DialogContextValue {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error('useDialog must be used inside DialogProvider');
  }
  return ctx;
}
