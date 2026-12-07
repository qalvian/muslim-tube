import {
  extractExactLookupCandidates,
  matchesSearchFields,
  parseUniversalSearchQuery,
  type AdminSortOrder,
  type ExactLookupCandidates,
  type SearchMeta,
  type SearchableAdminFields,
} from '@muslimtube/shared';
import type { DocumentData, Firestore, Query } from 'firebase-admin/firestore';

export const DEEP_SCAN_BATCH_SIZE = 60;

export interface RawDocItem {
  id: string;
  data: Record<string, unknown>;
}

export interface UserMetaBrief {
  email?: string;
  verifiedName?: string;
}

export async function fetchUserMetaMap(
  db: Firestore,
  rawUids: string[],
): Promise<Map<string, UserMetaBrief>> {
  const uids = Array.from(new Set(rawUids.map((u) => u.trim()).filter(Boolean)));
  const userMap = new Map<string, UserMetaBrief>();
  if (uids.length === 0) return userMap;

  for (let i = 0; i < uids.length; i += 80) {
    const chunk = uids.slice(i, i + 80);
    const snaps = await db.getAll(
      ...chunk.map((uid) => db.collection('users').doc(uid)),
      { fieldMask: ['email', 'verifiedName'] },
    );
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data() as UserMetaBrief | undefined;
      userMap.set(snap.id, {
        email: data?.email,
        verifiedName: data?.verifiedName,
      });
    }
  }
  return userMap;
}

export async function resolveEmailsToUids(
  db: Firestore,
  emails: string[],
): Promise<string[]> {
  const cleanEmails = Array.from(
    new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean)),
  ).slice(0, 4);
  if (cleanEmails.length === 0) return [];

  const snaps = await Promise.all(
    cleanEmails.map((email) =>
      db.collection('users').where('email', '==', email).limit(3).get(),
    ),
  );
  const uids = new Set<string>();
  for (const snap of snaps) {
    for (const doc of snap.docs) {
      uids.add(doc.id);
    }
  }
  return Array.from(uids);
}

export async function getDocsByIds(
  db: Firestore,
  collectionName: string,
  ids: string[],
): Promise<RawDocItem[]> {
  const clean = Array.from(new Set(ids.map((v) => v.trim()).filter(Boolean))).slice(0, 4);
  if (clean.length === 0) return [];
  const snaps = await Promise.all(
    clean.map((id) => db.collection(collectionName).doc(id).get()),
  );
  const out: RawDocItem[] = [];
  for (const snap of snaps) {
    if (snap.exists) {
      out.push({ id: snap.id, data: snap.data() as Record<string, unknown> });
    }
  }
  return out;
}

export interface DeepSearchConfig<T extends { id: string; createdAt?: number }> {
  db: Firestore;
  rawQuery: string;
  sortDir: AdminSortOrder;
  deepBefore: number | null;
  maxReturn?: number;
  scanBatchSize?: number;
  buildScanQuery: () => Query<DocumentData>;
  fetchExactCandidates: (ctx: {
    candidates: ExactLookupCandidates;
    resolvedEmailUids: string[];
  }) => Promise<RawDocItem[]>;
  isAllowedDoc?: (item: RawDocItem) => boolean;
  rawToItem: (doc: RawDocItem) => T;
  enrichMatchedItems?: (items: T[]) => Promise<T[]>;
  toSearchFields: (item: T) => SearchableAdminFields;
}

export async function runDeepAdminSearch<T extends { id: string; createdAt?: number }>(
  config: DeepSearchConfig<T>,
): Promise<{ items: T[]; searchMeta: SearchMeta }> {
  const {
    db,
    rawQuery,
    sortDir,
    deepBefore,
    maxReturn = 25,
    scanBatchSize = DEEP_SCAN_BATCH_SIZE,
    buildScanQuery,
    fetchExactCandidates,
    isAllowedDoc,
    rawToItem,
    enrichMatchedItems,
    toSearchFields,
  } = config;

  const parsed = parseUniversalSearchQuery(rawQuery);
  const byId = new Map<string, T>();
  let exactHits = 0;

  // Stage A: Low-cost exact ID / UID / YouTube ID / Email lookups (first search pass only)
  if (!parsed.isEmpty && deepBefore === null) {
    const candidates = extractExactLookupCandidates(rawQuery);
    const resolvedEmailUids = await resolveEmailsToUids(db, candidates.emails);
    const exactRawDocs = await fetchExactCandidates({ candidates, resolvedEmailUids });
    const filteredExact = isAllowedDoc
      ? exactRawDocs.filter((d) => isAllowedDoc(d))
      : exactRawDocs;
    const mappedExact = filteredExact.map(rawToItem);
    const enrichedExact = enrichMatchedItems
      ? await enrichMatchedItems(mappedExact)
      : mappedExact;
    for (const item of enrichedExact) {
      if (matchesSearchFields(parsed, toSearchFields(item))) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item);
          exactHits += 1;
        }
      }
    }
  }

  // Stage B: Bounded cursor scan (at most 60 docs per tap in active sort order)
  let scanQuery = buildScanQuery().limit(scanBatchSize);
  if (deepBefore !== null && Number.isFinite(deepBefore)) {
    scanQuery = scanQuery.startAfter(deepBefore);
  }
  const scanSnap = await scanQuery.get();
  const stageBMatched: T[] = [];
  for (const d of scanSnap.docs) {
    const item = rawToItem({
      id: d.id,
      data: d.data() as Record<string, unknown>,
    });
    if (matchesSearchFields(parsed, toSearchFields(item))) {
      stageBMatched.push(item);
    }
  }

  const enrichedStageB = enrichMatchedItems && stageBMatched.length > 0
    ? await enrichMatchedItems(stageBMatched)
    : stageBMatched;
  for (const item of enrichedStageB) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }

  const lastDoc = scanSnap.docs[scanSnap.docs.length - 1];
  const lastCreatedAt = lastDoc ? Number(lastDoc.data()?.createdAt) : NaN;
  const nextDeepCursor =
    scanSnap.docs.length >= scanBatchSize && Number.isFinite(lastCreatedAt)
      ? lastCreatedAt
      : null;

  const sorted = Array.from(byId.values())
    .sort((a, b) => {
      const ta = Number(a.createdAt ?? 0);
      const tb = Number(b.createdAt ?? 0);
      return sortDir === 'asc' ? ta - tb : tb - ta;
    })
    .slice(0, maxReturn);

  return {
    items: sorted,
    searchMeta: {
      deep: true,
      scannedCount: scanSnap.docs.length,
      exactHits,
      nextDeepCursor,
      totalReturned: sorted.length,
    },
  };
}
