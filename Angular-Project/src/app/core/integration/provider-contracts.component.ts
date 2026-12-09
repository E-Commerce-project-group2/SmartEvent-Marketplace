import { Component, OnInit, inject } from '@angular/core';
import { DeliveryApiService } from '../../members/dana/delivery/delivery-api.service';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import type { DeliveryContract } from './delivery-cycle';
import { DeliveryCycleService } from './delivery-cycle.service';
import { deliveryReport } from './delivery-report';
import type { DeliveryReport } from './delivery-report';
import { deliveryContractText, drawnSignatureMatches } from './e-signature/drawn-signature';
import type { SignatureDrawing } from './e-signature/drawn-signature';
import { SignaturePadComponent } from './e-signature/signature-pad.component';

/**
 * Delivery provider (category 8) page: answer contract proposals, end active contracts, and see a delivery report
 * (DFD SP58, SP59, SP69). Shipments themselves are handled on Dana's Deliveries page.
 */
@Component({
  selector: 'app-provider-contracts',
  standalone: true,
  imports: [SharedModule, SignaturePadComponent],
  template: `
    <app-page-header [title]="'ui.pc-title' | t" [description]="'ui.pc-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
    <p class="status-block status-confirmed" *ngIf="message" role="status">{{ message | tr }}</p>

    <h2>{{ 'del.contracts' | t }}</h2>
    <p class="text-muted" *ngIf="!loading && !contracts.length">{{ 'del.noContracts' | t }}</p>
    <article class="card card-body" *ngFor="let c of contracts">
      <h3>{{ nameOf(c.supplierCompanyId) }} · {{ ('del.status.' + c.status) | t }}</h3>
      <p>{{ c.serviceAreas.join(', ') }} · {{ c.feePerLeg === null ? ('del.feeQuoted' | t) : (c.feePerLeg | money) }} ·
        {{ c.feePayer ? (('del.payer.' + c.feePayer) | t) : ('del.payerOpen' | t) }}</p>
      <p class="text-muted">{{ c.createdAt | date:'medium' }}<span *ngIf="c.endReason"> · {{ c.endReason }}</span></p>
      <div class="contract-signatures" *ngIf="c.supplierSignature || c.providerSignature">
        <figure *ngIf="c.supplierSignature as s"><img [src]="s.image" [alt]="'ui.sig-supplier' | t" width="160" height="56" />
          <figcaption>{{ 'ui.sig-supplier' | t }}: {{ s.signedName }} · {{ s.signedAt | date:'medium' }}
            <span *ngIf="valid[c.id] === false" class="error"> · {{ 'ui.sig-changed' | t }}</span></figcaption></figure>
        <figure *ngIf="c.providerSignature as s"><img [src]="s.image" [alt]="'ui.sig-provider' | t" width="160" height="56" />
          <figcaption>{{ 'ui.sig-provider' | t }}: {{ s.signedName }} · {{ s.signedAt | date:'medium' }}</figcaption></figure>
      </div>
      <div *ngIf="c.status === 'proposed'">
        <ng-container *ngIf="signing === c.id; else choose">
          <pre class="contract-text">{{ textOf(c) }}</pre>
          <label><input type="checkbox" [name]="'consent' + c.id" [(ngModel)]="signConsent" /> {{ 'ui.sig-consent' | t }}</label>
          <p>{{ 'ui.sig-draw' | t }}</p>
          <app-signature-pad (changed)="drawing = $event"></app-signature-pad>
          <p class="text-muted">{{ 'ui.sig-note' | t }}</p>
          <button type="button" class="btn btn-primary" (click)="act(c, 'accept')" [disabled]="busy">{{ 'ui.sig-sign-accept' | t }}</button>
          <button type="button" class="btn btn-secondary" (click)="signing = ''" [disabled]="busy">{{ 'ui.sig-cancel' | t }}</button>
        </ng-container>
        <ng-template #choose>
          <button type="button" class="btn btn-primary" (click)="openSigning(c)" [disabled]="busy">{{ 'ui.sig-review' | t }}</button>
          <button type="button" class="btn btn-secondary" (click)="act(c, 'decline')" [disabled]="busy">{{ 'ui.pc-decline' | t }}</button>
        </ng-template>
      </div>
      <div *ngIf="c.status === 'active'">
        <input class="form-control" [name]="'r' + c.id" [(ngModel)]="reasons[c.id]" [attr.aria-label]="'del.endReason' | t" [placeholder]="'del.endReason' | t" maxlength="500" />
        <button type="button" class="btn btn-secondary" (click)="act(c, 'end')" [disabled]="busy">{{ 'del.end' | t }}</button>
      </div>
    </article>

    <h2>{{ 'ui.dr-title' | t }}</h2>
    <dl class="stats" *ngIf="report">
      <dt>{{ 'ui.dr-shipments' | t }}</dt><dd>{{ report.shipments }}</dd>
      <dt>{{ 'ui.dr-delivery-legs' | t }}</dt><dd>{{ report.deliveryLegs }}</dd>
      <dt>{{ 'ui.dr-return-legs' | t }}</dt><dd>{{ report.returnLegs }}</dd>
      <dt>{{ 'ui.dr-open' | t }}</dt><dd>{{ report.open }}</dd>
      <dt>{{ 'ui.dr-delivered' | t }}</dt><dd>{{ report.delivered }}</dd>
      <dt>{{ 'ui.dr-failed' | t }}</dt><dd>{{ report.failed }}</dd>
      <dt>{{ 'ui.dr-open-exceptions' | t }}</dt><dd>{{ report.openExceptions }}</dd>
      <dt>{{ 'ui.dr-quoted-fees' | t }}</dt><dd>{{ report.quotedFees | money }}</dd>
      <dt>{{ 'ui.dr-unquoted' | t }}</dt><dd>{{ report.unquotedLegs }}</dd>
    </dl>
    <p class="text-muted">{{ 'ui.dr-note' | t }}</p>
  `,
  styles: [`
    .contract-text { white-space: pre-wrap; font-size: .85rem; background: #f6f6f6; padding: .75rem; border-radius: 6px; }
    .contract-signatures { display: flex; flex-wrap: wrap; gap: 1rem; margin: .5rem 0; }
    .contract-signatures img { border: 1px solid #ddd; background: #fff; border-radius: 4px; }
  `],
})
export class ProviderContractsComponent implements OnInit {
  private readonly cycle = inject(DeliveryCycleService);
  private readonly shipments = inject(DeliveryApiService);
  private readonly companies = inject(CompanyService);
  private readonly auth = inject(AuthService);
  contracts: DeliveryContract[] = [];
  names: Record<string, string> = {};
  reasons: Record<string, string> = {};
  report: DeliveryReport | null = null;
  /** Per contract: does the supplier's signature still match the terms? (null = not signed) */
  valid: Record<string, boolean | null> = {};
  signing = '';
  signConsent = false;
  drawing: SignatureDrawing = { image: '', points: 0 };
  loading = false;
  busy = false;
  error = '';
  message = '';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      const me = String(this.auth.user()?.companyId ?? '');
      const [contracts, shipments, all] = await Promise.all([this.cycle.providerContracts(), this.shipments.listForProvider(me), this.companies.listAll()]);
      this.contracts = contracts;
      for (const c of contracts) this.valid[c.id] = c.supplierSignature ? await drawnSignatureMatches(c.supplierSignature, this.textOf(c)) : null;
      this.names = Object.fromEntries(all.map((c) => [String(c.id), c.name]));
      this.report = deliveryReport(shipments.map((s) => ({ recordType: 'shipment', ...(s as unknown as Record<string, unknown>) })));
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Delivery contracts could not be loaded.';
    } finally {
      this.loading = false;
    }
  }

  textOf(c: DeliveryContract): string {
    return deliveryContractText(c);
  }

  openSigning(c: DeliveryContract): void {
    this.signing = c.id;
    this.signConsent = false;
    this.drawing = { image: '', points: 0 };
  }

  nameOf(id: string): string {
    return this.names[id] ?? `#${id}`;
  }

  async act(c: DeliveryContract, action: 'accept' | 'decline' | 'end'): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      await this.cycle.providerAct(c, action, this.reasons[c.id] ?? '', action === 'accept' ? this.drawing : null, this.signConsent);
      if (action === 'accept') this.signing = '';
      this.message = action === 'accept' ? 'Contract accepted. The supplier can now request shipments.' : action === 'decline' ? 'Contract declined.' : 'Contract ended.';
      await this.load();
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The change was not saved.';
    } finally {
      this.busy = false;
    }
  }
}
