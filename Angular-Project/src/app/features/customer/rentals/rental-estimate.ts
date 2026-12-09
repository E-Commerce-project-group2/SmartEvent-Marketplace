export interface RentalTerms {
  dailyPrice: number;
  weeklyPrice: number | null;
  minDays: number;
  maxDays: number;
  deliveryFee: number;
  lateFeePerDay?: number;
  deposit: number;
  terms: string[];
}

interface Reservation {
  quantity: number;
  status: string;
  period: { startDate: string; endDate: string };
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

export function availableQuantity(stock: number, rentals: Reservation[], start: string, end: string): number {
  const active = rentals.filter(rental => ['pending', 'approved', 'delivered'].includes(rental.status));
  let available = stock;
  for (let date = Date.parse(start); date < Date.parse(end); date += dayMs) {
    const day = new Date(date).toISOString().slice(0, 10);
    const reserved = active
      .filter(rental => rental.period.startDate <= day && day < rental.period.endDate)
      .reduce((total, rental) => total + rental.quantity, 0);
    available = Math.min(available, stock - reserved);
  }
  return Math.max(0, available);
}
