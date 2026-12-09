import { Component, Input } from '@angular/core';

/**
 * Message for a list with nothing in it. Put an optional button inside as content.
 *
 * <app-empty-state [title]="'No orders yet' | tr" [message]="'Your orders will appear here.' | tr">
 *   <a class="btn btn-primary" routerLink="/products">Browse products</a>
 * </app-empty-state>
 */
@Component({
  selector: 'app-empty-state',
  standalone: false,
  templateUrl: './empty-state.component.html',
  styleUrls: ['./empty-state.component.css'],
})
export class EmptyStateComponent {
  @Input() title = 'Nothing here yet';
  @Input() message = '';
}
