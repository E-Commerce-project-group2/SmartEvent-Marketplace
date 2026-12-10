export interface VenueDateBooking {
  serviceId: string;
  schedule: { date: string };
  status: string;
}

/** Date-only search conservatively blocks the full day for every pending or confirmed booking. */
export function hasBlockingBooking(serviceId: string, date: string, bookings: readonly VenueDateBooking[]): boolean {
  return bookings.some((booking) => booking.serviceId === serviceId
    && booking.schedule.date === date
    && (booking.status === 'pending' || booking.status === 'confirmed'));
}
