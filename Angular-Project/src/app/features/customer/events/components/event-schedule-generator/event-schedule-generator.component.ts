import { Component, DestroyRef, EventEmitter, Input, Output, inject } from '@angular/core';
import { AiService } from '../../../../../core/ai/services/ai.service';
import { BookingService } from '../../../../../core/services/booking.service';
import { PLANNING_FORMS } from '../../../../ai/forms/planning';
import { isValidEventDate, isValidEventTimeRange } from '../../event.helpers';
import type { EventModel, EventScheduleItem } from '../../models/event.model';

export interface ScheduleProposal {
  items: EventScheduleItem[];
  start: string;
  end: string;
}

@Component({
  selector: 'app-event-schedule-generator',
  standalone: false,
  templateUrl: './event-schedule-generator.component.html',
  styleUrls: ['./event-schedule-generator.component.css'],
})
export class EventScheduleGeneratorComponent {
  @Input({ required: true }) event!: EventModel;
  @Input() disabled = false;
  @Output() review = new EventEmitter<ScheduleProposal>();

  private readonly ai = inject(AiService);
  private readonly bookings = inject(BookingService);
  private request: AbortController | null = null;

  activities = '';
  speakers = '';
  status = '';
  error = '';
  proposal: ScheduleProposal | null = null;
  hasOverlap = false;

  get busy(): boolean {
    return this.request !== null;
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  async generate(): Promise<void> {
    if (this.busy || this.disabled) return;
    this.error = '';
    const activities = this.ai.security.clean(this.activities, 1000);
    const speakers = this.ai.security.clean(this.speakers, 500);
    const event = this.event;
    if (!activities || !isValidEventDate(event.date) || !isValidEventTimeRange(event.startTime, event.endTime)) {
      this.error = 'Enter activities and make sure the event has a valid date and times.';
      return;
    }

    const request = new AbortController();
    this.request = request;
    this.proposal = null;
    this.hasOverlap = false;
    this.status = 'Checking the event and venue times…';
    try {
      const { start, end } = await this.scheduleWindow(event);
      if (request.signal.aborted) return;
      this.status = 'Generating your schedule…';
      const inputs: Record<string, string> = { type: event.type.toLowerCase(), start, end, activities, speakers };
      const results = await PLANNING_FORMS['schedule-generator'].run({
        text: key => inputs[key] ?? '',
        num: () => 0,
        bool: () => false,
        files: () => [],
        ids: () => [],
      }, { ai: this.ai, signal: request.signal, status: () => {} });
      if (request.signal.aborted) return;

      // The shared programme includes setup and teardown outside the event schedule.
      const programme = results.find(block => block.kind === 'table' && block.title === 'Programme');
      const rows = programme?.kind === 'table'
        ? programme.rows.filter(row => row[3] !== 'setup' && row[3] !== 'teardown')
        : [];
      const items = rows.map(([from, to, title, kind, , speaker]): EventScheduleItem => ({
        id: crypto.randomUUID(),
        start: String(from),
        end: String(to),
        title: String(title).trim(),
        kind: kind === 'session' || kind === 'break' ? kind : 'other',
        speaker: String(speaker ?? '').trim(),
      })).sort((first, second) => first.start.localeCompare(second.start));

      if (!items.length || items.some(item => !item.title || !isValidEventTimeRange(item.start, item.end) ||
          item.start < start || item.end > end)) {
        this.error = 'The proposal did not fit the event or venue hours. Try again or edit your schedule manually.';
        return;
      }

      this.hasOverlap = items.some((item, index) => index > 0 && item.start < items[index - 1].end);
      this.proposal = { items, start, end };
    } catch (error) {
      if (!request.signal.aborted) {
        this.error = error instanceof Error ? error.message : 'Could not generate a schedule. Please try again.';
      }
    } finally {
      if (this.request === request) this.cancel();
    }
  }

  private async scheduleWindow(event: EventModel): Promise<{ start: string; end: string }> {
    const venues = (await this.bookings.getByEvent(event.id))
      .filter(booking => booking.serviceType === 'venue' && booking.status === 'confirmed');
    const venue = venues.find(booking => booking.id === event.venue.bookingId)
      ?? (venues.length === 1 ? venues[0] : undefined);
    if (!venue) {
      if (venues.length > 1) throw new Error('Several confirmed venues are linked. Check their times and edit the schedule manually.');
      return { start: event.startTime, end: event.endTime };
    }

    const timing = venue.schedule;
    if (timing?.date !== event.date || !isValidEventTimeRange(timing.startTime, timing.endTime)) {
      throw new Error('The confirmed venue date or times do not match the event. Check the booking first.');
    }
    const start = timing.startTime > event.startTime ? timing.startTime : event.startTime;
    const end = timing.endTime < event.endTime ? timing.endTime : event.endTime;
    if (start >= end) throw new Error('The event and confirmed venue hours do not overlap.');
    return { start, end };
  }

  cancel(): void {
    this.request?.abort();
    this.request = null;
    this.status = '';
  }
}
