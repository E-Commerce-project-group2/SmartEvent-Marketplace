import { Component, OnInit, inject } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../auth/auth.service';
import { UserService } from '../data/user.service';
import { accessReview } from './access-log';
import type { AccessRow } from './access-log';
import { compareNewest } from '../../features/admin/admin-records';

function lastActivity(row: AccessRow): string {
  return compareNewest(row.lastSuccess, row.lastRefused) <= 0 ? row.lastSuccess : row.lastRefused;
}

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
      <table class="table access-accounts">
        <thead><tr><th scope="col">{{ 'ui.access-account' | t }}</th><th scope="col">{{ 'ui.access-role' | t }}</th><th scope="col">{{ 'ui.access-last' | t }}</th><th scope="col">{{ 'ui.access-success' | t }}</th><th scope="col">{{ 'ui.access-refused' | t }}</th><th scope="col">{{ 'ui.access-history' | t }}</th></tr></thead>
        <tbody>
          <ng-container *ngFor="let r of shown()">
            <tr class="access-account-row">
              <td>{{ r.name }}<br /><span class="text-muted">{{ r.email }} · {{ $any(r.status) | tr }}</span></td>
              <td>{{ $any(r.role) | tr }}</td>
              <td>{{ r.lastSuccess ? (r.lastSuccess | date:'medium') : ('ui.access-never' | t) }}</td>
              <td>{{ r.successCount }}</td>
              <td [class.text-danger]="r.refusedCount">{{ r.refusedCount }}</td>
              <td>
                <button *ngIf="r.entries.length" type="button" class="access-history-toggle"
                  [attr.aria-label]="('ui.access-history' | t) + ' · ' + (r.name || r.email)"
                  [attr.aria-expanded]="expanded.has(r.id)"
                  [attr.aria-controls]="expanded.has(r.id) ? 'access-history-' + r.id : null"
                  (click)="toggleHistory(r.id)">
                  <span aria-hidden="true" class="access-history-arrow">▾</span>{{ r.entries.length | number }}
                </button>
              </td>
            </tr>
            <tr *ngIf="expanded.has(r.id)" class="access-history-row" [id]="'access-history-' + r.id">
              <td colspan="6">
                <div class="table-container access-history-panel" tabindex="0" role="region"
                  [attr.aria-label]="('ui.access-history' | t) + ' · ' + (r.name || r.email)">
                  <table class="data-table">
                    <thead><tr>
                      <th scope="col">{{ 'ui.time' | t }}</th>
                      <th scope="col">{{ 'ui.method' | t }}</th>
                      <th scope="col">{{ 'ui.status' | t }}</th>
                      <th scope="col">{{ 'ui.reason' | t }}</th>
                    </tr></thead>
                    <tbody>
                      <tr *ngFor="let e of r.entries">
                        <td><time [attr.datetime]="e.at">{{ e.at | date:'medium' }}</time></td>
                        <td>{{ ('ui.access-method-' + e.method) | t }}</td>
                        <td><span class="access-outcome" [class.access-outcome-refused]="e.outcome === 'refused'">
                          {{ ('ui.access-outcome-' + e.outcome) | t }}
                        </span></td>
                        <td>{{ e.reason || '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </td>
            </tr>
          </ng-container>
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
  readonly expanded = new Set<string>();
  filter: 'all' | 'refused' = 'all';

  ngOnInit(): void {
    void this.load();
  }

  shown(): AccessRow[] {
    return this.filter === 'refused' ? this.rows.filter((r) => r.refusedCount > 0) : this.rows;
  }

  toggleHistory(id: string): void {
    if (this.expanded.has(id)) this.expanded.delete(id);
    else this.expanded.add(id);
  }

  async load(): Promise<void> {
    if (!this.auth.hasRole(['admin'])) { this.error = 'Only an administrator can see the access log.'; return; }
    this.loading = true;
    try {
      this.rows = accessReview(await this.users.list())
        .sort((a, b) => compareNewest(lastActivity(a), lastActivity(b)));
    } catch {
      this.error = 'The access log could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
