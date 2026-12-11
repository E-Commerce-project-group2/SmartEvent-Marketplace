import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-add-to-event',
  standalone: false,
  templateUrl: './add-to-event.component.html',
  styleUrls: ['./add-to-event.component.css'],
})
export class AddToEventComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly eventService = inject(EventService);

  @Input() eventId: string | null = null;
  @Input() disabled = false;
  @Output() eventIdChange = new EventEmitter<string | null>();

  private suggestedEventId: string | null = null;

  events: EventModel[] = [];
  loading = true;
  errorMessage = '';
  isCustomer = false;

  ngOnInit(): void {
    this.suggestedEventId = this.route.snapshot.queryParamMap.get('eventId');
    this.loadEvents();
  }

  async loadEvents(): Promise<void> {
    this.loading = true;
    this.errorMessage = '';
    await this.auth.whenReady();
    const user = this.auth.user();

    this.isCustomer = user?.role === 'customer';
    if (user?.role !== 'customer') {
      this.loading = false;
      return;
    }

    this.eventService.getEvents(user.id).subscribe({
      next: (events) => {
        this.events = events;
        this.loading = false;
        if (this.eventId !== null && !events.some((event) => event.id === this.eventId)) {
          this.selectEvent(null);
        } else if (this.eventId === null && this.suggestedEventId && events.some(event => event.id === this.suggestedEventId)) {
          this.selectEvent(this.suggestedEventId);
        }
      },
      error: () => {
        this.errorMessage = 'Could not load your events.';
        this.loading = false;
      },
    });
  }

  selectEvent(eventId: string | null): void {
    if (eventId !== null && !this.events.some((event) => event.id === eventId)) return;

    this.eventId = eventId;
    this.eventIdChange.emit(eventId);
  }
}
