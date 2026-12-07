import crypto from 'node:crypto';
import { getServerEnv } from './env.js';
import { getAdminDb } from './firebase.js';
import { ApiError } from './http.js';

interface BucketEntry {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, BucketEntry>();

export function clearMemoryRateLimits(): void {
  buckets.clear();
}

function checkMemoryBucket(key: string, maxRequests: number, windowMs: number, now = Date.now()): void {
  const existing = buckets.get(key);
  if (!existing || now >= existing.resetAt) {
    if (buckets.size > 5000) {
      for (const [k, v] of buckets.entries()) {
        if (now >= v.resetAt) buckets.delete(k);
      }
    }
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  if (existing.count >= maxRequests) {
    const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    throw new ApiError(
      429,
      'RATE_LIMITED',
      `Too many requests. Please wait ${retrySec} seconds and try again.`,
    );
  }

  existing.count += 1;
}

/**
 * Fast per-instance limiter (zero DB writes) for high-frequency endpoints.
 */
export function enforceRateLimit(
  subject: string,
  action: string,
  maxRequests: number,
  windowMs: number,
): void {
  checkMemoryBucket(`${subject}:${action}`, maxRequests, windowMs);
}

async function tryUpstashIncrement(key: string, maxRequests: number, windowMs: number): Promise<boolean> {
  const { upstashRedisRestUrl, upstashRedisRestToken } = getServerEnv();
  if (!upstashRedisRestUrl || !upstashRedisRestToken) return false;

  const hashedKey = `mt:rl:${crypto.createHash('sha256').update(key).digest('hex').slice(0, 32)}`;
  const pipelineUrl = `${upstashRedisRestUrl}/pipeline`;
  const res = await fetch(pipelineUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${upstashRedisRestToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify([
      ['INCR', hashedKey],
      ['PEXPIRE', hashedKey, String(windowMs), 'NX'],
    ]),
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) return false;
  const parsed = (await res.json()) as Array<{ result?: number }>;
  const count = Number(parsed?.[0]?.result ?? 0);
  if (count > maxRequests) {
    const retrySec = Math.max(1, Math.ceil(windowMs / 1000));
    throw new ApiError(
      429,
      'RATE_LIMITED',
      `Too many requests. Please wait ${retrySec} seconds and try again.`,
    );
  }
  return true;
}

/**
 * Instance-shared persistent rate limiter (L1 memory + Upstash Redis OR Firestore `rateLimits`).
 * Applied to costly/sensitive routes (YouTube checks, uploads, 2FA, reports, contact, account deletion).
 */
export async function enforceDistributedRateLimit(
  subject: string,
  action: string,
  maxRequests: number,
  windowMs: number,
): Promise<void> {
  const key = `${action}:${subject}`;
  checkMemoryBucket(`dist:${key}`, maxRequests, windowMs);

  try {
    const handledByRedis = await tryUpstashIncrement(key, maxRequests, windowMs);
    if (handledByRedis) return;
  } catch (err) {
    if (err instanceof ApiError) throw err;
  }

  const db = getAdminDb();
  const docId = crypto.createHash('sha256').update(key).digest('hex').slice(0, 32);
  const docRef = db.collection('rateLimits').doc(docId);
  const now = Date.now();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists ? (snap.data() as { count?: number; resetAt?: number }) : null;
    if (!data || typeof data.resetAt !== 'number' || now >= data.resetAt) {
      tx.set(docRef, { action, count: 1, resetAt: now + windowMs, updatedAt: now });
      return;
    }
    const nextCount = Number(data.count || 0) + 1;
    if (nextCount > maxRequests) {
      const retrySec = Math.max(1, Math.ceil((data.resetAt - now) / 1000));
      throw new ApiError(
        429,
        'RATE_LIMITED',
        `Too many requests. Please wait ${retrySec} seconds and try again.`,
      );
    }
    tx.update(docRef, { count: nextCount, updatedAt: now });
  });
}

function securityLimitDocId(scope: 'acct' | 'ip', id: string): string {
  return crypto.createHash('sha256').update(`2fa:${scope}:${id}`).digest('hex').slice(0, 32);
}

/**
 * Persistent 2FA brute-force lockout with exponential backoff stored in Firestore `securityLimits`.
 * Returns generic 429 message without leaking account state.
 */
export async function assert2faNotLocked(uid: string, ip: string): Promise<void> {
  const db = getAdminDb();
  const now = Date.now();
  const [acctSnap, ipSnap] = await Promise.all([
    db.collection('securityLimits').doc(securityLimitDocId('acct', uid)).get(),
    db.collection('securityLimits').doc(securityLimitDocId('ip', ip)).get(),
  ]);

  const acctLock = acctSnap.exists ? Number(acctSnap.data()?.lockedUntil ?? 0) : 0;
  const ipLock = ipSnap.exists ? Number(ipSnap.data()?.lockedUntil ?? 0) : 0;
  const lockedUntil = Math.max(acctLock, ipLock);

  if (lockedUntil > now) {
    const waitSec = Math.max(1, Math.ceil((lockedUntil - now) / 1000));
    throw new ApiError(
      429,
      'TWO_FA_LOCKED',
      `Too many verification attempts. Wait ${waitSec}s, use a saved backup code, or contact your superadmin for assistance.`,
      { retryAfterSec: waitSec },
    );
  }
}

export async function record2faFailure(uid: string, ip: string): Promise<void> {
  const db = getAdminDb();
  const now = Date.now();
  const refs = [
    db.collection('securityLimits').doc(securityLimitDocId('acct', uid)),
    db.collection('securityLimits').doc(securityLimitDocId('ip', ip)),
  ];

  await Promise.all(
    refs.map((docRef, idx) =>
      db.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        const threshold = idx === 0 ? 5 : 10; // per-account 5 tries, per-IP 10 tries
        const prevFails =
          snap.exists && Number(snap.data()?.windowResetAt ?? 0) > now
            ? Number(snap.data()?.failures ?? 0)
            : 0;
        const failures = prevFails + 1;
        let lockDurationMs = 0;
        if (failures >= threshold) {
          const step = Math.min(4, failures - threshold);
          lockDurationMs = 60_000 * Math.pow(3, step); // 60s, 3m, 9m, 27m cap
        }
        tx.set(docRef, {
          failures,
          windowResetAt: now + 30 * 60_000,
          lockedUntil: lockDurationMs > 0 ? now + lockDurationMs : 0,
          updatedAt: now,
        });
      }),
    ),
  );
}

export async function clear2faFailures(uid: string, ip: string): Promise<void> {
  const db = getAdminDb();
  await Promise.all([
    db.collection('securityLimits').doc(securityLimitDocId('acct', uid)).delete().catch(() => {}),
    db.collection('securityLimits').doc(securityLimitDocId('ip', ip)).delete().catch(() => {}),
  ]);
}
