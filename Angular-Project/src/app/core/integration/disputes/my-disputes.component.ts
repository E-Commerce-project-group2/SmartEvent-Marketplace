import { Component, inject } from '@angular/core';
import { SharedModule } from '../../../shared/shared.module';
import { DISPUTE_REASONS, MAX_DESCRIPTION } from './dispute.rules';
import type { DisputeReason, DisputeRecord, DisputeSource } from './dispute.rules';
import { DisputeService } from './dispute.service';

/** Customer page: open a dispute about one of your own orders or rentals, and follow its status. */
@Component({
  selector: 'app-my-disputes',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.my-disputes' | t"></app-page-header>
    <p *ngIf="!svc.configured" class="notice" role="status">{{ 'ui.disputes-are-not-set-up-yet-contact' | t }}</p>
    <ng-container *ngIf="svc.configured">
      <form class="card card-body" (ngSubmit)="submit()">
        <h2>{{ 'ui.report-a-problem' | t }}</h2>
        <label>{{ 'ui.transaction' | t }}
          <select name="source" [(ngModel)]="source" required>
            <option value="">{{ 'reg.choose' | t }}</option>
            <option *ngFor="let s of sources" [value]="s.type + ':' + s.id">{{ s.label | tr }}</option>
          </select>
        </label>
        <label>{{ 'ui.reason' | t }}
          <select name="reason" [(ngModel)]="reason" required>
            <option *ngFor="let r of reasons" [value]="r.value">{{ r.label | tr }}</option>
          </select>
        </label>
        <label>{{ 'ui.what-happened' | t }} <textarea name="description" [(ngModel)]="description" rows="4" [attr.maxlength]="max" required></textarea></label>
        <p *ngIf="formError" class="error" role="alert">{{ formError | tr }}</p>
        <p *ngIf="saved" role="status">{{ 'ui.your-dispute-was-sent-an-administrator-will' | t }}</p>
        <button class="btn btn-primary" type="submit" [disabled]="busy">{{ 'ui.send' | t }}</button>
      </form>
      <p *ngIf="loadError" class="error" role="alert">{{ loadError | tr }}</p>
      <p *ngIf="!loadError && !disputes.length" class="text-muted">{{ 'ui.you-have-no-disputes' | t }}</p>
      <article class="card card-body" *ngFor="let d of disputes">
        <h3>{{ d.sourceLabel }} · {{ d.status.replace('_', ' ') }}</h3>
        <p class="text-muted">{{ d.createdAt | date:'medium' }} · {{ labelOf(d.reason) | tr }}</p>
        <p>{{ d.description }}</p>
        <p *ngIf="d.resolution"><strong>{{ 'ui.decision' | t }}</strong> {{ d.resolution }}</p>
      </article>
    </ng-container>
  `,
})
export class MyDisputesComponent {
  readonly svc = inject(DisputeService);
  readonly reasons = DISPUTE_REASONS;
  readonly max = MAX_DESCRIPTION;
  sources: { type: DisputeSource; id: string; label: string }[] = [];
  disputes: DisputeRecord[] = [];
  source = '';
  reason: DisputeReason = 'not_delivered';
  description = '';
  busy = false;
  saved = false;
  formError = '';
  loadError = '';

  ngOnInit(): void { void this.load(); }

  labelOf(reason: DisputeReason): string {
    return this.reasons.find((r) => r.value === reason)?.label ?? reason;
  }

  async load(): Promise<void> {
    if (!this.svc.configured) return;
    try {
      [this.disputes, this.sources] = await Promise.all([this.svc.mine(), this.svc.disputable()]);
      this.loadError = '';
    } catch {
      this.loadError = 'Your disputes could not be loaded. Try again later.';
    }
  }

  async submit(): Promise<void> {
    const [type, id] = this.source.split(':');
    this.busy = true;
    this.saved = false;
    this.formError = '';
    try {
      await this.svc.open({ sourceType: type as DisputeSource, sourceId: id ?? '', reason: this.reason, description: this.description });
      this.saved = true;
      this.description = '';
      this.source = '';
      await this.load();
    } catch (e) {
      this.formError = e instanceof Error ? e.message : 'The dispute could not be sent.';
    } finally {
      this.busy = false;
    }
  }
}
