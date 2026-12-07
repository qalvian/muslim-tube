import { extractYouTubeId } from './utils.js';
import type {
  AdminHistoryRecord,
  AdminRequestRecord,
  AuditLogRecord,
  PostRecord,
  ReelRecord,
  ReportRecord,
  UserProfile,
} from './types.js';

export type AdminSortOrder = 'desc' | 'asc';

export interface SearchMeta {
  deep: boolean;
  scannedCount: number;
  exactHits: number;
  nextDeepCursor: number | null;
  totalReturned: number;
}

export interface ParsedUniversalSearch {
  raw: string;
  terms: string[];
  uids: string[];
  ids: string[];
  youtubeIds: string[];
  emails: string[];
  names: string[];
  statuses: string[];
  types: string[];
  afterMs?: number;
  beforeMs?: number;
  isEmpty: boolean;
}

export interface SearchableAdminFields {
  id?: string;
  uids?: Array<string | undefined | null>;
  youtubeId?: string | null;
  emails?: Array<string | undefined | null>;
  names?: Array<string | undefined | null>;
  statuses?: Array<string | undefined | null>;
  types?: Array<string | undefined | null>;
  createdAt?: number;
  extraText?: Array<string | number | boolean | undefined | null>;
}

export function normalizeSortOrder(
  value: string | null | undefined,
  fallback: AdminSortOrder = 'desc',
): AdminSortOrder {
  const clean = (value ?? '').trim().toLowerCase();
  if (clean === 'asc' || clean === 'oldest') return 'asc';
  if (clean === 'desc' || clean === 'newest') return 'desc';
  return fallback;
}

function tokenizeSearchInput(input: string): string[] {
  const tokens: string[] = [];
  const regex = /"([^"]+)"|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    const token = (match[1] ?? match[2] ?? '').trim();
    if (token) tokens.push(token);
  }
  return tokens;
}

function parseDateBound(raw: string, endOfDay: boolean): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const suffix = endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
  const ts = Date.parse(`${raw}${suffix}`);
  return Number.isFinite(ts) ? ts : undefined;
}

export function parseUniversalSearchQuery(rawInput: string): ParsedUniversalSearch {
  const raw = rawInput.trim();
  const parsed: ParsedUniversalSearch = {
    raw,
    terms: [],
    uids: [],
    ids: [],
    youtubeIds: [],
    emails: [],
    names: [],
    statuses: [],
    types: [],
    isEmpty: true,
  };

  if (!raw) return parsed;

  for (const token of tokenizeSearchInput(raw)) {
    const colonIdx = token.indexOf(':');
    if (colonIdx > 0 && colonIdx < token.length - 1 && !/^https?$/i.test(token.slice(0, colonIdx))) {
      const prefix = token.slice(0, colonIdx).toLowerCase();
      const val = token.slice(colonIdx + 1).trim();
      const valLower = val.toLowerCase();
      if (prefix === 'uid' || prefix === 'user' || prefix === 'author') {
        parsed.uids.push(valLower);
        continue;
      }
      if (prefix === 'id' || prefix === 'doc' || prefix === 'target') {
        parsed.ids.push(valLower);
        continue;
      }
      if (prefix === 'yt' || prefix === 'youtube' || prefix === 'vid') {
        const extracted = extractYouTubeId(val) ?? val;
        parsed.youtubeIds.push(extracted.toLowerCase());
        continue;
      }
      if (prefix === 'email' || prefix === 'mail') {
        parsed.emails.push(valLower);
        continue;
      }
      if (prefix === 'name' || prefix === 'title') {
        parsed.names.push(valLower);
        continue;
      }
      if (prefix === 'status' || prefix === 'state') {
        parsed.statuses.push(valLower);
        continue;
      }
      if (prefix === 'type' || prefix === 'kind') {
        parsed.types.push(valLower);
        continue;
      }
      if (prefix === 'after' || prefix === 'from' || prefix === 'since') {
        const ms = parseDateBound(val, false);
        if (ms !== undefined) {
          parsed.afterMs = ms;
          continue;
        }
      }
      if (prefix === 'before' || prefix === 'to' || prefix === 'until') {
        const ms = parseDateBound(val, true);
        if (ms !== undefined) {
          parsed.beforeMs = ms;
          continue;
        }
      }
    }

    // Bare term: if user pastes a YouTube Shorts/watch URL, normalize to video ID too
    const ytFromUrl =
      /youtu\.?be/i.test(token) ? extractYouTubeId(token) : null;
    if (ytFromUrl) {
      parsed.youtubeIds.push(ytFromUrl.toLowerCase());
    } else {
      parsed.terms.push(token.toLowerCase());
    }
  }

  parsed.isEmpty =
    parsed.terms.length === 0 &&
    parsed.uids.length === 0 &&
    parsed.ids.length === 0 &&
    parsed.youtubeIds.length === 0 &&
    parsed.emails.length === 0 &&
    parsed.names.length === 0 &&
    parsed.statuses.length === 0 &&
    parsed.types.length === 0 &&
    parsed.afterMs === undefined &&
    parsed.beforeMs === undefined;

  return parsed;
}

