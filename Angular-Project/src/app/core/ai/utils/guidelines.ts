import { assertQuantity } from './maths';

/** Rule-of-thumb starting quantities (also described in the knowledge base). The user adjusts them. */
export function guidelineQuantities(guests: number, type: string): { category: string; quantity: number; rule: string }[] {
  assertQuantity(guests, 'Guests');
  const seatedAtTables = !['conference', 'graduation', 'exhibition'].includes(type);
  const items = [
    { category: 'Chairs', quantity: Math.ceil(guests * 1.05), rule: 'one per guest plus 5% spare' },
    { category: 'Tables', quantity: Math.ceil(guests / (seatedAtTables ? 8 : 20)), rule: seatedAtTables ? 'one round table per 8 guests' : 'registration and service tables' },
    { category: 'Sound', quantity: Math.ceil(guests / 150), rule: 'one sound set per 150 guests' },
    { category: 'Lighting', quantity: Math.max(2, Math.ceil(guests / 50)), rule: 'one light unit per 50 guests, at least 2' },
  ];
  if (['conference', 'graduation', 'corporate'].includes(type)) items.push({ category: 'Screens', quantity: Math.ceil(guests / 200), rule: 'one screen per 200 guests' });
  if (['wedding', 'engagement', 'graduation', 'conference'].includes(type)) items.push({ category: 'Stages', quantity: 1, rule: 'one stage' });
  return items;
}
