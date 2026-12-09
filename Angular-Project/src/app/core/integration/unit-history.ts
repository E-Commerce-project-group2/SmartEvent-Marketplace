import type { RentalWithCodes } from '../services/unit-codes';

/**
 * INV-05 tracking history of one unit: every rental that recorded its code, oldest first. Read only, derived from rentals.
 * Limit: it exists only for rentals that stored `unitCodes` (a proposed field, not required today), so an empty list means
 * "no recorded movement", not "the unit was never rented".
 */
export interface UnitMovement {
  rentalId: string;
  status: string;
  startDate: string;
  endDate: string;
}

type DatedRental = RentalWithCodes & { period?: { startDate?: string; endDate?: string } };

export function unitHistory(code: string, productId: string, rentals: readonly DatedRental[]): UnitMovement[] {
  return rentals
    .filter((r) => r.productId === productId && (r.unitCodes ?? []).includes(code))
    .map((r) => ({ rentalId: r.id, status: r.status, startDate: r.period?.startDate ?? '', endDate: r.period?.endDate ?? '' }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.rentalId.localeCompare(b.rentalId));
}
