import { downloadAgreementPdf } from './e-signature/agreement-pdf';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../auth/auth.service';
import type { CompanyRecord } from '../data/user-company.models';
import { quoteLeg, visibleContractsByCompany } from './delivery-cycle';
import type { DeliveryContract, LegQuote } from './delivery-cycle';
import { DeliveryCycleService } from './delivery-cycle.service';
import type { ShippableRow } from './delivery-cycle.service';
import { shipmentTrackingSteps } from '../services/tracking-steps';
import type { TrackingStep } from '../services/tracking-steps';
import type { DeliveryShipment } from '../../members/dana/delivery/delivery-rules';
import { TWO_DECIMAL_CONTRACT_VERSION, deliveryContractText } from './e-signature/drawn-signature';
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
      <p class="status-block status-pending" *ngIf="error && !addingContract && !endContract" role="alert">{{ error | tr }}</p>
      <p class="status-block status-confirmed" *ngIf="message" role="status">{{ message | tr }}</p>
      <p *ngIf="loading">{{ 'common.loading' | t }}</p>

      <div class="contract-heading">
        <h2>{{ 'del.contracts' | t }}</h2>
        <button type="button" class="btn btn-primary" (click)="openAdd()" [disabled]="loading || busy || !availableContractProviders.length">{{ 'del.add' | t }}</button>
      </div>
      <p class="text-muted" *ngIf="!loading && !contracts.length">{{ 'del.noContracts' | t }}</p>
      <p class="text-muted" *ngIf="!loading && !providers.length">{{ 'del.noProviders' | t }}</p>
      <p class="text-muted" *ngIf="!loading && providers.length && !availableContractProviders.length">
        {{ 'All available carriers already have an active or pending contract.' | tr }}
      </p>
      <div class="table-container" *ngIf="contracts.length">
        <table class="data-table">
          <thead><tr>
            <th scope="col">{{ 'del.provider' | t }}</th><th scope="col">{{ 'del.areas' | t }}</th>
            <th scope="col">{{ 'Fee per leg' | tr }}</th><th scope="col">{{ 'del.payer' | t }}</th>
            <th scope="col">{{ 'Status' | tr }}</th><th scope="col">{{ 'Actions' | tr }}</th>
          </tr></thead>
          <tbody>
            <tr *ngFor="let c of visibleContracts">
              <th scope="row">{{ providerName(c.deliveryProviderCompanyId) }}</th>
              <td>{{ c.serviceAreas.join(', ') }}</td>
              <td>{{ c.feePerLeg === null ? ('del.feeQuoted' | t) : (c.feePerLeg | currency:'JOD':'code':'1.2-2') }}</td>
              <td>{{ ('del.payer.' + (c.feePayer || 'customer')) | t }}</td>
              <td><span class="badge contract-status" [attr.data-status]="c.status">{{ ('del.status.' + c.status) | t }}</span></td>
              <td><div class="row-actions">
                <button type="button" class="btn btn-secondary" (click)="detailContract = c">{{ 'Details' | tr }}</button>
                <button type="button" class="btn btn-secondary" *ngIf="c.status === 'proposed'" (click)="end(c)" [disabled]="busy">{{ 'del.withdraw' | t }}</button>
                <button type="button" class="btn btn-danger" *ngIf="c.status === 'active'" (click)="openEnd(c)" [disabled]="busy">{{ 'del.end' | t }}</button>
              </div></td>
            </tr>
          </tbody>
        </table>
      </div>

      <app-modal [open]="!!detailContract" [title]="'Contract details' | tr" size="lg" (closed)="detailContract = null">
        <ng-container *ngIf="detailContract as c">
      <p *ngIf="contractDownloadError" class="status-block status-pending" role="alert">{{ contractDownloadError | tr }}</p>
          <h3>{{ providerName(c.deliveryProviderCompanyId) }}</h3>
          <p>{{ ('del.status.' + c.status) | t }} &middot; {{ c.createdAt | date:'medium' }}</p>
          <pre class="contract-text">{{ terms(c) }}</pre>
          <p *ngIf="c.endReason">{{ 'del.endReason' | t }} &middot; {{ c.endReason }}</p>
          <div class="contract-signatures" *ngIf="c.supplierSignature || c.providerSignature; else noSignatures">
            <figure *ngIf="c.supplierSignature as s"><img [src]="s.image" [alt]="'ui.sig-supplier' | t" width="160" height="56" />
              <figcaption>{{ 'ui.sig-supplier' | t }} &middot; {{ s.signedName }} &middot; {{ s.signedAt | date:'medium' }}</figcaption></figure>
            <figure *ngIf="c.providerSignature as s"><img [src]="s.image" [alt]="'ui.sig-provider' | t" width="160" height="56" />
              <figcaption>{{ 'ui.sig-provider' | t }} &middot; {{ s.signedName }} &middot; {{ s.signedAt | date:'medium' }}</figcaption></figure>
          </div>
          <ng-template #noSignatures><p>{{ 'No signatures recorded.' | tr }}</p></ng-template>
        </ng-container>
      <button modal-footer *ngIf="detailContract as c" type="button" class="btn btn-primary"
        [disabled]="downloadingContract" (click)="downloadContract(c)">{{ 'Download PDF' | tr }}</button>
        <button modal-footer type="button" class="btn btn-secondary" (click)="detailContract = null">{{ 'ui.close' | t }}</button>
      </app-modal>

      <app-modal [open]="!!endContract" [title]="'del.end' | t" [closeOnBackdrop]="!busy" (closed)="closeEnd()">
        <form *ngIf="endContract as c" (ngSubmit)="end(c)" class="contract-form">
          <p>{{ providerName(c.deliveryProviderCompanyId) }}</p>
          <label>{{ 'del.endReason' | t }}
            <input class="form-control" name="reason" [(ngModel)]="endReason" maxlength="500" required />
          </label>
          <p *ngIf="error" class="form-error" role="alert">{{ error | tr }}</p>
          <button type="submit" class="btn btn-danger" [disabled]="busy || !endReason.trim()">{{ 'del.end' | t }}</button>
        </form>
      </app-modal>

      <app-modal [open]="addingContract" [title]="'del.add' | t" size="lg" [closeOnBackdrop]="!busy" (closed)="closeAdd()">
      <form *ngIf="addingContract" class="contract-form" (ngSubmit)="add()" novalidate>
        <label>{{ 'del.provider' | t }}
          <select class="form-control" name="provider" [ngModel]="providerId" (ngModelChange)="chooseProvider($event)" required>
            <option value="">{{ 'reg.choose' | t }}</option>
            <option *ngFor="let p of availableContractProviders" [value]="p.id">{{ p.name }} ({{ p.serviceAreas.join(', ') }})</option>
          </select>
        </label>
        <fieldset><legend>{{ 'del.areas' | t }}</legend>
          <label *ngFor="let g of providerAreas"><input type="checkbox" [checked]="areas.has(g)" (change)="toggle(g)" /> {{ g }}</label>
        </fieldset>
        <label>{{ 'del.fee' | t }} <input class="form-control" type="number" min="0" step="0.01" name="fee" [(ngModel)]="fee" /></label>
        <p *ngIf="!isProvider">{{ 'del.payer' | t }} &middot; {{ 'del.payer.supplier' | t }}</p>
        <label *ngIf="isProvider">{{ 'del.payer' | t }}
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
        <p *ngIf="error" class="form-error" role="alert">{{ error | tr }}</p>
        <button class="btn btn-primary" type="submit" [disabled]="busy">{{ 'del.save' | t }}</button>
      </form>
      </app-modal>

      <ng-container *ngIf="isProvider">
      <h2>{{ 'del.shipments' | t }}</h2>
      <p class="text-muted" *ngIf="!loading && !rows.length">{{ (isProvider ? 'del.noShippableBooking' : 'del.noShippable') | t }}</p>
      <ul class="shipment-list">
        <li *ngFor="let r of rows" class="card card-body">
          <h3>{{ r.label }}</h3>
          <p>{{ ('del.leg.' + r.legType) | t }} &middot; {{ r.governorate || '?' }}</p>
          <p class="text-muted" *ngIf="r.problem">{{ r.problem | tr }}</p>
          <ng-container *ngIf="!r.problem">
            <label [for]="'carrier-' + key(r)">{{ 'del.provider' | t }}</label>
            <select class="form-control" [id]="'carrier-' + key(r)" [ngModel]="selectedContracts[key(r)] || ''" (ngModelChange)="selectedContracts[key(r)] = $event" [disabled]="busy">
              <option value="">{{ 'reg.choose' | t }}</option>
              <option *ngFor="let c of eligibleContracts(r)" [value]="c.id">{{ providerName(c.deliveryProviderCompanyId) }} ? {{ c.feePerLeg === null ? ('del.feeQuoted' | t) : (c.feePerLeg | money) }}</option>
            </select>
            <ng-container *ngIf="selectedQuote(r) as quote">
              <p *ngIf="quote.quoteStatus === 'quoted'; else pendingFee">
                {{ quote.carrierCost | money }} &middot; {{ ('del.payer.' + quote.feePayer) | t }}
              </p>
              <ng-template #pendingFee><p>{{ 'del.feePending' | t }}</p></ng-template>
              <div class="cargo-fields">
                <label>{{ 'ui.trip-cargo-kg' | t }} <input class="form-control" type="number" min="0" step="any" [(ngModel)]="cargo[key(r)].kg" /></label>
                <label>{{ 'ui.trip-cargo-m3' | t }} <input class="form-control" type="number" min="0" step="any" [(ngModel)]="cargo[key(r)].m3" /></label>
              </div>
              <button type="button" class="btn btn-secondary" (click)="request(r)" [disabled]="busy">{{ 'del.request' | t }}</button>
            </ng-container>
          </ng-container>
        </li>
      </ul>

      <h2>{{ 'My requested shipments' | tr }}</h2>
      <p class="text-muted" *ngIf="!loading && !shipmentGroups.length">{{ 'No shipments have been requested yet.' | tr }}</p>
      <ul class="shipment-list">
        <li *ngFor="let group of shipmentGroups" class="card card-body">
          <h3>{{ group.label }}</h3>
          <div *ngFor="let leg of group.legs">
            <h4>{{ ('del.leg.' + leg.shipment.legType) | t }}</h4>
            <app-tracking-timeline [steps]="trackingStepsOf(leg.shipment)"></app-tracking-timeline>
          </div>
        </li>
      </ul>
      </ng-container>
      <p class="text-muted">{{ 'del.limits' | t }}</p>
    </section>
  `,
  styles: [`
    .contract-heading, .row-actions, .cargo-fields { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
    .row-actions { gap: .5rem; }
    .row-actions .btn { white-space: nowrap; padding-inline: .9rem; }
    .contract-status { white-space: normal; }
    .contract-status[data-status='active'] { color: var(--success); background: var(--success-bg); }
    .contract-status[data-status='proposed'] { color: var(--warning); background: var(--warning-bg); }
    .contract-status[data-status='ended'], .contract-status[data-status='declined'],
    .contract-status[data-status='withdrawn'] { color: var(--text-muted); }
    .contract-heading { justify-content: space-between; }
    .contract-form, .shipment-list { display: grid; gap: 1rem; }
    .shipment-list { padding: 0; list-style: none; }
    .shipment-list h3 { margin: 0; }
    .contract-form fieldset label { display: inline-block; margin: .25rem .75rem .25rem 0; }
    .contract-text { white-space: pre-wrap; font-size: .85rem; background: #f6f6f6; padding: .75rem; border-radius: 6px; }
    .contract-signatures { display: flex; flex-wrap: wrap; gap: 1rem; margin-top: .5rem; }
    .contract-signatures img { border: 1px solid #ddd; background: #fff; border-radius: 4px; }
  `],
})
export class DeliveryContractsComponent implements OnInit {
  downloadingContract = false;
  contractDownloadError = '';

  async downloadContract(c: DeliveryContract): Promise<void> {
    if (this.downloadingContract) return;
    this.downloadingContract = true;
    this.contractDownloadError = '';
    try {
      const signatures = [];
      if (c.supplierSignature) signatures.push({ ...c.supplierSignature, label: 'Supplier signature' });
      if (c.providerSignature) signatures.push({ ...c.providerSignature, label: 'Delivery provider signature' });
      await downloadAgreementPdf('Delivery-contract-' + c.id, deliveryContractText(c), signatures);
    } catch {
      this.contractDownloadError = 'Could not download the delivery contract PDF.';
    } finally {
      this.downloadingContract = false;
    }
  }

  private readonly cycle = inject(DeliveryCycleService);
  contracts: DeliveryContract[] = [];
  providers: CompanyRecord[] = [];
  rows: ShippableRow[] = [];
  shipments: DeliveryShipment[] = [];
  providerId = '';
  areas = new Set<string>();
  fee: number | null = null;
  payer: 'customer' | 'supplier' = 'customer';
  addingContract = false;
  detailContract: DeliveryContract | null = null;
  endContract: DeliveryContract | null = null;
  endReason = '';
  selectedContracts: Record<string, string> = {};
  loading = true;
  busy = false;
  error = '';
  message = '';

  async ngOnInit(): Promise<void> { await this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      [this.contracts, this.providers, this.rows, this.shipments] = await Promise.all([
        this.cycle.contracts(), this.cycle.providers(),
        this.isProvider ? this.cycle.shippable() : Promise.resolve([]),
        this.isProvider ? this.cycle.myShipments() : Promise.resolve([]),
      ]);
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Delivery data could not be read.';
    } finally {
      this.loading = false;
    }
  }

  providerName(id: string): string { return this.providers.find((p) => p.id === id)?.name ?? `#${id}`; }

  /** Grouped by order/rental/booking, so a rental's outbound delivery and return pickup show as two separate
   * tracking journeys under one heading instead of one flattened list. */
  get shipmentGroups(): { label: string; legs: { shipment: DeliveryShipment }[] }[] {
    const groups = new Map<string, DeliveryShipment[]>();
    for (const s of this.shipments) {
      const key = s.orderId ? `order-${s.orderId}` : s.rentalId ? `rental-${s.rentalId}` : s.bookingId ? `booking-${s.bookingId}` : `shipment-${s.id}`;
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    return [...groups.values()].map((legs) => ({ label: legs[0].shipmentNumber?.replace(/-[DR]$/, '') || legs[0].id, legs: legs.map((shipment) => ({ shipment })) }));
  }

  trackingStepsOf(shipment: DeliveryShipment): TrackingStep[] { return shipmentTrackingSteps(shipment); }

  get visibleContracts(): DeliveryContract[] {
    return visibleContractsByCompany(this.contracts, contract => contract.deliveryProviderCompanyId);
  }

  get availableContractProviders(): CompanyRecord[] {
    const contractedProviderIds = new Set(this.contracts
      .filter(contract => contract.status === 'active' || contract.status === 'proposed')
      .map(contract => contract.deliveryProviderCompanyId));
    return this.providers.filter(provider => !contractedProviderIds.has(provider.id));
  }

  get providerAreas(): readonly string[] {
    return this.providers.find(provider => provider.id === this.providerId)?.serviceAreas ?? [];
  }

  chooseProvider(id: string): void {
    this.providerId = id;
    this.areas.clear();
    this.signConsent = false;
    this.drawing = { image: '', points: 0 };
  }

  openAdd(): void {
    this.error = '';
    this.chooseProvider('');
    this.fee = null;
    this.payer = 'customer';
    this.addingContract = true;
  }

  closeAdd(): void {
    if (!this.busy) this.addingContract = false;
  }

  terms(contract: DeliveryContract): string {
    return deliveryContractText({
      ...contract, feePayer: contract.feePayer ?? 'customer',
    });
  }

  openEnd(contract: DeliveryContract): void {
    this.error = '';
    this.endReason = '';
    this.endContract = contract;
  }

  closeEnd(): void {
    if (!this.busy) this.endContract = null;
  }

  eligibleContracts(row: ShippableRow): DeliveryContract[] {
    return this.contracts.filter(contract => contract.status === 'active' &&
      contract.supplierCompanyId === row.source.supplierCompanyId && contract.serviceAreas.includes(row.governorate));
  }

  selectedQuote(row: ShippableRow): LegQuote | null {
    const id = this.selectedContracts[this.key(row)];
    const selected = this.eligibleContracts(row).find(contract => contract.id === id);
    return selected ? quoteLeg(selected) : null;
  }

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
  private contractPayer(): 'customer' | 'supplier' {
    return this.isProvider ? this.payer : 'supplier';
  }

  /** The exact text the supplier signs (same function the service hashes). */
  previewText(): string {
    const supplier = String(this.auth.user()?.companyId ?? '');
    return deliveryContractText({ supplierCompanyId: supplier, deliveryProviderCompanyId: this.providerId, serviceAreas: [...this.areas], feePerLeg: this.feeValue(), feePayer: this.contractPayer() }, TWO_DECIMAL_CONTRACT_VERSION);
  }
  add(): Promise<void> {
    return this.run(async () => {
      await this.cycle.createContract(this.providerId, [...this.areas], this.feeValue(), this.contractPayer(), this.drawing, this.signConsent);
      this.addingContract = false;
    }, 'Contract signed and proposed. It becomes active when the provider signs and accepts.');
  }
  private readonly auth = inject(AuthService);
  readonly isProvider = this.auth.user()?.role === 'service_provider';
  end(c: DeliveryContract): Promise<void> {
    return this.run(async () => {
      await this.cycle.endContract(c, c.status === 'active' ? this.endReason.trim() : '');
      this.endContract = null;
    }, c.status === 'proposed' ? 'Proposal withdrawn.' : 'Contract ended.');
  }
  /** Optional cargo size per row (DFD SP61): helps the provider match a vehicle; empty means "not given", never guessed. */
  cargo: Record<string, { kg: number | null; m3: number | null }> = {};
  key(r: ShippableRow): string {
    const k = `${r.source.type}-${r.source.id}-${r.legType}`;
    this.cargo[k] ??= { kg: null, m3: null };
    return k;
  }
  request(r: ShippableRow): Promise<void> {
    const key = this.key(r);
    const contractId = this.selectedContracts[key];
    if (!contractId || !this.selectedQuote(r)) return Promise.resolve();
    const c = this.cargo[key];
    const num = (v: number | null) => (v === null || (v as unknown) === '' ? null : Number(v));
    return this.run(() => this.cycle.requestShipment(r, num(c.kg), num(c.m3), contractId), 'Shipment requested. The provider was notified.');
  }
}
