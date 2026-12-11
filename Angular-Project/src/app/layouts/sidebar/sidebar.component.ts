import { Component, computed, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { AuthorizationService } from '../../core/auth/authorization.service';
import { LINKS, sidebarLinkVisible } from './sidebar-links';

@Component({
  selector: 'app-sidebar',
  standalone: false,
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.css'],
})
export class SidebarComponent {
  readonly user = inject(AuthService).user;
  /** Shared with DashboardLayoutComponent, so the shell and the sidebar always agree (approved 2026-12-11). */
  private readonly authz = inject(AuthorizationService);

  /** The menu for the signed-in role (null for customers and guests: they have no dashboard). */
  readonly menu = computed(() => {
    const u = this.user();
    const base = u ? (LINKS[u.role] ?? null) : null;
    if (!base || u?.role !== 'service_provider') return base;
    const isDelivery = this.authz.isDeliveryProvider();
    return { ...base, links: base.links.filter((link) => sidebarLinkVisible(link, isDelivery)) };
  });
}
