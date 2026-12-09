import { heldAvailableQuantity } from '../../../core/integration/equipment-calendar';
export interface RentalTerms {
  dailyPrice: number;
  weeklyPrice: number | null;
  minDays: number;
  maxDays: number;
  deliveryFee: number;
  lateFeePerDay?: number;
  deposit: number;
  terms: string[];
  /** Decision 7: the supplier's early-return policy, shown before checkout and saved on the rental. */
  earlyReturnPolicy?: string;
}

interface Reservation {
  quantity: number;
  status: string;
  period: { startDate: string; endDate: string };
  delivery?: { deliveryDate?: string | null; returnDate?: string | null; actualReturnDate?: string | null } | null;
  createdAt?: string | null;
}

const dayMs = 86_400_000;

export function rentalDays(start: string, end: string): number {
  return (Date.parse(end) - Date.parse(start)) / dayMs;
}

export function rentalDateError(terms: RentalTerms, start: string, end: string): string {
  if (!start || !end) return 'Choose a start and end date.';
  const days = rentalDays(start, end);
  if (!Number.isInteger(days) || days <= 0) return 'End date must be after the start date.';
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());
  if (start < today) return 'Start date cannot be in the past.';
  if (days < terms.minDays || days > terms.maxDays) {
    return `Choose a rental period between ${terms.minDays} and ${terms.maxDays} days.`;
  }
  return '';
}

export function rentalCost(terms: RentalTerms, days: number, quantity: number, delivery: boolean) {
  let unitCost = days * terms.dailyPrice;
  if (terms.weeklyPrice && days >= 7) {
    const weeklyCost = Math.floor(days / 7) * terms.weeklyPrice + (days % 7) * terms.dailyPrice;
    unitCost = Math.min(unitCost, weeklyCost);
  }

  const subtotal = Math.round(unitCost * quantity * 1000) / 1000;
  const deliveryFee = delivery ? terms.deliveryFee : 0;
  const total = Math.round((subtotal + deliveryFee + terms.deposit) * 1000) / 1000;
  return { subtotal, deliveryFee, deposit: terms.deposit, total };
}

/**
 * Units free for the whole period. Decision 28: delegates to the shared hold rule (core/integration/equipment-calendar.ts), so the
 * delivery and return trip days on each rental, units not yet returned and inspected, and the product's preparation buffer
 * (`bufferDays`) are counted, not the rental nights alone.
 */
export function availableQuantity(stock: number, rentals: Reservation[], start: string, end: string, bufferDays = 0): number {
  return heldAvailableQuantity(stock, rentals.map((r, i) => ({ id: String((r as { id?: unknown }).id ?? i), ...r })), start, end, jordanToday(), bufferDays);
}

function jordanToday(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());
}
