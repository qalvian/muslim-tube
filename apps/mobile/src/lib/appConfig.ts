import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { DEFAULT_APP_PUBLIC_CONFIG, type AppPublicConfig } from '@muslimtube/shared';
import { buildApiFetchUrl, isDevPreviewEnabled, validateEnv } from './env';
import { trackCost } from './perfCostTracker';

const APP_CONFIG_TTL_MS = 4_000;
const APP_CONFIG_POLL_MS = 45_000;
const APP_CONFIG_SESSION_KEY = 'mt_app_config_cache_v2';

let cachedConfig: AppPublicConfig | null = null;
let cachedAt = 0;
let cachedEtag = '';
let inFlightConfig: Promise<AppPublicConfig> | null = null;
let lastUpdatedAt = 0;
const configListeners = new Set<() => void>();

function applyConfigUpdate(data: AppPublicConfig) {
  if (!data || typeof data !== 'object') return;
  const incomingUpdated = typeof data.updatedAt === 'number' ? data.updatedAt : 0;
  if (cachedConfig && incomingUpdated > 0 && incomingUpdated < lastUpdatedAt) {
    return;
  }
  lastUpdatedAt = Math.max(lastUpdatedAt, incomingUpdated);
  cachedConfig = data;
  cachedAt = Date.now();
  try {
    sessionStorage.setItem(APP_CONFIG_SESSION_KEY, JSON.stringify({ at: cachedAt, config: data }));
  } catch {
    // ignore storage errors
  }
  configListeners.forEach((cb) => cb());
}

function readSessionConfig(): AppPublicConfig | null {
  try {
    const raw = sessionStorage.getItem(APP_CONFIG_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; config?: AppPublicConfig };
    return parsed.config ?? null;
  } catch {
    return null;
  }
}

export async function fetchAppPublicConfig(force = false): Promise<AppPublicConfig> {
  if (isDevPreviewEnabled()) {
    return DEFAULT_APP_PUBLIC_CONFIG;
  }

  const now = Date.now();
  if (!force && cachedConfig && now - cachedAt < APP_CONFIG_TTL_MS) {
    return cachedConfig;
  }

  if (inFlightConfig) return inFlightConfig;

  const { env } = validateEnv();
  if (!env.apiBaseUrl) {
    return DEFAULT_APP_PUBLIC_CONFIG;
  }

  const headers: Record<string, string> = {};
  if (cachedEtag && cachedConfig) {
    headers['If-None-Match'] = cachedEtag;
  }

  inFlightConfig = fetch(buildApiFetchUrl('/api/app-config', env.apiBaseUrl), {
    headers,
    cache: force ? 'no-store' : 'default',
  })
    .then(async (res) => {
      trackCost('api_request', 'app-config');
      if (res.status === 304 && cachedConfig) {
        trackCost('api_cache_hit', 'app-config');
        cachedAt = Date.now();
        return cachedConfig;
      }
      if (!res.ok) throw new Error('Config fetch failed');
      const nextEtag = res.headers.get('etag');
      if (nextEtag) cachedEtag = nextEtag;
      const data = (await res.json()) as AppPublicConfig;
      applyConfigUpdate(data);
      return data;
    })
    .finally(() => {
      inFlightConfig = null;
    });

  return inFlightConfig;
}

// CDN-backed ETag poller triggered on mount, foreground resume, and 60s visible checks (0 idle DB sockets)
let pollerStarted = false;
let subscriberCount = 0;
let stopPoller: (() => void) | null = null;

function ensureConfigPoller() {
  if (pollerStarted || isDevPreviewEnabled()) return;
  pollerStarted = true;

  let timerId: number | null = null;

  const stopTimer = () => {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  };

  const startTimer = () => {
    if (timerId !== null || document.visibilityState !== 'visible') return;
    timerId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchAppPublicConfig(true).catch(() => {});
      }
    }, APP_CONFIG_POLL_MS);
  };

  const onResumeOrFocus = () => {
    startTimer();
    void fetchAppPublicConfig(true).catch(() => {});
  };

  window.addEventListener('focus', onResumeOrFocus);
  const onVis = () => {
    if (document.visibilityState === 'visible') {
      onResumeOrFocus();
    } else {
      stopTimer();
    }
  };
  document.addEventListener('visibilitychange', onVis);

  let removeCapListener: (() => void) | undefined;
  if (Capacitor.isNativePlatform()) {
    void CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        onResumeOrFocus();
      } else {
        stopTimer();
      }
    }).then((h) => {
      removeCapListener = () => void h.remove();
    });
  }

  startTimer();
  void fetchAppPublicConfig(true).catch(() => {});

  stopPoller = () => {
    window.removeEventListener('focus', onResumeOrFocus);
    document.removeEventListener('visibilitychange', onVis);
    removeCapListener?.();
    stopTimer();
    pollerStarted = false;
    stopPoller = null;
  };
}

export function useAppPublicConfig(): {
  config: AppPublicConfig | null;
  refresh: () => Promise<AppPublicConfig>;
} {
  const devPreview = isDevPreviewEnabled();
  const [config, setConfig] = useState<AppPublicConfig | null>(() =>
    devPreview ? DEFAULT_APP_PUBLIC_CONFIG : cachedConfig ?? readSessionConfig(),
  );

  useEffect(() => {
    if (devPreview) return;

    let active = true;
    const sync = () => {
      if (active && cachedConfig) setConfig(cachedConfig);
    };
    configListeners.add(sync);
    subscriberCount += 1;
    ensureConfigPoller();

    if (cachedConfig) sync();

    return () => {
      active = false;
      configListeners.delete(sync);
      subscriberCount = Math.max(0, subscriberCount - 1);
      if (subscriberCount === 0) {
        stopPoller?.();
      }
    };
  }, [devPreview]);

  return {
    config,
    refresh: () => fetchAppPublicConfig(true),
  };
}
