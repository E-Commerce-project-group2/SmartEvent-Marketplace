import { ALL_ROLES, SELLER_ROLES } from '../../auth/auth.models';
import type { UserRole } from '../../auth/auth.models';

export interface AiFeatureDef {
  id: string; // route: /ai/<id>
  number: string; // number in the brief
  title: string;
  summary: string;
  roles: readonly UserRole[];
  group: 'Plan' | 'Shop' | 'See' | 'Sell' | 'Help';
}

const buyers: UserRole[] = ['customer', 'admin'];
const sellers: UserRole[] = [...SELLER_ROLES, 'admin'];

export const AI_FEATURES: AiFeatureDef[] = [
  { id: 'event-designer', number: '01', group: 'Plan', title: 'AI Event Designer', summary: 'Concept, equipment, layout ideas and a conceptual image.', roles: buyers },
  { id: 'room-scanner', number: '02', group: 'See', title: 'AI Room Scanner', summary: 'Analyse venue photos or video and preview a redesign.', roles: buyers },
  { id: 'equipment-recommendation', number: '03', group: 'Shop', title: 'AI Equipment Recommendation', summary: 'Describe your need, get categories, quantities and real products.', roles: buyers },
  { id: 'offer-comparison', number: '04', group: 'Shop', title: 'AI Smart Offer Comparison', summary: 'Side by side totals, pros and cons.', roles: buyers },
  { id: 'budget-planner', number: '05', group: 'Plan', title: 'AI Budget Planner', summary: 'Split a budget and see what is over.', roles: buyers },
  { id: 'chat', number: '06', group: 'Help', title: 'AI Shopping Assistant', summary: 'Chat in Arabic or English about equipment and your event.', roles: ALL_ROLES },
  { id: 'rental-advisor', number: '07', group: 'Shop', title: 'AI Rental Advisor', summary: 'Rent or buy, with real totals.', roles: buyers },
  { id: 'availability-assistant', number: '08', group: 'Shop', title: 'AI Availability Assistant', summary: 'Check dates and split across suppliers.', roles: buyers },
  { id: 'seller-assistant', number: '09', group: 'Sell', title: 'AI Seller Assistant', summary: 'Draft a listing from a product photo.', roles: sellers },
  { id: 'image-enhancer', number: '10', group: 'Sell', title: 'AI Product Image Enhancer', summary: 'Sharper, larger product photos without changing the item.', roles: sellers },
  { id: 'condition-checker', number: '11', group: 'Sell', title: 'AI Equipment Condition Checker', summary: 'Visible damage from photos, for you to confirm.', roles: sellers },
  { id: 'package-builder', number: '12', group: 'Sell', title: 'AI Package Builder', summary: 'Build a package from real products and prices.', roles: sellers },
  { id: 'schedule-generator', number: '13', group: 'Plan', title: 'AI Event Schedule Generator', summary: 'A timed programme checked for conflicts.', roles: buyers },
  { id: 'support', number: '14', group: 'Help', title: 'AI Customer Support', summary: 'Answers from the platform knowledge base.', roles: ALL_ROLES },
  { id: 'visual-product-search', number: '15', group: 'See', title: 'AI Visual Product Search', summary: 'Find products that match the description of your photo.', roles: buyers },
  { id: 'feasibility-analyzer', number: '16', group: 'Plan', title: 'AI Event Feasibility Analyzer', summary: 'Check budget, capacity and equipment gaps.', roles: buyers },
  { id: 'venue-layout-optimizer', number: '17', group: 'Plan', title: 'AI Venue Layout Optimizer', summary: 'Seating plan drawn from your room size.', roles: buyers },
  { id: 'contract-analyzer', number: '18', group: 'Help', title: 'AI Contract & Quote Analyzer', summary: 'Extract prices and terms with the quoted text.', roles: ALL_ROLES },
  { id: 'pricing-advisor', number: '19', group: 'Sell', title: 'AI Dynamic Pricing Advisor', summary: 'Price evidence from comparable listings and rentals.', roles: sellers },
  { id: 'risk-planner', number: '20', group: 'Plan', title: 'AI Risk & Contingency Planner', summary: 'Risks and backups, with the weather forecast.', roles: buyers },
  { id: 'smart-cart', number: '32', group: 'Shop', title: 'AI Smart Cart', summary: 'Describe your event and budget; get the best products that fit and add them all to the cart.', roles: buyers },
  { id: 'sustainability-advisor', number: '21', group: 'Plan', title: 'AI Sustainability Advisor', summary: 'Reuse, rental and waste reduction ideas.', roles: buyers },
];

export const featureById = (id: string): AiFeatureDef | undefined => AI_FEATURES.find((f) => f.id === id);
