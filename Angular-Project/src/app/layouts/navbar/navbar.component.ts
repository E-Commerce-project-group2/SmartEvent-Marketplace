import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { roleHome } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-navbar',
  standalone: false,
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.css'],
})
export class NavbarComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly user = this.auth.firebaseUser;
  readonly profile = this.auth.user;
  /** Dashboard link for company, service provider and admin accounts (customers have none). */
  readonly dashboardUrl = computed(() => {
    const p = this.auth.user();
    return p && p.role !== 'customer' ? roleHome(p.role) : null;
  });

  async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }
}
