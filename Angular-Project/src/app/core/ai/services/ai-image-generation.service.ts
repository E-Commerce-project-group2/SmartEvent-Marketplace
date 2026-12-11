import { Injectable, inject } from '@angular/core';
import { AiGatewayService } from './ai-gateway.service';
import { AI_CONFIG } from '../config/ai.config';
import { AiError } from '../models/ai.models';
import { GENERATED_IMAGE_LABEL } from '../models/ai.models';
import { NEGATIVE_PROMPT } from '../prompts/prompts';
import { checkImageBlob } from '../utils/media';

export type Workflow = 'text-to-image' | 'image-to-image' | 'venue-redesign' | 'product-enhance' | 'product-cutout';

export interface ImageRequest {
  workflow: Workflow;
  userId: string;
  prompt?: string;
  image?: Blob;
  steps?: number;
  denoise?: number;
  seed?: number;
  signal?: AbortSignal;
  onStatus?: (status: string) => void;
}

export interface ImageResult {
  url: string; // object URL of the verified output
  seed: number;
  requestId: string;
  /** Always true: the picture was made by SDXL. Show it as a concept, never as real equipment or a real venue. */
  generated: true;
  label: string;
  workflow: Workflow;
  /** True when the model started from a photo the user supplied (the result is still generated). */
  basedOnUpload: boolean;
  elapsedMs: number;
}

const NEEDS_IMAGE: Record<Workflow, boolean> = { 'text-to-image': false, 'image-to-image': true, 'venue-redesign': true, 'product-enhance': true, 'product-cutout': true };

/** Replace "%NAME%" strings anywhere in the workflow with typed values. */
export function fillWorkflow(node: unknown, values: Record<string, string | number>): unknown {
  if (typeof node === 'string') {
    const key = /^%([A-Z]+)%$/.exec(node)?.[1];
    if (!key) return node;
    if (!(key in values)) throw new AiError('failed', `The workflow needs a value for ${key}.`);
    return values[key];
  }
  if (Array.isArray(node)) return node.map((n) => fillWorkflow(n, values));
  if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, fillWorkflow(v, values)]));
  return node;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
/** Waits, but wakes at once when the request is cancelled. */
const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });

/** Text-to-image and image-to-image through the ComfyUI workflows in public/ai/workflows (SDXL base 1.0). */
@Injectable({ providedIn: 'root' })
export class AiImageGenerationService {
  private readonly gateway = inject(AiGatewayService);

  /** Frees the memory behind an object URL returned by generate(). */
  release(result: Pick<ImageResult, 'url'>): void {
    URL.revokeObjectURL(result.url);
  }

  /** Input rules that never need a server: checked before the job waits for the GPU. */
  private check(request: ImageRequest): void {
    if (!(request.workflow in NEEDS_IMAGE)) throw new AiError('input', 'Unknown image workflow.');
    if (NEEDS_IMAGE[request.workflow] && !request.image) throw new AiError('input', 'This image tool needs a photo.');
    if (request.image) checkImageBlob(request.image);
    if (request.workflow !== 'product-enhance' && request.workflow !== 'product-cutout' && !request.prompt?.trim()) throw new AiError('input', 'Describe the image first.');
    if ((request.prompt ?? '').length > 1500) throw new AiError('input', 'The image description is too long.');
  }

  generate(request: ImageRequest): Promise<ImageResult> {
    const { signal, onStatus = () => undefined } = request;
    this.check(request);
    onStatus('Waiting for the graphics card…');
    return this.gateway.gpu.run(async () => {
      const began = Date.now();
      const requestId = crypto.randomUUID();
      const seed = request.seed ?? Math.floor(Math.random() * 2 ** 31);
      const response = await fetch(`ai/workflows/${request.workflow}.json`, { signal });
      if (!response.ok) throw new AiError('failed', 'The image workflow file is missing.');
      const template: unknown = await response.json();

      await this.gateway.unloadOllama();
      const image = request.image ? await this.gateway.upload(request.image, `eventai_${requestId}.jpg`, signal) : '';
      const prompt = fillWorkflow(template, {
        CHECKPOINT: AI_CONFIG.checkpoint,
        BGMODEL: AI_CONFIG.backgroundRemoval,
        PROMPT: request.prompt ?? '',
        NEGATIVE: NEGATIVE_PROMPT,
        SEED: seed,
        STEPS: clamp(Math.round(request.steps ?? AI_CONFIG.image.steps), 8, 60),
        DENOISE: clamp(request.denoise ?? AI_CONFIG.image.denoise, 0.05, 0.9),
        WIDTH: AI_CONFIG.image.width,
        HEIGHT: AI_CONFIG.image.height,
        IMAGE: image,
        PREFIX: `eventai/${request.userId.replace(/[^\w-]/g, '')}/${requestId}`,
      }) as object;

      this.gateway.markComfyUsed();
      const promptId = await this.gateway.queuePrompt(prompt, signal);
      const started = Date.now();
      try {
        for (;;) {
          if (signal?.aborted) throw new AiError('cancelled', 'Cancelled.');
          if (Date.now() - started > AI_CONFIG.limits.imageTimeoutMs) throw new AiError('timeout', 'Image generation took too long.');
          const done = await this.gateway.history(promptId, signal);
          if (done) {
            if (done.error) throw new AiError('failed', done.error);
            const file = done.files[0];
            if (!file) throw new AiError('failed', 'ComfyUI finished without an output image.');
            const blob = await this.gateway.view(file, signal);
            if (!blob.type.startsWith('image/') || blob.size < 1000) throw new AiError('failed', 'The generated file is not a valid image.');
            return { url: URL.createObjectURL(blob), seed, requestId, generated: true, label: GENERATED_IMAGE_LABEL, workflow: request.workflow, basedOnUpload: !!request.image, elapsedMs: Date.now() - began };
          }
          const running = await this.gateway.isRunning(promptId, signal);
          onStatus(`${running ? 'Generating' : 'Queued'}… ${Math.round((Date.now() - started) / 1000)} s`);
          await wait(1500, signal);
        }
      } catch (e) {
        await this.gateway.cancelPrompt(promptId).catch(() => undefined);
        throw e;
      } finally {
        if (AI_CONFIG.comfy.freeAfterEachImage) await this.gateway.freeComfy();
      }
    }, signal);
  }
}
