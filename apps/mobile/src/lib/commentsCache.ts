import type { CommentRecord } from '@muslimtube/shared';

export interface CachedCommentsEntry {
  comments: CommentRecord[];
  commentCount: number;
  fetchedAt: number;
}

export const COMMENTS_CACHE_TTL_MS = 30_000;
export const commentsCache = new Map<string, CachedCommentsEntry>();

export function clearCommentsCache(): void {
  commentsCache.clear();
}
