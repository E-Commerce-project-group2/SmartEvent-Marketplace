import { ALL_ROLES, SELLER_ROLES } from '../../auth/auth.models';
import type { AiDomain } from '../ai.models';

/** Shopping & rental advice (agent + search). Tools/prompts are added here later. */
export const shoppingDomain: AiDomain = {
  id: 'shopping',
  features: [
    { id: 'equipment-recommendation', title: 'AI Equipment Recommendation', kind: 'ai', model: 'agent', roles: ['customer'] },
    { id: 'offer-comparison', title: 'AI Smart Offer Comparison', kind: 'ai', model: 'agent', roles: ['customer'] },
    { id: 'shopping-assistant', title: 'AI Shopping Assistant', kind: 'ai', model: 'agent', roles: ['customer'], needsConfirm: true },
    { id: 'rental-advisor', title: 'AI Rental Advisor', kind: 'ai', model: 'agent', roles: ['customer'] },
    { id: 'availability-assistant', title: 'AI Availability Assistant', kind: 'ai', model: 'agent', roles: ['customer'] },
    { id: 'customer-support', title: 'AI Customer Support', kind: 'ai', model: 'agent', roles: ALL_ROLES },
    { id: 'contract-analyzer', title: 'AI Contract & Quote Analyzer', kind: 'ai', model: 'agent', roles: ['customer', ...SELLER_ROLES] },
    { id: 'pricing-advisor', title: 'AI Dynamic Pricing Advisor', kind: 'ai', model: 'agent', roles: SELLER_ROLES },
    { id: 'package-builder', title: 'AI Package Builder', kind: 'ai', model: 'agent', roles: SELLER_ROLES },
  ],
  tools: [],
  prompts: {},
};
