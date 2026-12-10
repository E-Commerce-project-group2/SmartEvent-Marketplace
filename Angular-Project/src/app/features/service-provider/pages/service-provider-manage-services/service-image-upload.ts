export const MAX_SERVICE_IMAGES = 4;
export const MAX_SOURCE_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_STORED_IMAGE_BYTES = 160 * 1024;
export const MAX_SERVICE_IMAGE_PAYLOAD_CHARS = 72 * 1024;

const SUPPORTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DATA_URL_PREFIX = 'data:image/webp;base64,';

export function serviceImageFileError(file: Pick<File, 'type' | 'size'>, currentCount: number): string | null {
  if (currentCount >= MAX_SERVICE_IMAGES) return `A service can have up to ${MAX_SERVICE_IMAGES} images.`;
  if (!SUPPORTED_IMAGE_TYPES.has(file.type)) return 'Choose a JPG, PNG, or WebP image.';
  if (file.size > MAX_SOURCE_IMAGE_BYTES) return 'Choose an image smaller than 8 MB.';
  return null;
}

export async function optimizeServiceImage(file: File): Promise<string> {
  const problem = serviceImageFileError(file, 0);
  if (problem) throw new Error(problem);

  return optimizeImageBlob(file, MAX_STORED_IMAGE_BYTES);
}

/** Reduce embedded images together so the complete MockAPI request stays small. */
export async function fitServiceImagePayload(imageUrls: readonly string[]): Promise<string[]> {
  const embeddedCount = imageUrls.filter((url) => url.startsWith(DATA_URL_PREFIX)).length;
  if (!embeddedCount) return [...imageUrls];

  const charsPerImage = Math.floor((MAX_SERVICE_IMAGE_PAYLOAD_CHARS - DATA_URL_PREFIX.length * embeddedCount) / embeddedCount / 4) * 4;
  const maxImageBytes = Math.floor(charsPerImage * 3 / 4);
  if (maxImageBytes < 1) throw new Error('There are too many photos to fit in the service request. Remove some photos and try again.');

  const fitted = await Promise.all(imageUrls.map(async (url) => {
    if (!url.startsWith(DATA_URL_PREFIX)) return url;
    return optimizeImageBlob(dataUrlToBlob(url), maxImageBytes);
  }));

  const payloadChars = fitted.reduce((total, url) => total + (url.startsWith(DATA_URL_PREFIX) ? url.length : 0), 0);
  if (payloadChars > MAX_SERVICE_IMAGE_PAYLOAD_CHARS) {
    throw new Error('The photos could not be compressed enough to fit the server request. Try smaller image files.');
  }
  return fitted;
}

async function optimizeImageBlob(file: Blob, maxBytes: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    throw new Error('This browser could not prepare the image. Try another image.');
  }

  let optimized: Blob | null = null;
  for (const maxDimension of [1400, 1100, 900, 720, 560, 420, 320]) {
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.7, 0.58, 0.46, 0.34, 0.24]) {
      optimized = await canvasBlob(canvas, quality);
      if (optimized.size <= maxBytes) {
        bitmap.close();
        return readAsDataUrl(optimized);
      }
    }
  }
  bitmap.close();
  if (!optimized || optimized.size > maxBytes) {
    throw new Error('This image is still too large after compression. Choose a smaller image.');
  }
  return readAsDataUrl(optimized);
}

function dataUrlToBlob(value: string): Blob {
  const encoded = value.slice(DATA_URL_PREFIX.length);
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: 'image/webp' });
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The image could not be compressed.')), 'image/webp', quality);
  });
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The compressed image could not be read.'));
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('The compressed image could not be read.'));
    reader.readAsDataURL(blob);
  });
}
