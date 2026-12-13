import { imageFileToDataUrl } from '../../../../../core/auth/image-upload';
import { afterNextRender, Component, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import type { OnInit } from '@angular/core';
import type { NgForm } from '@angular/forms';
import { NotificationService } from '../../../../../core/data/notification.service';
import { BookingService } from '../../../../../core/services/booking.service';
import type { BookingRecord } from '../../../../../core/models/booking.model';
import { AuthService } from '../../../../../core/auth/auth.service';
import { EVENT_TYPES, exceedsPlannedBudget, formatEventDate, getEventRole, isValidEventDate, isValidEventTimeRange, isValidVenuePhotoUrl } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-my-events',
  standalone: false,
  templateUrl: './my-events.component.html',
  styleUrls: ['./my-events.component.css', '../event-page-theme.css'],
})
export class MyEventsComponent implements OnInit {
  private readonly injector = inject(Injector);
  private readonly editPanel = viewChild<ElementRef<HTMLFormElement>>('editPanel');
  private readonly eventService = inject(EventService);
  private readonly bookingService = inject(BookingService);
  private readonly notifications = inject(NotificationService);
  readonly auth = inject(AuthService);
  readonly events = signal<EventModel[]>([]);
  readonly eventTypes = EVENT_TYPES;

  selectedEventId = '';
  editingEvent: EventModel | null = null;
  replanReview: { original: EventModel; bookings: BookingRecord[] } | null = null;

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

  photoLoading = false;
  photoError = '';

  async chooseVenuePhoto(input: HTMLInputElement, event: EventModel): Promise<void> {
    const file = input.files?.[0];
    if (!file || this.photoLoading) return;
    this.photoLoading = true;
    this.photoError = '';
    try {
      event.venue.photoUrl = await imageFileToDataUrl(file, 'cover');
    } catch (error) {
      this.photoError = error instanceof Error ? error.message : 'Could not read the venue photo.';
    } finally {
      this.photoLoading = false;
      input.value = '';
    }
  }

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
        this.events.set([...events].sort((a, b) =>
          (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)));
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
    this.replanReview = null;
    this.photoError = '';
    this.editingEvent = {
      ...event,
      venue: { ...event.venue },
      budget: { ...event.budget },
    };
    afterNextRender(() => {
      const panel = this.editPanel()?.nativeElement;
      panel?.focus({ preventScroll: true });
      panel?.scrollIntoView({ block: 'start' });
    }, { injector: this.injector });
  }

  async saveEvent(form: NgForm, event: EventModel): Promise<void> {
    if (this.busy || this.replanReview || this.photoLoading) return;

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
      this.editError = 'Complete the required event fields.';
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

    if (this.hasPlanChanges(original, event)) {
      this.busy = true;
      try {
        const bookings = await this.bookingService.getByEvent(event.id);
        this.replanReview = {
          original,
          bookings: bookings.filter(booking => booking.status === 'confirmed'),
        };
      } catch {
        this.editError = 'Could not check the linked bookings. Try reviewing the changes again.';
      } finally {
        this.busy = false;
      }
      return;
    }

    this.updateEvent(event, original);
  }

  hasPlanChanges(original: EventModel, draft: EventModel): boolean {
    return this.hasTimingChanges(original, draft) || original.attendees !== draft.attendees ||
      original.budget.total !== draft.budget.total;
  }

  private hasTimingChanges(original: EventModel, updated: EventModel): boolean {
    return original.date !== updated.date || original.startTime !== updated.startTime ||
      original.endTime !== updated.endTime;
  }

  bookingNeedsReview(booking: BookingRecord, event: EventModel): boolean {
    const schedule = booking.schedule;
    return !schedule || schedule.date !== event.date ||
      schedule.startTime < event.startTime || schedule.endTime > event.endTime ||
      booking.guests !== event.attendees;
  }

  backToEdit(): void {
    this.replanReview = null;
    this.editError = '';
  }

  confirmReplan(event: EventModel): void {
    if (this.busy || !this.replanReview || this.editingEvent !== event) return;
    const original = this.replanReview.original;
    if (!this.canEditEvent(original)) {
      this.editError = 'This event is no longer available to edit.';
      return;
    }

    this.busy = true;
    this.editError = '';
    this.eventService.getEvent(event.id).subscribe({
      next: (latest) => {
        if (JSON.stringify(latest) !== JSON.stringify(original) || !this.canEditEvent(latest)) {
          this.busy = false;
          this.replanReview = null;
          this.editingEvent = null;
          this.actionError = 'This event changed while you were editing. Open it again to review the latest plan.';
          this.loadEvents();
          return;
        }
        this.updateEvent(event, original);
      },
      error: () => {
        this.busy = false;
        this.editError = 'Could not verify the latest event before saving. Please try again.';
      },
    });
  }

  private updateEvent(event: EventModel, original: EventModel): void {
    const actorId = this.auth.user()?.id;
    if (!actorId) return;
    this.busy = true;
    this.eventService.updateEvent(event).subscribe({
      next: (updated) => {
        this.events.update((events) => events.map((item) => item.id === updated.id ? updated : item));
        this.editingEvent = null;
        this.replanReview = null;
        this.successMessage = 'Event updated.';
        if (this.hasTimingChanges(original, updated)) {
          const participants = new Set([updated.userId, ...(updated.team ?? []).map(member => member.userId)]);
          participants.delete(actorId);
          for (const userId of participants) {
            void this.notifications.notifyEventChange(userId, updated.id, updated.name, 'updated');
          }
        }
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
