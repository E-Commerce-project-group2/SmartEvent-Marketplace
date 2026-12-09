import { Component, Input } from '@angular/core';
import type { EventModel } from '../../features/customer/events/models/event.model';
import { SharedModule } from '../../shared/shared.module';
import { eventAttention } from './event-attention';
import type { Attention } from './event-attention';

/** "Needs your attention" panel on the event page (DFD C49). Computed when the page is opened; nothing is sent or saved. */
@Component({
  selector: 'app-event-attention',
  standalone: true,
  imports: [SharedModule],
  template: `
    <section class="panel" *ngIf="items.length" aria-labelledby="event-attention">
      <h2 id="event-attention">{{ 'ui.att-title' | t }}</h2>
      <ul>
        <li *ngFor="let a of items" [class.error]="a.level === 'warning'">{{ a.message | tr }}</li>
      </ul>
      <p class="text-muted">{{ 'ui.att-hint' | t }}</p>
    </section>
  `,
})
export class EventAttentionComponent {
  @Input({ required: true }) event!: EventModel;
  @Input() actualSpent: number | null = null;

  get items(): Attention[] {
    return this.event ? eventAttention(this.event, this.actualSpent) : [];
  }
}
