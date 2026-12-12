import { AI_CONFIG } from '../../../core/ai/config/ai.config';
import { AiError } from '../../../core/ai/models/ai.models';
import { aiErrorMessage } from './ai-suggestions';
import type { AiLike } from './ai-types';

/**
 * AI-PROD-02, Image Enhancer. It changes only brightness, size and sharpness, so the product looks as it really is and visible defects
 * stay visible: the browser adjusts the lighting, then the shared engine's ComfyUI "product-enhance" workflow scales the picture by 1.5
 * and sharpens it. No model paints anything. If ComfyUI is not available the lighting-only result is offered, with the reason.
 *
 * The result is a file on this computer. Photos on a product are links (MockAPI stores text only, open decision 13 / IMG-01), so the
 * result can only be DOWNLOADED: the seller uploads it to their own image host and pastes the new link. AI never replaces a photo.
 */
export type Lighting = 'keep' | 'brighter' | 'much brighter' | 'darker';
export const LIGHTING_CHOICES: readonly Lighting[] = ['keep', 'brighter', 'much brighter', 'darker'];
const LEVEL: Record<Lighting, number> = { keep: 100, brighter: 112, 'much brighter': 125, darker: 88 };
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const lightingPercent = (choice: Lighting): number => LEVEL[choice] ?? 100;

export interface EnhanceIo {
  /** Changes brightness (and a little contrast) in the browser. */
  adjust(file: Blob, percent: number): Promise<Blob>;
  /** Makes a temporary link to show or download a blob. */
  url(blob: Blob): string;
}

export interface Enhanced {
  originalUrl: string;
  enhancedUrl: string;
  /** What was applied: the full workflow, or the lighting only. */
  mode: 'enhanced' | 'lighting-only';
  /** Said to the seller next to the result. */
  note: string;
  /** The name for the downloaded file. */
  filename: string;
}

/** "photo.PNG" -> "photo-enhanced.jpg" (the engine returns JPEG). Anything odd becomes "product-photo". */
export function downloadName(original: string): string {
  const base = original.replace(/\.[^.]*$/, '').replace(/[^\w\u0600-\u06FF-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${base || 'product-photo'}-enhanced.jpg`;
}

export function checkImageFile(file: Pick<File, 'type' | 'size'>): void {
  if (!TYPES.includes(file.type)) throw new AiError('input', 'Use a JPG, PNG or WEBP photo.');
  if (file.size > AI_CONFIG.limits.maxUploadBytes) throw new AiError('input', 'The photo is larger than 10 MB.');
}

export async function enhanceImage(
  ai: Pick<AiLike, 'generate'>, file: File, lighting: Lighting, io: EnhanceIo, signal?: AbortSignal, onStatus: (message: string) => void = () => undefined,
): Promise<Enhanced> {
  checkImageFile(file);
  const percent = lightingPercent(lighting);
  onStatus('Adjusting the lighting…');
  const lit = percent === 100 ? file : await io.adjust(file, percent);
  const originalUrl = io.url(file);
  const filename = downloadName(file.name);
  try {
    const result = await ai.generate({ workflow: 'product-enhance', image: lit, signal, onStatus });
    return { originalUrl, enhancedUrl: result.url, mode: 'enhanced', filename, note: 'Brighter, larger and sharper. The product itself is not changed, so any damage stays visible.' };
  } catch (error) {
    if (signal?.aborted || (error instanceof AiError && error.code === 'cancelled')) throw error;
    if (percent === 100) throw error; // nothing to offer: no lighting change was asked for
    const why = aiErrorMessage(error);
    return { originalUrl, enhancedUrl: io.url(lit), mode: 'lighting-only', filename, note: `Only the lighting was changed. The sharpen and enlarge step was skipped: ${why}` };
  }
}
