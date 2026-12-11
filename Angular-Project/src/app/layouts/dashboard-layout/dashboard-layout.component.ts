import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { NotificationCenterComponent } from '../../members/sara/notifications/notification-center.component';

@Component({
  selector: 'app-dashboard-layout',
  standalone: false,
  templateUrl: './dashboard-layout.component.html',
  styleUrls: [
    './dashboard-layout.component.css',
    './company-workspace.css',
    './company-tables.css',
    './company-calendar.css',
    '../../features/admin/admin-tools.css',
    '../../features/admin/admin-workspace.css',
    '../../features/admin/admin-page-headers.css',
    '../../features/admin/admin-buttons.css',
    '../../features/admin/admin-transaction-workspace.css',
  ],
})
export class DashboardLayoutComponent {
  readonly user = inject(AuthService).user;
  readonly notificationBell = NotificationCenterComponent;
  readonly notificationBellInputs = { compact: true };
  menuOpen = false;

  closeMenuAfterNavigation(event: MouseEvent): void {
    if (event.target instanceof Element && event.target.closest('a')) this.menuOpen = false;
  }
}
