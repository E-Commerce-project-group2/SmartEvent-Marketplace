import { Component, DestroyRef, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AiService } from '../../../../../core/ai/services/ai.service';
import { AI_CONFIG } from '../../../../../core/ai/config/ai.config';
import { AuthService } from '../../../../../core/auth/auth.service';
import type { Block, Values } from '../../../../ai/forms/kit';
import { VISION_FORMS } from '../../../../ai/forms/vision';
import { getEventRole } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-event-designer',
  standalone: false,
  templateUrl: './event-designer.component.html',
  styleUrls: ['./event-designer.component.css', '../event-page-theme.css'],
})
export class EventDesignerComponent implements OnInit {
  private readonly ai = inject(AiService);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private generation: AbortController | null = null;

  readonly eventId = this.route.snapshot.paramMap.get('id') ?? '';
  event: EventModel | null = null;
  theme = '';
  width: number | null = null;
  length: number | null = null;
  photo: File | null = null;
  generateImage = false;
  loading = true;
  status = '';
  error = '';
  blocks: Block[] = [];

  get busy(): boolean {
    return this.generation !== null;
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
        } else {
          this.error = 'This event is unavailable to your account.';
        }
        this.loading = false;
      },
      error: () => {
        this.error = 'Could not load this event. Please try again.';
        this.loading = false;
      },
    });
  }

  async design(): Promise<void> {
    const event = this.event;
    const user = this.auth.user();
    if (!event || user?.role !== 'customer' || !getEventRole(event, user.id) || this.busy) return;
    this.error = '';
    const theme = this.ai.security.clean(this.theme);
    const width = this.width ?? 0;
    const length = this.length ?? 0;
    if (!theme || !Number.isInteger(event.attendees) || event.attendees < 1 ||
        !Number.isFinite(event.budget.total) || event.budget.total < 0) {
      this.error = 'Enter a theme and make sure the event has a valid guest count and budget.';
      return;
    }
    if ((this.width !== null || this.length !== null) &&
        (!Number.isFinite(width) || !Number.isFinite(length) || width <= 0 || length <= 0)) {
      this.error = 'Enter both room dimensions as positive numbers, or leave both blank.';
      return;
    }
    if (this.photo && (!['image/jpeg', 'image/png', 'image/webp'].includes(this.photo.type) ||
        !this.photo.size || this.photo.size > AI_CONFIG.limits.maxUploadBytes)) {
      this.error = 'Choose a JPEG, PNG or WebP photo up to 10 MB.';
      return;
    }

    const requirements = this.ai.security.clean(event.requirements
      .map(item => item.quantity + ' × ' + item.label).join(', '));
    const inputs: Record<string, string> = { type: event.type.toLowerCase(), theme, requirements };
    const numbers: Record<string, number> = { guests: event.attendees, budget: event.budget.total, width, length };
    const photo = this.photo;
    const values: Values = {
      text: key => inputs[key] ?? '',
      num: key => numbers[key] ?? 0,
      bool: key => key === 'image' && this.generateImage,
      files: key => key === 'photo' && photo ? [photo] : [],
      ids: () => [],
    };

    const request = new AbortController();
    this.generation = request;
    this.status = 'Preparing your event concept…';
    this.blocks = [];
    try {
      const blocks = await VISION_FORMS['event-designer'].run(values, {
        ai: this.ai,
        signal: request.signal,
        status: message => { if (this.generation === request) this.status = message; },
      });
      if (!request.signal.aborted) this.blocks = blocks;
    } catch (error) {
      if (!request.signal.aborted) {
        this.error = error instanceof Error ? error.message : 'Could not generate a concept. Please try again.';
      }
    } finally {
      if (this.generation === request) this.cancel();
    }
  }

  cancel(): void {
    this.generation?.abort();
    this.generation = null;
    this.status = '';
  }
}
