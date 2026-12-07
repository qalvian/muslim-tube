import crypto from 'node:crypto';
import type { Role } from '@muslimtube/shared';
import { LOCAL_DEV_TOTP_ENC_KEY, getServerEnv } from './env.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOTP_STEP_SEC = 30;
const TOTP_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000; // Long-lived rolling 2FA session proof
const TOTP_RENEW_AFTER_MS = 24 * 60 * 60 * 1000; // Silently refresh proof every 24h while active

function deriveKeyFromRaw(rawKey: string, versionTag: 'v2' | 'v1' | 'legacy'): Buffer {
  if (versionTag === 'legacy') {
    return crypto.createHash('sha256').update(`muslimtube:totp-enc:${rawKey}`).digest();
  }
  return crypto.createHash('sha256').update(`muslimtube:totp-enc:${versionTag}:${rawKey}`).digest();
}

function deriveEncryptionKey(): Buffer {
  const { totpEncryptionKey } = getServerEnv();
  return deriveKeyFromRaw(totpEncryptionKey, 'v2');
}

function listDecryptionKeys(): Buffer[] {
  const { totpEncryptionKey, totpEncryptionKeyPrevious } = getServerEnv();
  const candidates = [totpEncryptionKey];
  if (totpEncryptionKeyPrevious && totpEncryptionKeyPrevious !== totpEncryptionKey) {
    candidates.push(totpEncryptionKeyPrevious);
  }
  if (process.env.NODE_ENV !== 'production' && !candidates.includes(LOCAL_DEV_TOTP_ENC_KEY)) {
    candidates.push(LOCAL_DEV_TOTP_ENC_KEY);
  }
  const keys: Buffer[] = [];
  for (const raw of candidates) {
    keys.push(deriveKeyFromRaw(raw, 'v2'));
    keys.push(deriveKeyFromRaw(raw, 'v1'));
    keys.push(deriveKeyFromRaw(raw, 'legacy'));
  }
  return keys;
}

function deriveSessionHmacKey(): Buffer {
  const { totpSessionSecret } = getServerEnv();
  return crypto.createHash('sha256').update(`muslimtube:totp-sess:v2:${totpSessionSecret}`).digest();
}

export function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('Invalid Base32 TOTP secret');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): { raw: Buffer; base32: string } {
  const raw = crypto.randomBytes(20);
  return { raw, base32: encodeBase32(raw) };
}

