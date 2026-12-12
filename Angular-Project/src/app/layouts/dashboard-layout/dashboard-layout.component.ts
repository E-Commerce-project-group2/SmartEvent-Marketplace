import { Component, computed, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { AuthorizationService } from '../../core/auth/authorization.service';
import { NotificationCenterComponent } from '../../members/sara/notifications/notification-center.component';

@Component({
  selector: 'app-dashboard-layout',
  standalone: false,
  templateUrl: './dashboard-layout.component.html',
  styleUrls: [
    './dashboard-layout.component.css',
    './dashboard-access-log.css',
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
  private readonly authz = inject(AuthorizationService);
  readonly notificationBell = NotificationCenterComponent;
  readonly notificationBellInputs = { compact: true };
  menuOpen = false;

  /**
   * A service provider's sidebar and dashboard home depend on its company category (Delivery or not) - approved
   * 2026-12-11: resolve that first and show a lightweight loading state instead, rather than briefly rendering the
   * regular service-provider interface and then swapping it for the delivery one once resolved. Every other role
   * has nothing to resolve, so this is true for them immediately.
   */
  readonly ready = computed(() => {
    const u = this.user();
    return u?.role !== 'service_provider' || this.authz.isDeliveryProvider() !== null;
  });

  closeMenuAfterNavigation(event: MouseEvent): void {
    if (event.target instanceof Element && event.target.closest('a')) this.menuOpen = false;
  }
}
