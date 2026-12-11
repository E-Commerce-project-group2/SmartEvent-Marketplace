// All money, date, availability and geometry results come from here, never from a model. Pure functions.
import { BUDGET_CATEGORIES } from '../models/domain.models';
import type { Product, Reservation, ScheduleItem } from '../models/domain.models';
import { rentableUnits } from '../../integration/equipment-calendar';
import { rentalCost, rentalDays as canonicalRentalDays } from '../../../features/customer/rentals/rental-estimate';
import type { RentalTerms } from '../../../features/customer/rentals/rental-estimate';

const DAY_MS = 86_400_000;

export const money = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000; // JOD: 3 decimals

export function assertAmount(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be zero or more.`);
}
export function assertQuantity(value: number, label = 'Quantity'): void {
  if (!Number.isInteger(value) || value < 1 || value > 100_000) throw new Error(`${label} must be a whole number of 1 or more.`);
}

export const isDay = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
export const isTime = (v: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const today = (now = new Date()): string => new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
export const addDays = (day: string, n: number): string => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);

export function dayCount(start: string, end: string): number {
  if (!isDay(start) || !isDay(end)) throw new Error('Enter valid start and end dates.');
  if (end < start) throw new Error('The end date is before the start date.');
  return Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1;
}

const minutes = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// ---- rental price and availability ----

/**
 * R-01: the AI rental estimate IS the checkout price. It calls the same rentalDays (nights: end date exclusive) and rentalCost
 * (daily price, weekly rate from 7 nights when cheaper, quantity, one deposit per rental line, delivery fee, rounding to 3 decimals)
 * that the cart checkout and the rental checkout charge. Nothing here prices a rental on its own.
 */
export function rentalTermsOf(p: Pick<Product, 'rentPricePerDay' | 'rentPricePerWeek' | 'deliveryFee' | 'deposit'> & Partial<Pick<Product, 'minDays' | 'maxDays'>>): RentalTerms {
  return {
    dailyPrice: p.rentPricePerDay, weeklyPrice: p.rentPricePerWeek > 0 ? p.rentPricePerWeek : null,
    minDays: p.minDays ?? 1, maxDays: p.maxDays ?? 366, deliveryFee: p.deliveryFee, deposit: p.deposit, terms: [],
  };
}

/** Rental nights from start to end (end exclusive), as checkout counts them. Throws on invalid or reversed dates. */
export function rentalNights(start: string, end: string): number {
  if (!isDay(start) || !isDay(end)) throw new Error('Enter valid start and end dates.');
  const nights = canonicalRentalDays(start, end);
  if (!Number.isInteger(nights) || nights <= 0) throw new Error('End date must be after the start date.');
  return nights;
}

export function rentalPrice(p: Pick<Product, 'rentPricePerDay' | 'rentPricePerWeek' | 'deliveryFee' | 'deposit'> & Partial<Pick<Product, 'minDays' | 'maxDays'>>, quantity: number, start: string, end: string) {
  assertQuantity(quantity);
  assertAmount(p.rentPricePerDay, 'Daily price');
  const days = rentalNights(start, end);
  return { days, ...rentalCost(rentalTermsOf(p), days, quantity, true) };
}

/**
 * R-02: units free for start–end (end exclusive) by the ONE availability rule of decision 28 (rentableUnits): real holding statuses,
 * outbound and return transit, units not yet returned and inspected, the product's preparation buffer, its rental window and
 * blocked periods. A damaged product has none. Reservations of other products are ignored.
 */
export function availableUnits(p: Pick<Product, 'id' | 'rentQuantity' | 'condition'> & Partial<Pick<Product, 'availability'>>, reservations: readonly Reservation[], start: string, end: string, todayDay = ammanToday()): number {
  if (p.condition === 'damaged') return 0;
  const mine = reservations.filter((r) => r.productId === p.id).map((r, i) => ({
    id: r.id ?? String(i), quantity: r.quantity, status: r.status, period: { startDate: r.start, endDate: r.end },
    delivery: { deliveryDate: r.deliveryDate ?? null, returnDate: r.returnDate ?? null, actualReturnDate: r.actualReturnDate ?? null },
    createdAt: r.createdAt ?? null,
  }));
  return rentableUnits(p.rentQuantity, p.availability ?? null, mine, start, end, todayDay);
}

/** Today in Amman (YYYY-MM-DD), the day checkout uses for overdue holds. */
export function ammanToday(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());
}

/** Cover a quantity from several products, cheapest per day first. */
export function splitAcrossSuppliers(options: readonly { product: Product; free: number }[], quantity: number) {
  assertQuantity(quantity);
  let missing = quantity;
  const parts: { product: Product; quantity: number }[] = [];
  for (const { product, free } of [...options].filter((o) => o.free > 0).sort((a, b) => a.product.rentPricePerDay - b.product.rentPricePerDay)) {
    const take = Math.min(free, missing);
    if (!take) break;
    parts.push({ product, quantity: take });
    missing -= take;
  }
  return { parts, missing };
}

export function rentOrBuy(p: Product, quantity: number, start: string, end: string) {
  assertQuantity(quantity);
  rentalNights(start, end);
  const rent = p.offerType !== 'sale' && p.rentPricePerDay > 0 ? rentalPrice(p, quantity, start, end) : null;
  const buyTotal = p.offerType !== 'rent' && p.salePrice > 0 ? money(p.salePrice * quantity + p.deliveryFee) : null;
  // rentTotal is the checkout total (deposit included); the advice compares the money kept, so the refundable deposit is left out
  const rentTotal = rent?.total ?? null;
  const rentCost = rent ? money(rent.total - rent.deposit) : null;
  const advice: 'rent' | 'buy' | 'unknown' =
    rentCost === null ? (buyTotal === null ? 'unknown' : 'buy') : buyTotal === null || rentCost <= buyTotal ? 'rent' : 'buy';
  return { rentTotal, buyTotal, deposit: rent?.deposit ?? 0, advice };
}

// ---- budget ----

/** Planning guideline shares (percent) in BUDGET_CATEGORIES order. Editable, not market data. */
const SHARES: Record<string, number[]> = { wedding: [12, 25, 33, 13, 10, 7], conference: [22, 30, 28, 6, 6, 8], default: [18, 27, 30, 10, 7, 8] };
export const defaultShares = (type: string): number[] => SHARES[type === 'engagement' ? 'wedding' : type] ?? SHARES['default']!;

/** Turns weights into planned amounts that add up exactly to the budget. */
export function allocate(budget: number, weights: readonly number[]) {
  assertAmount(budget, 'Budget');
  const clean = BUDGET_CATEGORIES.map((_, i) => Math.max(0, Number(weights[i]) || 0));
  const sumW = clean.reduce((a, b) => a + b, 0) || 1;
  const lines = BUDGET_CATEGORIES.map((category, i) => ({ category, planned: money((budget * clean[i]!) / sumW) }));
  const largest = lines.reduce((a, b) => (b.planned > a.planned ? b : a));
  largest.planned = money(largest.planned + budget - lines.reduce((a, l) => a + l.planned, 0));
  return lines;
}

// ---- schedule ----

export function scheduleProblems(items: readonly ScheduleItem[], startTime: string, endTime: string): string[] {
  const problems: string[] = [];
  const valid = items.filter((i) => {
    const ok = isTime(i.start) && isTime(i.end) && i.end > i.start;
    if (!ok) problems.push(`"${i.title}" must have valid times and end after it starts.`);
    return ok;
  });
  for (const i of valid) {
    if (i.kind === 'setup') {
      if (i.end > startTime) problems.push(`Setup "${i.title}" runs past the event start (${startTime}).`);
    } else if (i.kind === 'teardown') {
      if (i.start < endTime) problems.push(`Teardown "${i.title}" starts before the event ends (${endTime}).`);
    } else if (i.start < startTime || i.end > endTime) problems.push(`"${i.title}" is outside ${startTime}-${endTime}.`);
  }
  valid.forEach((x, a) => {
    for (const y of valid.slice(a + 1)) {
      if (!(minutes(x.start) < minutes(y.end) && minutes(y.start) < minutes(x.end))) continue;
      if (x.room && x.room === y.room) problems.push(`"${x.title}" and "${y.title}" overlap in ${x.room}.`);
      if (x.speaker && x.speaker === y.speaker) problems.push(`${x.speaker} is booked twice: "${x.title}" and "${y.title}".`);
    }
  });
  return problems;
}

// ---- venue layout geometry ----

export type SeatingStyle = 'banquet' | 'theatre' | 'classroom';
export interface Shape {
  type: 'stage' | 'screen' | 'table' | 'seat' | 'aisle' | 'light' | 'speaker' | 'entrance';
  x: number;
  y: number;
  w: number;
  h: number;
  round: boolean;
}

const MARGIN = 1; // perimeter circulation (m)
const AISLE = 1.2; // central aisle, wheelchair width

/** lighting and sound are optional so older callers keep the same sketch. Lights and speakers are markers on the walls, not fittings. */
export function planLayout(i: { widthM: number; lengthM: number; guests: number; style: SeatingStyle; stage: boolean; screen: boolean; lighting?: boolean; sound?: boolean }) {
  const { widthM: W, lengthM: L, guests, style } = i;
  if (!(W >= 3 && W <= 200) || !(L >= 3 && L <= 200)) throw new Error('Enter room width and length between 3 and 200 metres.');
  assertQuantity(guests, 'Guests');
  const shapes: Shape[] = [];
  const add = (type: Shape['type'], x: number, y: number, w: number, h: number, round = false) => shapes.push({ type, x, y, w, h, round });
  let top = MARGIN;
  if (i.stage) {
    const w = Math.min(6, W - 2 * MARGIN);
    const h = Math.min(3, L / 4);
    add('stage', (W - w) / 2, 0.2, w, h);
    top = h + 1.7;
  }
  if (i.screen) {
    const w = Math.min(3, W - 2 * MARGIN);
    add('screen', (W - w) / 2, 0, w, 0.2);
    top = Math.max(top, 2);
  }
  add('aisle', (W - AISLE) / 2, top, AISLE, Math.max(0, L - top));

  const u = style === 'banquet' ? { w: 1.8, h: 1.8, gap: 1.2, seats: 8 } : style === 'classroom' ? { w: 1.8, h: 1.2, gap: 0.5, seats: 2 } : { w: 0.55, h: 0.9, gap: 0, seats: 1 };
  const columns = Math.max(0, Math.floor(((W - AISLE) / 2 - MARGIN + u.gap) / (u.w + u.gap)));
  const rows = Math.max(0, Math.floor((L - MARGIN - top + u.gap) / (u.h + u.gap)));
  let seats = 0;
  let tables = 0;
  for (let r = 0; r < rows && seats < guests; r++) {
    for (const side of [0, 1]) {
      for (let c = 0; c < columns && seats < guests; c++) {
        const offset = c * (u.w + u.gap);
        const x = side === 0 ? (W - AISLE) / 2 - u.w - offset : (W + AISLE) / 2 + offset;
        const h = style === 'theatre' ? 0.5 : style === 'classroom' ? 0.6 : u.h;
        add(style === 'theatre' ? 'seat' : 'table', x, top + r * (u.h + u.gap), u.w, h, style === 'banquet');
        seats += u.seats;
        if (style !== 'theatre') tables++;
      }
    }
  }
  // Entrance at the back, centred on the aisle, so the aisle is the step-free route to the front.
  add('entrance', (W - 2) / 2, L - 0.15, 2, 0.15);
  if (i.sound) {
    const front = i.stage ? 0.2 : 0.3;
    add('speaker', MARGIN / 2, front, 0.5, 0.5);
    add('speaker', W - MARGIN / 2 - 0.5, front, 0.5, 0.5);
  }
  if (i.lighting) {
    // one wash light about every 4 m along both side walls
    for (let y = 2; y < L - 1; y += 4) {
      add('light', 0.1, y, 0.35, 0.35, true);
      add('light', W - 0.45, y, 0.35, 0.35, true);
    }
  }
  const warnings = seats < guests ? [`Only about ${seats} of ${guests} guests fit with this style and these clearances.`] : [];
  const area = W * L;
  warnings.push(`Space use: ${Math.round((seats / Math.max(1, area)) * 100) / 100} seats per square metre (${money(area)} m²).`);
  warnings.push('Planning sketch only. It is not a certified safety, fire-exit or accessibility plan.');
  return { shapes, seats, tables, warnings };
}

// ---- offer comparison ----

export function compareOffers(products: readonly Product[], quantity: number, days: number, mode: 'rent' | 'buy', available: (p: Product) => number) {
  assertQuantity(quantity);
  assertQuantity(days, 'Days');
  const rows = products.map((p) => {
    const unit = mode === 'rent' ? p.rentPricePerDay : p.salePrice;
    assertAmount(unit, 'Price');
    const offered = unit > 0 && p.offerType !== (mode === 'rent' ? 'sale' : 'rent');
    const free = offered ? available(p) : 0;
    // R-01: a rental offer is priced by checkout's rentalCost (days = nights); a sale is unit price x quantity + delivery
    const rent = mode === 'rent' ? rentalCost(rentalTermsOf(p), days, quantity, true) : null;
    const deposit = rent ? rent.deposit : 0;
    const total = rent ? rent.total : money(unit * quantity + p.deliveryFee);
    return { product: p, unit, free, deposit, total, meets: free >= quantity, pros: [] as string[], cons: [] as string[] };
  });
  const usable = rows.filter((r) => r.meets);
  const cheapest = Math.min(...usable.map((r) => r.total));
  const best = Math.max(0, ...rows.filter((r) => r.product.reviewCount > 0).map((r) => r.product.rating));
  for (const r of rows) {
    if (r.meets) r.pros.push('Has the full quantity');
    else r.cons.push(`Only ${r.free} of ${quantity} available`);
    if (r.meets && r.total === cheapest) r.pros.push('Lowest total');
    else if (r.meets) r.cons.push(`${money(r.total - cheapest)} JOD above the lowest`);
    if (!r.product.reviewCount) r.cons.push('No reviews yet');
    else if (r.product.rating === best) r.pros.push('Best rating');
    if (!r.product.deliveryFee) r.pros.push('No delivery fee');
    if (r.deposit) r.cons.push(`Deposit ${r.deposit} JOD`);
  }
  return rows.sort((a, b) => Number(b.meets) - Number(a.meets) || a.total - b.total);
}

// ---- pricing evidence ----

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return money(s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2);
}

/**
 * AIF-19 market demand and season, from stored rentals of the whole category (not only this item). Counts rental days that start in each
 * calendar month over the last 365 days, and the share of category stock already booked in the next 60 days. No invented trend.
 */
export function categoryDemand(p: Product, catalog: readonly Product[], reservations: readonly Reservation[], now = today()) {
  const ids = new Set(catalog.filter((o) => o.category === p.category).map((o) => o.id));
  const live = reservations.filter((r) => ids.has(r.productId) && !['cancelled', 'rejected'].includes(r.status) && isDay(r.start) && isDay(r.end) && r.end >= r.start);
  const yearAgo = addDays(now, -365);
  const byMonth = Array.from({ length: 12 }, () => 0);
  for (const r of live) if (r.start >= yearAgo && r.start < now) byMonth[Number(r.start.slice(5, 7)) - 1]! += r.quantity * Math.max(1, dayCount(r.start, r.end) - 1);
  const total = byMonth.reduce((a, b) => a + b, 0);
  const avg = total / 12;
  const busy = avg > 0 ? byMonth.map((n, i) => ({ month: i + 1, n })).filter((m) => m.n >= avg * 1.5).map((m) => m.month) : [];
  const quiet = avg > 0 ? byMonth.map((n, i) => ({ month: i + 1, n })).filter((m) => m.n <= avg * 0.5).map((m) => m.month) : [];
  const ahead = addDays(now, 60);
  const stock = catalog.filter((o) => ids.has(o.id)).reduce((a, o) => a + (o.offerType === 'sale' ? 0 : o.rentQuantity), 0);
  const bookedAhead = live.reduce((n, r) => {
    const a = r.start > now ? r.start : now;
    const b = r.end < ahead ? r.end : ahead;
    return a < b ? n + r.quantity * (dayCount(a, b) - 1) : n;
  }, 0);
  const demandAhead = stock > 0 ? Math.min(1, bookedAhead / (stock * 60)) : null;
  const thisMonth = Number(now.slice(5, 7));
  const season = !total ? 'unknown' : busy.includes(thisMonth) ? 'busy' : quiet.includes(thisMonth) ? 'quiet' : 'normal';
  return { byMonth, rentalsLastYear: total, busyMonths: busy, quietMonths: quiet, demandAhead, season };
}

export function priceEvidence(p: Product, catalog: readonly Product[], reservations: readonly Reservation[], now = today()) {
  const peers = catalog.filter((o) => o.id !== p.id && o.category === p.category && o.rentPricePerDay > 0);
  const medianDaily = median(peers.map((o) => o.rentPricePerDay));
  const history = reservations.filter((r) => r.productId === p.id && !['cancelled', 'rejected'].includes(r.status));
  const from = addDays(now, -90);
  const used = history.reduce((n, r) => {
    const a = r.start > from ? r.start : from;
    const b = r.end < now ? r.end : now;
    return a <= b ? n + r.quantity * dayCount(a, b) : n;
  }, 0);
  const utilisation = p.rentQuantity > 0 && history.length ? Math.min(1, used / (p.rentQuantity * 91)) : null;
  const reasons: string[] = [];
  let suggestion: number | null = null;
  if (medianDaily !== null && peers.length >= 3) {
    reasons.push(`Median daily price of ${peers.length} comparable listings: ${medianDaily} JOD.`);
    let factor = 1;
    if (utilisation === null) reasons.push('No rental history for this item yet.');
    else {
      reasons.push(`Utilisation in the last 90 days: ${Math.round(utilisation * 100)}%.`);
      factor = utilisation > 0.6 ? 1.08 : utilisation < 0.15 ? 0.92 : 1;
    }
    suggestion = money(medianDaily * factor);
  } else reasons.push(`Not enough comparable listings (${peers.length} of 3 needed) to suggest a price.`);
  return { medianDaily, comparables: peers.length, utilisation, suggestion, reasons };
}
