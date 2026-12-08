import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { apiRequest } from './api';
import { getDetectedAndroidSdk } from './performance';

const SYNC_CACHE_KEY = 'mt_fcm_synced_v1';
const RESYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;

interface SyncedTokenCache {
  uid: string;
  token: string;
  at: number;
}

function readSyncedCache(): SyncedTokenCache | null {
  try {
    const raw = localStorage.getItem(SYNC_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncedTokenCache>;
    if (typeof parsed.uid === 'string' && typeof parsed.token === 'string' && typeof parsed.at === 'number') {
      return { uid: parsed.uid, token: parsed.token, at: parsed.at };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeSyncedCache(uid: string, token: string): void {
  try {
    localStorage.setItem(SYNC_CACHE_KEY, JSON.stringify({ uid, token, at: Date.now() }));
  } catch {
    // ignore
  }
}

export function clearSyncedFcmCache(): void {
  try {
    localStorage.removeItem(SYNC_CACHE_KEY);
  } catch {
    // ignore
  }
}

async function syncTokenToServer(uid: string, token: string): Promise<void> {
  const cleanToken = token.trim();
  if (!cleanToken) return;
  const cached = readSyncedCache();
  if (
    cached &&
    cached.uid === uid &&
    cached.token === cleanToken &&
    Date.now() - cached.at < RESYNC_INTERVAL_MS
  ) {
    return;
  }

  const sdkInt = getDetectedAndroidSdk();
  await apiRequest('/api/notifications/register', {
    method: 'POST',
    body: {
      token: cleanToken,
      platform: Capacitor.getPlatform() === 'ios' ? 'ios' : 'android',
      ...(typeof sdkInt === 'number' ? { sdkInt } : {}),
    },
  });
  writeSyncedCache(uid, cleanToken);
}

/**
 * Registers device FCM push notifications on native Android after authentication,
 * syncing only when token/user changes (zero idle battery drain).
 */
export function startNativePushNotifications(uid: string): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  let disposed = false;
  const handles: Array<{ remove: () => Promise<void> }> = [];

  const bootstrap = async () => {
    try {
      await PushNotifications.createChannel({
        id: 'muslimtube_posts',
        name: 'New Posts',
        description: 'Notifications when new posts are published on MuslimTube',
        importance: 4,
        visibility: 1,
        vibration: true,
      }).catch(() => {});

      let perm = await PushNotifications.checkPermissions();
      if (perm.receive === 'prompt') {
        perm = await PushNotifications.requestPermissions();
      }
      if (disposed || perm.receive !== 'granted') return;

      const regHandle = await PushNotifications.addListener('registration', (token) => {
        if (!disposed && token.value) {
          void syncTokenToServer(uid, token.value).catch(() => {});
        }
      });
      if (disposed) {
        await regHandle.remove();
        return;
      }
      handles.push(regHandle);

      const actionHandle = await PushNotifications.addListener(
        'pushNotificationActionPerformed',
        (event) => {
          const postId = event.notification?.data?.postId;
          if (typeof postId === 'string' && postId.trim()) {
            window.dispatchEvent(
              new CustomEvent('mt:open-post', { detail: { postId: postId.trim() } }),
            );
          }
        },
      );
      if (disposed) {
        await actionHandle.remove();
        return;
      }
      handles.push(actionHandle);

      await PushNotifications.register();

      const cached = readSyncedCache();
      if (cached && cached.uid !== uid && cached.token) {
        void syncTokenToServer(uid, cached.token).catch(() => {});
      }
    } catch {
      // Ignore push unavailability on emulators/Play-less builds
    }
  };

  void bootstrap();

  return () => {
    disposed = true;
    handles.forEach((h) => {
      void h.remove().catch(() => {});
    });
  };
}

export async function unregisterPushNotificationsForUser(): Promise<void> {
  const cached = readSyncedCache();
  clearSyncedFcmCache();
  try {
    await apiRequest('/api/notifications/register', {
      method: 'DELETE',
      body: cached?.token ? { token: cached.token } : {},
    });
  } catch {
    // Best effort cleanup; dead tokens are also auto-pruned server-side
  }
  if (Capacitor.isNativePlatform()) {
    await PushNotifications.unregister().catch(() => {});
  }
}
