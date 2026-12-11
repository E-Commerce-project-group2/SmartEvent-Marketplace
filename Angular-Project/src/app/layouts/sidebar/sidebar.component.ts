import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AuthorizationService } from '../../core/auth/authorization.service';
import { DELIVERY_CATEGORY_SLUG } from '../../core/auth/authorization.models';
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
  private readonly authz = inject(AuthorizationService);

  /** null while unresolved (or not a service provider): the deliveryOnly/hiddenFromDelivery links stay on their safe
   * default (hidden / shown) until this is confirmed one way or the other - see sidebarLinkVisible (./sidebar-links.ts). */
  private readonly isDeliveryProvider = signal<boolean | null>(null);

  constructor() {
    effect(() => {
      const u = this.user();
      this.isDeliveryProvider.set(null);
      if (u?.role !== 'service_provider') return;
      void this.authz.context({ fresh: true }).then((ctx) => {
        if (this.user()?.id === u.id) this.isDeliveryProvider.set(ctx.serviceCategorySlug === DELIVERY_CATEGORY_SLUG);
      });
    }, { allowSignalWrites: true });
  }

  /** The menu for the signed-in role (null for customers and guests: they have no dashboard). */
  readonly menu = computed(() => {
    const u = this.user();
    const base = u ? (LINKS[u.role] ?? null) : null;
    if (!base || u?.role !== 'service_provider') return base;
    const isDelivery = this.isDeliveryProvider();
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
