import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { roleHome } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { BiometricService } from '../../core/biometrics/biometric.service';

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
  readonly menuOpen = signal(false);
  /** Mobile and tablet: the links collapse behind a menu button. */
  readonly mobileOpen = signal(false);
  /** Fingerprint or Face ID is set up for this account on this device: offer Lock. */
  readonly canLock = computed(() => {
    const p = this.auth.user();
    return !!p && this.bio.hasAny(p.id);
  });

  readonly displayName = computed(() => {
    const p = this.auth.user();
    return p ? p.name || p.email : '';
  });
  readonly awaitingApproval = computed(() => this.auth.isAwaitingApproval());

  /** Links inside the account dropdown, chosen by role. */
  readonly menu = computed<MenuLink[]>(() => {
    const p = this.auth.user();
    if (!p) return [];
    switch (p.role) {
      case 'customer':
        return [
          { label: 'My Profile', url: '/account' },
          { label: 'My Addresses', url: '/account/addresses' },
          { label: 'My Reviews', url: '/account/reviews' },
          { label: 'My Orders', url: '/cart/orders' },
          { label: 'My Bookings', url: '/services/my-bookings' },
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

  /** Keeps the session on this device but requires fingerprint / Face ID to come back (BIO-02, BIO-03). */
  async lock(): Promise<void> {
    this.menuOpen.set(false);
    this.auth.lock();
    await this.router.navigateByUrl('/auth/login');
  }

  async logout(): Promise<void> {
    this.menuOpen.set(false);
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }
}
