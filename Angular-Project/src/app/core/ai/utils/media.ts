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
