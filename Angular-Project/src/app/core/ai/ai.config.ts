import { environment } from '../../../environments/environment';
import type { AiModelKey } from './ai.models';

/** Static AI settings. No keys or secrets: everything goes through the dev proxy. */
export const AI_CONFIG = {
  ollamaBase: environment.ai.ollamaBase,
  comfyBase: environment.ai.comfyBase,
  models: {
    agent: 'qwen3.5:9b',
    vision: 'qwen3-vl:4b-instruct',
    embedding: 'bge-m3',
    image: 'sdxl-1.0', // run through a ComfyUI workflow in public/ai/workflows
  } satisfies Record<AiModelKey, string>,
  limits: { maxToolRounds: 4, maxToolResults: 10, requestTimeoutMs: 120_000 },
} as const;
