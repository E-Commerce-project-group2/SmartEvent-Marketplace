import { Injectable, inject } from '@angular/core';
import { AiGatewayService } from './ai-gateway.service';
import { AI_CONFIG } from '../config/ai.config';
import { AiError } from '../models/ai.models';
import { NEGATIVE_PROMPT } from '../prompts/prompts';

export type Workflow = 'text-to-image' | 'image-to-image' | 'venue-redesign' | 'product-enhance';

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
}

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
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Text-to-image and image-to-image through the ComfyUI workflows in public/ai/workflows (SDXL base 1.0). */
@Injectable({ providedIn: 'root' })
export class AiImageGenerationService {
  private readonly gateway = inject(AiGatewayService);

  generate(request: ImageRequest): Promise<ImageResult> {
    const { signal, onStatus = () => undefined } = request;
    onStatus('Waiting for the graphics card…');
    return this.gateway.gpu.run(async () => {
      const requestId = crypto.randomUUID();
      const seed = request.seed ?? Math.floor(Math.random() * 2 ** 31);
      const response = await fetch(`ai/workflows/${request.workflow}.json`, { signal });
      if (!response.ok) throw new AiError('failed', 'The image workflow file is missing.');
      const template: unknown = await response.json();

      await this.gateway.unloadOllama();
      const image = request.image ? await this.gateway.upload(request.image, `eventai_${requestId}.jpg`, signal) : '';
      const prompt = fillWorkflow(template, {
        CHECKPOINT: AI_CONFIG.checkpoint,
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
            return { url: URL.createObjectURL(blob), seed, requestId };
          }
          const running = await this.gateway.isRunning(promptId, signal);
          onStatus(`${running ? 'Generating' : 'Queued'}… ${Math.round((Date.now() - started) / 1000)} s`);
          await wait(1500);
        }
      } catch (e) {
        await this.gateway.cancelPrompt(promptId).catch(() => undefined);
        throw e;
      } finally {
        await this.gateway.freeComfy();
      }
    }, signal);
  }
}
