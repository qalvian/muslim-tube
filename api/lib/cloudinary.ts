import crypto from 'node:crypto';
import { ALLOWED_IMAGE_FORMATS, MAX_IMAGE_BYTES } from '@muslimtube/shared';
import { getServerEnv } from './env.js';
import { ApiError } from './http.js';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

let cachedConfig: CloudinaryConfig | null = null;

export function getCloudinaryConfig(): CloudinaryConfig {
  if (cachedConfig) return cachedConfig;
  const env = getServerEnv();
  cachedConfig = {
    cloudName: env.cloudinaryCloudName,
    apiKey: env.cloudinaryApiKey,
    apiSecret: env.cloudinaryApiSecret,
  };
  return cachedConfig;
}

export function signCloudinaryParams(params: Record<string, string | number>): string {
  const { apiSecret } = getCloudinaryConfig();
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');

  return crypto
    .createHash('sha1')
    .update(`${sorted}${apiSecret}`)
    .digest('hex');
}

export interface VerifiedCloudinaryAsset {
  publicId: string;
  secureUrl: string;
  bytes: number;
  format: string;
  width: number;
  height: number;
}

export async function verifyCloudinaryAsset(publicId: string): Promise<VerifiedCloudinaryAsset> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const encodedId = publicId
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');

  const adminUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/resources/image/upload/${encodedId}`;
  const authHeader = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`;

  let res: Response;
  try {
    res = await fetch(adminUrl, {
      headers: { Authorization: authHeader },
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    throw new ApiError(
      502,
      'CLOUDINARY_UNREACHABLE',
      'Could not reach Cloudinary to verify the image. Please retry.',
    );
  }

  if (res.status === 404) {
    throw new ApiError(400, 'ASSET_NOT_FOUND', 'Uploaded image was not found on Cloudinary.');
  }

  // Fallback to delivery HEAD request if Cloudinary Admin API rate limits
  if (res.status === 420 || res.status === 429) {
    const deliveryUrl = `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${encodedId}`;
    const headRes = await fetch(deliveryUrl, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
    if (!headRes.ok) {
      throw new ApiError(400, 'ASSET_NOT_FOUND', 'Uploaded image could not be verified.');
    }
    const contentLen = Number(headRes.headers.get('content-length') ?? '0');
    const contentType = (headRes.headers.get('content-type') ?? '').toLowerCase();
    const format = contentType.split('/')[1] ?? 'webp';
    if (!contentLen || contentLen > MAX_IMAGE_BYTES) {
      await destroyCloudinaryAsset(publicId).catch(() => {});
      throw new ApiError(400, 'IMAGE_TOO_LARGE', 'Image must be 200 KB or smaller.');
    }
    if (!ALLOWED_IMAGE_FORMATS.includes(format as (typeof ALLOWED_IMAGE_FORMATS)[number])) {
      await destroyCloudinaryAsset(publicId).catch(() => {});
      throw new ApiError(400, 'INVALID_FORMAT', 'Only JPEG, PNG, and WebP images are allowed.');
    }
    return {
      publicId,
      secureUrl: deliveryUrl,
      bytes: contentLen,
      format,
      width: 1080,
      height: 1080,
    };
  }

  if (!res.ok) {
    throw new ApiError(502, 'CLOUDINARY_VERIFY_FAILED', 'Failed to verify uploaded image.');
  }

  const data = (await res.json()) as {
    public_id: string;
    secure_url: string;
    bytes: number;
    format: string;
    width: number;
    height: number;
  };

  const format = (data.format ?? '').toLowerCase();
  if (!ALLOWED_IMAGE_FORMATS.includes(format as (typeof ALLOWED_IMAGE_FORMATS)[number])) {
    await destroyCloudinaryAsset(publicId).catch(() => {});
    throw new ApiError(400, 'INVALID_FORMAT', 'Only JPEG, PNG, and WebP images are allowed.');
  }

  if (typeof data.bytes !== 'number' || data.bytes <= 0 || data.bytes > MAX_IMAGE_BYTES) {
    await destroyCloudinaryAsset(publicId).catch(() => {});
    throw new ApiError(
      400,
      'IMAGE_TOO_LARGE',
      'Image exceeds the 200 KB maximum size and was removed.',
    );
  }

  return {
    publicId: data.public_id,
    secureUrl: data.secure_url,
    bytes: data.bytes,
    format,
    width: Math.max(1, Number(data.width || 1080)),
    height: Math.max(1, Number(data.height || 1080)),
  };
}

export async function destroyCloudinaryAsset(publicId: string): Promise<void> {
  const { cloudName, apiKey } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({
    invalidate: 'true',
    public_id: publicId,
    timestamp,
  });

  const body = new URLSearchParams({
    public_id: publicId,
    timestamp: String(timestamp),
    api_key: apiKey,
    invalidate: 'true',
    signature,
  });

  await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(6000),
  });
}
