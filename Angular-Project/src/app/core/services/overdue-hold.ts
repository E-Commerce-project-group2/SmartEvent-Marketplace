import { addDays, heldOn, holdWindow } from '../integration/equipment-calendar';
import type { CalendarRental } from '../integration/equipment-calendar';

/**
 * Overdue units stay unavailable until they are physically returned and inspected.
 *
 * The shared availability rule (core/integration/equipment-calendar.ts, decision 28) now holds an overdue rental
 * indefinitely too (one rule everywhere, see INTEGRATION-MESSAGES.md), so `overdueUnitsAfterHold` below is now a
 * no-op in practice (its `date >= window.to` never true once `window.to` is the far-future sentinel) and is kept
 * only so a caller that reads its own export still gets a defined, correct (zero) answer. `availableKeepingOverdue`
 * itself still works exactly as before: a rental stops counting the moment its status becomes `returned` (or
 * `cancelled`, `rejected`), which is when the company records the return and the condition.
 */
type Rental = Omit<CalendarRental, 'id'> & { id?: string };

const withId = (rentals: readonly Rental[]): CalendarRental[] => rentals.map((r, i) => ({ ...r, id: String(r.id ?? i) }));

/** Units that are out past their end date with no recorded return, and are no longer covered by the rolling hold on `date`. */
export function overdueUnitsAfterHold(rentals: readonly CalendarRental[], date: string, today: string, bufferDays = 0): number {
  return rentals.reduce((sum, rental) => {
    const window = holdWindow(rental, today, bufferDays);
    return window?.overdue && date >= window.to ? sum + (Number(rental.quantity) || 0) : sum;
  }, 0);
}

/** Units free for every night from start to end (exclusive): the shared rule, and overdue units stay held. */
export function availableKeepingOverdue(stock: number, rentals: readonly Rental[], start: string, end: string, today: string, bufferDays = 0): number {
  const all = withId(rentals);
  const buffer = Number.isInteger(bufferDays) && bufferDays > 0 ? bufferDays : 0;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end <= start) return 0;
  const owned = Math.max(0, Math.floor(Number(stock) || 0));
  let free = owned;
  for (let d = addDays(start, -buffer); d < addDays(end, buffer); d = addDays(d, 1)) {
    free = Math.min(free, owned - heldOn(all, d, today, buffer) - overdueUnitsAfterHold(all, d, today, buffer));
  }
  return Math.max(0, free);
}
