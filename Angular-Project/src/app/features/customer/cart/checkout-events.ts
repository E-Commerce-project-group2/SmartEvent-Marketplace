import { firstValueFrom } from 'rxjs';
import type { EventService } from '../events/services/event.service';

export async function verifyCheckoutEvents(
  events: EventService, customerId: string, eventIds: Array<string | null>,
): Promise<void> {
  const ids = [...new Set(eventIds.filter((id): id is string => !!id))];
  if (!ids.length) return;

  const accessible = await firstValueFrom(events.getAccessibleEvents(customerId));
  if (ids.some(id => !accessible.some(event => event.id === id))) {
    throw new Error('A linked event is unavailable for your account. Review the event selection in checkout.');
  }
}
