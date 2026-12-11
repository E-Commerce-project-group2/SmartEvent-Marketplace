import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AuthorizationService } from '../../core/auth/authorization.service';
import { LINKS, sidebarLinkVisible } from './sidebar-links';

@Component({
  selector: 'app-sidebar',
  standalone: false,
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.css', './admin-sidebar.css'],
})
export class SidebarComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly user = this.auth.user;
  signingOut = false;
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

  async logout(): Promise<void> {
    if (this.signingOut) return;
    this.signingOut = true;
    try {
      await this.auth.signOut();
      await this.router.navigateByUrl(this.auth.lockedAccount() ? '/auth/login' : '/', { replaceUrl: true });
    } finally {
      this.signingOut = false;
    }
  }
}
