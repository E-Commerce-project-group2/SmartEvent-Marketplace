/**
 * PROD-13 (2026-12-11): shrinks a picture chosen from the device to a small JPEG data address in the browser — canvas only,
 * no new dependency, no upload host. Resized to at most 600px on the longest side and compressed, by trying a lower JPEG
 * quality until the result fits the target, so that up to MAX_UPLOAD_IMAGES of these fit one MockAPI save together under
 * its measured 102,400-byte request ceiling (see image-links.ts). The compressed result is still checked against
 * isImageUrl()/imageLinksError() before it is saved, same as a pasted link always was.
 */
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_SOURCE_FILE_BYTES = 10 * 1024 * 1024;
const MAX_DIMENSION = 500;
/** Per image, so MAX_UPLOAD_IMAGES of these together stay safely under image-links.ts's MAX_TOTAL_IMAGE_DATA_CHARS. */
const TARGET_DATA_URL_CHARS = 28_000;
const MIN_QUALITY = 0.3;
const QUALITY_STEP = 0.1;

export interface CompressedImage {
  dataUrl: string;
  /** Approximate size of the encoded picture itself, in bytes (the data address is ~33% longer as base64 text). */
  bytes: number;
  width: number;
  height: number;
}

/** Throws a short, already-user-facing message for anything that cannot become a picture. */
export async function compressImageFile(file: File): Promise<CompressedImage> {
  if (!ACCEPTED_TYPES.includes(file.type)) throw new Error('Choose a JPG, PNG or WEBP picture.');
  if (file.size === 0 || file.size > MAX_SOURCE_FILE_BYTES) throw new Error('Choose a picture up to 10 MB.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This file could not be read as a picture.');
  });
  try {
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    let quality = 0.7;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > TARGET_DATA_URL_CHARS && quality > MIN_QUALITY) {
      quality = Math.max(MIN_QUALITY, Math.round((quality - QUALITY_STEP) * 100) / 100);
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    const base64Chars = dataUrl.length - dataUrl.indexOf(',') - 1;
    return { dataUrl, bytes: Math.floor((base64Chars * 3) / 4), width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}
