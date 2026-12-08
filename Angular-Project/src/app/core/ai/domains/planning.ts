import type { AiDomain } from '../ai.models';

/** Event planning intelligence (agent). */
export const planningDomain: AiDomain = {
  id: 'planning',
  features: [
    { id: 'budget-planner', title: 'AI Budget Planner', kind: 'ai', model: 'agent', roles: ['customer'] },
    { id: 'schedule-generator', title: 'AI Event Schedule Generator', kind: 'ai', model: 'agent', roles: ['customer'] },
    { id: 'feasibility-analyzer', title: 'AI Event Feasibility Analyzer', kind: 'ai', model: 'agent', roles: ['customer'] },
    { id: 'risk-planner', title: 'AI Risk & Contingency Planner', kind: 'ai', model: 'agent', roles: ['customer'] },
    { id: 'sustainability-advisor', title: 'AI Sustainability Advisor', kind: 'ai', model: 'agent', roles: ['customer'] },
  ],
  tools: [],
  prompts: {},
};
