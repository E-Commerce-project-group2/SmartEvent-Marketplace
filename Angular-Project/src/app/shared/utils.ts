const DAY_MS = 86_400_000;

/** Inclusive number of rental days between two ISO dates (min 1). */
export const rentalDays = (start: string, end: string): number =>
  Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1);

/** Brief example: 10 chairs x 2 JOD x 3 days = 60 JOD (fees excluded). */
export const rentalTotal = (qty: number, pricePerDay: number, days: number, fees = 0): number =>
  qty * pricePerDay * days + fees;

/** True when two date ranges overlap (used to prevent double booking). */
export const rangesOverlap = (aStart: string, aEnd: string, bStart: string, bEnd: string): boolean =>
  Date.parse(aStart) <= Date.parse(bEnd) && Date.parse(bStart) <= Date.parse(aEnd);
