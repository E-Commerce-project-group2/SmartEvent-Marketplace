import { Component, OnInit, inject } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../auth/auth.service';
import { UserService } from '../data/user.service';
import { accessReview } from './access-log';
import type { AccessRow } from './access-log';

/**
 * /dashboard/admin/access (AD10): sign-in history per account (successful and refused sign-ins), kept apart from the AI
 * operational audit (/dashboard/admin/ai-audit). Read only. The records live on MockAPI `users` and any client can write them,
 * so they help an administrator review access; they are not a tamper-proof security log.
 */
@Component({
  selector: 'app-admin-access-log',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.access-title' | t" [description]="'ui.access-subtitle' | t"></app-page-header>
    <p class="text-muted">{{ 'ui.access-limits' | t }}</p>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
    <ng-container *ngIf="!loading && !error">
      <label>{{ 'ui.access-filter' | t }}
        <select class="form-control" name="filter" [(ngModel)]="filter">
          <option value="all">{{ 'ui.risk-all' | t }}</option>
          <option value="refused">{{ 'ui.access-refused-only' | t }}</option>
        </select>
      </label>
      <table class="table">
        <thead><tr><th scope="col">{{ 'ui.access-account' | t }}</th><th scope="col">{{ 'ui.access-role' | t }}</th><th scope="col">{{ 'ui.access-last' | t }}</th><th scope="col">{{ 'ui.access-success' | t }}</th><th scope="col">{{ 'ui.access-refused' | t }}</th><th scope="col">{{ 'ui.access-history' | t }}</th></tr></thead>
        <tbody>
          <tr *ngFor="let r of shown()">
            <td>{{ r.name }}<br /><span class="text-muted">{{ r.email }} · {{ $any(r.status) | tr }}</span></td>
            <td>{{ $any(r.role) | tr }}</td>
            <td>{{ r.lastSuccess ? (r.lastSuccess | date:'medium') : ('ui.access-never' | t) }}</td>
            <td>{{ r.successCount }}</td>
            <td [class.text-danger]="r.refusedCount">{{ r.refusedCount }}</td>
            <td>
              <details *ngIf="r.entries.length"><summary>{{ r.entries.length }}</summary>
                <ul><li *ngFor="let e of r.entries">{{ e.at | date:'medium' }} · {{ ('ui.access-method-' + e.method) | t }} · {{ ('ui.access-outcome-' + e.outcome) | t }}<span *ngIf="e.reason"> · {{ e.reason }}</span></li></ul>
              </details>
            </td>
          </tr>
        </tbody>
      </table>
    </ng-container>
  `,
})
export class AdminAccessLogComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);

  loading = false;
  error = '';
  rows: AccessRow[] = [];
  filter: 'all' | 'refused' = 'all';

  ngOnInit(): void {
    void this.load();
  }

  shown(): AccessRow[] {
    return this.filter === 'refused' ? this.rows.filter((r) => r.refusedCount > 0) : this.rows;
  }

  async load(): Promise<void> {
    if (!this.auth.hasRole(['admin'])) { this.error = 'Only an administrator can see the access log.'; return; }
    this.loading = true;
    try {
      this.rows = accessReview(await this.users.list());
    } catch {
      this.error = 'The access log could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
