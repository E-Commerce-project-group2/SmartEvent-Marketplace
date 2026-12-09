import { Component, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import type { NgForm } from '@angular/forms';
import { AuthService } from '../../../../../core/auth/auth.service';
import { EVENT_TYPES, exceedsPlannedBudget, formatEventDate, getEventRole, isValidEventDate, isValidEventTimeRange, isValidVenuePhotoUrl } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-my-events',
  standalone: false,
  templateUrl: './my-events.component.html',
  styleUrls: ['./my-events.component.css'],
})
export class MyEventsComponent implements OnInit {
  private readonly eventService = inject(EventService);
  readonly auth = inject(AuthService);
  readonly events = signal<EventModel[]>([]);
  readonly eventTypes = EVENT_TYPES;

  selectedEventId = '';
  editingEvent: EventModel | null = null;

  get selectedEvent(): EventModel | undefined {
    const events = this.events();
    return events.find((event) => event.id === this.selectedEventId) ?? events[0];
  }

  selectEvent(id: string): void {
    if (this.events().some((event) => event.id === id)) this.selectedEventId = id;
  }

  loading = false;
  busy = false;
  loadError = '';
  actionError = '';
  editError = '';
  successMessage = '';

  ngOnInit(): void {
    this.loadEvents();
  }

  loadEvents(): void {
    const user = this.auth.user();
    if (user?.role !== 'customer') return;

    this.loading = true;
    this.loadError = '';
    this.eventService.getAccessibleEvents(user.id).subscribe({
      next: (events) => {
        this.events.set(events);
        this.loading = false;
      },
      error: () => {
        this.loadError = 'Could not load your events. Please try again.';
        this.loading = false;
      },
    });
  }

  canEditEvent(event: EventModel): boolean {
    const user = this.auth.user();
    if (user?.role !== 'customer') return false;

    const role = getEventRole(event, user.id);
    return role === 'owner' || role === 'editor';
  }

  editEvent(event: EventModel): void {
    if (!this.canEditEvent(event)) return;
    this.actionError = '';
    this.editError = '';
    this.successMessage = '';
    this.editingEvent = {
      ...event,
      venue: { ...event.venue },
      budget: { ...event.budget },
    };
  }

  saveEvent(form: NgForm, event: EventModel): void {
    if (this.busy) return;

    this.editError = '';
    const original = this.events().find((item) => item.id === event.id);
    const user = this.auth.user();
    if (user?.role !== 'customer' || !original || !this.canEditEvent(original)) {
      this.editError = 'This event is no longer available to edit.';
      return;
    }

    if (form.invalid || !EVENT_TYPES.includes(event.type) || !event.name.trim() ||
        !event.venue.address.trim() || !event.description.trim() ||
        !isValidVenuePhotoUrl(event.venue.photoUrl)) {
      this.editError = 'Complete the required fields and check the venue photo URL.';
      return;
    }

    if (!isValidEventDate(event.date) || !isValidEventTimeRange(event.startTime, event.endTime)) {
      this.editError = 'Enter a valid date and an end time after the start time.';
      return;
    }

    if (event.date !== original.date && event.date < formatEventDate(new Date())) {
      this.editError = 'Choose today or a future date when rescheduling.';
      return;
    }

    if (event.schedule.some((item) => item.start < event.startTime || item.end > event.endTime)) {
      this.editError = 'Adjust the schedule in Event Details before shortening the event times.';
      return;
    }

    if (!Number.isInteger(event.attendees) || event.attendees < 1 ||
        !Number.isFinite(event.budget.total) || event.budget.total < 0) {
      this.editError = 'Enter a whole number of attendees and a valid budget.';
      return;
    }

    if (exceedsPlannedBudget(event.budget)) {
      this.editError = 'The planned total cannot be lower than the category allocations. Adjust the allocations in Event Details.';
      return;
    }

    this.busy = true;
    this.eventService.updateEvent(event).subscribe({
      next: (updated) => {
        this.events.update((events) => events.map((item) => item.id === updated.id ? updated : item));
        this.editingEvent = null;
        this.successMessage = 'Event updated.';
        this.busy = false;
      },
      error: () => {
        this.editError = 'Could not save your changes. Please try again.';
        this.busy = false;
      },
    });
  }

  deleteEvent(event: EventModel): void {
    const user = this.auth.user();
    if (user?.role !== 'customer' || event.userId !== user.id) return;
    if (this.busy || !confirm('Delete "' + event.name + '"?')) return;

    this.actionError = '';
    this.successMessage = '';
    this.busy = true;
    this.eventService.deleteEvent(event.id).subscribe({
      next: () => {
        this.events.update((events) => events.filter((item) => item.id !== event.id));
        this.successMessage = 'Event deleted.';
        this.busy = false;
      },
      error: () => {
        this.actionError = 'Could not delete this event. Please try again.';
        this.busy = false;
      },
    });
  }
}
