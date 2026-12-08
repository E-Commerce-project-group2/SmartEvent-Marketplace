import { ALL_ROLES, SELLER_ROLES } from '../../auth/auth.models';
import type { AiDomain } from '../ai.models';

/** Brief features 22-31: normal Angular features (no model). Listed so the AI hub shows everything. */
export const platformDomain: AiDomain = {
  id: 'platform',
  features: [
    { id: 'rfq-bidding', title: 'RFQ & Vendor Bidding', kind: 'app', model: null, roles: ['customer', ...SELLER_ROLES] },
    { id: 'inventory-tracking', title: 'Smart Inventory & Equipment Tracking', kind: 'app', model: null, roles: SELLER_ROLES },
    { id: 'digital-contracts', title: 'Digital Contracts & Rental Deposits', kind: 'app', model: null, roles: ['customer', ...SELLER_ROLES] },
    { id: 'event-dashboard', title: 'Event Management Dashboard', kind: 'app', model: null, roles: ['customer'] },
    { id: 'event-collaboration', title: 'Event Collaboration & Team Management', kind: 'app', model: null, roles: ['customer'] },
    { id: 'multi-event', title: 'Multi-Event Management', kind: 'app', model: null, roles: ['customer'] },
    { id: 'notifications', title: 'Real-Time Notifications & Alerts', kind: 'app', model: null, roles: ALL_ROLES },
    { id: 'supplier-score', title: 'Supplier Performance & Quality Score', kind: 'app', model: null, roles: ['customer', 'admin'] },
    { id: 'post-event-analytics', title: 'Post-Event Analytics & Reports', kind: 'app', model: null, roles: ['customer'] },
    { id: 'multi-language', title: 'Multi-Language & Multi-Currency', kind: 'app', model: null, roles: ALL_ROLES },
  ],
  tools: [],
  prompts: {},
};
