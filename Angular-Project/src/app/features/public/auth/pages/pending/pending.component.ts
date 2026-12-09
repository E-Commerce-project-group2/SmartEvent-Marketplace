import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { roleHome } from '../../../../../core/auth/auth.models';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';

/** "Waiting for approval" page for company and service provider accounts that are not active yet. */
@Component({
  selector: 'app-pending',
  standalone: false,
  templateUrl: './pending.component.html',
  styleUrls: ['./pending.component.css'],
})
export class PendingComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);
  private readonly router = inject(Router);

  readonly user = this.auth.user;
  readonly company = signal<CompanyRecord | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const profile = await this.auth.refreshProfile();
      if (profile && this.auth.effectiveStatus() === 'active') {
        await this.router.navigateByUrl(roleHome(profile.role)); // approved in the meantime
        return;
      }
      const companyId = profile?.companyId;
      this.company.set(companyId ? await this.companies.getById(companyId) : null);
    } catch {
      this.error.set('We could not check your status. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  check(): void {
    void this.load();
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }
}
