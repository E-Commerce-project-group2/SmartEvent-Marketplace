// All money, date, availability and geometry results come from here, never from a model. Pure functions.
import { BUDGET_CATEGORIES } from '../models/domain.models';
import type { Product, Reservation, ScheduleItem } from '../models/domain.models';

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

/** The weekly rate applies where it is cheaper than the daily one. */
export function rentalPrice(p: Pick<Product, 'rentPricePerDay' | 'rentPricePerWeek' | 'deliveryFee' | 'deposit'>, quantity: number, start: string, end: string) {
  assertQuantity(quantity);
  assertAmount(p.rentPricePerDay, 'Daily price');
  const days = dayCount(start, end);
  let perUnit = days * p.rentPricePerDay;
  if (p.rentPricePerWeek > 0) {
    perUnit = Math.min(perUnit, Math.floor(days / 7) * p.rentPricePerWeek + Math.min((days % 7) * p.rentPricePerDay, p.rentPricePerWeek));
  }
  const subtotal = money(perUnit * quantity);
  return { days, subtotal, deliveryFee: money(p.deliveryFee), deposit: money(p.deposit * quantity), total: money(subtotal + p.deliveryFee) };
}

const HOLDING = ['requested', 'confirmed', 'handed_over'];

/** Owned rental units minus the busiest day's reservations (pending requests count). */
export function availableUnits(p: Pick<Product, 'id' | 'rentQuantity' | 'condition'>, reservations: readonly Reservation[], start: string, end: string): number {
  if (p.condition === 'damaged') return 0;
  const mine = reservations.filter((r) => r.productId === p.id && HOLDING.includes(r.status));
  let peak = 0;
  for (let i = 0; i < Math.min(dayCount(start, end), 366); i++) {
    const day = addDays(start, i);
    peak = Math.max(peak, mine.reduce((n, r) => (r.start <= day && day <= r.end ? n + r.quantity : n), 0));
  }
  return Math.max(0, p.rentQuantity - peak);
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
  dayCount(start, end);
  const rent = p.offerType !== 'sale' && p.rentPricePerDay > 0 ? rentalPrice(p, quantity, start, end) : null;
  const buyTotal = p.offerType !== 'rent' && p.salePrice > 0 ? money(p.salePrice * quantity + p.deliveryFee) : null;
  const rentTotal = rent?.total ?? null;
  const advice: 'rent' | 'buy' | 'unknown' =
    rentTotal === null ? (buyTotal === null ? 'unknown' : 'buy') : buyTotal === null || rentTotal <= buyTotal ? 'rent' : 'buy';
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
  type: 'stage' | 'screen' | 'table' | 'seat' | 'aisle';
  x: number;
  y: number;
  w: number;
  h: number;
  round: boolean;
}

const MARGIN = 1; // perimeter circulation (m)
const AISLE = 1.2; // central aisle, wheelchair width

export function planLayout(i: { widthM: number; lengthM: number; guests: number; style: SeatingStyle; stage: boolean; screen: boolean }) {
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
  const warnings = seats < guests ? [`Only about ${seats} of ${guests} guests fit with this style and these clearances.`] : [];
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
    const deposit = mode === 'rent' ? money(p.deposit * quantity) : 0;
    return { product: p, unit, free, deposit, total: money(unit * quantity * (mode === 'rent' ? days : 1) + p.deliveryFee), meets: free >= quantity, pros: [] as string[], cons: [] as string[] };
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
