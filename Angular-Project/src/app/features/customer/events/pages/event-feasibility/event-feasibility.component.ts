import { Component, DestroyRef, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { AiService } from '../../../../../core/ai/services/ai.service';
import { AuthService } from '../../../../../core/auth/auth.service';
import type { Block } from '../../../../ai/forms/kit';
import { PLANNING_FORMS } from '../../../../ai/forms/planning';
import { getEventRole, isValidEventDate } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';
import { EventVenueCapacityService } from '../../services/event-venue-capacity.service';

@Component({
  selector: 'app-event-feasibility',
  standalone: false,
  templateUrl: './event-feasibility.component.html',
  styleUrls: ['./event-feasibility.component.css', '../event-page-theme.css'],
})
export class EventFeasibilityComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly venueCapacity = inject(EventVenueCapacityService);
  private readonly ai = inject(AiService);
  private readonly destroyRef = inject(DestroyRef);
  private request: AbortController | null = null;

  readonly eventId = this.route.snapshot.paramMap.get('id') ?? '';
  event: EventModel | null = null;
  publishedCapacity: number | null = null;
  capacityOverride: number | null = null;
  venueCost: number | null = null;
  cateringCost: number | null = null;
  otherCost: number | null = null;
  loading = true;
  capacityLoading = false;
  error = '';
  blocks: Block[] = [];

  get busy(): boolean {
    return this.request !== null;
  }

  get capacity(): number | null {
    return this.capacityOverride ?? this.publishedCapacity;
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
        void this.loadCapacity(event);
      },
      error: () => {
        this.loading = false;
        this.error = 'Could not load the event. Please try again.';
      },
    });
  }

  private async loadCapacity(event: EventModel): Promise<void> {
    this.capacityLoading = true;
    try {
      this.publishedCapacity = await this.venueCapacity.getCapacity(event);
    } catch {
      this.publishedCapacity = null;
    } finally {
      this.capacityLoading = false;
    }
  }

  async check(): Promise<void> {
    const event = this.event;
    const user = this.auth.user();
    if (!event || user?.role !== 'customer' || !getEventRole(event, user.id) ||
        this.busy || this.capacityLoading) return;

    this.error = '';
    this.blocks = [];
    const budget = event.budget.total;
    const guests = event.attendees;
    if (!isValidEventDate(event.date) || !Number.isInteger(guests) || guests < 1 ||
        !Number.isFinite(budget) || budget < 0) {
      this.error = 'Check the event date, attendee count and planned budget.';
      return;
    }

    const capacity = this.capacity;
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1)) {
      this.error = 'Enter a positive whole number for the venue capacity.';
      return;
    }

    if ([this.venueCost, this.cateringCost, this.otherCost].some(cost =>
      cost !== null && (!Number.isFinite(cost) || cost < 0))) {
      this.error = 'Enter non-negative cost estimates or leave them blank.';
      return;
    }

    const request = new AbortController();
    this.request = request;
    const inputs: Record<string, number> = {
      guests, budget, capacity: capacity ?? 0,
      venue: this.venueCost ?? 0, catering: this.cateringCost ?? 0, other: this.otherCost ?? 0,
    };
    try {
      const blocks = await PLANNING_FORMS['feasibility-analyzer'].run({
        text: key => key === 'type' ? event.type.toLowerCase() : key === 'date' ? event.date : '',
        num: key => inputs[key] ?? 0,
        bool: () => false,
        files: () => [],
        ids: () => [],
      }, { ai: this.ai, signal: request.signal, status: () => {} });

      if (!request.signal.aborted) {
        this.blocks = blocks.map(block => block.kind === 'list' && block.title === 'Gaps (verified)'
          ? { ...block, title: 'Gaps and missing information' }
          : block.kind === 'list' && block.title === 'Satisfied (verified)'
            ? { ...block, title: 'Checks passed with the available data' }
            : block);
      }
    } catch (error) {
      if (!request.signal.aborted) {
        this.error = error instanceof Error ? error.message : 'Could not check feasibility. Please try again.';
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
