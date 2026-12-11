import { removeBackground } from '@imgly/background-removal';
import { compressImageFile } from './image-compression';
import type { CompressedImage } from './image-compression';

/**
 * AI Background Removal (brief #10, approved option B of docs/AI-BACKGROUND-REMOVAL-INVESTIGATION.md): a real segmentation
 * model (not a vision-language model, which has no pixel output at all -- see that document) runs entirely in the browser
 * via @imgly/background-removal (ONNX Runtime Web/WASM). No server, no Ollama, no ComfyUI, no change to core/ai. The one
 * network request this makes is the library's own one-time model/WASM download (cached by the browser afterward); no
 * product photo or data ever leaves the browser.
 *
 * The cut-out is composited onto a plain white background, not left transparent: this app's photos are always re-encoded
 * as JPEG by image-compression.ts (no alpha channel), and a plain white product-photo background matches the brief's own
 * "clean commercial-ready images" wording. The result is re-compressed the same way, and to the same size budget, as any
 * other uploaded photo -- nothing here bypasses image-links.ts's limits.
 */
const MODEL = 'isnet_quint8'; // the smallest, quantized variant: faster first load for a seller-facing web feature

async function compositeOnWhite(blob: Blob): Promise<File> {
  const bitmap = await createImageBitmap(blob).catch(() => {
    throw new Error('The processed image could not be read.');
  });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    const out = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The processed image could not be saved.'))), 'image/png'),
    );
    return new File([out], 'background-removed.png', { type: 'image/png' });
  } finally {
    bitmap.close();
  }
}

/** Removes the background from the given image (a data address or a File), composites the result onto white, and
 * compresses it the same way any uploaded photo is. Throws a short, already-user-facing message on failure; the
 * caller's own image is never touched until it applies this result. */
export async function removeImageBackground(image: string | Blob): Promise<CompressedImage> {
  const source = typeof image === 'string' ? await (await fetch(image)).blob() : image;
  let cutout: Blob;
  try {
    cutout = await removeBackground(source, { model: MODEL, output: { format: 'image/png' } });
  } catch {
    throw new Error('The background could not be removed. The original photo is unchanged.');
  }
  const whiteBackground = await compositeOnWhite(cutout);
  return compressImageFile(whiteBackground);
}
