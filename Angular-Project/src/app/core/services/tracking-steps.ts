import type { BookingRecord } from '../models/booking.model';
import type { DeliveryShipment, DeliveryStatus } from '../../members/dana/delivery/delivery-rules';

/** One row of a Tracking Timeline (the SERV-10 design): a checkmark/dot plus its label, shown as done, the current
 * step, or still upcoming. `at` and `note` are filled in only when the underlying record actually recorded them -
 * never invented. */
export interface TrackingStep {
  label: string;
  state: 'done' | 'current' | 'upcoming';
  description?: string;
  at?: string;
  note?: string;
}

/**
 * Booking Requests tracking timeline, moved here so Service Provider Bookings, Hire Delivery and Delivery
 * Management can all use the one <app-tracking-timeline>. Over the existing status + execution.status only - no
 * new states. Timestamps come from the booking's own statusHistory / execution.history when recorded there.
 */
export function bookingTrackingSteps(booking: BookingRecord): TrackingStep[] {
  const historyAt = (status: string) => booking.statusHistory.find((h) => h.status === status);
  const submittedAt = booking.statusHistory[0]?.at;
  if (booking.status === 'rejected' || booking.status === 'cancelled') {
    const terminal = historyAt(booking.status);
    return [
      { label: 'Booking request submitted', state: 'done', at: submittedAt },
      { label: 'Request reviewed', state: 'done' },
      { label: booking.status === 'rejected' ? 'Rejected' : 'Cancelled', state: 'current', at: terminal?.at, note: terminal?.note || undefined },
    ];
  }
  const reviewed = booking.status !== 'pending';
  const confirmed = booking.status === 'confirmed' || booking.status === 'completed';
  const execStatus = booking.execution?.status;
  const executing = execStatus === 'in_progress' || execStatus === 'awaiting_customer' || execStatus === 'disputed' || execStatus === 'completed';
  const done = booking.status === 'completed';
  const stage = (isDone: boolean, isCurrent: boolean): 'done' | 'current' | 'upcoming' => isDone ? 'done' : isCurrent ? 'current' : 'upcoming';
  const executionStart = booking.execution?.history.find((h) => h.status === 'in_progress');
  const executionDone = booking.execution?.history.find((h) => h.status === 'completed');
  return [
    { label: 'Booking request submitted', state: 'done', at: submittedAt },
    { label: 'Request reviewed', state: stage(reviewed, !reviewed) },
    { label: 'Booking confirmed', state: stage(confirmed, reviewed && !confirmed), at: historyAt('confirmed')?.at },
    { label: 'Service execution', state: stage(executing || done, confirmed && !executing && !done), at: executionStart?.at, note: executionStart?.note || undefined },
    { label: 'Completed', state: stage(done, executing && !done), at: executionDone?.at ?? historyAt('completed')?.at, note: executionDone?.note || undefined },
  ];
}

const DELIVERY_ORDER: readonly DeliveryStatus[] = ['pending', 'assigned', 'picked_up', 'in_transit', 'delivered'];
const DELIVERY_LABEL: Record<DeliveryStatus, string> = {
  pending: 'Pending', assigned: 'Assigned', picked_up: 'Picked Up', in_transit: 'In Transit', delivered: 'Delivered', failed: 'Failed', cancelled: 'Cancelled',
};
const DELIVERY_DESCRIPTION: Record<DeliveryStatus, string> = {
  pending: 'Shipment requested by the supplier.', assigned: 'Driver and vehicle assigned.', picked_up: 'Equipment collected from the supplier.',
  in_transit: 'On the way to the customer.', delivered: 'Delivered successfully to the customer.', failed: 'Delivery exception reported.', cancelled: 'Shipment cancelled.',
};

/** One shipment leg's tracking timeline, for Hire Delivery and Delivery Management, over the existing DeliveryStatus
 * progression and trackingHistory - no new states, no new fields. */
function noteOf(entry: { note: string; location: { city?: string } | null } | undefined): string | undefined {
  if (!entry) return undefined;
  return [entry.note || '', entry.location?.city ? `(${entry.location.city})` : ''].filter(Boolean).join(' ') || undefined;
}

export function shipmentTrackingSteps(shipment: DeliveryShipment): TrackingStep[] {
  const historyAt = (status: string) => shipment.trackingHistory.find((h) => h.status === status);
  if (shipment.status === 'failed' || shipment.status === 'cancelled') {
    const passed = DELIVERY_ORDER.slice(0, DELIVERY_ORDER.indexOf(shipment.trackingHistory.at(-2)?.status as DeliveryStatus ?? 'pending') + 1);
    const terminal = historyAt(shipment.status);
    return [
      ...passed.map((s): TrackingStep => ({ label: DELIVERY_LABEL[s], state: 'done', description: DELIVERY_DESCRIPTION[s], at: historyAt(s)?.at, note: noteOf(historyAt(s)) })),
      { label: DELIVERY_LABEL[shipment.status], state: 'current', description: DELIVERY_DESCRIPTION[shipment.status], at: terminal?.at, note: noteOf(terminal) },
    ];
  }
  const currentIndex = DELIVERY_ORDER.indexOf(shipment.status);
  return DELIVERY_ORDER.map((stage, index): TrackingStep => {
    const entry = historyAt(stage);
    const state: TrackingStep['state'] = index < currentIndex ? 'done' : index === currentIndex ? (stage === 'delivered' ? 'done' : 'current') : 'upcoming';
    return { label: DELIVERY_LABEL[stage], state, description: DELIVERY_DESCRIPTION[stage], at: entry?.at, note: noteOf(entry) };
  });
}
