import { Component, inject } from '@angular/core';
import { canMove } from '../../core/integration/disputes/dispute.rules';
import type { DisputeRecord, DisputeStatus } from '../../core/integration/disputes/dispute.rules';
import { DisputeService } from '../../core/integration/disputes/dispute.service';
import { SharedModule } from '../../shared/shared.module';

/** Administrator: review disputes and record a decision. No money moves here; refunds stay in the payment flow. */
@Component({
  selector: 'app-admin-disputes',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'dash.disputes' | t">
      <button type="button" page-actions class="btn btn-primary" (click)="load()">{{ 'dash.refresh' | t }}</button>
    </app-page-header>
    <p *ngIf="!svc.configured" class="notice" role="status">{{ 'ui.the-disputes-resource-is-not-set-up' | t }}</p>
    <p *ngIf="error" class="error" role="alert">{{ error | tr }}</p>
    <label *ngIf="svc.configured">{{ 'ui.status' | t }}
      <select [(ngModel)]="filter"><option value="">{{ 'ui.all' | t }}</option><option *ngFor="let s of statuses" [value]="s">{{ s.replace('_', ' ') }}</option></select>
    </label>
    <div class="records">
      <article class="record" *ngFor="let d of visible">
        <header class="record-heading">
          <h2>{{ d.sourceLabel }}</h2>
          <span class="record-status" [attr.data-status]="d.status === 'resolved' ? 'active' : 'pending'">{{ d.status.replace('_', ' ') }}</span>
        </header>
        <p class="record-meta">{{ d.createdAt | date:'medium' }} {{ 'ui.customer' | t }} {{ d.customerId }} {{ 'ui.company' | t }} {{ d.companyId }} · {{ d.reason }}</p>
        <p>{{ d.description }}</p>
        <p *ngIf="d.resolution"><strong>{{ 'ui.decision' | t }}</strong> {{ d.resolution }}</p>
        <ng-container *ngIf="d.status === 'open' || d.status === 'under_review'">
          <label>{{ 'ui.decision-note-shown-to-the-customer' | t }} <textarea [(ngModel)]="notes[d.id]" rows="2" maxlength="1000"></textarea></label>
          <div class="actions">
            <button class="btn" type="button" *ngIf="can(d, 'under_review')" (click)="decide(d, 'under_review')">{{ 'ui.start-review' | t }}</button>
            <button class="btn btn-primary" type="button" (click)="decide(d, 'resolved')">{{ 'ui.resolve' | t }}</button>
            <button class="btn" type="button" (click)="decide(d, 'rejected')">{{ 'ui.reject' | t }}</button>
          </div>
        </ng-container>
      </article>
    </div>
  `,
  styleUrls: ['./admin-page.css'],
})
export class AdminDisputesComponent {
  readonly svc = inject(DisputeService);
  readonly statuses: DisputeStatus[] = ['open', 'under_review', 'resolved', 'rejected'];
  disputes: DisputeRecord[] = [];
  notes: Record<string, string> = {};
  filter = 'open';
  error = '';

  get visible(): DisputeRecord[] {
    return this.disputes.filter((d) => !this.filter || d.status === this.filter);
  }

  can(d: DisputeRecord, to: DisputeStatus): boolean {
    return canMove(d.status, to);
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    if (!this.svc.configured) return;
    try {
      this.disputes = await this.svc.all();
      this.error = '';
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Disputes could not be loaded.';
    }
  }

  async decide(d: DisputeRecord, to: DisputeStatus): Promise<void> {
    try {
      const saved = await this.svc.decide(d.id, to, this.notes[d.id] ?? '');
      this.disputes = this.disputes.map((x) => (x.id === saved.id ? saved : x));
      this.error = '';
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The decision was not saved.';
    }
  }
}
