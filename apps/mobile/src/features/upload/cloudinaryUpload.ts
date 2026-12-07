import type { UploadSignResponse } from '@muslimtube/shared';
import { apiRequest } from '@/lib/api';
import { isDevPreviewEnabled } from '@/lib/env';

export interface SignedUploadResult {
  id: string;
  status: 'pending' | 'approved';
  createdAt: number;
  publicId: string;
}

function uploadBlobToCloudinaryXhr(
  blob: Blob,
  sign: UploadSignResponse,
  onProgress: (percent: number) => void,
): Promise<{ public_id: string }> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', blob, `upload.${blob.type.includes('jpeg') ? 'jpg' : 'webp'}`);
    form.append('api_key', sign.apiKey);
    form.append('timestamp', String(sign.timestamp));
    form.append('signature', sign.signature);
    form.append('folder', sign.folder);
    form.append('public_id', sign.publicId);
    form.append('transformation', sign.transformation);
    form.append('allowed_formats', sign.allowedFormats);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(sign.cloudName)}/image/upload`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(95, Math.round((event.loaded / event.total) * 90)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText) as { public_id: string };
          resolve(json);
        } catch {
          reject(new Error('Invalid Cloudinary response.'));
        }
      } else {
        reject(new Error(`Cloudinary upload failed (${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading image.'));
    xhr.send(form);
  });
}

export async function performSignedPostUpload(params: {
  blob: Blob;
  caption: string;
  onProgress: (percent: number) => void;
}): Promise<SignedUploadResult> {
  const { blob, caption, onProgress } = params;

  if (isDevPreviewEnabled()) {
    onProgress(35);
    await new Promise((r) => setTimeout(r, 350));
    onProgress(80);
    await new Promise((r) => setTimeout(r, 350));
    onProgress(100);
    return {
      id: `preview-post-${Date.now()}`,
      status: 'pending',
      createdAt: Date.now(),
      publicId: `muslimtube/posts/preview-user-1/${Date.now()}`,
    };
  }

  onProgress(8);
  const sign = await apiRequest<UploadSignResponse>('/api/uploads/sign', { method: 'POST' });

  const uploaded = await uploadBlobToCloudinaryXhr(blob, sign, onProgress);
  onProgress(96);

  const finalized = await apiRequest<{
    id: string;
    status: 'pending' | 'approved';
    createdAt: number;
  }>('/api/posts', {
    method: 'POST',
    body: {
      publicId: uploaded.public_id,
      caption,
    },
  });

  onProgress(100);
  return {
    ...finalized,
    publicId: uploaded.public_id,
  };
}
