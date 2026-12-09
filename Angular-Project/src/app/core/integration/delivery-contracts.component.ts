import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../auth/auth.service';
import type { CompanyRecord } from '../data/user-company.models';
import { GOVERNORATES } from '../data/user-company.models';
import type { DeliveryContract } from './delivery-cycle';
import { DeliveryCycleService } from './delivery-cycle.service';
import type { ShippableRow } from './delivery-cycle.service';
import { deliveryContractText } from './e-signature/drawn-signature';
import type { SignatureDrawing } from './e-signature/drawn-signature';
import { SignaturePadComponent } from './e-signature/signature-pad.component';

/**
 * /dashboard/company/delivery and /dashboard/service-provider/delivery: the supplier's delivery contracts (DEL-01) and shipment requests
 * (DEL-01 outbound, DEL-02 return; DFD SP21 delivery legs for a service provider's confirmed bookings).
 */
@Component({
  selector: 'app-delivery-contracts',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedModule, SignaturePadComponent],
  template: `
    <section class="page">
      <h1>{{ 'del.title' | t }}</h1>
      <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
      <p class="status-block status-confirmed" *ngIf="message" role="status">{{ message | tr }}</p>
      <p *ngIf="loading">{{ 'common.loading' | t }}</p>

      <h2>{{ 'del.contracts' | t }}</h2>
      <p class="text-muted" *ngIf="!loading && !contracts.length">{{ 'del.noContracts' | t }}</p>
      <ul>
        <li *ngFor="let c of contracts">
          {{ providerName(c.deliveryProviderCompanyId) }} · {{ c.serviceAreas.join(', ') }} ·
          {{ c.feePerLeg === null ? ('del.feeQuoted' | t) : (c.feePerLeg | money) }} ·
          {{ ('del.payer.' + (c.feePayer || 'customer')) | t }} · {{ ('del.status.' + c.status) | t }}
          <button type="button" class="btn btn-secondary" *ngIf="c.status === 'proposed'" (click)="end(c)" [disabled]="busy">{{ 'del.withdraw' | t }}</button>
          <span *ngIf="c.status === 'active'">
            <input class="form-control" [name]="'reason' + c.id" [(ngModel)]="reasons[c.id]" [attr.aria-label]="'del.endReason' | t" [placeholder]="'del.endReason' | t" maxlength="500" />
            <button type="button" class="btn btn-secondary" (click)="end(c)" [disabled]="busy">{{ 'del.end' | t }}</button>
          </span>
          <span *ngIf="c.endReason" class="text-muted"> · {{ c.endReason }}</span>
          <div class="contract-signatures" *ngIf="c.supplierSignature || c.providerSignature">
            <figure *ngIf="c.supplierSignature as s"><img [src]="s.image" [alt]="'ui.sig-supplier' | t" width="160" height="56" />
              <figcaption>{{ 'ui.sig-supplier' | t }}: {{ s.signedName }} · {{ s.signedAt | date:'medium' }}</figcaption></figure>
            <figure *ngIf="c.providerSignature as s"><img [src]="s.image" [alt]="'ui.sig-provider' | t" width="160" height="56" />
              <figcaption>{{ 'ui.sig-provider' | t }}: {{ s.signedName }} · {{ s.signedAt | date:'medium' }}</figcaption></figure>
          </div>
        </li>
      </ul>

      <h3>{{ 'del.add' | t }}</h3>
      <p class="text-muted" *ngIf="!loading && !providers.length">{{ 'del.noProviders' | t }}</p>
      <form *ngIf="providers.length" (ngSubmit)="add()" novalidate>
        <label>{{ 'del.provider' | t }}
          <select class="form-control" name="provider" [(ngModel)]="providerId" required>
            <option value="">{{ 'reg.choose' | t }}</option>
            <option *ngFor="let p of providers" [value]="p.id">{{ p.name }} ({{ p.serviceAreas.join(', ') }})</option>
          </select>
        </label>
        <fieldset><legend>{{ 'del.areas' | t }}</legend>
          <label *ngFor="let g of governorates"><input type="checkbox" [checked]="areas.has(g)" (change)="toggle(g)" /> {{ g }}</label>
        </fieldset>
        <label>{{ 'del.fee' | t }} <input class="form-control" type="number" min="0" step="0.001" name="fee" [(ngModel)]="fee" /></label>
        <label>{{ 'del.payer' | t }}
          <select class="form-control" name="payer" [(ngModel)]="payer">
            <option value="customer">{{ 'del.payer.customer' | t }}</option>
            <option value="supplier">{{ 'del.payer.supplier' | t }}</option>
          </select>
        </label>
        <fieldset *ngIf="providerId && areas.size">
          <legend>{{ 'ui.sig-title' | t }}</legend>
          <pre class="contract-text">{{ previewText() }}</pre>
          <label><input type="checkbox" name="signConsent" [(ngModel)]="signConsent" /> {{ 'ui.sig-consent' | t }}</label>
          <p>{{ 'ui.sig-draw' | t }}</p>
          <app-signature-pad (changed)="drawing = $event"></app-signature-pad>
          <p class="text-muted">{{ 'ui.sig-note' | t }}</p>
        </fieldset>
        <button class="btn btn-primary" type="submit" [disabled]="busy">{{ 'del.save' | t }}</button>
      </form>

      <h2>{{ 'del.shipments' | t }}</h2>
      <p class="text-muted" *ngIf="!loading && !rows.length">{{ (isProvider ? 'del.noShippableBooking' : 'del.noShippable') | t }}</p>
      <ul>
        <li *ngFor="let r of rows">
          {{ r.label | tr }} · {{ ('del.leg.' + r.legType) | t }} · {{ r.governorate || '—' }} ·
          <ng-container *ngIf="r.quote.quoteStatus === 'quoted'; else pending">{{ r.quote.customerCharge | money }} ({{ ('del.payer.' + r.quote.feePayer) | t }} · {{ 'ui.carrier-cost' | t }} {{ r.quote.carrierCost | money }})</ng-container>
          <ng-template #pending>{{ 'del.feePending' | t }}</ng-template>
          <ng-container *ngIf="!r.problem">
            <label>{{ 'ui.trip-cargo-kg' | t }} <input type="number" min="0" step="any" [(ngModel)]="cargo[key(r)].kg" [name]="'kg' + key(r)" /></label>
            <label>{{ 'ui.trip-cargo-m3' | t }} <input type="number" min="0" step="any" [(ngModel)]="cargo[key(r)].m3" [name]="'m3' + key(r)" /></label>
            <button type="button" class="btn btn-secondary" (click)="request(r)" [disabled]="busy">{{ 'del.request' | t }}</button>
          </ng-container>
          <span class="text-muted" *ngIf="r.problem"> — {{ r.problem }}</span>
        </li>
      </ul>
      <p class="text-muted">{{ 'del.limits' | t }}</p>
    </section>
  `,
  styles: [`
    .contract-text { white-space: pre-wrap; font-size: .85rem; background: #f6f6f6; padding: .75rem; border-radius: 6px; }
    .contract-signatures { display: flex; flex-wrap: wrap; gap: 1rem; margin-top: .5rem; }
    .contract-signatures img { border: 1px solid #ddd; background: #fff; border-radius: 4px; }
  `],
})
export class DeliveryContractsComponent implements OnInit {
  private readonly cycle = inject(DeliveryCycleService);
  readonly governorates = GOVERNORATES;
  contracts: DeliveryContract[] = [];
  providers: CompanyRecord[] = [];
  rows: ShippableRow[] = [];
  providerId = '';
  areas = new Set<string>();
  fee: number | null = null;
  /** Approved default: the customer pays the delivery fee. */
  payer: 'customer' | 'supplier' = 'customer';
  loading = true;
  busy = false;
  error = '';
  message = '';

