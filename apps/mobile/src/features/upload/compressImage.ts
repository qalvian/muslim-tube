import { MAX_IMAGE_BYTES, MAX_ORIGINAL_BYTES } from '@muslimtube/shared';

export interface CompressedImage {
  blob: Blob;
  width: number;
  height: number;
  bytes: number;
  format: 'webp' | 'jpeg';
}

const EDGE_STEPS = [1080, 900, 720, 600] as const;

async function canvasToBlob(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number,
): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type: mimeType, quality });
  }

  return new Promise<Blob | null>((resolve) => {
    (canvas as HTMLCanvasElement).toBlob((b) => resolve(b), mimeType, quality);
  });
}

async function detectWebPSupport(): Promise<boolean> {
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const c = new OffscreenCanvas(2, 2);
      const ctx = c.getContext('2d');
      ctx?.fillRect(0, 0, 2, 2);
      const b = await c.convertToBlob({ type: 'image/webp', quality: 0.8 });
      return b.type === 'image/webp';
    }
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    return c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    return false;
  }
}

export async function compressImageToLimit(fileOrBlob: Blob): Promise<CompressedImage> {
  if (fileOrBlob.size > MAX_ORIGINAL_BYTES) {
    throw new Error('Please choose an image smaller than 10 MB.');
  }

  const bitmap = await createImageBitmap(fileOrBlob);
  try {
    const srcW = bitmap.width;
    const srcH = bitmap.height;
    const supportsWebP = await detectWebPSupport();
    const mimeType: 'image/webp' | 'image/jpeg' = supportsWebP ? 'image/webp' : 'image/jpeg';
    const format: 'webp' | 'jpeg' = supportsWebP ? 'webp' : 'jpeg';

    for (const maxEdge of EDGE_STEPS) {
      const longest = Math.max(srcW, srcH);
      const scale = longest > maxEdge ? maxEdge / longest : 1;
      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));

      const canvas =
        typeof OffscreenCanvas !== 'undefined'
          ? new OffscreenCanvas(targetW, targetH)
          : document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;

      const ctx = (
        typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas
          ? canvas.getContext('2d')
          : (canvas as HTMLCanvasElement).getContext('2d')
      ) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
      if (!ctx) {
        throw new Error('Could not prepare image encoder.');
      }
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);

      for (let q = 0.82; q >= 0.449; q -= 0.06) {
        const quality = Number(q.toFixed(2));
        const blob = await canvasToBlob(canvas, mimeType, quality);
        if (blob && blob.size <= MAX_IMAGE_BYTES) {
          return {
            blob,
            width: targetW,
            height: targetH,
            bytes: blob.size,
            format,
          };
        }
      }
    }

    throw new Error('Could not compress this image under 200 KB. Please choose a simpler photo.');
  } finally {
    bitmap.close();
  }
}
