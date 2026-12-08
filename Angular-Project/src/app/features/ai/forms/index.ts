import type { FeatureForm } from './kit';
import { PLANNING_FORMS } from './planning';
import { SHOPPING_FORMS } from './shopping';
import { VISION_FORMS } from './vision';

/** Every feature except the two chats (06 assistant, 14 support). */
export const FORMS: Record<string, FeatureForm> = { ...PLANNING_FORMS, ...SHOPPING_FORMS, ...VISION_FORMS };