export interface ExactLookupCandidates {
  ids: string[];
  uids: string[];
  youtubeIds: string[];
  emails: string[];
}

export function extractExactLookupCandidates(rawInput: string): ExactLookupCandidates {
  const ids = new Set<string>();
  const uids = new Set<string>();
  const youtubeIds = new Set<string>();
  const emails = new Set<string>();

  for (const token of tokenizeSearchInput(rawInput.trim())) {
    const colonIdx = token.indexOf(':');
    if (colonIdx > 0 && colonIdx < token.length - 1 && !/^https?$/i.test(token.slice(0, colonIdx))) {
      const prefix = token.slice(0, colonIdx).toLowerCase();
      const val = token.slice(colonIdx + 1).trim();
      if ((prefix === 'uid' || prefix === 'user' || prefix === 'author') && /^[A-Za-z0-9_-]{4,128}$/.test(val)) {
        uids.add(val);
        continue;
      }
      if ((prefix === 'id' || prefix === 'doc' || prefix === 'target') && /^[A-Za-z0-9_-]{4,128}$/.test(val)) {
        ids.add(val);
        continue;
      }
      if (prefix === 'yt' || prefix === 'youtube' || prefix === 'vid') {
        const yt = extractYouTubeId(val);
        if (yt) youtubeIds.add(yt);
        continue;
      }
      if ((prefix === 'email' || prefix === 'mail') && val.includes('@')) {
        emails.add(val.toLowerCase());
        continue;
      }
      continue;
    }

    if (token.includes('@') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(token)) {
      emails.add(token.toLowerCase());
      continue;
    }

    const ytFromUrl = extractYouTubeId(token);
    if (ytFromUrl) {
      youtubeIds.add(ytFromUrl);
      // 11-char bare string could also be an ID, though unlikely; avoid extra doc read unless YT doesn't match or also add if long
      if (!/^[A-Za-z0-9_-]{11}$/.test(token)) continue;
    }

    if (/^[A-Za-z0-9_-]{6,128}$/.test(token)) {
      ids.add(token);
      if (token.length >= 16) {
        uids.add(token);
      }
    }
  }

  return {
    ids: Array.from(ids).slice(0, 4),
    uids: Array.from(uids).slice(0, 4),
    youtubeIds: Array.from(youtubeIds).slice(0, 4),
    emails: Array.from(emails).slice(0, 4),
  };
}

function joinLower(values: Array<string | number | boolean | undefined | null> | undefined): string {
  if (!values || values.length === 0) return '';
  return values
    .filter((v): v is string | number | boolean => v !== undefined && v !== null && v !== '')
    .map((v) => String(v).toLowerCase())
    .join('\n');
}

export function matchesSearchFields(
  parsed: ParsedUniversalSearch,
  fields: SearchableAdminFields,
): boolean {
  if (parsed.isEmpty) return true;

  if (parsed.afterMs !== undefined) {
    if (!fields.createdAt || fields.createdAt < parsed.afterMs) return false;
  }
  if (parsed.beforeMs !== undefined) {
    if (!fields.createdAt || fields.createdAt > parsed.beforeMs) return false;
  }

  const uidPool = joinLower([fields.id, ...(fields.uids ?? [])]);
  for (const uid of parsed.uids) {
    if (!uidPool.includes(uid)) return false;
  }

  const idPool = joinLower([fields.id, ...(fields.uids ?? []), ...(fields.extraText ?? [])]);
  for (const id of parsed.ids) {
    if (!idPool.includes(id)) return false;
  }

  const ytPool = (fields.youtubeId ?? '').toLowerCase();
  for (const yt of parsed.youtubeIds) {
    if (!ytPool.includes(yt)) return false;
  }

  const emailPool = joinLower(fields.emails);
  for (const email of parsed.emails) {
    if (!emailPool.includes(email)) return false;
  }

  const namePool = joinLower(fields.names);
  for (const name of parsed.names) {
    if (!namePool.includes(name)) return false;
  }

  const statusPool = joinLower(fields.statuses);
  for (const st of parsed.statuses) {
    if (!statusPool.includes(st)) return false;
  }

  const typePool = joinLower(fields.types);
  for (const tp of parsed.types) {
    if (!typePool.includes(tp)) return false;
  }

  if (parsed.terms.length > 0) {
    let isoDate = '';
    if (fields.createdAt && Number.isFinite(fields.createdAt)) {
      try {
        isoDate = new Date(fields.createdAt).toISOString();
      } catch {
        isoDate = '';
      }
    }
    const allPool = [
      uidPool,
      ytPool,
      emailPool,
      namePool,
      statusPool,
      typePool,
      isoDate.toLowerCase(),
      joinLower(fields.extraText),
    ].join('\n');

    for (const term of parsed.terms) {
      if (!allPool.includes(term)) return false;
    }
  }

  return true;
}

