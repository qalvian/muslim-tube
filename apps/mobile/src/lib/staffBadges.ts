import { useEffect, useState } from 'react';
import type { Role } from '@muslimtube/shared';
import { useAuth } from '@/features/auth/authContext';
import { buildApiFetchUrl, isDevPreviewEnabled, validateEnv } from './env';

export type StaffBadgeMap = Record<string, 'admin' | 'superadmin'>;

const BADGE_CACHE_TTL_MS = 90_000;

let cachedBadges: StaffBadgeMap | null = null;
let cachedAt = 0;
let cachedEtag = '';
let inFlightFetch: Promise<StaffBadgeMap> | null = null;
const listeners = new Set<() => void>();

function notifyBadgeListeners() {
  listeners.forEach((cb) => cb());
}

export function invalidateStaffBadgesCache(): void {
  cachedBadges = null;
  cachedAt = 0;
  cachedEtag = '';
  inFlightFetch = null;
  notifyBadgeListeners();
}

async function fetchBadgesOnce(): Promise<StaffBadgeMap> {
  const now = Date.now();
  if (cachedBadges && now - cachedAt < BADGE_CACHE_TTL_MS) {
    return cachedBadges;
  }
  if (inFlightFetch) return inFlightFetch;

  const { env } = validateEnv();
  if (!env.apiBaseUrl) {
    return cachedBadges ?? {};
  }

  const headers: Record<string, string> = {};
  if (cachedEtag && cachedBadges) {
    headers['If-None-Match'] = cachedEtag;
  }

  inFlightFetch = fetch(buildApiFetchUrl('/api/staff-badges', env.apiBaseUrl), { headers })
    .then(async (res) => {
      if (res.status === 304 && cachedBadges) {
        cachedAt = Date.now();
        return cachedBadges;
      }
      if (!res.ok) throw new Error('Staff badges fetch failed');
      const nextEtag = res.headers.get('etag');
      if (nextEtag) cachedEtag = nextEtag;
      const data = (await res.json()) as { badges?: StaffBadgeMap };
      cachedBadges = data.badges ?? {};
      cachedAt = Date.now();
      notifyBadgeListeners();
      return cachedBadges;
    })
    .finally(() => {
      inFlightFetch = null;
    });

  return inFlightFetch;
}

export function useStaffBadges(): { badges: StaffBadgeMap; loaded: boolean } {
  const { user } = useAuth();
  const devPreview = isDevPreviewEnabled();
  const [badges, setBadges] = useState<StaffBadgeMap>(() => cachedBadges ?? {});
  const [loaded, setLoaded] = useState<boolean>(() => Boolean(cachedBadges));

  useEffect(() => {
    if (devPreview || !user) return;

    let active = true;
    const syncState = () => {
      if (!active) return;
      if (cachedBadges) {
        setBadges(cachedBadges);
        setLoaded(true);
      }
    };

    listeners.add(syncState);
    if (!cachedBadges || Date.now() - cachedAt >= BADGE_CACHE_TTL_MS) {
      void fetchBadgesOnce().catch(() => {});
    } else {
      syncState();
    }

    return () => {
      active = false;
      listeners.delete(syncState);
    };
  }, [devPreview, user]);

  return { badges, loaded };
}

export function resolveAuthorBadgeRole(params: {
  authorId: string;
  fallbackRole?: Role;
  badges: StaffBadgeMap;
  loaded: boolean;
  currentUid?: string;
  currentRole?: Role;
  devPreview?: boolean;
}): Role | undefined {
  const { authorId, fallbackRole, badges, loaded, currentUid, currentRole, devPreview } = params;

  if (currentUid && authorId === currentUid && currentRole) {
    return currentRole === 'admin' || currentRole === 'superadmin' ? currentRole : undefined;
  }

  if (devPreview) {
    return fallbackRole;
  }

  // Once live staff roles load from server, never trust stale denormalized authorRole fields
  if (loaded) {
    return badges[authorId];
  }

  return fallbackRole;
}
