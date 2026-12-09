export function bookingEventLink(eventId: string | null): { eventId?: string } {
  return eventId ? { eventId } : {};
}

export function filterBookingsByEvent<T extends { eventId?: string | null }>(records: readonly T[], eventId: string): T[] {
  return eventId ? records.filter((record) => record.eventId === eventId) : [];
}
