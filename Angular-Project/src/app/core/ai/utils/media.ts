import { AI_CONFIG } from '../config/ai.config';
import { AiError } from '../models/ai.models';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export interface PreparedImage {
  base64: string;
  blob: Blob;
}

function canvasFor(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  return { canvas, ctx: canvas.getContext('2d')! };
}

const base64 = (canvas: HTMLCanvasElement): string => canvas.toDataURL('image/jpeg', 0.85).split(',')[1]!;

/** Checked, downscaled JPEG: faster for the vision model and without metadata such as location. */
export async function prepareImage(file: File, max = 1280): Promise<PreparedImage> {
  if (!file) throw new AiError('input', 'Choose an image first.');
  if (!IMAGE_TYPES.includes(file.type)) throw new AiError('input', 'Use a JPG, PNG or WEBP image.');
  if (file.size > AI_CONFIG.limits.maxUploadBytes) throw new AiError('input', 'The image is larger than 10 MB.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new AiError('input', 'This file is not a readable image.');
  });
  const { canvas, ctx } = canvasFor(bitmap.width, bitmap.height, max);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new AiError('input', 'Could not read the image.'))), 'image/jpeg', 0.9),
  );
  return { base64: base64(canvas), blob };
}

/** A few evenly spaced frames of a short video. */
export async function videoFrames(file: File, count = 4): Promise<PreparedImage[]> {
  if (file.size > AI_CONFIG.limits.maxVideoBytes) throw new AiError('input', 'The video is larger than 80 MB.');
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  const unreadable = () => new AiError('input', 'Could not read this video.');
  const once = (event: string) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(unreadable()), 15_000);
      video.addEventListener(event, () => (clearTimeout(timer), resolve()), { once: true });
      video.addEventListener('error', () => (clearTimeout(timer), reject(unreadable())), { once: true });
    });
  try {
    video.muted = true;
    video.preload = 'auto';
    const loaded = once('loadeddata');
    video.src = url;
    await loaded;
    if (!Number.isFinite(video.duration) || !video.videoWidth) throw unreadable();
    const frames: PreparedImage[] = [];
    for (let i = 0; i < count; i++) {
      const seeked = once('seeked');
      video.currentTime = (video.duration * (i + 0.5)) / count;
      await seeked;
      const { canvas, ctx } = canvasFor(video.videoWidth, video.videoHeight, 960);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const data = base64(canvas);
      frames.push({ base64: data, blob: await (await fetch(`data:image/jpeg;base64,${data}`)).blob() });
    }
    return frames;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const SIGNATURES: [string, number[]][] = [
  ['image/jpeg', [0xff, 0xd8, 0xff]],
  ['image/png', [0x89, 0x50, 0x4e, 0x47]],
  ['image/webp', [0x52, 0x49, 0x46, 0x46]],
];

/** The images a vision call receives: base64 of a real JPEG, PNG or WEBP, within the size limits. */
export function checkBase64Images(images: readonly string[]): void {
  if (!images.length) throw new AiError('input', 'Add at least one image.');
  if (images.length > AI_CONFIG.limits.maxImagesPerRequest) throw new AiError('input', `Use at most ${AI_CONFIG.limits.maxImagesPerRequest} images at a time.`);
  for (const image of images) {
    if (typeof image !== 'string' || !image || image.length > AI_CONFIG.limits.maxImageBase64Chars || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) {
      throw new AiError('input', 'One of the images is empty, too large or not valid image data.');
    }
    const head = atob(image.slice(0, 16));
    const bytes = [...head].map((c) => c.charCodeAt(0));
    if (!SIGNATURES.some(([, sig]) => sig.every((b, i) => bytes[i] === b))) throw new AiError('input', 'One of the files is not a JPG, PNG or WEBP image.');
  }
}

/** A Blob sent to the image workflows: a real image type and the upload size limit. */
export function checkImageBlob(blob: Blob): void {
  if (!IMAGE_TYPES.includes(blob.type)) throw new AiError('input', 'Use a JPG, PNG or WEBP image.');
  if (blob.size < 100 || blob.size > AI_CONFIG.limits.maxUploadBytes) throw new AiError('input', 'The image is empty or larger than 10 MB.');
}
