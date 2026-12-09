import type { AiService } from '../../../core/ai/services/ai.service';

/**
 * The part of the shared AiService that Abdallah's product pages use. Pages inject the real `AiService`; tests pass a fake with
 * the same shape. Nothing here talks to a model: all AI goes through the shared engine in core/ai (Ollama and ComfyUI on this
 * computer, reached through the dev proxy). There is no second engine, backend or database.
 */
export type AiLike = Pick<AiService, 'structured' | 'vision' | 'generate' | 'health'> & {
  security: Pick<AiService['security'], 'clean' | 'untrusted'>;
  rag: Pick<AiService['rag'], 'rank'>;
};
