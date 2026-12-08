import type { AiDomain, AiFeatureDef, ToolDefinition } from '../ai.models';
import { planningDomain } from './planning';
import { platformDomain } from './platform';
import { shoppingDomain } from './shopping';
import { visionDomain } from './vision';

// Touch this file only when adding a NEW domain.
export const AI_DOMAINS: AiDomain[] = [shoppingDomain, planningDomain, visionDomain, platformDomain];
export const ALL_FEATURES: AiFeatureDef[] = AI_DOMAINS.flatMap((d) => d.features);
export const ALL_TOOLS: ToolDefinition[] = AI_DOMAINS.flatMap((d) => d.tools);
