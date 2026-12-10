import { Component, DestroyRef, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { AiService } from '../../../../../core/ai/services/ai.service';
import { AuthService } from '../../../../../core/auth/auth.service';
import type { Block } from '../../../../ai/forms/kit';
import { PLANNING_FORMS } from '../../../../ai/forms/planning';
import { getEventRole } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-event-sustainability',
  standalone: false,
  templateUrl: './event-sustainability.component.html',
  styleUrls: ['./event-sustainability.component.css', '../event-page-theme.css'],
})
export class EventSustainabilityComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly ai = inject(AiService);
  private readonly destroyRef = inject(DestroyRef);
  private request: AbortController | null = null;

  readonly eventId = this.route.snapshot.paramMap.get('id') ?? '';
  event: EventModel | null = null;
  priorities = '';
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

  async advise(): Promise<void> {
    const event = this.event;
    const user = this.auth.user();
    if (!event || user?.role !== 'customer' || !getEventRole(event, user.id) || this.busy) return;
    this.error = '';
    this.blocks = [];

    const priorities = this.ai.security.clean(this.priorities, 800);
    const checklist = this.ai.security.clean(event.requirements
      .filter(item => item.label.trim() && Number.isInteger(item.quantity) && item.quantity > 0)
      .map(item => item.quantity + ' × ' + item.label).join(', '), 1600);
    if (!Number.isInteger(event.attendees) || event.attendees < 1 || (!checklist && !priorities)) {
      this.error = 'Set a valid guest count and add requirements or describe what you plan to use.';
      return;
    }

    const plan = [checklist ? 'Saved requirements: ' + checklist : '', priorities ? 'Priorities: ' + priorities : '']
      .filter(Boolean).join('. ');
    const request = new AbortController();
    this.request = request;
    try {
      const results = await PLANNING_FORMS['sustainability-advisor'].run({
        text: key => key === 'type' ? event.type.toLowerCase() : key === 'plan' ? plan : '',
        num: key => key === 'guests' ? event.attendees : 0,
        bool: () => false,
        files: () => [],
        ids: () => [],
      }, { ai: this.ai, signal: request.signal, status: () => {} });
      if (!request.signal.aborted) this.blocks = results;
    } catch (error) {
      if (!request.signal.aborted) {
        this.error = error instanceof Error ? error.message : 'Could not generate advice. Please try again.';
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
