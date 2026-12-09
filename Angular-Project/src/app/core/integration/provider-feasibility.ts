/**
 * SP33: the provider's view of whether a requested event is feasible for its service. It receives ONLY the fields the check needs
 * (date, times, guests, city, event type) and the provider's own service settings; never the customer's name, contact, budget or
 * other event details. Each check says ok, problem or unknown; an unknown is never shown as fine.
 */
export interface FeasibilityRequest {
  date: string;
  startTime: string;
  endTime: string;
  guests: number;
  city: string;
  eventType: string;
}

export interface FeasibilityService {
  coverage?: { cities?: string[] } | null;
  availability?: { leadTimeDays?: number; blockedDates?: string[]; openingHours?: { from: string; to: string } } | null;
  venue?: { capacity?: { min: number; max: number } } | null;
  catering?: { minGuests?: number; maxGuests?: number } | null;
}

export interface FeasibilityCheck {
  key: 'lead_time' | 'blocked_date' | 'coverage' | 'capacity' | 'hours' | 'calendar';
  result: 'ok' | 'problem' | 'unknown';
  detail: string;
}

/** The only booking fields passed to the feasibility view. */
export function feasibilityRequestOf(b: { schedule: { date: string; startTime: string; endTime: string }; guests: number; location: { city: string }; eventType: string }): FeasibilityRequest {
  return { date: b.schedule.date, startTime: b.schedule.startTime, endTime: b.schedule.endTime, guests: b.guests, city: b.location.city, eventType: b.eventType };
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const norm = (s: string) => s.trim().toLowerCase();

export function providerFeasibility(r: FeasibilityRequest, s: FeasibilityService, today: string, calendarFree: boolean | null): FeasibilityCheck[] {
  const out: FeasibilityCheck[] = [];
  const lead = s.availability?.leadTimeDays;
  if (typeof lead === 'number' && lead >= 0) {
    const gap = days(today, r.date);
    out.push(gap >= lead ? { key: 'lead_time', result: 'ok', detail: `${gap} days before the event (needs ${lead})` } : { key: 'lead_time', result: 'problem', detail: `Only ${gap} days before the event; the service needs ${lead}` });
  } else out.push({ key: 'lead_time', result: 'unknown', detail: 'No lead time is set on the service' });

  out.push((s.availability?.blockedDates ?? []).includes(r.date) ? { key: 'blocked_date', result: 'problem', detail: 'The date is blocked on the service' } : { key: 'blocked_date', result: 'ok', detail: 'The date is not blocked' });

  const cities = s.coverage?.cities ?? [];
  if (!cities.length) out.push({ key: 'coverage', result: 'unknown', detail: 'No coverage cities are set on the service' });
  else out.push(cities.some((c) => norm(c) === norm(r.city)) ? { key: 'coverage', result: 'ok', detail: `${r.city} is covered` } : { key: 'coverage', result: 'problem', detail: `${r.city} is outside the coverage cities` });

  const min = s.venue?.capacity?.min ?? s.catering?.minGuests;
  const max = s.venue?.capacity?.max ?? s.catering?.maxGuests;
  if (typeof min !== 'number' && typeof max !== 'number') out.push({ key: 'capacity', result: 'unknown', detail: 'No guest limits are set on the service' });
  else if ((typeof min === 'number' && r.guests < min) || (typeof max === 'number' && r.guests > max)) out.push({ key: 'capacity', result: 'problem', detail: `${r.guests} guests is outside ${min ?? 0}–${max ?? '∞'}` });
  else out.push({ key: 'capacity', result: 'ok', detail: `${r.guests} guests fits ${min ?? 0}–${max ?? '∞'}` });

  const hours = s.availability?.openingHours;
  if (!hours?.from || !hours?.to) out.push({ key: 'hours', result: 'unknown', detail: 'No working hours are set on the service' });
  else out.push(r.startTime >= hours.from && r.endTime <= hours.to ? { key: 'hours', result: 'ok', detail: `Within ${hours.from}–${hours.to}` } : { key: 'hours', result: 'problem', detail: `Outside working hours ${hours.from}–${hours.to}` });

  out.push(calendarFree === null ? { key: 'calendar', result: 'unknown', detail: 'The calendar could not be checked' } : calendarFree ? { key: 'calendar', result: 'ok', detail: 'No clashing booking' } : { key: 'calendar', result: 'problem', detail: 'Another booking clashes with this time' });
  return out;
}

export const feasible = (checks: readonly FeasibilityCheck[]): 'feasible' | 'not_feasible' | 'needs_review' =>
  checks.some((c) => c.result === 'problem') ? 'not_feasible' : checks.some((c) => c.result === 'unknown') ? 'needs_review' : 'feasible';
