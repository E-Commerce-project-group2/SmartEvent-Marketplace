import { NotificationCenterComponent } from '../../members/sara/notifications/notification-center.component';
import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { roleHome } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { BiometricService } from '../../core/auth/biometric.service';
import { CartService } from '../../core/services/cart.service';

interface MenuLink {
  label: string;
  url: string;
}

/** Role-aware navigation (AUTH-08): visitor, customer, company / service provider, admin. */
@Component({
  selector: 'app-navbar',
  standalone: false,
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.css'],
})
export class NavbarComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly ready = this.auth.ready;
  readonly profile = this.auth.user;
  private readonly bio = inject(BiometricService);
  /** Same compact bell as the dashboards (one NotificationCenterComponent, one NotificationService). */
  readonly notificationBell = NotificationCenterComponent;
  readonly notificationBellInputs = { compact: true };
  /** Guest shopping: visitors and customers have a cart; a company, provider or admin does not. */
  readonly showCart = computed(() => {
    const p = this.auth.user();
    return !p || p.role === 'customer';
  });
  readonly cartCount = inject(CartService).count;
  readonly menuOpen = signal(false);
  /** Mobile and tablet: the links collapse behind a menu button. */
  readonly mobileOpen = signal(false);
  /** Face ID or a passkey is set up for this account: Logout only locks, so also offer a full sign out. */
  readonly canLock = computed(() => this.bio.canLock());

  readonly displayName = computed(() => {
    const p = this.auth.user();
    return p ? p.name || p.email : '';
  });
  readonly awaitingApproval = computed(() => this.auth.isAwaitingApproval());
  /** The note shown above the menu links: why the dashboard is not open (person status and company status combined). */
  readonly statusNote = computed(() => {
    const status = this.auth.effectiveStatus();
    return !this.awaitingApproval() ? '' : status === 'rejected' ? 'Application not approved' : status === 'suspended' ? 'Business suspended' : 'Waiting for approval';
  });

  /** Links inside the account dropdown, chosen by role. */
  readonly menu = computed<MenuLink[]>(() => {
    const p = this.auth.user();
    if (!p) return [];
    switch (p.role) {
      case 'customer':
        return [
          { label: 'My Profile', url: '/account' },
          { label: 'My Addresses', url: '/account/addresses' },
          { label: 'My Wishlist', url: '/products/wishlist' },
          { label: 'My Reviews', url: '/account/reviews' },
          { label: 'My Deposits', url: '/account/deposits' },
          { label: 'My Orders', url: '/cart/orders' },
          { label: 'My Rentals', url: '/rentals' },
          { label: 'My Bookings', url: '/services/my-bookings' },
          { label: 'Notifications', url: '/account/notifications' },
        ];
      case 'admin':
        return [
          { label: 'Admin Dashboard', url: '/dashboard/admin' },
          { label: 'Manage Users', url: '/dashboard/admin/users' },
          { label: 'Manage Companies', url: '/dashboard/admin/companies' },
          { label: 'My Profile', url: '/account' },
        ];
      default: {
        const home = roleHome(p.role);
        return this.awaitingApproval()
          ? [{ label: 'Approval status', url: '/auth/pending' }, { label: 'My Profile', url: '/account' }]
          : [
              { label: 'Dashboard', url: home },
              { label: 'Company Profile', url: `${home}/profile` },
              { label: 'My Profile', url: '/account' },
            ];
      }
    }
  });

  constructor() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.menuOpen.set(false);
      this.mobileOpen.set(false);
    });
  }

  toggle(): void {
    this.menuOpen.update((v) => !v);
  }

  toggleMobile(): void {
    this.mobileOpen.update((v) => !v);
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.menuOpen.set(false);
  }

  @HostListener('document:click', ['$event'])
  outside(ev: Event): void {
    if (!(ev.target as HTMLElement).closest('.account')) this.menuOpen.set(false);
  }

  async logout(full = false): Promise<void> {
    this.menuOpen.set(false);
    await this.auth.signOut(full);
    // a locked session goes straight to the login page where Face ID / fingerprint are waiting
    await this.router.navigateByUrl(this.auth.lockedAccount() ? '/auth/login' : '/');
  }
}
