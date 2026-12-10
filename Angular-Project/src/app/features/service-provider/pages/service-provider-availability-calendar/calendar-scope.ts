export interface CalendarServiceScope {
  id: string;
  companyId: string;
  status: string;
}

export interface CalendarBookingScope {
  id: string;
  companyId: string;
  serviceId: string;
}

function sameId(left: string | number, right: string | number): boolean {
  return String(left) === String(right);
}

export function scopeCalendarServices<T extends CalendarServiceScope>(services: readonly T[], companyId: string): T[] {
  if (!companyId.trim()) return [];
  return services.filter((service) => sameId(service.companyId, companyId) && service.status === 'published');
}

export function scopeCalendarBookings<T extends CalendarBookingScope>(
  bookings: readonly T[], companyId: string, services: readonly CalendarServiceScope[],
): T[] {
  if (!companyId.trim()) return [];
  const serviceIds = new Set(scopeCalendarServices(services, companyId).map((service) => service.id));
  return bookings.filter((booking) => sameId(booking.companyId, companyId) && serviceIds.has(booking.serviceId));
}

export function canUpdateCalendarService(service: CalendarServiceScope | undefined, companyId: string): boolean {
  return !!companyId.trim() && !!service && sameId(service.companyId, companyId);
}
