import { periodError, readPeriods } from '../services/availability-periods';
import type { AvailabilityPeriods } from '../models/product.model';

/**
 * ED04 (transit and inspection hold) and O17 (equipment availability calendar).
 *
 * A rented unit is not only away during the rental nights. It is also away while it travels out and back, and until the company
 * has inspected it. No buffer length is invented here: the hold comes from the dates already on the rental record.
 *   - It starts on the earlier of the rental start and the delivery date.
 *   - It ends on the later of the rental end and the return pickup date (the end day itself stays free, as between rentals).
 *   - A unit that was delivered but not yet returned and inspected stays held after its end date, through today.
 *     (The company records the inspection when it marks the rental returned, see RentalService.updateCompanyStatus.)
 * Decision 28 (approved by Tariq, 2026-12-09): this is the ONE availability rule; rental-estimate.availableQuantity delegates here.
 * Dates are YYYY-MM-DD strings compared as text, as in availability-periods.ts.
 */
export interface CalendarRental {
  id: string;
  rentalNumber?: string;
  quantity: number;
  status: string;
  period: { startDate: string; endDate: string };
  delivery?: { deliveryDate?: string | null; returnDate?: string | null; actualReturnDate?: string | null } | null;
  returnCheck?: unknown;
  /** When the request was sent; a pending request stops holding stock PENDING_HOLD_DAYS later (decision 23, revised). */
  createdAt?: string | null;
}

/** Statuses in which the company still has the units out or promised. */
export const HOLDING_STATUSES = ['pending', 'approved', 'delivered', 'overdue'];
const OUT_STATUSES = ['delivered', 'overdue'];

/**
 * Decision 23 (revised by Tariq on 2026-12-09): a pending rental request reserves its units for this many days after it was
 * sent. If the supplier has not accepted it by then, or the rental start day arrives first, the units are free for others again.
 * The request itself is not changed or deleted: the supplier can still accept it while enough units are free (approval re-checks).
 */
export const PENDING_HOLD_DAYS = 2;

const DAY = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ok = (d: unknown): d is string => typeof d === 'string' && DATE.test(d.slice(0, 10)) && Number.isFinite(Date.parse(d.slice(0, 10)));
const day = (d: string) => d.slice(0, 10);
export const addDays = (d: string, n: number): string => new Date(Date.parse(day(d)) + n * DAY).toISOString().slice(0, 10);

/** Decision 23 (revised): true when a pending request no longer reserves stock on `today` (YYYY-MM-DD). */
export function pendingHoldExpired(rental: Pick<CalendarRental, 'status' | 'period' | 'createdAt'>, today: string): boolean {
  if (rental.status !== 'pending' || !ok(today)) return false;
  if (ok(rental.period?.startDate) && day(today) >= day(rental.period.startDate)) return true;
  return ok(rental.createdAt) && day(today) >= addDays(day(rental.createdAt!), PENDING_HOLD_DAYS);
}

export interface HoldWindow {
  /** First held day (inclusive). */
  from: string;
  /** First free day again (exclusive), as `endDate` in a rental period. */
  to: string;
  /** Days held before the rental start for the outbound trip. */
  transitBefore: number;
  /** Days held after the rental end for the return trip. */
  transitAfter: number;
  /** Delivered, past its end, and not yet returned and inspected. */
  overdue: boolean;
}

/** Decision 28: the company's preparation buffer (whole days before the outbound trip and after the return), 0 when not set. */
export const MAX_BUFFER_DAYS = 30;
export function bufferDaysOf(availability: { bufferDays?: unknown } | null | undefined): number {
  const n = Number(availability?.bufferDays);
  return Number.isInteger(n) && n > 0 && n <= MAX_BUFFER_DAYS ? n : 0;
}

/** The buffer of any product-like record (catalog product, rental product, cart product); 0 when it has none. */
export function bufferOfProduct(product: unknown): number {
  return bufferDaysOf((product as { availability?: { bufferDays?: unknown } | null } | null)?.availability);
}

/**
 * The days a rental keeps its units from other customers, or null when it holds nothing (cancelled, rejected, returned, bad dates).
 * `bufferDays` (Decision 28) adds the product's preparation days before the first held day and after the last one.
 */
export function holdWindow(rental: CalendarRental, today: string, bufferDays = 0): HoldWindow | null {
  if (!HOLDING_STATUSES.includes(rental.status) || !ok(rental.period?.startDate) || !ok(rental.period?.endDate)) return null;
  if (pendingHoldExpired(rental, today)) return null;
  const start = day(rental.period.startDate);
  const end = day(rental.period.endDate);
  if (end <= start) return null;
  const out = ok(rental.delivery?.deliveryDate) ? day(rental.delivery!.deliveryDate!) : start;
  const back = ok(rental.delivery?.returnDate) ? day(rental.delivery!.returnDate!) : end;
  const from = out < start ? out : start;
  let to = back > end ? back : end;
  let overdue = false;
  if (OUT_STATUSES.includes(rental.status) && !ok(rental.delivery?.actualReturnDate) && ok(today) && day(today) >= to) {
    overdue = true;
    // one rule everywhere (see INTEGRATION-MESSAGES.md): a unit with no recorded return stays held on every later
    // date, not just today, the same as overdue-hold.ts already enforces for Product Details, Compare and the date
    // filter. The checkout now agrees instead of still selling what those pages already call unavailable.
    to = '9999-12-31';
  }
  const span = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / DAY));
  const buffer = Number.isInteger(bufferDays) && bufferDays > 0 ? bufferDays : 0;
  return {
    from: addDays(from, -buffer), to: addDays(to, buffer),
    transitBefore: span(from, start) + buffer, transitAfter: span(end, back > end ? back : end) + buffer, overdue,
  };
}

