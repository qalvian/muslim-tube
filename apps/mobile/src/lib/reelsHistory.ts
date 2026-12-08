const STORAGE_KEY = 'mt_watched_reels_7d_v1';
export const REELS_HISTORY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_HISTORY_ENTRIES = 5000;

interface HistoryEntry {
  id: string;
  yt: string;
  at: number;
}

interface WatchedState {
  entries: HistoryEntry[];
  idSet: Set<string>;
  ytSet: Set<string>;
}

let cachedState: WatchedState | null = null;

function buildSets(entries: HistoryEntry[]): WatchedState {
  const idSet = new Set<string>();
  const ytSet = new Set<string>();
  for (const e of entries) {
    if (e.id) idSet.add(e.id);
    if (e.yt) ytSet.add(e.yt);
  }
  return { entries, idSet, ytSet };
}

function loadWatchedState(now = Date.now()): WatchedState {
  if (cachedState) return cachedState;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedState = buildSets([]);
      return cachedState;
    }
    const parsed = JSON.parse(raw) as unknown;
    const cutoff = now - REELS_HISTORY_TTL_MS;
    const valid: HistoryEntry[] = [];
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (
          item &&
          typeof item === 'object' &&
          typeof (item as HistoryEntry).id === 'string' &&
          typeof (item as HistoryEntry).at === 'number' &&
          (item as HistoryEntry).at >= cutoff
        ) {
          valid.push({
            id: (item as HistoryEntry).id,
            yt: typeof (item as HistoryEntry).yt === 'string' ? (item as HistoryEntry).yt : '',
            at: (item as HistoryEntry).at,
          });
        }
      }
    }
    const trimmed = valid.slice(-MAX_HISTORY_ENTRIES);
    cachedState = buildSets(trimmed);
    return cachedState;
  } catch {
    cachedState = buildSets([]);
    return cachedState;
  }
}

function persistWatchedState(state: WatchedState): void {
  cachedState = state;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.entries));
  } catch {
    // Trim oldest half if localStorage quota is tight
    try {
      const reduced = state.entries.slice(Math.floor(state.entries.length / 2));
      cachedState = buildSets(reduced);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reduced));
    } catch {
      // ignore storage errors
    }
  }
}

export function isReelInWeeklyHistory(id: string, youtubeId?: string): boolean {
  const state = loadWatchedState();
  if (id && state.idSet.has(id)) return true;
  const yt = typeof youtubeId === 'string' ? youtubeId.trim() : '';
  return Boolean(yt && state.ytSet.has(yt));
}

export function filterOutWeeklyWatchedReels<T extends { id: string; youtubeId?: string }>(
  items: readonly T[],
): T[] {
  const state = loadWatchedState();
  if (state.entries.length === 0) return items.slice();
  return items.filter((item) => {
    if (!item || !item.id || state.idSet.has(item.id)) return false;
    const yt = typeof item.youtubeId === 'string' ? item.youtubeId.trim() : '';
    if (yt && state.ytSet.has(yt)) return false;
    return true;
  });
}

export function markReelWatchedInWeeklyHistory(id: string, youtubeId?: string): void {
  if (!id) return;
  const state = loadWatchedState();
  const yt = typeof youtubeId === 'string' ? youtubeId.trim() : '';
  if (state.idSet.has(id) && (!yt || state.ytSet.has(yt))) {
    return;
  }

  const now = Date.now();
  const cutoff = now - REELS_HISTORY_TTL_MS;
  const nextEntries = state.entries.filter((e) => e.at >= cutoff && e.id !== id);
  nextEntries.push({ id, yt, at: now });
  if (nextEntries.length > MAX_HISTORY_ENTRIES) {
    nextEntries.splice(0, nextEntries.length - MAX_HISTORY_ENTRIES);
  }
  persistWatchedState(buildSets(nextEntries));
}

export function clearWeeklyWatchedHistory(): void {
  cachedState = buildSets([]);
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
