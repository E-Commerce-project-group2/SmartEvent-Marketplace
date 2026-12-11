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
  /** AIF-10: BiRefNet in ComfyUI/models/background_removal (ComfyUI's own Load Background Removal Model node). */
  backgroundRemoval: 'birefnet.safetensors',
  image: { width: 1024, height: 768, steps: 18, denoise: 0.55 },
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
    comfyRequestTimeoutMs: 30_000,
    healthTimeoutMs: 10_000,
    modelListTtlMs: 60_000,
    /** Jobs waiting for the single GPU slot; more than this is refused instead of piling up. */
    maxQueuedJobs: 6,
    maxImagesPerRequest: 6,
    /** Largest base64 image handed to the vision model (after prepareImage downsizes it). */
    maxImageBase64Chars: 14_000_000,
    memoryMaxMessageChars: 2000,
    memoryMaxTotalChars: 16_000,
    maxCachedVectors: 3000,
  },
  /** How long Ollama keeps a model in GPU memory after its last use. Short: the 8 GB card is shared with ComfyUI. */
  keepAlive: { chat: '3m', embedding: '1m' },
  /**
   * true: when the next chat needs a different model (9b <-> vision) every loaded model is unloaded first, so Ollama does not
   * have to wait for the card to free itself. Measured on the RTX 3070 Laptop in docs/AI-ENGINE.md.
   */
  unloadOnModelSwitch: true,
  comfy: {
    /**
     * false: SDXL stays loaded after an image, so a second image starts sooner; ComfyUI is freed only when a language model
     * needs the GPU. true: freed right after every image (the old behaviour).
     */
    freeAfterEachImage: false,
  },
} as const;
