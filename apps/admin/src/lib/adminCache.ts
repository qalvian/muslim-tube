interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const sectionCache = new Map<string, CacheEntry<unknown>>();

export function getCachedSection<T>(key: string): T | null {
  const entry = sectionCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    sectionCache.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setCachedSection<T>(key: string, value: T, ttlMs = 60_000): void {
  if (sectionCache.size > 60) {
    sectionCache.clear();
  }
  sectionCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function invalidateAdminCache(prefix?: string): void {
  if (!prefix) {
    sectionCache.clear();
    return;
  }
  for (const key of Array.from(sectionCache.keys())) {
    if (key.startsWith(prefix)) {
      sectionCache.delete(key);
    }
  }
}
