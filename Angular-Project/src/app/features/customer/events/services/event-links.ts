import { InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';

// The fields used by Event Details. Team services map their records to these display values.
export interface EventLinkedRecord {
  id: string;
  name: string;
  status: string;
  // Confirmed amount counted toward actual spending. Omit if it is unavailable.
  spendJod?: number;
  venueAddress?: string;
  items?: { name: string; quantity: number }[];
  quantity?: number;
  scheduledOn?: string;
  delivery?: {
    method: string;
    scheduledOn?: string;
    completedOn?: string;
    returnOn?: string;
    returnedOn?: string;
  };
  supplier?: { id: string; name: string };
}

export interface EventLinks {
  orders: EventLinkedRecord[];
  rentals: EventLinkedRecord[];
  bookings: EventLinkedRecord[];
}

export interface EventLinksSource {
  getByEvent(eventId: string): Observable<EventLinks>;
}

export const EVENT_LINKS_SOURCE = new InjectionToken<EventLinksSource>('Event links source');
