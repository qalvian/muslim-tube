import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { getAppSettings } from './settings';

function canHaptic(): boolean {
  return Capacitor.isNativePlatform() && getAppSettings().hapticFeedback;
}

export const haptics = {
  light(): void {
    if (!canHaptic()) return;
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  },
  medium(): void {
    if (!canHaptic()) return;
    void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
  },
  success(): void {
    if (!canHaptic()) return;
    void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  },
  warning(): void {
    if (!canHaptic()) return;
    void Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
  },
  error(): void {
    if (!canHaptic()) return;
    void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
  },
};
