/**
 * DFD AD50: AI risk and contingency overview for the admin.
 *
 * Every risk is computed here in TypeScript from records the admin can already read (orders, rentals, service bookings,
 * delivery shipments). The model may only explain the list in words; it never adds a risk and never acts.
 * Business rule from the DFD: no automatic cancellations, payments or account actions. Each "proposed action" is a
 * suggestion for a person to carry out by hand.
 * Exception from the DFD: when a date that a rule needs is missing, the row is listed as "needs verification" instead of
 * being guessed.
 */

export type RiskLevel = 'high' | 'medium' | 'low';

export type RiskCode =
  | 'late-delivery'
  | 'overdue-return'
  | 'unconfirmed-soon'
  | 'booking-unconfirmed-soon'
  | 'delivery-exception'
  | 'shipment-waiting'
  | 'payment-failed'
  | 'missing-date';

export interface RiskItem {
  code: RiskCode;
  level: RiskLevel;
  kind: 'order' | 'rental' | 'booking' | 'shipment';
  id: string;
  label: string;
  /** Why the rule fired, in plain English (translated by the `tr` pipe where possible). */
  reason: string;
  /** What a person could do. Never executed by the app. */
  action: string;
  /** The date the rule compared, if any. */
  date?: string;
}

export interface RiskTransaction {
  id: string;
  label: string;
  kind: string;
  status: string;
  date?: string;
  endDate?: string;
  deliveryDate?: string;
  paymentStatus?: string;
}

export interface RiskBooking {
  id: string;
  bookingNumber?: string;
  status: string;
  schedule?: { date?: string } | null;
}

export type RiskShipment = Record<string, unknown>;

/** Days before an event or delivery that an unconfirmed transaction becomes a risk. */
export const SOON_DAYS = 3;
/** Days a shipment may wait for a driver before it is flagged. */
export const SHIPMENT_WAIT_DAYS = 2;

const DAY = 86_400_000;
const LEVEL_ORDER: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2 };

/** yyyy-mm-dd of an ISO date or date-time; '' when it is not a date. */
function day(value: string | undefined | null): string {
  const v = String(value ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
}

function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(toDay) - Date.parse(fromDay)) / DAY);
}

