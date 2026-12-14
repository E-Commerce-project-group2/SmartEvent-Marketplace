import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { roleHome } from '../../../../../core/auth/auth.models';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import { NotificationService } from '../../../../../core/data/notification.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import type { NotificationRecord } from '../../../../../core/models/notification.model';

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
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);

  readonly user = this.auth.user;
  readonly company = signal<CompanyRecord | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly correction = signal<NotificationRecord | null>(null);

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
      const company = companyId ? await this.companies.getById(companyId) : null;
      this.company.set(company);
      this.correction.set(null);
      if (company?.status === 'pending' && profile) {
        const notices = await this.notifications.listFor(profile.id, profile.role).catch(() => []);
        this.correction.set(notices.find((notice) =>
          notice.type === 'account_review' && notice.title === 'Correction requested' &&
          notice.relatedRef?.type === 'company' && notice.relatedRef.refId === company.id,
        ) ?? null);
      }
    } catch {
      this.error.set('We could not check your status. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  check(): void {
    void this.load();
  }

  async editApplication(): Promise<void> {
    const notice = this.correction();
    const user = this.user();
    if (!notice || !user) return;
    await this.notifications.markRead(notice.id, user.id, user.role).catch(() => undefined);
    await this.router.navigateByUrl('/auth/pending/edit');
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }
}
