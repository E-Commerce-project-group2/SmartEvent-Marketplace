import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { CommonModule } from '@angular/common';
import { Component, Input, ViewChild } from '@angular/core';
import { AddToEventComponent } from '../events/components/add-to-event/add-to-event.component';
import { AddToEventModule } from '../events/components/add-to-event/add-to-event.module';

@Component({
  selector: 'app-checkout-event-selector',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, CommonModule, AddToEventModule],
  template: `
    <app-add-to-event [(eventId)]="eventId"></app-add-to-event>
    <button *ngIf="linkedEventNotListed" type="button" class="btn btn-link" (click)="clearSelection()">
      {{ 'ui.remove-linked-event' | t }}
    </button>
  `,
})
export class CheckoutEventSelectorComponent {
  @Input() selectedEventId: string | null = null;
  @Input() onSelection: (eventId: string | null) => void = () => {};
  @ViewChild(AddToEventComponent) private selector?: AddToEventComponent;

  get eventId(): string | null {
    return this.selectedEventId;
  }

  get linkedEventNotListed(): boolean {
    return !!this.selectedEventId && !!this.selector && !this.selector.loading &&
      !this.selector.events.some(event => event.id === this.selectedEventId);
  }

  clearSelection(): void {
    this.selectedEventId = null;
    this.onSelection(null);
  }

  set eventId(value: string | null) {
    // The selector can clear a link it cannot list (for example, a shared event).
    if (value === null && this.selectedEventId &&
        !this.selector?.events.some(event => event.id === this.selectedEventId)) return;
    this.selectedEventId = value;
    this.onSelection(value);
  }
}