export function platformRisks(
  transactions: readonly RiskTransaction[],
  bookings: readonly RiskBooking[],
  shipments: readonly RiskShipment[],
  now: Date,
): RiskItem[] {
  const today = now.toISOString().slice(0, 10);
  const risks: RiskItem[] = [];

  for (const t of transactions) {
    const kind = t.kind === 'rental' ? 'rental' : 'order';
    const base = { kind, id: t.id, label: t.label } as const;

    if (t.paymentStatus === 'failed' && t.status !== 'cancelled') {
      risks.push({ ...base, code: 'payment-failed', level: 'medium', reason: 'The mock payment is marked failed.', action: 'Ask the customer to pay again or cancel the transaction by hand.' });
    }

    if (kind === 'order') {
      if (t.status === 'confirmed' || t.status === 'shipped') {
        const d = day(t.deliveryDate);
        if (!d) risks.push({ ...base, code: 'missing-date', level: 'low', reason: 'The order has no expected delivery date.', action: 'Ask the supplier to confirm the delivery date.' });
        else if (d < today) risks.push({ ...base, code: 'late-delivery', level: 'high', date: d, reason: `The expected delivery date passed ${daysBetween(d, today)} day(s) ago and the order is not delivered.`, action: 'Contact the supplier for a new date and inform the customer.' });
      }
      if (t.status === 'placed') {
        const d = day(t.deliveryDate);
        if (d && daysBetween(today, d) <= SOON_DAYS) risks.push({ ...base, code: 'unconfirmed-soon', level: 'medium', date: d, reason: `The supplier has not confirmed the order and delivery is due within ${SOON_DAYS} days.`, action: 'Remind the supplier, or suggest another supplier to the customer.' });
      }
    } else {
      if (t.status === 'delivered' || t.status === 'overdue') {
        const d = day(t.endDate);
        if (!d) risks.push({ ...base, code: 'missing-date', level: 'low', reason: 'The rental has no end date.', action: 'Ask the supplier to confirm the rental period.' });
        else if (d < today || t.status === 'overdue') risks.push({ ...base, code: 'overdue-return', level: 'high', date: d, reason: 'The rental period ended and the equipment is not returned.', action: 'Contact the customer to arrange the return pickup.' });
      }
      if (t.status === 'pending') {
        const d = day(t.date);
        if (!d) risks.push({ ...base, code: 'missing-date', level: 'low', reason: 'The rental request has no start date.', action: 'Ask the customer to confirm the dates.' });
        else if (daysBetween(today, d) <= SOON_DAYS) risks.push({ ...base, code: 'unconfirmed-soon', level: 'medium', date: d, reason: `The supplier has not approved the rental and it starts within ${SOON_DAYS} days.`, action: 'Remind the supplier, or suggest another supplier to the customer.' });
      }
    }
  }

  for (const b of bookings) {
    if (b.status !== 'pending') continue;
    const base = { kind: 'booking', id: String(b.id), label: b.bookingNumber || String(b.id) } as const;
    const d = day(b.schedule?.date);
    if (!d) risks.push({ ...base, code: 'missing-date', level: 'low', reason: 'The booking request has no date.', action: 'Ask the customer to confirm the date.' });
    else if (daysBetween(today, d) <= SOON_DAYS) risks.push({ ...base, code: 'booking-unconfirmed-soon', level: d < today ? 'high' : 'medium', date: d, reason: `The provider has not confirmed the booking and the date is within ${SOON_DAYS} days.`, action: 'Remind the provider, or suggest another provider to the customer.' });
  }

  for (const s of shipments) {
    if (s['recordType'] !== 'shipment') continue;
    const status = String(s['status'] ?? '');
    const base = { kind: 'shipment', id: String(s['id'] ?? ''), label: String(s['shipmentNumber'] || s['id'] || '') } as const;
    const exception = s['exception'] as { reason?: string; resolved?: boolean } | null | undefined;
    if (exception?.reason && exception.resolved !== true) {
      risks.push({ ...base, code: 'delivery-exception', level: 'high', reason: 'The delivery provider reported a problem that is not resolved.', action: 'Review the exception on the admin delivery page and agree a new plan with the provider.' });
      continue;
    }
    if (status === 'pending') {
      const created = day(String(s['createdAt'] ?? ''));
      if (!created) risks.push({ ...base, code: 'missing-date', level: 'low', reason: 'The shipment has no creation date.', action: 'Ask the delivery provider to confirm the shipment.' });
      else if (daysBetween(created, today) >= SHIPMENT_WAIT_DAYS) risks.push({ ...base, code: 'shipment-waiting', level: 'medium', date: created, reason: `No vehicle or driver has been assigned for ${SHIPMENT_WAIT_DAYS} days or more.`, action: 'Ask the delivery provider to assign a driver, or the supplier to use another active contract.' });
    }
  }

  return risks.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || (a.date ?? '9999').localeCompare(b.date ?? '9999'));
}

export function riskCounts(risks: readonly RiskItem[]): Record<RiskLevel, number> {
  return {
    high: risks.filter((r) => r.level === 'high').length,
    medium: risks.filter((r) => r.level === 'medium').length,
    low: risks.filter((r) => r.level === 'low').length,
  };
}

/** Prompt for the optional AI summary: only the computed list, no personal data, no tools. */
export function riskPrompt(risks: readonly RiskItem[]): string {
  const lines = risks.slice(0, 20).map((r) => `- [${r.level}] ${r.kind} ${r.label}: ${r.reason} Proposed: ${r.action}`);
  return [
    'You are helping a marketplace admin read a risk list. The list below was computed from verified records.',
    'Summarize the main risks in at most 5 short bullet points and suggest which to handle first.',
    'Do not add risks that are not in the list. Do not promise refunds, cancellations or account actions.',
    '',
    ...lines,
  ].join('\n');
}
