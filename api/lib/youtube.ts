import {
  MAX_SHORT_DURATION_SEC,
  parseIso8601Duration,
  type ReelCheckItem,
} from '@muslimtube/shared';
import { getServerEnv } from './env.js';
import { getAdminDb } from './firebase.js';
import { ApiError } from './http.js';

interface YouTubeVideoApiItem {
  id: string;
  snippet?: {
    title?: string;
    channelTitle?: string;
    thumbnails?: {
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
  status?: {
    embeddable?: boolean;
    privacyStatus?: string;
  };
  contentDetails?: {
    duration?: string;
  };
}

interface CachedYtMeta {
  found: boolean;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSec: number;
  embeddable: boolean;
  privacyStatus: string;
  expiresAt: number;
}

const YT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const ytMetaCache = new Map<string, CachedYtMeta>();

export async function checkYouTubeVideos(
  youtubeIds: string[],
  options?: { shortsOnly?: boolean },
): Promise<ReelCheckItem[]> {
  const uniqueIds = Array.from(new Set(youtubeIds)).slice(0, 50);
  if (uniqueIds.length === 0) return [];

  const db = getAdminDb();
  const now = Date.now();
  const memMissIds: string[] = [];
  for (const id of uniqueIds) {
    const cached = ytMetaCache.get(id);
    if (!cached || cached.expiresAt <= now) {
      memMissIds.push(id);
    }
  }

  const uncachedIds: string[] = [];
  if (memMissIds.length > 0) {
    try {
      const refs = memMissIds.map((id) => db.collection('ytCache').doc(id));
      const snaps = await db.getAll(...refs);
      for (let i = 0; i < memMissIds.length; i++) {
        const id = memMissIds[i];
        const snap = snaps[i];
        const data = snap?.exists ? (snap.data() as CachedYtMeta | undefined) : undefined;
        if (data && typeof data.expiresAt === 'number' && data.expiresAt > now) {
          ytMetaCache.set(id, data);
        } else {
          uncachedIds.push(id);
        }
      }
    } catch {
      uncachedIds.push(...memMissIds);
    }
  }

  if (uncachedIds.length > 0) {
    const { youtubeApiKey, killSwitchYoutube } = getServerEnv();
    if (killSwitchYoutube) {
      throw new ApiError(
        503,
        'SERVICE_DISABLED',
        'YouTube Reel checks are temporarily paused by an administrator.',
      );
    }
    const params = new URLSearchParams({
      part: 'snippet,status,contentDetails',
      id: uncachedIds.join(','),
      key: youtubeApiKey,
    });

    const response = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params.toString()}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      throw new ApiError(502, 'YOUTUBE_API_ERROR', 'Failed to query YouTube Data API.');
    }

    const payload = (await response.json()) as { items?: YouTubeVideoApiItem[] };
    const byId = new Map<string, YouTubeVideoApiItem>();
    for (const item of payload.items ?? []) {
      byId.set(item.id, item);
    }

    if (ytMetaCache.size > 500) {
      ytMetaCache.clear();
    }

    for (const id of uncachedIds) {
      const item = byId.get(id);
      if (!item) {
        ytMetaCache.set(id, {
          found: false,
          title: '',
          channelTitle: 'YouTube',
          thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          durationSec: 0,
          embeddable: false,
          privacyStatus: 'unknown',
          expiresAt: now + YT_CACHE_TTL_MS,
        });
      } else {
        const durationSec = item.contentDetails?.duration
          ? parseIso8601Duration(item.contentDetails.duration)
          : 0;
        const thumbnailUrl =
          item.snippet?.thumbnails?.high?.url ??
          item.snippet?.thumbnails?.medium?.url ??
          item.snippet?.thumbnails?.default?.url ??
          `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

        ytMetaCache.set(id, {
          found: true,
          title: item.snippet?.title ?? 'Untitled video',
          channelTitle: item.snippet?.channelTitle ?? 'YouTube',
          thumbnailUrl,
          durationSec,
          embeddable: item.status?.embeddable === true,
          privacyStatus: item.status?.privacyStatus ?? 'unknown',
          expiresAt: now + YT_CACHE_TTL_MS,
        });
      }
    }

    // Persist newly fetched metadata to Firestore ytCache so cold serverless starts reuse 24h entries
    try {
      const batch = db.batch();
      for (const id of uncachedIds) {
        const entry = ytMetaCache.get(id);
        if (entry) {
          batch.set(db.collection('ytCache').doc(id), entry);
        }
      }
      await batch.commit().catch(() => {});
    } catch {
      // Best-effort persistent cache write
    }
  }

  // Always check fresh duplicates in existing reels collection (up to 30 per `in` query)
  const existingSet = new Set<string>();
  for (let i = 0; i < uniqueIds.length; i += 30) {
    const slice = uniqueIds.slice(i, i + 30);
    const snap = await db.collection('reels').where('youtubeId', 'in', slice).select('youtubeId').get();
    for (const doc of snap.docs) {
      const yid = doc.data()?.youtubeId;
      if (typeof yid === 'string') existingSet.add(yid);
    }
  }

  return uniqueIds.map((id) => {
    const meta = ytMetaCache.get(id);
    if (!meta || !meta.found) {
      return {
        youtubeId: id,
        ok: false,
        reason: 'Video not found or private.',
      };
    }

    const { embeddable, privacyStatus, thumbnailUrl, durationSec, title, channelTitle } = meta;
    const isPublicOrUnlisted = privacyStatus === 'public' || privacyStatus === 'unlisted';
    const duplicate = existingSet.has(id);
    const isShortDuration = durationSec > 0 && durationSec <= MAX_SHORT_DURATION_SEC;

    let reason: string | undefined;
    if (!embeddable) {
      reason = 'Embedding is disabled by the creator — cannot be played in MuslimTube.';
    } else if (!isPublicOrUnlisted) {
      reason = `Video is ${privacyStatus}.`;
    } else if (options?.shortsOnly && !isShortDuration) {
      reason =
        durationSec === 0
          ? 'Livestreams and videos without duration are not allowed. Submit YouTube Shorts only.'
          : `Video is ${durationSec}s long. Only YouTube Shorts (≤ ${MAX_SHORT_DURATION_SEC}s) are allowed.`;
    } else if (duplicate) {
      reason = 'Already added to MuslimTube Reels.';
    }

    return {
      youtubeId: id,
      ok: embeddable && isPublicOrUnlisted && !duplicate && (!options?.shortsOnly || isShortDuration),
      reason,
      title,
      channelTitle,
      thumbnailUrl,
      durationSec,
      embeddable,
      privacyStatus,
      duplicate,
    };
  });
}