/** Units held on one day (YYYY-MM-DD). */
export function heldOn(rentals: CalendarRental[], date: string, today: string, bufferDays = 0): number {
  return rentals.reduce((sum, r) => {
    const w = holdWindow(r, today, bufferDays);
    return w && w.from <= date && date < w.to ? sum + (Number(r.quantity) || 0) : sum;
  }, 0);
}

/**
 * Units free for every night from `start` to `end` (exclusive), counting transit and inspection holds.
 * It is never more than availableQuantity in rental-estimate.ts, which counts the rental nights only.
 */
export function heldAvailableQuantity(stock: number, rentals: CalendarRental[], start: string, end: string, today: string, bufferDays = 0): number {
  if (!ok(start) || !ok(end) || end <= start) return 0;
  // the requested rental needs its own preparation days too
  const from = addDays(start, -Math.max(0, bufferDays));
  const to = addDays(end, Math.max(0, bufferDays));
  let free = Math.max(0, Math.floor(Number(stock) || 0));
  for (let d = from; d < to; d = addDays(d, 1)) free = Math.min(free, stock - heldOn(rentals, d, today, bufferDays));
  return Math.max(0, free);
}

/**
 * Decision 28, the ONE answer to "how many units can be rented for start–end (end exclusive)?" for a product:
 * 0 outside the company's rental window or in a blocked (maintenance) period; otherwise the stock minus every holding rental
 * (pending, approved, delivered, overdue), counting outbound and return transit, units not yet returned and inspected, and the
 * product's preparation buffer on both sides. Pages, cart, checkout, approval, the calendar and the AI all use this or its parts.
 * A pending request holds for PENDING_HOLD_DAYS after it was sent and never past its start day (decision 23, revised).
 */
export function rentableUnits(stock: number, availability: AvailabilityPeriods | null | undefined, rentals: CalendarRental[], start: string, end: string, today: string): number {
  if (periodError(availability, start, end)) return 0;
  return heldAvailableQuantity(stock, rentals, start, end, today, bufferDaysOf(availability as { bufferDays?: unknown } | null));
}

export type DayState = 'free' | 'partly' | 'full' | 'blocked' | 'closed';

export interface CalendarDay {
  date: string;
  held: number;
  free: number;
  state: DayState;
  /** Why the company keeps this day back, or why it is outside the rental window. */
  note: string;
  /** Rental numbers held on this day; the ones only in transit or inspection are marked. */
  rentals: { label: string; transit: boolean; overdue: boolean }[];
}

/** One month (month is 1–12) of a product's calendar. Blocked days and days outside the rental window come from the product. */
export function calendarMonth(stock: number, periods: AvailabilityPeriods | null | undefined, rentals: CalendarRental[], year: number, month: number, today: string): CalendarDay[] {
  const buffer = bufferDaysOf(periods as { bufferDays?: unknown } | null);
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  if (!ok(first)) return [];
  const p = readPeriods(periods);
  const days: CalendarDay[] = [];
  for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = addDays(d, 1)) {
    const touching = rentals
      .map((r) => ({ r, w: holdWindow(r, today, buffer) }))
      .filter(({ w }) => w && w.from <= d && d < w.to);
    const held = touching.reduce((s, { r }) => s + (Number(r.quantity) || 0), 0);
    const free = Math.max(0, stock - held);
    const reason = p ? periodError(p, d, addDays(d, 1)) : '';
    const outside = !!p && ((!!p.from && d < p.from) || (!!p.to && d >= p.to));
    const state: DayState = reason ? (outside ? 'closed' : 'blocked') : free <= 0 ? 'full' : held > 0 ? 'partly' : 'free';
    days.push({
      date: d, held, free, state, note: reason,
      rentals: touching.map(({ r, w }) => ({
        label: r.rentalNumber || r.id,
        transit: d < day(r.period.startDate) || d >= day(r.period.endDate),
        overdue: !!w?.overdue,
      })),
    });
  }
  return days;
}

/** Rentals whose hold touches the month, with their windows, for the list under the calendar. */
export function monthRentals(rentals: CalendarRental[], year: number, month: number, today: string, bufferDays = 0): { rental: CalendarRental; window: HoldWindow }[] {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  if (!ok(first)) return [];
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  return rentals
    .map((rental) => ({ rental, window: holdWindow(rental, today, bufferDays) }))
    .filter((x): x is { rental: CalendarRental; window: HoldWindow } => !!x.window && x.window.from < next && x.window.to > first)
    .sort((a, b) => a.window.from.localeCompare(b.window.from));
}
