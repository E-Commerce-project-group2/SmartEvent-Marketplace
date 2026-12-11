import { imageFileToDataUrl } from '../../../../../core/auth/image-upload';
import { Component, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import type { NgForm } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { EVENT_TYPES, exceedsPlannedBudget, formatEventDate, isValidEventDate, isValidEventTimeRange, isValidVenuePhotoUrl } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-create-event',
  standalone: false,
  templateUrl: './create-event.component.html',
  styleUrls: ['./create-event.component.css', '../event-page-theme.css'],
})
export class CreateEventComponent implements OnInit {
  private readonly eventService = inject(EventService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly sourceId = this.route.snapshot.queryParamMap.get('copyFrom');
  sourceEvent: EventModel | null = null;
  sourceLoading = false;
  sourceLoadFailed = false;
  copySchedule = true;

  readonly eventTypes = EVENT_TYPES;
  readonly today = formatEventDate(new Date());

  eventForm = {
    name: '',
    type: '' as EventModel['type'] | '',
    date: '',
    startTime: '',
    endTime: '',
    address: '',
    attendees: null as number | null,
    budget: null as number | null,
    description: '',
    photoUrl: '',
  };

  saving = false;
  errorMessage = '';
  successMessage = '';

  photoLoading = false;
  photoError = '';

  async chooseVenuePhoto(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file || this.photoLoading) return;
    this.photoLoading = true;
    this.photoError = '';
    try {
      this.eventForm.photoUrl = await imageFileToDataUrl(file, 'cover');
    } catch (error) {
      this.photoError = error instanceof Error ? error.message : 'Could not read the venue photo.';
    } finally {
      this.photoLoading = false;
      input.value = '';
    }
  }

  ngOnInit(): void {
    if (this.sourceId) this.loadSource();
  }

  loadSource(): void {
    const user = this.auth.user();
    if (!this.sourceId || user?.role !== 'customer' || this.sourceLoading) return;
    this.sourceLoading = true;
    this.sourceLoadFailed = false;
    this.errorMessage = '';

    this.eventService.getEvent(this.sourceId).subscribe({
      next: (event) => {
        this.sourceLoading = false;
        if (event.id !== this.sourceId || event.userId !== this.auth.user()?.id) {
          this.errorMessage = 'Only the event owner can duplicate this event.';
          return;
        }

        this.sourceEvent = event;
        this.eventForm = {
          name: event.name + ' (Copy)',
          type: event.type,
          date: '',
          startTime: event.startTime,
          endTime: event.endTime,
          address: event.venue.address ?? '',
          attendees: event.attendees,
          budget: event.budget.total,
          description: event.description,
          photoUrl: event.venue.photoUrl ?? '',
        };
      },
      error: () => {
        this.sourceLoading = false;
        this.sourceLoadFailed = true;
        this.errorMessage = 'Could not load the event to duplicate. Please try again.';
      },
    });
  }

  get duplicatesOriginalDate(): boolean {
    return !!this.sourceEvent && this.eventForm.date === this.sourceEvent.date;
  }

  saveEvent(form: NgForm): void {
    if (this.saving || this.photoLoading || this.sourceLoading || (this.sourceId && !this.sourceEvent)) return;

    this.errorMessage = '';
    this.successMessage = '';
    const user = this.auth.user();
    const { name, type, date, startTime, endTime, address, attendees, budget, description, photoUrl } =
      this.eventForm;

    if (user?.role !== 'customer') {
      this.errorMessage = 'Sign in with a customer account to create an event.';
      return;
    }

    if (this.duplicatesOriginalDate) {
      this.errorMessage = 'Choose a different date from the original event.';
      return;
    }

    if (form.invalid || !type || !EVENT_TYPES.includes(type) || !name.trim() || !address.trim() ||
        !description.trim() || !isValidVenuePhotoUrl(photoUrl)) {
      this.errorMessage = 'Complete the required event fields.';
      return;
    }

    if (!isValidEventDate(date) || date < this.today || !isValidEventTimeRange(startTime, endTime)) {
      this.errorMessage = 'Choose today or a future date, with an end time after the start time.';
      return;
    }

    if (attendees === null || !Number.isInteger(attendees) || attendees < 1 ||
        budget === null || !Number.isFinite(budget) || budget < 0) {
      this.errorMessage = 'Enter a whole number of attendees and a valid budget.';
      return;
    }

    const source = this.sourceEvent;
    if (source && source.userId !== user.id) {
      this.errorMessage = 'Only the event owner can duplicate this event.';
      return;
    }

    const schedule = this.copySchedule ? [...(source?.schedule ?? [])] : [];
    schedule.sort((first, second) => first.start.localeCompare(second.start));
    if (schedule.some((item, index) =>
      !isValidEventTimeRange(item.start, item.end) || item.start < startTime || item.end > endTime ||
      (index > 0 && item.start < schedule[index - 1].end))) {
      this.errorMessage = 'The copied schedule does not fit. Adjust the event times or uncheck Copy schedule.';
      return;
    }

    const budgetPlan: EventModel['budget'] = {
      total: budget,
      currency: 'JOD',
      allocations: (source?.budget.allocations ?? []).map(({ category, planned }) => ({ category, planned })),
    };
    if (exceedsPlannedBudget(budgetPlan)) {
      this.errorMessage = 'The budget must cover the copied category allocations.';
      return;
    }

    const event: Omit<EventModel, 'id'> = {
      userId: user.id,
      name: name.trim(),
      type,
      date,
      startTime,
      endTime,
      attendees,
      venue: { mode: 'own', bookingId: null, address: address.trim(), photoUrl: photoUrl.trim() },
      description: description.trim(),
      budget: budgetPlan,
      requirements: (source?.requirements ?? []).map(({ label, category, quantity, notes }) => ({
        id: crypto.randomUUID(), label, category, quantity, notes, status: 'open', linked: null,
      })),
      schedule: schedule.map(({ title, start, end, kind, speaker }) => ({
        id: crypto.randomUUID(), title, start, end, kind, speaker,
      })),
      tasks: [],
      team: [{ userId: user.id, role: 'owner' }],
      status: 'planning',
      createdAt: new Date().toISOString(),
    };

    this.saving = true;
    this.eventService.createEvent(event).subscribe({
      next: (created) => {
        this.saving = false;
        if (source) {
          void this.router.navigate(['/events', created.id]);
          return;
        }

        form.resetForm({ ...this.eventForm, name: '', type: '', date: '', startTime: '', endTime: '',
          address: '', attendees: null, budget: null, description: '', photoUrl: '' });
        this.successMessage = 'Event created successfully.';
      },
      error: () => {
        this.saving = false;
        this.errorMessage = 'We could not save your event. Please try again.';
      },
    });
  }
}
