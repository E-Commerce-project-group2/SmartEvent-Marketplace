import { Component, DestroyRef, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { AiService, PLACES } from '../../../../../core/ai/services/ai.service';
import { AuthService } from '../../../../../core/auth/auth.service';
import { BookingService } from '../../../../../core/services/booking.service';
import type { Block } from '../../../../ai/forms/kit';
import { PLANNING_FORMS } from '../../../../ai/forms/planning';
import { formatEventDate, getEventRole, isValidEventDate } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-event-risk-planner',
  standalone: false,
  templateUrl: './event-risk-planner.component.html',
  styleUrls: ['./event-risk-planner.component.css', '../event-page-theme.css'],
})
export class EventRiskPlannerComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly bookings = inject(BookingService);
  private readonly ai = inject(AiService);
  private readonly destroyRef = inject(DestroyRef);
  private request: AbortController | null = null;

  readonly eventId = this.route.snapshot.paramMap.get('id') ?? '';
  readonly places = Object.keys(PLACES);
  event: EventModel | null = null;
  place = '';
  setting: '' | 'indoor' | 'outdoor' = '';
  concerns = '';
  loading = true;
  error = '';
  bookingNotice = '';
  blocks: Block[] = [];

  get busy(): boolean {
    return this.request !== null;
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.cancel());
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = '';
    this.events.getEvent(this.eventId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: event => {
        this.loading = false;
        const user = this.auth.user();
        if (event.id !== this.eventId || user?.role !== 'customer' || !getEventRole(event, user.id)) {
          this.error = 'This event is unavailable to your account.';
          return;
        }
        this.event = event;
      },
      error: () => {
        this.loading = false;
        this.error = 'Could not load the event. Please try again.';
      },
    });
  }

  async assess(): Promise<void> {
    const event = this.event;
    const user = this.auth.user();
    if (!event || user?.role !== 'customer' || !getEventRole(event, user.id) || this.busy) return;
    this.error = '';
    this.bookingNotice = '';
    this.blocks = [];
    if (!isValidEventDate(event.date) || event.date < formatEventDate(new Date()) ||
        !Number.isInteger(event.attendees) || event.attendees < 1) {
      this.error = 'Risk planning needs a valid event date and attendee count. Choose today or a future date.';
      return;
    }
    if (!this.places.includes(this.place) || (this.setting !== 'indoor' && this.setting !== 'outdoor')) {
      this.error = 'Choose a governorate and whether the event is indoors or outdoors.';
      return;
    }

    const request = new AbortController();
    const place = this.place;
    const outdoor = this.setting === 'outdoor';
    const notes = this.ai.security.clean(this.concerns, 800);
    this.request = request;
    try {
      const bookingNotice = await this.describeBookings(event.id);
      if (request.signal.aborted) return;
      this.bookingNotice = bookingNotice;
      const concerns = [
        'Event hours: ' + event.startTime + '–' + event.endTime + '.',
        'Schedule items: ' + event.schedule.length + '.',
        bookingNotice,
        notes ? 'Customer concerns: ' + notes : '',
      ].join(' ');
      const inputs: Record<string, string> = { type: event.type.toLowerCase(), date: event.date, city: place, concerns };
      const results = await PLANNING_FORMS['risk-planner'].run({
        text: key => inputs[key] ?? '',
        num: key => key === 'guests' ? event.attendees : 0,
        bool: key => key === 'outdoor' && outdoor,
        files: () => [],
        ids: () => [],
      }, { ai: this.ai, signal: request.signal, status: () => {} });
      if (!request.signal.aborted) this.blocks = results;
    } catch (error) {
      if (!request.signal.aborted) {
        this.error = error instanceof Error ? error.message : 'Could not assess risks. Please try again.';
      }
    } finally {
      if (this.request === request) this.cancel();
    }
  }

  private async describeBookings(eventId: string): Promise<string> {
    try {
      const bookings = await this.bookings.getByEvent(eventId);
      const confirmed = bookings.filter(booking => booking.status === 'confirmed').length;
      const pending = bookings.filter(booking => booking.status === 'pending').length;
      return 'Linked bookings: ' + confirmed + ' confirmed, ' + pending + ' pending.';
    } catch {
      return 'Linked booking status is unavailable.';
    }
  }

  cancel(): void {
    this.request?.abort();
    this.request = null;
  }
}
