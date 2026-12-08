import { SELLER_ROLES } from '../../auth/auth.models';
import type { AiDomain } from '../ai.models';

/** Vision + image generation (Qwen3-VL and SDXL). */
export const visionDomain: AiDomain = {
  id: 'vision',
  features: [
    { id: 'room-scanner', title: 'AI Room Scanner', kind: 'ai', model: 'vision', roles: ['customer'] },
    { id: 'visual-product-search', title: 'AI Visual Product Search', kind: 'ai', model: 'vision', roles: ['customer'] },
    { id: 'venue-layout-optimizer', title: 'AI Venue Layout Optimizer', kind: 'ai', model: 'vision', roles: ['customer'] },
    { id: 'event-designer', title: 'AI Event Designer', kind: 'ai', model: 'image', roles: ['customer'] },
    { id: 'seller-assistant', title: 'AI Seller Assistant', kind: 'ai', model: 'vision', roles: SELLER_ROLES, needsConfirm: true },
    { id: 'condition-checker', title: 'AI Equipment Condition Checker', kind: 'ai', model: 'vision', roles: SELLER_ROLES, needsConfirm: true },
    { id: 'image-enhancer', title: 'AI Product Image Enhancer', kind: 'ai', model: 'image', roles: SELLER_ROLES },
  ],
  tools: [],
  prompts: {},
};
