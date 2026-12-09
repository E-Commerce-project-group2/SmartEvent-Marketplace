import type { AvailabilityPeriods } from '../models/product.model';

/**
 * PROD-01 availability periods (brief 3.1, decision 28): the company says when equipment can be rented and which days it keeps back.
 * `from` and `to` are the first and last day it may be rented; the return date of a rental may be the `to` day. A blocked period
 * (inclusive) cannot overlap the nights of a rental; a rental may end on the first blocked day (back-to-back is allowed, as between
 * rentals). A product without periods is not limited. Dates are YYYY-MM-DD strings, compared as text, so no time zone enters.
 */
export const MAX_BLOCKED = 10;
export const MAX_REASON_LENGTH = 80;
/** Decision 28: highest preparation buffer a company can enter (a validation bound, same as MAX_BUFFER_DAYS in equipment-calendar.ts). */
export const MAX_BUFFER = 30;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const valid = (value: string): boolean => DATE.test(value) && Number.isFinite(Date.parse(value));

/** Reads whatever MockAPI returns into the block, or null when the product has no usable periods. */
export function readPeriods(raw: unknown): AvailabilityPeriods | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<AvailabilityPeriods>;
  const from = typeof value.from === 'string' && valid(value.from) ? value.from : null;
  const to = typeof value.to === 'string' && valid(value.to) ? value.to : null;
  const blocked = (Array.isArray(value.blocked) ? value.blocked : [])
    .filter((b) => b && typeof b.from === 'string' && typeof b.to === 'string' && valid(b.from) && valid(b.to))
    .map((b) => ({ from: b.from, to: b.to, reason: typeof b.reason === 'string' ? b.reason : '' }));
  const buffer = Number(value.bufferDays);
  const bufferDays = Number.isInteger(buffer) && buffer > 0 && buffer <= MAX_BUFFER ? buffer : 0;
  return from || to || blocked.length || bufferDays ? { from, to, blocked, ...(bufferDays ? { bufferDays } : {}) } : null;
}

/** One message per problem in what the company typed; an empty list means it can be saved. */
export function periodsErrors(periods: AvailabilityPeriods | null): string[] {
  if (!periods) return [];
  const errors: string[] = [];
  if (periods.from && !valid(periods.from)) errors.push('The first day is not a valid date.');
  if (periods.to && !valid(periods.to)) errors.push('The last day is not a valid date.');
  if (periods.from && periods.to && valid(periods.from) && valid(periods.to) && periods.to < periods.from) errors.push('The last day must not be before the first day.');
  if (periods.bufferDays !== undefined && periods.bufferDays !== null && (!Number.isInteger(periods.bufferDays) || periods.bufferDays < 0 || periods.bufferDays > MAX_BUFFER)) {
    errors.push(`Preparation days must be a whole number from 0 to ${MAX_BUFFER}.`);
  }
  if (periods.blocked.length > MAX_BLOCKED) errors.push(`Use at most ${MAX_BLOCKED} blocked periods.`);
  periods.blocked.forEach((b, i) => {
    const n = i + 1;
    if (!valid(b.from) || !valid(b.to)) errors.push(`Blocked period ${n}: enter both dates.`);
    else if (b.to < b.from) errors.push(`Blocked period ${n}: the end must not be before the start.`);
    if (b.reason.length > MAX_REASON_LENGTH) errors.push(`Blocked period ${n}: keep the reason within ${MAX_REASON_LENGTH} characters.`);
  });
  return errors;
}

/** What is saved: periods without any limit become null; blocked periods are sorted by date; empty reasons are trimmed. */
export function cleanPeriods(periods: AvailabilityPeriods | null): AvailabilityPeriods | null {
  if (!periods) return null;
  const blocked = periods.blocked.map((b) => ({ from: b.from, to: b.to, reason: b.reason.trim() })).sort((a, b) => a.from.localeCompare(b.from));
  const from = periods.from || null;
  const to = periods.to || null;
  const bufferDays = Number.isInteger(periods.bufferDays) && (periods.bufferDays as number) > 0 ? periods.bufferDays : 0;
  return from || to || blocked.length || bufferDays ? { from, to, blocked, ...(bufferDays ? { bufferDays } : {}) } : null;
}

/** Why a rental from `start` to `end` is outside the periods, or '' when it fits (or the product has none). */
export function periodError(periods: AvailabilityPeriods | null | undefined, start: string, end: string): string {
  const p = readPeriods(periods);
  if (!p || !valid(start) || !valid(end)) return '';
  if (p.from && start < p.from) return `This equipment can be rented from ${p.from}.`;
  if (p.to && end > p.to) return `This equipment can be rented until ${p.to}.`;
  const hit = p.blocked.find((b) => start <= b.to && end > b.from);
  if (hit) return `Not available from ${hit.from} to ${hit.to}${hit.reason ? ` (${hit.reason})` : ''}.`;
  return '';
}

/** True when a one-night rental starting on `date` fits (used by the date filter of the product list). */
export function periodAllowsDate(periods: AvailabilityPeriods | null | undefined, date: string): boolean {
  if (!valid(date)) return false;
  const next = new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
  return periodError(periods, date, next) === '';
}

/** Short lines for Product Details and the owner's list, for example "Rentable from 2026-12-01 until 2027-03-31". */
export function describePeriods(periods: AvailabilityPeriods | null | undefined): string[] {
  const p = readPeriods(periods);
  if (!p) return [];
  const lines: string[] = [];
  if (p.from && p.to) lines.push(`Available to rent from ${p.from} until ${p.to}.`);
  else if (p.from) lines.push(`Available to rent from ${p.from}.`);
  else if (p.to) lines.push(`Available to rent until ${p.to}.`);
  for (const b of p.blocked) lines.push(`Not available ${b.from === b.to ? b.from : `${b.from} to ${b.to}`}${b.reason ? ` (${b.reason})` : ''}.`);
  return lines;
}
