import { ApiError } from './http.js';

export interface ServerEnv {
  firebaseServiceAccountBase64: string;
  firebaseDatabaseUrl: string;
  cloudinaryCloudName: string;
  cloudinaryApiKey: string;
  cloudinaryApiSecret: string;
  youtubeApiKey: string;
  superadminEmail: string;
  publicBaseUrl: string;
  appDownloadUrl: string;
  allowedOrigins: string[];
  totpEncryptionKey: string;
  totpEncryptionKeyPrevious: string;
  totpSessionSecret: string;
  upstashRedisRestUrl: string;
  upstashRedisRestToken: string;
  killSwitchUploads: boolean;
  killSwitchYoutube: boolean;
  killSwitchReadOnly: boolean;
}

let cachedEnv: ServerEnv | null = null;

export function resetServerEnvCache(): void {
  cachedEnv = null;
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new ApiError(503, 'SERVER_CONFIG_MISSING', `Missing required server environment variable: ${name}`);
  }
  return value;
}

export const LOCAL_DEV_TOTP_ENC_KEY = 'local-dev-only-totp-enc-key-not-for-production-use-01';

function resolveKeyPair(): { totpEncryptionKey: string; totpSessionSecret: string } {
  const isProd = process.env.NODE_ENV === 'production';
  const enc = process.env.TOTP_ENCRYPTION_KEY?.trim() ?? '';
  const sess = process.env.TOTP_SESSION_SECRET?.trim() ?? '';

  if (isProd) {
    if (enc.length < 32) {
      throw new ApiError(
        503,
        'SERVER_CONFIG_MISSING',
        'TOTP_ENCRYPTION_KEY must be set (>= 32 chars) in production.',
      );
    }
    if (sess.length < 32) {
      throw new ApiError(
        503,
        'SERVER_CONFIG_MISSING',
        'TOTP_SESSION_SECRET must be set (>= 32 chars) in production.',
      );
    }
    if (enc === sess) {
      throw new ApiError(
        503,
        'SERVER_CONFIG_INVALID',
        'TOTP_ENCRYPTION_KEY and TOTP_SESSION_SECRET must be distinct.',
      );
    }
    return { totpEncryptionKey: enc, totpSessionSecret: sess };
  }

  // Non-production / local emulator fallback keys (strictly rejected when NODE_ENV=production)
  const devEnc = enc.length >= 16 ? enc : LOCAL_DEV_TOTP_ENC_KEY;
  const devSess =
    sess.length >= 16 && sess !== devEnc
      ? sess
      : 'local-dev-only-totp-session-hmac-secret-not-for-prod-02';
  return { totpEncryptionKey: devEnc, totpSessionSecret: devSess };
}

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;

  const allowedRaw = process.env.ALLOWED_ORIGINS?.trim() ?? '';
  const allowedOrigins = allowedRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const { totpEncryptionKey, totpSessionSecret } = resolveKeyPair();

  cachedEnv = {
    firebaseServiceAccountBase64: requireEnv('FIREBASE_SERVICE_ACCOUNT_BASE64'),
    firebaseDatabaseUrl: requireEnv('FIREBASE_DATABASE_URL'),
    cloudinaryCloudName: requireEnv('CLOUDINARY_CLOUD_NAME'),
    cloudinaryApiKey: requireEnv('CLOUDINARY_API_KEY'),
    cloudinaryApiSecret: requireEnv('CLOUDINARY_API_SECRET'),
    youtubeApiKey: requireEnv('YOUTUBE_API_KEY'),
    superadminEmail: (process.env.SUPERADMIN_EMAIL?.trim() || 'officialhaadi81@gmail.com')
      .normalize('NFKC')
      .toLowerCase(),
    publicBaseUrl: requireEnv('PUBLIC_BASE_URL').replace(/\/+$/, ''),
    appDownloadUrl: (process.env.APP_DOWNLOAD_URL?.trim() || requireEnv('PUBLIC_BASE_URL')).replace(
      /\/+$/,
      '',
    ),
    allowedOrigins,
    totpEncryptionKey,
    totpEncryptionKeyPrevious: process.env.TOTP_ENCRYPTION_KEY_PREVIOUS?.trim() ?? '',
    totpSessionSecret,
    upstashRedisRestUrl: process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, '') ?? '',
    upstashRedisRestToken: process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? '',
    killSwitchUploads: process.env.KILL_SWITCH_UPLOADS === 'true',
    killSwitchYoutube: process.env.KILL_SWITCH_YOUTUBE === 'true',
    killSwitchReadOnly: process.env.KILL_SWITCH_READ_ONLY === 'true',
  };

  return cachedEnv;
}
