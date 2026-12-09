import { Component } from '@angular/core';
import { NotificationCenterComponent } from '../../members/sara/notifications/notification-center.component';

@Component({
  selector: 'app-dashboard-layout',
  standalone: false,
  templateUrl: './dashboard-layout.component.html',
  styleUrls: ['./dashboard-layout.component.css'],
})
export class DashboardLayoutComponent {
  readonly notificationBell = NotificationCenterComponent;
  readonly notificationBellInputs = { compact: true };
  menuOpen = false;

  closeMenuAfterNavigation(event: MouseEvent): void {
    if (event.target instanceof Element && event.target.closest('a')) this.menuOpen = false;
  }
}
