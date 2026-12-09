import type { BookingRecord, BookingRescheduleRequest, BookingSchedule } from '../models/booking.model';

export type BookingReschedulePatch = Pick<BookingRecord, 'rescheduleRequest' | 'rescheduleHistory'> & Partial<Pick<BookingRecord, 'schedule'>>;

export function hasSameDuration(current: BookingSchedule, proposed: BookingSchedule): boolean {
  const duration = (schedule: BookingSchedule) => {
    const parse = (value: string) => {
      const match = /^(\d{2}):(\d{2})$/.exec(value);
      if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
      return Number(match[1]) * 60 + Number(match[2]);
    };
    const start = parse(schedule.startTime);
    const end = parse(schedule.endTime);
    return start === null || end === null || start >= end ? null : end - start;
  };
  const currentDuration = duration(current);
  return currentDuration !== null && currentDuration === duration(proposed);
}

export function prepareRescheduleRequest(
  booking: BookingRecord,
  requesterUserId: string,
  proposedSchedule: BookingSchedule,
  requestId: string,
  requestedAt: string,
): BookingReschedulePatch | null {
  if (booking.customerId !== requesterUserId || booking.status !== 'confirmed') return null;
  if (booking.rescheduleRequest?.status === 'pending') return null;
  if (booking.schedule.date === proposedSchedule.date && booking.schedule.startTime === proposedSchedule.startTime && booking.schedule.endTime === proposedSchedule.endTime) return null;
  const request: BookingRescheduleRequest = { id: requestId, proposedSchedule, requestedAt, requestedByUserId: requesterUserId, status: 'pending' };
  return { rescheduleRequest: request, rescheduleHistory: [...(booking.rescheduleHistory ?? []), request] };
}

export function prepareRescheduleDecision(
  booking: BookingRecord,
  companyId: string,
  accepted: boolean,
  responderUserId: string,
  respondedAt: string,
  note = '',
): BookingReschedulePatch | null {
  const request = booking.rescheduleRequest;
  if (booking.companyId !== companyId || booking.status !== 'confirmed' || request?.status !== 'pending') return null;
  const resolved: BookingRescheduleRequest = {
    ...request,
    status: accepted ? 'accepted' : 'rejected',
    respondedAt,
    respondedByUserId: responderUserId,
    ...(note.trim() ? { note: note.trim() } : {}),
  };
  const history = booking.rescheduleHistory ?? [];
  const updatedHistory = history.some((item) => item.id === request.id)
    ? history.map((item) => item.id === request.id ? resolved : item)
    : [...history, resolved];
  return {
    ...(accepted ? { schedule: request.proposedSchedule } : {}),
    rescheduleRequest: resolved,
    rescheduleHistory: updatedHistory,
  };
}
