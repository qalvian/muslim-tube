import { useCallback, useState } from 'react';
import type { AdminSortOrder, SearchMeta } from '@muslimtube/shared';

interface UseAdminDeepSearchOptions<T> {
  fetchPage: (params: {
    q: string;
    deepBefore?: number;
    sortOrder: AdminSortOrder;
  }) => Promise<{ items: T[]; searchMeta?: SearchMeta }>;
  getKey: (item: T) => string;
  sortOrder: AdminSortOrder;
  devPreview?: boolean;
  onError?: (err: unknown) => void;
}

export function useAdminDeepSearch<T>({
  fetchPage,
  getKey,
  sortOrder,
  devPreview = false,
  onError,
}: UseAdminDeepSearchOptions<T>) {
  const [searchText, setSearchTextState] = useState('');
  const [serverItems, setServerItems] = useState<T[] | null>(null);
  const [activeServerQuery, setActiveServerQuery] = useState('');
  const [searchMeta, setSearchMeta] = useState<SearchMeta | null>(null);
  const [searching, setSearching] = useState(false);
  const [digging, setDigging] = useState(false);

  const resetDeepSearch = useCallback(() => {
    setServerItems(null);
    setActiveServerQuery('');
    setSearchMeta(null);
  }, []);

  const setSearchText = useCallback(
    (next: string) => {
      setSearchTextState(next);
      if (!next.trim() && activeServerQuery) {
        resetDeepSearch();
      }
    },
    [activeServerQuery, resetDeepSearch],
  );

  const triggerDeepSearch = useCallback(
    async (queryOverride?: string, sortOverride?: AdminSortOrder) => {
      const q = (queryOverride ?? searchText).trim();
      if (!q || devPreview) return;
      const effectiveSort = sortOverride ?? sortOrder;
      setSearching(true);
      try {
        const res = await fetchPage({ q, sortOrder: effectiveSort });
        setServerItems(res.items);
        setActiveServerQuery(q);
        setSearchMeta(
          res.searchMeta ?? {
            deep: true,
            scannedCount: res.items.length,
            exactHits: 0,
            nextDeepCursor: null,
            totalReturned: res.items.length,
          },
        );
      } catch (err) {
        onError?.(err);
      } finally {
        setSearching(false);
      }
    },
    [devPreview, fetchPage, onError, searchText, sortOrder],
  );

  const triggerDigDeeper = useCallback(async () => {
    if (!activeServerQuery || !searchMeta?.nextDeepCursor || digging || devPreview) return;
    setDigging(true);
    try {
      const res = await fetchPage({
        q: activeServerQuery,
        deepBefore: searchMeta.nextDeepCursor,
        sortOrder,
      });
      setServerItems((prev) => {
        const base = prev ?? [];
        const seen = new Set(base.map(getKey));
        const nextList = [...base, ...res.items.filter((item) => !seen.has(getKey(item)))];
        return nextList;
      });
      const nextMeta = res.searchMeta;
      setSearchMeta((prev) => ({
        deep: true,
        scannedCount: (prev?.scannedCount ?? 0) + (nextMeta?.scannedCount ?? res.items.length),
        exactHits: (prev?.exactHits ?? 0) + (nextMeta?.exactHits ?? 0),
        nextDeepCursor: nextMeta?.nextDeepCursor ?? null,
        totalReturned: (prev?.totalReturned ?? 0) + res.items.length,
      }));
    } catch (err) {
      onError?.(err);
    } finally {
      setDigging(false);
    }
  }, [activeServerQuery, devPreview, digging, fetchPage, getKey, onError, searchMeta, sortOrder]);

  const removeServerItem = useCallback(
    (key: string) => {
      setServerItems((prev) => (prev ? prev.filter((item) => getKey(item) !== key) : null));
    },
    [getKey],
  );

  const updateServerItem = useCallback(
    (key: string, updater: (item: T) => T) => {
      setServerItems((prev) =>
        prev ? prev.map((item) => (getKey(item) === key ? updater(item) : item)) : null,
      );
    },
    [getKey],
  );

  return {
    searchText,
    setSearchText,
    serverItems,
    activeServerQuery,
    searchMeta,
    searching,
    digging,
    triggerDeepSearch,
    triggerDigDeeper,
    resetDeepSearch,
    removeServerItem,
    updateServerItem,
  };
}
