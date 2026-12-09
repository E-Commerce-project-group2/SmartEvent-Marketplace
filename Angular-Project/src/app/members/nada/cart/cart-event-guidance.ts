import type { CartLine } from '../../../core/models/cart.model';
import { isValidEventDate } from '../../../features/customer/events/event.helpers';
import type { EventModel } from '../../../features/customer/events/models/event.model';

const equipmentQueries = new Map([
  ['chairs', 'chair'], ['tables', 'table'], ['screen', 'screen'],
  ['projector', 'projector'], ['sound', 'sound'], ['stage', 'stage'],
]);

export function cartEventGuidance(events: EventModel[], items: CartLine[], today: string) {
  const eventIds = new Set(items.map(item => item.eventId));
  return events.filter(event => eventIds.has(event.id) &&
    (event.status === 'planning' || event.status === 'confirmed')).flatMap(event => {
    const open = (event.requirements ?? []).filter(requirement => requirement.status === 'open').map(requirement => ({
      ...requirement,
      equipmentQuery: equipmentQueries.get(requirement.category?.trim().toLowerCase()) ??
        equipmentQueries.get(requirement.label?.trim().toLowerCase()),
    }));
    const days = isValidEventDate(event.date) ? (Date.parse(event.date) - Date.parse(today)) / 86_400_000 : NaN;
    const approaching = days >= 0 && days <= 7;
    if (!open.length && !approaching) return [];
    return [{ id: event.id, name: event.name, date: event.date, approaching, open }];
  });
}
