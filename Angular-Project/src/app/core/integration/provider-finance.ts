import type { BookingRecord } from '../models/booking.model';

/**
 * Service provider financial report (DFD SP18). Booking values come from each booking's own pricing (JOD). Service bookings are
 * requests without payment here (proposed default for open decision 10), so these are BOOKED values, not money received.
 */
export interface ProviderFinance {
  months: { month: string; confirmed: number; completed: number; count: number }[];
  confirmedValue: number;
  completedValue: number;
  pendingValue: number;
  cancelledCount: number;
  rejectedCount: number;
  bookings: number;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function providerFinance(bookings: readonly BookingRecord[]): ProviderFinance {
  const months = new Map<string, { month: string; confirmed: number; completed: number; count: number }>();
  let confirmed = 0, completed = 0, pending = 0, cancelled = 0, rejected = 0;
  for (const b of bookings) {
    const value = Number(b.pricing?.total) || 0;
    const done = b.execution?.status === 'completed' || b.status === 'completed';
    const month = String(b.schedule?.date ?? b.createdAt ?? '').slice(0, 7) || 'unknown';
    if (b.status === 'cancelled') { cancelled++; continue; }
    if (b.status === 'rejected') { rejected++; continue; }
    if (b.status === 'pending') { pending += value; continue; }
    const row = months.get(month) ?? { month, confirmed: 0, completed: 0, count: 0 };
    row.count++;
    if (done) { row.completed = r3(row.completed + value); completed += value; } else { row.confirmed = r3(row.confirmed + value); confirmed += value; }
    months.set(month, row);
  }
  return {
    months: [...months.values()].sort((a, b) => b.month.localeCompare(a.month)),
    confirmedValue: r3(confirmed), completedValue: r3(completed), pendingValue: r3(pending),
    cancelledCount: cancelled, rejectedCount: rejected, bookings: bookings.length,
  };
}
