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

export type BookingExecutionStatus = 'setup' | 'in_progress' | 'awaiting_customer' | 'completed' | 'disputed';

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
  createdAt: string;
}
