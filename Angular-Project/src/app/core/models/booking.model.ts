import type { ServiceType } from './service.model';

export type BookingStatus = 'pending' | 'confirmed' | 'rejected' | 'completed' | 'cancelled' | string;

export interface BookingSchedule {
  date: string;
  startTime: string;
  endTime: string;
}

export interface BookingRescheduleRequest {
  id: string;
  proposedSchedule: BookingSchedule;
  requestedAt: string;
  requestedByUserId: string;
  status: 'pending' | 'accepted' | 'rejected';
  respondedAt?: string;
  respondedByUserId?: string;
  note?: string;
}

export type BookingExecutionStatus = 'setup' | 'in_progress' | 'awaiting_customer' | 'completed';

export interface BookingExecutionEntry {
  status: BookingExecutionStatus;
  at: string;
  byUserId: string;
  note: string;
  evidenceUrls: string[];
}

export interface BookingExecution {
  status: BookingExecutionStatus;
  updatedAt: string;
  history: BookingExecutionEntry[];
}

export interface BookingRecord {
  id: string;
  bookingNumber: string;
  customerId: string;
  companyId: string;
  serviceId: string;
  serviceType: ServiceType;
  eventId?: string | null;
  serviceSnapshot: { name: string };
  eventType: string;
  schedule: BookingSchedule;
  rescheduleRequest?: BookingRescheduleRequest | null;
  rescheduleHistory?: BookingRescheduleRequest[];
  execution?: BookingExecution | null;
  guests: number;
  package: { id: string; name: string };
  menuSelection: { menuItemId: string; name: string; pricePerPerson: number }[];
  location: { address: string; city: string };
  notes: string;
  pricing: { base: number; extras: { name: string; price: number }[]; total: number; currency: string };
  status: BookingStatus;
  statusHistory: { status: BookingStatus; at: string; byUserId: string; note: string }[];
  paymentId: string | null;
  /** Decision 10: set on bookings created after the decision; such a booking is paid (mock) before its execution starts. */
  paymentRequired?: boolean;
  /** SP38: design concept versions shared by the provider and answered by the customer. */
  concepts?: import('../integration/concept-exchange').ConceptVersion[];
  /** Decision 10: the mock payment of the accepted booking (no card data). */
  payment?: import('../integration/service-payment').BookingPayment | null;
  /** Optional: the checkout that sent this request together with equipment (same id as its orders, rentals and master order). */
  checkoutId?: string | null;
  /** Set when the booking was created from an accepted supplier quote (Quote requests): both ids are needed to match the quote, so the budget counts it once. */
  rfqId?: string | null;
  acceptedQuoteId?: string | null;
  /** Optional category steps (core/integration/category-milestones.ts). */
  milestones?: { code: string; doneAt: string; byUserId: string; note: string }[];
  createdAt: string;
}
