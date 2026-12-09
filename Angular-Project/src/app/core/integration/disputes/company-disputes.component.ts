import { Component, OnInit, inject } from '@angular/core';
import { SharedModule } from '../../../shared/shared.module';
import { DISPUTE_REASONS } from './dispute.rules';
import type { DisputeReason, DisputeRecord } from './dispute.rules';
import { DisputeService } from './dispute.service';

/** Supplier page (equipment company or service provider): read-only list of disputes about this company's transactions. */
@Component({
  selector: 'app-company-disputes',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'dash.disputes' | t"></app-page-header>
    <p *ngIf="!svc.configured" class="notice" role="status">{{ 'ui.disputes-are-not-set-up-yet' | t }}</p>
    <ng-container *ngIf="svc.configured">
      <p class="text-muted">{{ 'ui.disputes-customers-opened-about-your-transactions-an' | t }}</p>
      <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
      <p *ngIf="loadError" class="error" role="alert">{{ loadError | tr }}</p>
      <p *ngIf="!loading && !loadError && !disputes.length" class="text-muted">{{ 'ui.no-disputes-about-your-company' | t }}</p>
      <article class="card card-body" *ngFor="let d of disputes">
        <h3>{{ d.sourceLabel }} · {{ d.status.replace('_', ' ') }}</h3>
        <p class="text-muted">{{ d.createdAt | date:'medium' }} · {{ labelOf(d.reason) | tr }}</p>
        <p>{{ d.description }}</p>
        <p *ngIf="d.resolution"><strong>{{ 'ui.decision' | t }}</strong> {{ d.resolution }}</p>
      </article>
    </ng-container>
  `,
})
export class CompanyDisputesComponent implements OnInit {
  readonly svc = inject(DisputeService);
  disputes: DisputeRecord[] = [];
  loading = false;
  loadError = '';

  ngOnInit(): void {
    if (this.svc.configured) void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      this.disputes = await this.svc.forMyCompany();
      this.loadError = '';
    } catch (e) {
      this.loadError = e instanceof Error ? e.message : 'Disputes could not be loaded.';
    } finally {
      this.loading = false;
    }
  }

  labelOf(reason: DisputeReason): string {
    return DISPUTE_REASONS.find((r) => r.value === reason)?.label ?? reason;
  }
}