export function encryptTotpSecret(rawSecret: Buffer, aadUid?: string): string {
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (aadUid) {
    cipher.setAAD(Buffer.from(`uid:${aadUid}`, 'utf8'));
  }
  const encrypted = Buffer.concat([cipher.update(rawSecret), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `k2:${Buffer.concat([iv, tag, encrypted]).toString('base64')}`;
}

export function decryptTotpSecret(encoded: string, aadUid?: string): Buffer {
  const rawEncoded = encoded.startsWith('k2:') ? encoded.slice(3) : encoded;
  const buf = Buffer.from(rawEncoded, 'base64');
  if (buf.length < 29) throw new Error('Corrupted encrypted secret');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ciphertext = buf.subarray(28);

  const tryDecryptWith = (key: Buffer, withAad: boolean) => {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    if (withAad && aadUid) {
      decipher.setAAD(Buffer.from(`uid:${aadUid}`, 'utf8'));
    }
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  };

  for (const key of listDecryptionKeys()) {
    if (aadUid) {
      try {
        return tryDecryptWith(key, true);
      } catch {
        // Fallback for pre-AAD or rotated secrets when UID already authenticated server-side
      }
    }
    try {
      return tryDecryptWith(key, false);
    } catch {
      // Try next key candidate
    }
  }
  throw new Error('Unable to decrypt 2FA secret with active or previous encryption keys');
}

function generateHotp(secret: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', secret).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secret: Buffer,
  code: string,
  nowMs = Date.now(),
  lastUsedStep?: number,
): { ok: true; step: number } | { ok: false } {
  const clean = code.trim();
  if (!/^\d{6}$/.test(clean)) return { ok: false };

  const currentStep = Math.floor(nowMs / 1000 / TOTP_STEP_SEC);
  const cleanBuf = Buffer.from(clean, 'utf8');

  for (const offset of [0, -1, 1]) {
    const candidateStep = currentStep + offset;
    if (typeof lastUsedStep === 'number' && candidateStep <= lastUsedStep) {
      continue;
    }
    const expected = Buffer.from(generateHotp(secret, candidateStep), 'utf8');
    if (expected.length === cleanBuf.length && crypto.timingSafeEqual(expected, cleanBuf)) {
      return { ok: true, step: candidateStep };
    }
  }

  return { ok: false };
}

export interface BackupCodeEntry {
  salt: string;
  hash: string;
  used: boolean;
}

export function generateBackupCodes(count = 8): {
  plaintextCodes: string[];
  hashedEntries: BackupCodeEntry[];
} {
  const plaintextCodes: string[] = [];
  const hashedEntries: BackupCodeEntry[] = [];

  for (let i = 0; i < count; i++) {
    const rnd = crypto.randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += BACKUP_ALPHABET[rnd[j] % BACKUP_ALPHABET.length];
    }
    const display = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(raw, salt, 32).toString('hex');
    plaintextCodes.push(display);
    hashedEntries.push({ salt, hash, used: false });
  }

  return { plaintextCodes, hashedEntries };
}

export function verifyBackupCode(
  input: string,
  entries: BackupCodeEntry[],
): { ok: true; index: number } | { ok: false } {
  const normalized = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{8,12}$/.test(normalized)) return { ok: false };

  let matchedIndex = -1;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || entry.used || !entry.salt || !entry.hash) continue;
    const candidateHash = crypto.scryptSync(normalized, entry.salt, 32);
    const expectedHash = Buffer.from(entry.hash, 'hex');
    if (
      candidateHash.length === expectedHash.length &&
      crypto.timingSafeEqual(candidateHash, expectedHash) &&
      matchedIndex === -1
    ) {
      matchedIndex = i;
    }
  }

  return matchedIndex >= 0 ? { ok: true, index: matchedIndex } : { ok: false };
}

export function buildTotpUri(email: string, base32Secret: string): string {
  const issuer = 'MuslimTube Admin';
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${base32Secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function computeClientFingerprint(userAgent?: string, clientHeader?: string): string {
  const raw = `${(userAgent ?? '').trim().slice(0, 240)}|${(clientHeader ?? '').trim().slice(0, 80)}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

export interface Sign2faParams {
  uid: string;
  authTime: number;
  role: Role;
  sessionVersion: number;
  clientHash: string;
}

export function signAdmin2faToken(params: Sign2faParams, nowMs = Date.now()): string {
  const payload = JSON.stringify({
    uid: params.uid,
    role: params.role,
    sv: params.sessionVersion,
    ch: params.clientHash,
    iat: nowMs,
    exp: nowMs + TOTP_TOKEN_TTL_MS,
  });
  const encodedPayload = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', deriveSessionHmacKey())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifyAdmin2faTokenWithInfo(
  token: string | undefined,
  expected: Sign2faParams,
  nowMs = Date.now(),
): { ok: boolean; shouldRenew: boolean } {
  if (!token) return { ok: false, shouldRenew: false };
  const parts = token.trim().split('.');
  if (parts.length !== 2) return { ok: false, shouldRenew: false };
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return { ok: false, shouldRenew: false };

  const expectedSig = crypto
    .createHmac('sha256', deriveSessionHmacKey())
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, shouldRenew: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      uid?: string;
      role?: string;
      sv?: number;
      ch?: string;
      iat?: number;
      exp?: number;
    };
    const valid =
      parsed.uid === expected.uid &&
      parsed.role === expected.role &&
      parsed.sv === expected.sessionVersion &&
      parsed.ch === expected.clientHash &&
      typeof parsed.exp === 'number' &&
      parsed.exp > nowMs;
    if (!valid) return { ok: false, shouldRenew: false };
    const shouldRenew = typeof parsed.iat === 'number' && nowMs - parsed.iat > TOTP_RENEW_AFTER_MS;
    return { ok: true, shouldRenew };
  } catch {
    return { ok: false, shouldRenew: false };
  }
}

export function verifyAdmin2faToken(
  token: string | undefined,
  expected: Sign2faParams,
  nowMs = Date.now(),
): boolean {
  return verifyAdmin2faTokenWithInfo(token, expected, nowMs).ok;
}
