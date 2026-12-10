import { Component, inject } from '@angular/core';
import { AiAuditService } from '../../core/ai/services/ai-audit.service';
import type { AiAuditView } from '../../core/ai/services/ai-audit.service';
import { SharedModule } from '../../shared/shared.module';

/** Administrator view of the AI tool-use log. It shows where the records live and that they are not tamper-proof. */
@Component({
  selector: 'app-admin-ai-audit',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'dash.aiLog' | t">
      <button type="button" page-actions class="btn btn-primary" (click)="load()">{{ 'dash.refresh' | t }}</button>
    </app-page-header>
    <p *ngIf="error" class="error" role="alert">{{ error | tr }}</p>
    <ng-container *ngIf="view as v">
      <p class="notice" *ngIf="v.scope === 'platform'">{{ 'ui.shared-store-environment-aiauditurl-it-is-not' | t }}</p>
      <p class="notice" *ngIf="v.scope === 'this-browser'">
        {{ 'ui.these-records-exist-only-in-this-browser' | t }}
      </p>
      <div class="tool-filter">
        <label>{{ 'ui.audit-result' | t }}
          <select [(ngModel)]="result" name="result">
            <option value="all">{{ 'ui.all-messages' | t }}</option>
            <option value="denied">{{ 'ui.audit-denied' | t }} ({{ count(v, 'denied') }})</option>
            <option value="failed">{{ 'ui.audit-failed' | t }} ({{ count(v, 'failed') }})</option>
            <option value="allowed">{{ 'ui.audit-allowed' | t }} ({{ count(v, 'allowed') }})</option>
          </select>
        </label>
      </div>
      <p *ngIf="!v.records.length" class="tool-empty">{{ 'ui.no-ai-tool-calls-recorded-yet' | t }}</p>
      <div class="records">
        <article class="record" *ngFor="let r of shown(v)">
          <header class="record-heading">
            <h2>{{ r.tool }}</h2>
            <span class="record-status" [attr.data-status]="r.result === 'allowed' ? 'active' : 'pending'">{{ r.result | tr }}</span>
          </header>
          <p class="record-meta">{{ r.at | date:'medium' }} · {{ r.actorRole }} · {{ r.reason }} · {{ r.model }} · {{ r.requestId }}<span *ngIf="r.durationMs !== null"> · {{ r.durationMs }} ms</span></p>
        </article>
      </div>
    </ng-container>
  `,
  styleUrls: ['./admin-page.css'],
})
export class AdminAiAuditComponent {
  private readonly audit = inject(AiAuditService);
  view: AiAuditView | null = null;
  error = '';
  /** DFD AD48: show only denied (access violations) or failed calls. */
  result: 'all' | 'denied' | 'failed' | 'allowed' = 'all';

  shown(v: AiAuditView) {
    return this.result === 'all' ? v.records : v.records.filter((r) => r.result === this.result);
  }

  count(v: AiAuditView, result: string): number {
    return v.records.filter((r) => r.result === result).length;
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    try {
      this.view = this.audit.listForAdmin();
      this.error = '';
    } catch (e) {
      this.view = null;
      this.error = e instanceof Error ? e.message : 'The log could not be read.';
      return;
    }
    // shared store only when one is configured; the local telemetry stays visible if it cannot be read
    if (!this.audit.sink) return;
    try {
      this.view = { scope: 'platform', tamperProof: false, records: await this.audit.listSharedForAdmin() };
    } catch (e) {
      this.error = `Shared store: ${e instanceof Error ? e.message : 'could not be read'}. Showing this browser's copy.`;
    }
  }
}
