import { Component, inject } from '@angular/core';
import type { NgForm } from '@angular/forms';
import { AuthService } from '../../../../../core/auth/auth.service';
import { EVENT_TYPES, formatEventDate, isValidEventDate, isValidEventTimeRange, isValidVenuePhotoUrl } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-create-event',
  standalone: false,
  templateUrl: './create-event.component.html',
  styleUrls: ['./create-event.component.css'],
})
export class CreateEventComponent {
  private readonly eventService = inject(EventService);
  readonly auth = inject(AuthService);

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

  saveEvent(form: NgForm): void {
    if (this.saving) return;

    this.errorMessage = '';
    this.successMessage = '';
    const user = this.auth.user();
    const { name, type, date, startTime, endTime, address, attendees, budget, description, photoUrl } =
      this.eventForm;

    if (user?.role !== 'customer') {
      this.errorMessage = 'Sign in with a customer account to create an event.';
      return;
    }

    if (form.invalid || !type || !EVENT_TYPES.includes(type) || !name.trim() || !address.trim() ||
        !description.trim() || !isValidVenuePhotoUrl(photoUrl)) {
      this.errorMessage = 'Complete the required fields and check the venue photo URL.';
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
      budget: { total: budget, currency: 'JOD', allocations: [] },
      requirements: [],
      schedule: [],
      tasks: [],
      team: [{ userId: user.id, role: 'owner' }],
      status: 'planning',
      createdAt: new Date().toISOString(),
    };

    this.saving = true;
    this.eventService.createEvent(event).subscribe({
      next: () => {
        this.saving = false;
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
