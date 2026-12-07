const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts a canonical 11-character YouTube video ID from Shorts, watch, youtu.be,
 * embed, or bare ID strings. Returns null if invalid.
 */
export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (YT_ID_REGEX.test(trimmed)) return trimmed;

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return YT_ID_REGEX.test(seg) ? seg : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (v && YT_ID_REGEX.test(v)) return v;

      const parts = url.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live')
      ) {
        return YT_ID_REGEX.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function splitYouTubeLinkTokens(raw: string): string[] {
  const normalized = raw
    .replace(/(?!^)(https?:\/\/)/gi, ' $1')
    .replace(
      /(\/(?:shorts|embed|live)\/[A-Za-z0-9_-]{11}|youtu\.be\/[A-Za-z0-9_-]{11})(?=(?:www\.|m\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com))/gi,
      '$1 ',
    );
  return normalized
    .split(/[\r\n,;\s|]+/)
    .map((s) => s.trim().replace(/^[<("'`]+|[>)"'`,.;!?]+$/g, ''))
    .filter(Boolean);
}

export function extractUniqueYouTubeIds(multilineInput: string): {
  ids: string[];
  invalidLines: string[];
} {
  const lines = splitYouTubeLinkTokens(multilineInput);

  const seen = new Set<string>();
  const ids: string[] = [];
  const invalidLines: string[] = [];

  for (const line of lines) {
    const id = extractYouTubeId(line);
    if (!id) {
      invalidLines.push(line);
      continue;
    }
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }

  return { ids, invalidLines };
}

/**
 * Strictly extracts an 11-character YouTube video ID ONLY from YouTube Shorts URLs
 * (`youtube.com/shorts/<ID>` or `m.youtube.com/shorts/<ID>`).
 * Rejects regular/long video URLs (`/watch?v=`, `youtu.be/`, `/live/`, `/embed/`).
 */
export function extractYouTubeShortsId(input: string): {
  id: string | null;
  isNonShortsYouTubeUrl: boolean;
} {
  const trimmed = input.trim();
  if (!trimmed) return { id: null, isNonShortsYouTubeUrl: false };

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return { id: null, isNonShortsYouTubeUrl: YT_ID_REGEX.test(seg) };
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && parts[0] === 'shorts' && YT_ID_REGEX.test(parts[1])) {
        return { id: parts[1], isNonShortsYouTubeUrl: false };
      }
      const hasWatchId = YT_ID_REGEX.test(url.searchParams.get('v') ?? '');
      const hasOtherId =
        parts.length >= 2 &&
        (parts[0] === 'embed' || parts[0] === 'live') &&
        YT_ID_REGEX.test(parts[1]);
      return { id: null, isNonShortsYouTubeUrl: hasWatchId || hasOtherId };
    }
  } catch {
    return { id: null, isNonShortsYouTubeUrl: false };
  }

  return { id: null, isNonShortsYouTubeUrl: false };
}

export function extractUniqueYouTubeShortsIds(multilineInput: string): {
  ids: string[];
  invalidLines: string[];
  nonShortsLines: string[];
} {
  const lines = splitYouTubeLinkTokens(multilineInput);

  const seen = new Set<string>();
  const ids: string[] = [];
  const invalidLines: string[] = [];
  const nonShortsLines: string[] = [];

  for (const line of lines) {
    const res = extractYouTubeShortsId(line);
    if (res.isNonShortsYouTubeUrl) {
      nonShortsLines.push(line);
      continue;
    }
    if (!res.id) {
      invalidLines.push(line);
      continue;
    }
    if (!seen.has(res.id)) {
      seen.add(res.id);
      ids.push(res.id);
    }
  }

  return { ids, invalidLines, nonShortsLines };
}

/**
 * Relative timestamp formatting:
 * "just now", "5 min ago", "30 min ago", "3 h ago", "2 d ago", then short date after 7 days.
 */
export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  const diffMs = Math.max(0, nowMs - timestampMs);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin} min ago`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 7) return `${diffDays} d ago`;

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: new Date(timestampMs).getFullYear() !== new Date(nowMs).getFullYear() ? 'numeric' : undefined,
  }).format(new Date(timestampMs));
}

export function formatWaitDuration(nextAvailableAtMs: number, nowMs = Date.now()): string {
  const remainingMs = Math.max(60_000, nextAvailableAtMs - nowMs);
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours} h ${minutes} m`;
  if (hours > 0) return `${hours} h`;
  return `${minutes} m`;
}

export function sanitizeUntrustedText(raw: string): string {
  // Strip NUL bytes, non-printable C0 controls (except \n/\t), C1 controls, and BiDi override controls
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, '');
}

export function isSafeHttpUrl(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeCloudinaryPublicId(publicId: string): string {
  const clean = publicId.trim().replace(/^\/+/, '');
  if (!clean || clean.includes('..') || !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(clean)) {
    throw new Error('Invalid Cloudinary public ID');
  }
  return clean
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

export function buildCloudinaryDeliveryUrl(
  cloudName: string,
  publicId: string,
  width: 480 | 640 | 800 | 1440 | 24 = 800,
  blur = false,
): string {
  const cleanCloud = encodeURIComponent(cloudName.trim());
  const safePublicId = sanitizeCloudinaryPublicId(publicId);

  if (blur) {
    return `https://res.cloudinary.com/${cleanCloud}/image/upload/w_24,e_blur:1000,q_auto,f_auto/${safePublicId}`;
  }

  const quality = width === 1440 ? 'q_auto' : 'q_auto:eco';
  return `https://res.cloudinary.com/${cleanCloud}/image/upload/f_auto,${quality},c_limit,w_${width},dpr_auto/${safePublicId}`;
}

export function buildShareOgImageUrl(cloudName: string, publicId: string): string {
  const cleanCloud = encodeURIComponent(cloudName.trim());
  const safePublicId = sanitizeCloudinaryPublicId(publicId);
  return `https://res.cloudinary.com/${cleanCloud}/image/upload/c_fill,w_1200,h_630,g_auto,f_jpg,q_auto/${safePublicId}`;
}

export function parseIso8601Duration(iso: string): number {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return 0;
  const h = Number(match[1] ?? 0);
  const m = Number(match[2] ?? 0);
  const s = Number(match[3] ?? 0);
  return h * 3600 + m * 60 + s;
}

/**
 * Compares two semantic version strings (e.g., "1.0.0" vs "1.1.0").
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}
