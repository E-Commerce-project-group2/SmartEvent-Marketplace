import { downloadAgreementPdf } from './e-signature/agreement-pdf';
import { Component, OnInit, inject } from '@angular/core';
import { DeliveryApiService } from '../../members/dana/delivery/delivery-api.service';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import { visibleContractsByCompany } from './delivery-cycle';
import type { DeliveryContract } from './delivery-cycle';
import { DeliveryCycleService } from './delivery-cycle.service';
import { deliveryReport } from './delivery-report';
import type { DeliveryReport } from './delivery-report';
import { checkDrawnSignature, deliveryContractText } from './e-signature/drawn-signature';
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
  styleUrls: ['../../features/service-provider/provider-pages-theme.css', '../../features/service-provider/provider-headings-theme.css'],
  template: `
    <main class="page-container provider-contract-page">
    <app-page-header class="provider-page-heading" [title]="'ui.pc-title' | t" [description]="'ui.pc-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error && !selectedContract" role="alert">{{ error | tr }}</p>
    <p class="status-block status-confirmed" *ngIf="message && !selectedContract" role="status">{{ message | tr }}</p>

    <h2>{{ 'del.contracts' | t }}</h2>
    <p class="text-muted" *ngIf="!loading && !contracts.length">{{ 'del.noContracts' | t }}</p>
    <div class="table-container" *ngIf="contracts.length">
      <table class="data-table">
        <thead><tr>
          <th scope="col">{{ 'ui.supplier-company' | t }}</th>
          <th scope="col">{{ 'del.areas' | t }}</th>
          <th scope="col">{{ 'Fee per leg' | tr }}</th>
          <th scope="col">{{ 'Status' | tr }}</th>
          <th scope="col">{{ 'Actions' | tr }}</th>
        </tr></thead>
        <tbody>
          <tr *ngFor="let c of visibleContracts">
            <th scope="row">{{ nameOf(c.supplierCompanyId) }}</th>
            <td>{{ c.serviceAreas.join(', ') }}</td>
            <td>{{ c.feePerLeg === null ? ('del.feeQuoted' | t) : (c.feePerLeg | currency:'JOD':'code':'1.2-2') }}</td>
            <td>{{ ('del.status.' + c.status) | t }}</td>
            <td><button type="button" class="btn btn-secondary" (click)="openDetails(c)">{{ 'Details' | tr }}</button></td>
          </tr>
        </tbody>
      </table>
    </div>

    <app-modal [open]="!!selectedContract" [title]="'Contract details' | tr" size="lg" [closeOnBackdrop]="!busy" (closed)="closeDetails()">
    <article class="contract-detail" *ngIf="selectedContract as c">
      <p *ngIf="contractDownloadError" class="status-block status-pending" role="alert">{{ contractDownloadError | tr }}</p>
      <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
      <p class="status-block status-confirmed" *ngIf="message" role="status">{{ message | tr }}</p>
      <h3>{{ nameOf(c.supplierCompanyId) }} · {{ ('del.status.' + c.status) | t }}</h3>
      <p>{{ c.serviceAreas.join(', ') }} · {{ c.feePerLeg === null ? ('del.feeQuoted' | t) : (c.feePerLeg | currency:'JOD':'code':'1.2-2') }} ·
        {{ c.feePayer ? (('del.payer.' + c.feePayer) | t) : ('del.payerOpen' | t) }}</p>
      <p class="text-muted">{{ c.createdAt | date:'medium' }}<span *ngIf="c.endReason"> · {{ c.endReason }}</span></p>
      <pre *ngIf="signing !== c.id" class="contract-text">{{ textOf(c) }}</pre>
      <div class="contract-signatures" *ngIf="c.supplierSignature || c.providerSignature">
        <figure *ngIf="c.supplierSignature as s"><img [src]="s.image" [alt]="'ui.sig-supplier' | t" width="160" height="56" />
          <figcaption>{{ 'ui.sig-supplier' | t }}: {{ s.signedName }} · {{ s.signedAt | date:'medium' }}
            <span *ngIf="sigCheck[c.id] === 'changed'" class="error"> · {{ 'ui.sig-changed' | t }}</span>
            <span *ngIf="sigCheck[c.id] === 'outdated-version'" class="text-muted"> · {{ 'ui.sig-outdated-version' | t }}</span></figcaption></figure>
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
        <button type="button" class="btn btn-secondary" (click)="act(c, 'end')" [disabled]="busy || !(reasons[c.id] || '').trim()">{{ 'del.end' | t }}</button>
      </div>
    </article>
      <button modal-footer *ngIf="selectedContract as c" type="button" class="btn btn-primary"
        [disabled]="downloadingContract" (click)="downloadContract(c)">{{ 'Download PDF' | tr }}</button>
    <button modal-footer type="button" class="btn btn-secondary" (click)="closeDetails()" [disabled]="busy">{{ 'ui.close' | t }}</button>
    </app-modal>

    <section class="delivery-report" *ngIf="report as data" aria-labelledby="provider-delivery-report">
      <h2 id="provider-delivery-report">{{ 'ui.dr-title' | t }}</h2>
    <dl class="stats">
      <div class="card card-body"><dt>{{ 'ui.dr-shipments' | t }}</dt><dd>{{ data.shipments }}</dd></div>
      <div class="card card-body"><dt>{{ 'ui.dr-delivery-legs' | t }}</dt><dd>{{ data.deliveryLegs }}</dd></div>
      <div class="card card-body"><dt>{{ 'ui.dr-return-legs' | t }}</dt><dd>{{ data.returnLegs }}</dd></div>
      <div class="card card-body"><dt>{{ 'ui.dr-open' | t }}</dt><dd>{{ data.open }}</dd></div>
      <div class="card card-body"><dt>{{ 'ui.dr-delivered' | t }}</dt><dd>{{ data.delivered }}</dd></div>
      <div class="card card-body"><dt>{{ 'ui.dr-failed' | t }}</dt><dd>{{ data.failed }}</dd></div>
      <div class="card card-body"><dt>{{ 'ui.dr-open-exceptions' | t }}</dt><dd>{{ data.openExceptions }}</dd></div>
      <div class="card card-body"><dt>{{ 'ui.dr-quoted-fees' | t }}</dt><dd>{{ data.quotedFees | currency:'JOD':'code':'1.2-2' }}</dd></div>
      <div class="card card-body"><dt>{{ 'ui.dr-unquoted' | t }}</dt><dd>{{ data.unquotedLegs }}</dd></div>
    </dl>
      <p class="text-muted">{{ 'ui.dr-note' | t }}</p>
    </section>
    </main>
  `,
  styles: [`
    .contract-detail { display: grid; gap: .75rem; }
    .delivery-report { margin-block-start: 2rem; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); gap: .75rem; margin-block: 1rem; }
    .stats dt { color: var(--text-muted); }
    .stats dd { font-size: 1.5rem; font-weight: 700; margin: .25rem 0 0; }
    .contract-text { white-space: pre-wrap; font-size: .85rem; background: #f6f6f6; padding: .75rem; border-radius: 6px; }
    .contract-signatures { display: flex; flex-wrap: wrap; gap: 1rem; margin: .5rem 0; }
    .contract-signatures img { border: 1px solid #ddd; background: #fff; border-radius: 4px; }
  `],
})
export class ProviderContractsComponent implements OnInit {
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
  private readonly shipments = inject(DeliveryApiService);
  private readonly companies = inject(CompanyService);
  private readonly auth = inject(AuthService);
  contracts: DeliveryContract[] = [];
  names: Record<string, string> = {};
  reasons: Record<string, string> = {};
  report: DeliveryReport | null = null;
  /** Per contract: does the supplier's signature still match the terms? (null = not signed) */
  sigCheck: Record<string, 'match' | 'outdated-version' | 'changed' | null> = {};
  selectedContractId = '';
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
      for (const c of contracts) this.sigCheck[c.id] = c.supplierSignature ? await checkDrawnSignature(c.supplierSignature, this.textOf(c)) : null;
      this.names = Object.fromEntries(all.map((c) => [String(c.id), c.name]));
      this.report = deliveryReport(shipments.map((s) => ({ recordType: 'shipment', ...(s as unknown as Record<string, unknown>) })));
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Delivery contracts could not be loaded.';
    } finally {
      this.loading = false;
    }
  }

  get visibleContracts(): DeliveryContract[] {
    return visibleContractsByCompany(this.contracts, contract => contract.supplierCompanyId);
  }

  get selectedContract(): DeliveryContract | undefined {
    return this.contracts.find(contract => contract.id === this.selectedContractId);
  }

  openDetails(contract: DeliveryContract): void {
    this.selectedContractId = contract.id;
    this.signing = '';
    this.reasons[contract.id] = '';
    this.error = '';
    this.message = '';
  }

  closeDetails(): void {
    if (this.busy) return;
    this.selectedContractId = '';
    this.signing = '';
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
