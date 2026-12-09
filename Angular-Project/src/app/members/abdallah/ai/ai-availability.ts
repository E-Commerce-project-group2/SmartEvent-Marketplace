import { AI_CONFIG } from '../../../core/ai/config/ai.config';
import type { Health } from '../../../core/ai/models/ai.models';
import type { AiLike } from './ai-types';

/** What a feature needs from the shared engine: the text model, the vision model, the embedding model, or ComfyUI. */
export type AiNeed = 'agent' | 'vision' | 'embedding' | 'image';

export interface AiAvailability {
  ok: boolean;
  /** Why the feature is off, in words for the user. Empty when ok. */
  reason: string;
}

/** Pure: reads the engine's health report. A missing report means the check itself failed. */
export function availabilityFor(health: Health | null, need: AiNeed): AiAvailability {
  if (!health) return { ok: false, reason: 'AI could not be reached. The product pages work without it.' };
  if (need === 'image') {
    if (!health.comfy) return { ok: false, reason: 'ComfyUI is not running on this computer, so images cannot be enhanced.' };
    if (!health.checkpoint) return { ok: false, reason: `ComfyUI does not have the ${AI_CONFIG.checkpoint} model.` };
    return { ok: true, reason: '' };
  }
  if (!health.ollama) return { ok: false, reason: 'Ollama is not running on this computer, so AI is off. The product pages work without it.' };
  if (!health.models[need]) return { ok: false, reason: `The model ${AI_CONFIG.models[need][0]} is not installed in Ollama.` };
  return { ok: true, reason: '' };
}

/** Asks the engine and never throws: any failure is "not available" with a reason. */
export async function checkAvailability(ai: Pick<AiLike, 'health'>, need: AiNeed): Promise<AiAvailability> {
  try {
    return availabilityFor(await ai.health(), need);
  } catch {
    return availabilityFor(null, need);
  }
}
