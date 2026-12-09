import { Component, DestroyRef, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { AiService } from '../../../../../core/ai/services/ai.service';
import { AuthService } from '../../../../../core/auth/auth.service';
import { BookingService } from '../../../../../core/services/booking.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { Block } from '../../../../ai/forms/kit';
import { PLANNING_FORMS } from '../../../../ai/forms/planning';
import { getEventRole } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-event-venue-layout',
  standalone: false,
  templateUrl: './event-venue-layout.component.html',
  styleUrls: ['./event-venue-layout.component.css'],
})
export class EventVenueLayoutComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly bookings = inject(BookingService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly ai = inject(AiService);
  private readonly destroyRef = inject(DestroyRef);
  private request: AbortController | null = null;

  readonly eventId = this.route.snapshot.paramMap.get('id') ?? '';
  readonly seatingStyles = ['banquet', 'theatre', 'classroom'];
  event: EventModel | null = null;
  width: number | null = null;
  length: number | null = null;
  style = 'banquet';
  stage = true;
  screen = false;
  capacity: number | null = null;
  capacityLoading = false;
  loading = true;
  error = '';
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
        const user = this.auth.user();
        if (event.id === this.eventId && user?.role === 'customer' && getEventRole(event, user.id)) {
          this.event = event;
          void this.loadVenueCapacity(event);
        } else {
          this.error = 'This event is unavailable to your account.';
        }
        this.loading = false;
      },
      error: () => {
        this.error = 'Could not load the event. Please try again.';
        this.loading = false;
      },
    });
  }

  private async loadVenueCapacity(event: EventModel): Promise<void> {
    this.capacity = null;
    this.capacityLoading = true;
    try {
      const venues = (await this.bookings.getByEvent(event.id))
        .filter(booking => booking.serviceType === 'venue' && booking.status === 'confirmed');
      const venue = venues.find(booking => booking.id === event.venue.bookingId)
        ?? (venues.length === 1 ? venues[0] : undefined);
      if (!venue) return;
      const service = await this.catalog.getById(venue.serviceId);
      const maximum = service?.venue?.capacity.max;
      if (typeof maximum === 'number' && Number.isInteger(maximum) && maximum > 0) this.capacity = maximum;
    } catch {
      this.capacity = null;
    } finally {
      this.capacityLoading = false;
    }
  }

  async draw(): Promise<void> {
    const event = this.event;
    const user = this.auth.user();
    if (!event || user?.role !== 'customer' || !getEventRole(event, user.id) || this.busy) return;
    this.error = '';
    this.blocks = [];
    const width = this.width ?? 0;
    const length = this.length ?? 0;
    if (!(width >= 3 && width <= 200) || !(length >= 3 && length <= 200)) {
      this.error = 'Enter room width and length between 3 and 200 metres.';
      return;
    }
    const guests = event.attendees;
    if (!Number.isInteger(guests) || guests < 1 || guests > 100_000 || !this.seatingStyles.includes(this.style)) {
      this.error = 'Choose a seating style and make sure the event has a valid guest count.';
      return;
    }

    const request = new AbortController();
    const style = this.style;
    const stage = this.stage;
    const screen = this.screen;
    this.request = request;
    const dimensions: Record<string, number> = { width, length, guests };
    try {
      const blocks = await PLANNING_FORMS['venue-layout-optimizer'].run({
        text: key => key === 'style' ? style : '',
        num: key => dimensions[key] ?? 0,
        bool: key => key === 'stage' ? stage : key === 'screen' && screen,
        files: () => [],
        ids: () => [],
      }, { ai: this.ai, signal: request.signal, status: () => {} });
      if (!request.signal.aborted) this.blocks = blocks;
    } catch (error) {
      if (!request.signal.aborted) {
        this.error = error instanceof Error ? error.message : 'Could not draw the layout. Please try again.';
      }
    } finally {
      if (this.request === request) this.cancel();
    }
  }

  cancel(): void {
    this.request?.abort();
    this.request = null;
  }
}
