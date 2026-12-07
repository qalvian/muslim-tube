export interface DevCostStats {
  firestoreReads: number;
  firestoreWrites: number;
  firestoreListenersActive: number;
  firestoreSnapshotEvents: number;
  rtdbListenersActive: number;
  rtdbEvents: number;
  rtdbWrites: number;
  apiRequests: number;
  apiCacheHits: number;
  timeline: Array<{ ts: number; op: string; label: string; count: number }>;
}

const stats: DevCostStats = {
  firestoreReads: 0,
  firestoreWrites: 0,
  firestoreListenersActive: 0,
  firestoreSnapshotEvents: 0,
  rtdbListenersActive: 0,
  rtdbEvents: 0,
  rtdbWrites: 0,
  apiRequests: 0,
  apiCacheHits: 0,
  timeline: [],
};

function publishGlobal(): void {
  if (!import.meta.env.DEV || typeof window === 'undefined') return;
  (window as unknown as { __MT_COST_STATS__?: DevCostStats }).__MT_COST_STATS__ = stats;
}

export function trackCost(
  op:
    | 'firestore_read'
    | 'firestore_write'
    | 'firestore_snapshot'
    | 'firestore_listen_start'
    | 'firestore_listen_stop'
    | 'rtdb_listen_start'
    | 'rtdb_listen_stop'
    | 'rtdb_event'
    | 'rtdb_write'
    | 'api_request'
    | 'api_cache_hit',
  label: string,
  count = 1,
): void {
  if (!import.meta.env.DEV) return;
  if (op === 'firestore_read') stats.firestoreReads += count;
  else if (op === 'firestore_write') stats.firestoreWrites += count;
  else if (op === 'firestore_snapshot') stats.firestoreSnapshotEvents += count;
  else if (op === 'firestore_listen_start') stats.firestoreListenersActive += count;
  else if (op === 'firestore_listen_stop') {
    stats.firestoreListenersActive = Math.max(0, stats.firestoreListenersActive - count);
  } else if (op === 'rtdb_listen_start') stats.rtdbListenersActive += count;
  else if (op === 'rtdb_listen_stop') {
    stats.rtdbListenersActive = Math.max(0, stats.rtdbListenersActive - count);
  } else if (op === 'rtdb_event') stats.rtdbEvents += count;
  else if (op === 'rtdb_write') stats.rtdbWrites += count;
  else if (op === 'api_request') stats.apiRequests += count;
  else if (op === 'api_cache_hit') stats.apiCacheHits += count;

  if (stats.timeline.length >= 250) stats.timeline.shift();
  stats.timeline.push({ ts: Date.now(), op, label, count });
  publishGlobal();
}

export function resetCostStats(): void {
  stats.firestoreReads = 0;
  stats.firestoreWrites = 0;
  stats.firestoreSnapshotEvents = 0;
  stats.rtdbEvents = 0;
  stats.rtdbWrites = 0;
  stats.apiRequests = 0;
  stats.apiCacheHits = 0;
  stats.timeline = [];
  publishGlobal();
}