export function toPostSearchFields(
  post: Partial<PostRecord> & { id: string },
  options?: { isPinned?: boolean },
): SearchableAdminFields {
  const postType = post.postType ?? 'image';
  return {
    id: post.id,
    uids: [post.authorId, post.approvedBy],
    emails: [post.authorEmail],
    names: [post.authorName, post.authorVerifiedName],
    statuses: [post.status, options?.isPinned ? 'pinned' : undefined],
    types: [postType, postType === 'image' ? 'photo' : undefined, post.authorRole],
    createdAt: post.createdAt,
    extraText: [post.caption, post.textContent, post.rejectReason, post.publicId, post.authorRole],
  };
}

export function toReelSearchFields(
  reel: Partial<ReelRecord> & { id: string },
  options?: { isPinned?: boolean },
): SearchableAdminFields {
  const resolvedStatus = reel.status ?? (reel.active === false ? 'rejected' : 'approved');
  return {
    id: reel.id,
    uids: [reel.submittedBy, reel.createdBy, reel.approvedBy],
    youtubeId: reel.youtubeId,
    emails: [reel.submittedByEmail],
    names: [reel.title, reel.channelTitle, reel.submittedByName, reel.submittedByVerifiedName],
    statuses: [
      resolvedStatus,
      reel.active ? 'visible' : 'hidden',
      options?.isPinned ? 'pinned' : undefined,
    ],
    types: ['reel', 'short', reel.submittedByRole],
    createdAt: reel.createdAt,
    extraText: [reel.caption, reel.rejectReason, reel.submittedByRole],
  };
}

export function toReportSearchFields(
  report: Partial<ReportRecord> & { id: string },
): SearchableAdminFields {
  return {
    id: report.id,
    uids: [report.reporterId, report.targetId],
    statuses: [report.status],
    types: [report.targetType],
    createdAt: report.createdAt,
    extraText: [report.targetId, report.reason],
  };
}

export function toUserSearchFields(
  user: Partial<UserProfile> & { uid: string },
): SearchableAdminFields {
  return {
    id: user.uid,
    uids: [user.uid],
    emails: [user.email],
    names: [user.name, user.verifiedName],
    statuses: [user.suspended ? 'suspended' : 'active'],
    types: ['user', user.suspended ? 'suspended' : 'active'],
    createdAt: user.createdAt,
    extraText: [user.country, user.countryCode, user.age],
  };
}

export function toAuditSearchFields(
  entry: Partial<AuditLogRecord> & { id: string },
): SearchableAdminFields {
  return {
    id: entry.id,
    uids: [entry.actorId, entry.targetId],
    emails: [entry.actorEmail],
    statuses: [entry.action],
    types: [entry.targetType, entry.action],
    createdAt: entry.createdAt,
    extraText: [
      entry.action,
      entry.targetType,
      entry.targetId,
      entry.meta ? JSON.stringify(entry.meta) : undefined,
    ],
  };
}

export function toAdminRequestSearchFields(
  req: Partial<AdminRequestRecord> & { id: string },
): SearchableAdminFields {
  return {
    id: req.id,
    uids: [req.requestedBy, req.targetUid, req.decidedBy, req.revokedBy],
    emails: [req.targetEmail],
    names: [req.targetName, req.targetVerifiedName, req.requestedByName],
    statuses: [req.status],
    types: [req.source ?? 'staff'],
    createdAt: req.createdAt,
    extraText: [req.phone, req.note],
  };
}

export function toAdminHistorySearchFields(
  entry: Partial<AdminHistoryRecord> & { id: string },
): SearchableAdminFields {
  return {
    id: entry.id,
    uids: [entry.targetUid],
    emails: [entry.targetEmail, entry.actorEmail],
    statuses: [entry.action],
    types: [entry.action],
    createdAt: entry.createdAt,
    extraText: [entry.summary],
  };
}
