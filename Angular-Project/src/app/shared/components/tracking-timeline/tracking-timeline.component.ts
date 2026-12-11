import { Component, Input } from '@angular/core';
import type { TrackingStep } from '../../../core/services/tracking-steps';

/** The SERV-10 Tracking Timeline design (Service Provider Bookings), extracted so Hire Delivery and Delivery
 * Management can show the same stages/current/upcoming stepper instead of each reimplementing it. */
@Component({
  selector: 'app-tracking-timeline',
  standalone: false,
  templateUrl: './tracking-timeline.component.html',
  styleUrls: ['./tracking-timeline.component.css'],
})
export class TrackingTimelineComponent {
  @Input() steps: TrackingStep[] = [];
}