  async ngOnInit(): Promise<void> { await this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      [this.contracts, this.providers, this.rows] = await Promise.all([this.cycle.contracts(), this.cycle.providers(), this.cycle.shippable()]);
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Delivery data could not be read.';
    } finally {
      this.loading = false;
    }
  }

  providerName(id: string): string { return this.providers.find((p) => p.id === id)?.name ?? `#${id}`; }
  toggle(g: string): void { if (!this.areas.delete(g)) this.areas.add(g); }

  private async run(task: () => Promise<unknown>, done: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      await task();
      this.message = done;
      await this.load();
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The change was not saved.';
    } finally {
      this.busy = false;
    }
  }

  drawing: SignatureDrawing = { image: '', points: 0 };
  signConsent = false;
  private feeValue(): number | null { return this.fee === null || (this.fee as unknown) === '' ? null : Number(this.fee); }
  /** The exact text the supplier signs (same function the service hashes). */
  previewText(): string {
    const supplier = String(this.auth.user()?.companyId ?? '');
    return deliveryContractText({ supplierCompanyId: supplier, deliveryProviderCompanyId: this.providerId, serviceAreas: [...this.areas], feePerLeg: this.feeValue(), feePayer: this.payer });
  }
  add(): Promise<void> {
    return this.run(async () => {
      await this.cycle.createContract(this.providerId, [...this.areas], this.feeValue(), this.payer, this.drawing, this.signConsent);
      this.signConsent = false;
    }, 'Contract signed and proposed. It becomes active when the provider signs and accepts.');
  }
  reasons: Record<string, string> = {};
  private readonly auth = inject(AuthService);
  readonly isProvider = this.auth.user()?.role === 'service_provider';
  end(c: DeliveryContract): Promise<void> { return this.run(() => this.cycle.endContract(c, this.reasons[c.id] ?? ''), c.status === 'proposed' ? 'Proposal withdrawn.' : 'Contract ended.'); }
  /** Optional cargo size per row (DFD SP61): helps the provider match a vehicle; empty means "not given", never guessed. */
  cargo: Record<string, { kg: number | null; m3: number | null }> = {};
  key(r: ShippableRow): string {
    const k = `${r.source.type}-${r.source.id}-${r.legType}`;
    this.cargo[k] ??= { kg: null, m3: null };
    return k;
  }
  request(r: ShippableRow): Promise<void> {
    const c = this.cargo[this.key(r)];
    const num = (v: number | null) => (v === null || (v as unknown) === '' ? null : Number(v));
    return this.run(() => this.cycle.requestShipment(r, num(c.kg), num(c.m3)), 'Shipment requested. The provider was notified.');
  }
}
