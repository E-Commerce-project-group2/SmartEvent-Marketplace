import { environment } from '../../../../environments/environment';

/** Central, replaceable AI settings. No keys or secrets: everything goes through the dev proxy. */
export const AI_CONFIG = {
  ollamaBase: environment.ai.ollamaBase,
  comfyBase: environment.ai.comfyBase,
  /** First name is preferred; the others are aliases accepted if that is what is installed. */
  models: {
    agent: ['qwen3.5:9b'],
    vision: ['qwen3-vl:4b-instruct'],
    embedding: ['bge-m3:latest', 'bge-m3'],
  },
  checkpoint: 'sd_xl_base_1.0.safetensors',
  image: { width: 1024, height: 768, steps: 25, denoise: 0.55 },
  limits: {
    chatTimeoutMs: 240_000,
    imageTimeoutMs: 600_000,
    maxToolRounds: 4,
    maxToolResultChars: 4000,
    maxInputChars: 4000,
    maxDocumentChars: 12_000,
    maxHistory: 12,
    maxUploadBytes: 10 * 1024 * 1024,
    maxVideoBytes: 80 * 1024 * 1024,
    numCtx: 8192,
  },
} as const;
