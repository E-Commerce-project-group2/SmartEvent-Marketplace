import type { BookingRecord } from '../models/booking.model';
import type { ServiceRecord } from '../models/service.model';

export interface BookingCandidate {
  date: string;
  startTime: string;
  endTime: string;
  guests: number;
}

export interface BookingAvailabilityResult {
  available: boolean;
  reason: string;
}

const available = (): BookingAvailabilityResult => ({ available: true, reason: '' });
const unavailable = (reason: string): BookingAvailabilityResult => ({ available: false, reason });

function minutes(time: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  return hours < 24 && mins < 60 ? hours * 60 + mins : null;
}

function addDays(date: string, days: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const value = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(value.getTime()) || value.toISOString().slice(0, 10) !== date) return null;
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Client-side educational check only; MockAPI cannot reserve the time atomically. */
export function checkBookingAvailability(
  service: ServiceRecord,
  candidate: BookingCandidate,
  bookings: readonly BookingRecord[],
  today: string,
  ignoreBookingId = '',
): BookingAvailabilityResult {
  const start = minutes(candidate.startTime);
  const end = minutes(candidate.endTime);
  if (start === null || end === null || start >= end) return unavailable('Choose a valid start and end time.');
  if (!Number.isInteger(candidate.guests) || candidate.guests < 1) return unavailable('Enter a valid guest count.');

  const earliestDate = addDays(today, Math.max(0, service.availability.leadTimeDays));
  if (!earliestDate || !addDays(candidate.date, 0) || candidate.date < earliestDate) {
    return unavailable('This date does not meet the provider’s required lead time.');
  }
  if (service.availability.blockedDates.includes(candidate.date)) {
    return unavailable('The provider is unavailable on this date. Choose another date.');
  }

  const hours = service.availability.openingHours;
  if (hours) {
    const opens = minutes(hours.from);
    const closes = minutes(hours.to);
    if (opens === null || closes === null || start < opens || end > closes) {
      return unavailable('The requested time is outside the provider’s opening hours. Choose a time the provider can serve, or choose another provider.');
    }
  }

  const minimumGuests = service.venue?.capacity.min ?? service.catering?.minGuests;
  const maximumGuests = service.venue?.capacity.max ?? service.catering?.maxGuests;
  if ((minimumGuests !== undefined && candidate.guests < minimumGuests)
    || (maximumGuests !== undefined && candidate.guests > maximumGuests)) {
    return unavailable('The guest count is outside this service’s capacity.');
  }

  const overlaps = bookings.some((booking) => {
    if (booking.id === ignoreBookingId || booking.serviceId !== service.id || booking.schedule.date !== candidate.date) return false;
    if (booking.status !== 'pending' && booking.status !== 'confirmed') return false;
    const bookedStart = minutes(booking.schedule.startTime);
    const bookedEnd = minutes(booking.schedule.endTime);
    return bookedStart !== null && bookedEnd !== null && start < bookedEnd && bookedStart < end;
  });
  return overlaps
    ? unavailable('This service already has a booking during that time. Choose another time.')
    : available();
}
