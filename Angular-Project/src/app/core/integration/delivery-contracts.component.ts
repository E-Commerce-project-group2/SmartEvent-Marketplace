import { downloadAgreementPdf } from './e-signature/agreement-pdf';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../auth/auth.service';
import { BookingService } from '../services/booking.service';
import type { BookingRecord } from '../models/booking.model';
import type { CompanyRecord } from '../data/user-company.models';
import { quoteLeg, visibleContractsByCompany } from './delivery-cycle';
import type { DeliveryContract, LegQuote } from './delivery-cycle';
import { DeliveryCycleService } from './delivery-cycle.service';
import type { ShippableRow } from './delivery-cycle.service';
import { shipmentTrackingSteps } from '../services/tracking-steps';
import type { TrackingStep } from '../services/tracking-steps';
import type { DeliveryShipment } from '../../members/dana/delivery/delivery-rules';
import { SETTLEMENT_CONTRACT_VERSION, deliveryContractText } from './e-signature/drawn-signature';
import type { SignatureDrawing } from './e-signature/drawn-signature';
import { SignaturePadComponent } from './e-signature/signature-pad.component';

interface TrackingShipmentGroup {
  label: string;
  associatedName: string;
  carrierName: string;
  legs: { shipment: DeliveryShipment }[];
}

/**
 * /dashboard/company/delivery and /dashboard/service-provider/delivery: the supplier's delivery contracts (DEL-01) and shipment requests
 * (DEL-01 outbound, DEL-02 return; DFD SP21 delivery legs for a service provider's confirmed bookings).
 */
@Component({
  selector: 'app-delivery-contracts',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedModule, SignaturePadComponent],
  styleUrls: ['../../features/service-provider/provider-pages-theme.css', '../../features/service-provider/provider-headings-theme.css'],
  template: `
    <section class="page">
      <header class="page-hero">
        <div class="hero-copy">
          <p class="eyebrow">{{ 'ui.service-provider' | t }}</p>
          <h1 *ngIf="deliveryView === 'all'">{{ 'del.title' | t }}</h1>
          <h1 *ngIf="deliveryView === 'contracts'">{{ 'Hire delivery' | tr }}</h1>
          <h1 *ngIf="deliveryView === 'requests'">{{ 'ui.dr-shipments' | t }}</h1>
          <h1 *ngIf="deliveryView === 'tracking'">{{ 'My requested shipments' | tr }}</h1>
          <p *ngIf="deliveryView === 'all'">{{ 'Review delivery partners, send shipment requests, and follow each trip from here.' | tr }}</p>
          <p *ngIf="deliveryView === 'contracts'">{{ 'Review your delivery partners, coverage areas, fees, and agreements.' | tr }}</p>
          <p *ngIf="deliveryView === 'requests'">{{ 'Choose a contracted delivery company for each eligible service booking.' | tr }}</p>
          <p *ngIf="deliveryView === 'tracking'">{{ 'Track delivery and collection requests sent to your delivery partners.' | tr }}</p>
        </div>
        <div class="hero-mark" aria-hidden="true">↗</div>
      </header>
      <p class="status-block status-pending page-alert" *ngIf="error && !addingContract && !endContract" role="alert">{{ error | tr }}</p>
      <p class="status-block status-confirmed page-alert" *ngIf="message" role="status">{{ message | tr }}</p>
      <p *ngIf="loading" class="loading-state" role="status">{{ 'common.loading' | t }}</p>

      <section *ngIf="showContracts" class="dashboard-section contracts-section" aria-labelledby="contracts-title">
        <div class="section-heading">
          <div><p class="section-kicker">{{ 'Delivery partners' | tr }}</p><h2 id="contracts-title">{{ 'del.contracts' | t }}</h2>
            <p class="section-description">{{ 'Review coverage areas, per-trip fees, and each agreement status.' | tr }}</p></div>
          <button type="button" class="btn btn-primary" (click)="openAdd()" [disabled]="loading || busy || !availableContractProviders.length">{{ 'del.add' | t }}</button>
        </div>
        <p class="text-muted empty-note" *ngIf="!loading && !contracts.length">{{ 'del.noContracts' | t }}</p>
        <p class="text-muted empty-note" *ngIf="!loading && !providers.length">{{ 'del.noProviders' | t }}</p>
        <p class="text-muted empty-note" *ngIf="!loading && providers.length && !availableContractProviders.length">
          {{ 'All available carriers already have an active or pending contract.' | tr }}
        </p>
        <div class="contract-grid" *ngIf="contracts.length">
          <article *ngFor="let c of visibleContracts" class="contract-card">
            <div class="contract-identity">
              <div class="partner-icon" aria-hidden="true">▣</div>
              <span class="badge contract-status" [attr.data-status]="c.status">{{ ('del.status.' + c.status) | t }}</span>
            </div>
            <h3>{{ providerName(c.deliveryProviderCompanyId) }}</h3>
            <dl class="contract-facts">
              <div><dt>{{ 'del.areas' | t }}</dt><dd>{{ c.serviceAreas.join(', ') }}</dd></div>
              <div><dt>{{ 'Fee per trip' | tr }}</dt><dd>{{ c.feePerLeg === null ? ('del.feeQuoted' | t) : (c.feePerLeg | currency:'JOD':'code':'1.2-2') }}</dd></div>
              <div><dt>{{ 'del.payer' | t }}</dt><dd>{{ ('del.payer.' + (c.feePayer || 'customer')) | t }}</dd></div>
            </dl>
            <div class="row-actions">
              <button type="button" class="btn btn-secondary" (click)="detailContract = c">{{ 'Details' | tr }}</button>
              <button type="button" class="btn btn-secondary" *ngIf="c.status === 'proposed'" (click)="end(c)" [disabled]="busy">{{ 'del.withdraw' | t }}</button>
              <button type="button" class="btn btn-danger" *ngIf="c.status === 'active'" (click)="openEnd(c)" [disabled]="busy">{{ 'del.end' | t }}</button>
            </div>
          </article>
        </div>
      </section>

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
        <p *ngIf="isProvider" class="inline-note">{{ 'For service bookings, the customer pays delivery to the event and the service provider pays for return collection.' | tr }}</p>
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
      <section *ngIf="showShipmentRequests" class="dashboard-section requests-section" aria-labelledby="requests-title">
        <div class="section-heading"><div><p class="section-kicker">{{ 'Ready to arrange' | tr }}</p><h2 id="requests-title">{{ 'del.shipments' | t }}</h2>
          <p class="section-description">{{ 'Choose a contracted delivery company for each eligible service booking.' | tr }}</p></div></div>
        <p class="text-muted empty-note" *ngIf="!loading && !rows.length">{{ (isProvider ? 'del.noShippableBooking' : 'del.noShippable') | t }}</p>
        <div class="shipment-filters" *ngIf="rows.length" role="search" [attr.aria-label]="'Filter shipment requests' | tr">
          <label class="shipment-search"><span>{{ 'Search requests' | tr }}</span><input type="search" class="form-control" [(ngModel)]="shipmentSearch" (ngModelChange)="shipmentPage = 1" [placeholder]="'Customer, service, booking number or city' | tr" /></label>
          <label><span>{{ 'Shipment leg' | tr }}</span><select class="form-control" [(ngModel)]="shipmentLegFilter" (ngModelChange)="shipmentPage = 1"><option value="all">{{ 'All shipment legs' | tr }}</option><option value="delivery">{{ 'Delivery to event' | tr }}</option><option value="return">{{ 'Return collection' | tr }}</option></select></label>
          <label><span>{{ 'Request readiness' | tr }}</span><select class="form-control" [(ngModel)]="shipmentReadinessFilter" (ngModelChange)="shipmentPage = 1"><option value="all">{{ 'All requests' | tr }}</option><option value="ready">{{ 'Ready to assign' | tr }}</option><option value="attention">{{ 'Needs attention' | tr }}</option></select></label>
          <label><span>{{ 'Event date from' | tr }}</span><input type="date" class="form-control" [(ngModel)]="shipmentDateFrom" (ngModelChange)="shipmentPage = 1" [max]="shipmentDateTo || null" /></label>
          <label><span>{{ 'Event date to' | tr }}</span><input type="date" class="form-control" [(ngModel)]="shipmentDateTo" (ngModelChange)="shipmentPage = 1" [min]="shipmentDateFrom || null" /></label>
          <button type="button" class="btn btn-secondary clear-shipment-filters" (click)="clearShipmentFilters()" [disabled]="!shipmentSearch && shipmentLegFilter === 'all' && shipmentReadinessFilter === 'all' && !shipmentDateFrom && !shipmentDateTo">{{ 'Clear filters' | tr }}</button>
          <p class="shipment-result-count" aria-live="polite">{{ 'Showing' | tr }} {{ filteredRows.length }} {{ 'of' | tr }} {{ rows.length }} {{ 'shipment requests' | tr }} · {{ 'Newest first' | tr }}</p>
        </div>
        <p *ngIf="rows.length && !filteredRows.length" class="shipment-empty-filter" role="status">{{ 'No shipment requests match these filters.' | tr }}</p>
        <div class="shipment-grid">
          <article *ngFor="let r of pagedRows" class="shipment-card" [class.has-controls]="!r.problem && !r.alreadyRequested">
            <div class="shipment-summary">
              <div class="shipment-card-heading">
                <div><p class="section-kicker">{{ ('del.leg.' + r.legType) | t }} <span aria-hidden="true">·</span> {{ r.governorate || '?' }}</p><h3>{{ r.label }}</h3></div>
                <span class="request-readiness" [attr.data-state]="isExistingShipment(r) || r.alreadyRequested ? 'requested' : r.problem ? 'attention' : 'ready'">{{ (isExistingShipment(r) || r.alreadyRequested ? 'Already requested' : r.problem ? 'Needs attention' : 'Ready to assign') | tr }}</span>
              </div>
              <p *ngIf="r.returnOnly && !r.alreadyRequested" class="inline-note">{{ 'A delivery already exists. You can add an optional return collection if reusable items must come back.' | tr }}</p>
              <p *ngIf="r.alreadyRequested" class="inline-note" role="status">{{ 'A return collection request already exists. Track it under Follow progress.' | tr }}</p>
              <section *ngIf="r.booking as booking" class="booking-shipment-context" [attr.aria-label]="'Service booking details' | tr">
                <div class="booking-context-heading"><span class="context-icon" aria-hidden="true">✦</span><div><p class="section-kicker">{{ 'Service booking' | tr }}</p><h4>{{ booking.serviceSnapshot.name }}</h4></div></div>
                <p class="shipment-customer"><span>{{ 'Customer' | tr }}</span><strong>{{ r.source.dropoff.name || ('Customer name unavailable' | tr) }}</strong></p>
                <div class="booking-facts">
                  <p><span>{{ 'Event type' | tr }}</span><strong>{{ booking.eventType }}</strong></p>
                  <p><span>{{ 'Event date' | tr }}</span><strong>{{ booking.schedule.date | date:'mediumDate':'+0300' }}</strong></p>
                  <p><span>{{ 'Event time' | tr }}</span><strong>{{ formatTime(booking.schedule.startTime) }}–{{ formatTime(booking.schedule.endTime) }}</strong></p>
                  <p><span>{{ 'Guests' | tr }}</span><strong>{{ booking.guests }}</strong></p>
                  <p class="booking-address"><span>{{ 'Delivery address' | tr }}</span><strong>{{ booking.location.address }}, {{ booking.location.city }}</strong></p>
                </div>
              </section>
              <p class="inline-error" [class.existing-shipment-note]="isExistingShipment(r)" *ngIf="r.problem" [attr.role]="isExistingShipment(r) ? 'status' : 'alert'">{{ (isExistingShipment(r) ? 'A delivery shipment already exists for this booking. Track its status under Follow progress.' : r.problem) | tr }}</p>
            </div>
            <div class="request-controls" *ngIf="!r.problem && !r.alreadyRequested">
              <label class="control-label" [for]="'carrier-' + key(r)">{{ (r.returnOnly ? 'Delivery company for return collection' : 'Delivery company for delivery to the event') | tr }}
                <select class="form-control" [id]="'carrier-' + key(r)" [ngModel]="selectedContracts[key(r)] || ''" (ngModelChange)="selectedContracts[key(r)] = $event" [disabled]="busy">
                  <option value="">{{ 'reg.choose' | t }}</option>
                  <option *ngFor="let c of eligibleContracts(r)" [value]="c.id">{{ providerName(c.deliveryProviderCompanyId) }} · {{ c.feePerLeg === null ? ('del.feeQuoted' | t) : (c.feePerLeg | money) }}</option>
                </select>
              </label>
              <ng-container *ngIf="selectedQuote(r) as quote">
                <div class="fee-summary"><span>{{ 'Delivery fee' | tr }}</span><strong *ngIf="quote.quoteStatus === 'quoted'; else pendingFee">{{ quote.carrierCost | money }}</strong><ng-template #pendingFee><strong>{{ 'del.feePending' | t }}</strong></ng-template><small>{{ ('del.payer.' + quote.feePayer) | t }}</small></div>
                <p *ngIf="r.booking && r.legType === 'delivery'" class="inline-note">{{ 'The customer pays this delivery leg to the event. Return collection becomes available after this delivery is completed.' | tr }}</p>
                <p *ngIf="r.booking && r.legType === 'return'" class="inline-note">{{ 'The service provider pays this return collection. The customer is not charged for this leg.' | tr }}</p>
                <div class="cargo-fields">
                  <label>{{ 'ui.trip-cargo-kg' | t }} <input class="form-control" type="number" min="0" step="any" [(ngModel)]="cargo[key(r)].kg" /></label>
                  <label>{{ 'ui.trip-cargo-m3' | t }} <input class="form-control" type="number" min="0" step="any" [(ngModel)]="cargo[key(r)].m3" /></label>
                </div>
                <fieldset *ngIf="r.booking && r.returnOnly" class="return-pickup-fields">
                  <legend>{{ 'Return collection' | tr }}</legend>
                  <p class="inline-note">{{ 'Choose a delivery company to collect reusable items from the customer and return them to your service provider.' | tr }}</p>
                  <label class="control-label">{{ 'Return collection time (Jordan time)' | tr }} <span aria-hidden="true">*</span>
                    <input class="form-control" type="datetime-local" [(ngModel)]="returnPickup[key(r)]" [attr.min]="returnPickupMinimum(r)" required />
                    <small>{{ 'Choose a time after' | tr }} {{ formatTime(r.booking.schedule.endTime) }} {{ 'on' | tr }} {{ r.booking.schedule.date }}.</small>
                  </label>
                </fieldset>
                <div class="request-actions"><p>{{ 'Check the event details and assigned company before sending.' | tr }}</p><button type="button" class="btn btn-primary" (click)="request(r)" [disabled]="busy">{{ 'del.request' | t }}</button></div>
              </ng-container>
            </div>
          </article>
        </div>
        <nav class="shipment-pagination" *ngIf="shipmentPageCount > 1" [attr.aria-label]="'Shipment request pages' | tr">
          <button type="button" class="btn btn-secondary" (click)="shipmentPage = shipmentPage - 1" [disabled]="shipmentPage === 1">{{ 'Previous' | tr }}</button>
          <button *ngFor="let page of shipmentPageNumbers" type="button" class="btn btn-secondary page-number"
            [class.active]="page === shipmentPage" [attr.aria-current]="page === shipmentPage ? 'page' : null"
            [attr.aria-label]="('Page' | tr) + ' ' + page" (click)="shipmentPage = page">{{ page }}</button>
          <button type="button" class="btn btn-secondary" (click)="shipmentPage = shipmentPage + 1" [disabled]="shipmentPage === shipmentPageCount">{{ 'Next' | tr }}</button>
        </nav>
      </section>

      <section *ngIf="showShipmentTracking" class="dashboard-section tracking-section" aria-labelledby="tracking-title">
        <div class="section-heading"><div><p class="section-kicker">{{ 'Follow progress' | tr }}</p><h2 id="tracking-title">{{ 'My requested shipments' | tr }}</h2>
          <p class="section-description">{{ 'Track delivery and collection requests sent to your delivery partners.' | tr }}</p></div></div>
        <p class="text-muted empty-note" *ngIf="!loading && !shipmentGroups.length">{{ 'No shipments have been requested yet.' | tr }}</p>
        <div class="tracking-grid">
          <article *ngFor="let group of pagedShipmentGroups" class="tracking-card">
            <div class="tracking-card-heading"><span class="shipment-icon" aria-hidden="true">◎</span><div><p class="section-kicker">{{ 'Shipment reference' | tr }}</p><h3>{{ group.label }} <span class="shipment-associated-name">· {{ group.associatedName }}</span></h3><p class="carrier-name">{{ 'Delivery company' | tr }}: {{ group.carrierName }}</p></div></div>
            <div class="tracking-leg-summary" *ngFor="let leg of group.legs"><span>{{ ('del.leg.' + leg.shipment.legType) | t }}</span><span class="badge contract-status" [attr.data-status]="leg.shipment.status">{{ statusLabel(leg.shipment.status) | titlecase }}</span></div>
            <button type="button" class="btn btn-secondary tracking-details-button" (click)="selectedShipmentGroup = group">{{ 'View status details' | tr }}</button>
          </article>
        </div>
        <nav class="shipment-pagination" *ngIf="trackingPageCount > 1" [attr.aria-label]="'Requested shipment pages' | tr">
          <button type="button" class="btn btn-secondary" (click)="trackingPage = trackingPage - 1" [disabled]="trackingPage === 1">{{ 'Previous' | tr }}</button>
          <button *ngFor="let page of trackingPageNumbers" type="button" class="btn btn-secondary page-number" [class.active]="page === trackingPage" [attr.aria-current]="page === trackingPage ? 'page' : null" (click)="trackingPage = page">{{ page }}</button>
          <button type="button" class="btn btn-secondary" (click)="trackingPage = trackingPage + 1" [disabled]="trackingPage === trackingPageCount">{{ 'Next' | tr }}</button>
        </nav>
      </section>
      </ng-container>
      <p *ngIf="deliveryView !== 'contracts'" class="text-muted limits-note">{{ 'del.limits' | t }}</p>
    </section>

    <app-modal [open]="!!selectedShipmentGroup" [title]="'Shipment status details' | tr" size="lg" (closed)="selectedShipmentGroup = null">
      <ng-container *ngIf="selectedShipmentGroup as group">
        <h3 class="shipment-modal-title">{{ group.label }} <span>· {{ group.associatedName }}</span></h3>
        <p class="text-muted">{{ 'Delivery company' | tr }}: {{ group.carrierName }}</p>
        <div class="tracking-leg" *ngFor="let leg of group.legs"><h4>{{ ('del.leg.' + leg.shipment.legType) | t }} <span class="badge contract-status" [attr.data-status]="leg.shipment.status">{{ statusLabel(leg.shipment.status) | titlecase }}</span></h4><app-tracking-timeline [steps]="trackingStepsOf(leg.shipment)"></app-tracking-timeline></div>
      </ng-container>
      <button modal-footer type="button" class="btn btn-secondary" (click)="selectedShipmentGroup = null">{{ 'Close' | tr }}</button>
    </app-modal>
  `,
  styles: [`
    :host { display: block; }
    .page { display: grid; gap: 1.5rem; max-width: var(--container-max, 1200px); margin: 0 auto; padding: var(--space-6, 2rem) var(--space-5, 1.5rem); color: var(--text-primary, #182033); }
    .page-hero { display: flex; align-items: center; justify-content: space-between; gap: 1.5rem; padding: clamp(1.5rem, 4vw, 2.5rem); border-radius: var(--radius-card, 16px); background: var(--primary, #111d35); color: var(--on-primary, #fff); box-shadow: 0 14px 32px rgb(17 29 53 / 12%); }
    .hero-copy { max-width: 46rem; }
    .hero-copy h1 { margin: .25rem 0 .5rem; color: inherit; font-size: clamp(1.8rem, 3vw, 2.65rem); line-height: 1.1; }
    .hero-copy > p:last-child { margin: 0; color: rgb(255 255 255 / 78%); line-height: 1.6; }
    .eyebrow, .section-kicker { margin: 0; color: var(--gold, #c6a366); font-size: .78rem; font-weight: 800; letter-spacing: .08em; }
    .hero-mark { display: grid; width: 4rem; height: 4rem; flex: 0 0 auto; place-items: center; border: 1px solid rgb(198 163 102 / 55%); border-radius: 1.25rem; color: var(--gold, #c6a366); font-size: 2rem; }
    .dashboard-section { display: grid; gap: 1rem; }
    .section-heading { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
    .section-heading h2 { margin: .3rem 0 .25rem; color: var(--primary, #111d35); font-size: clamp(1.4rem, 2.2vw, 1.85rem); }
    .section-description { margin: 0; color: var(--text-muted, #626d7d); line-height: 1.55; }
    .contract-grid { display: grid; grid-template-columns: 1fr; gap: .65rem; }
    .contract-card, .shipment-card, .tracking-card { min-width: 0; border: 1px solid var(--border-color, #dfd9ce); border-radius: var(--radius-card, 14px); background: var(--surface, #fff); box-shadow: 0 4px 12px rgb(17 29 53 / 4%); }
    .contract-card { display: grid; grid-template-columns: auto minmax(10rem, 1fr) minmax(18rem, 2fr) auto; align-items: center; gap: .8rem 1rem; padding: .75rem .9rem; border-inline-start: 3px solid var(--gold, #c6a366); }
    .contract-identity, .shipment-card-heading, .tracking-card-heading { display: flex; align-items: center; gap: .65rem; }
    .contract-identity { flex-wrap: wrap; }
    .partner-icon, .shipment-icon, .context-icon { display: grid; flex: 0 0 auto; place-items: center; color: var(--primary, #111d35); background: var(--surface-muted, #f3f2ef); }
    .partner-icon, .shipment-icon { width: 2.5rem; height: 2.5rem; border-radius: .8rem; font-size: 1.3rem; }
    .contract-card h3, .shipment-card h3, .tracking-card h3 { margin: 0; color: var(--primary, #111d35); font-size: 1.05rem; line-height: 1.3; overflow-wrap: anywhere; }
    .contract-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .45rem .8rem; margin: 0; }
    .contract-facts > div { display: grid; gap: .15rem; min-width: 0; }
    .contract-facts dt { color: var(--text-muted, #626d7d); font-size: .78rem; }
    .contract-facts dd { margin: 0; color: var(--text-primary, #182033); font-weight: 650; overflow-wrap: anywhere; }
    .row-actions, .cargo-fields { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
    .row-actions { justify-content: flex-end; }
    .row-actions .btn { white-space: nowrap; }
    .contract-status { white-space: nowrap; padding: .35rem .65rem; border-radius: 999px; font-size: .82rem; }
    .contract-status[data-status='active'] { color: var(--success, #166c4b); background: var(--success-bg, #e7f2ec); }
    .contract-status[data-status='proposed'] { color: var(--warning, #94610d); background: var(--warning-bg, #fff2d3); }
    .contract-status[data-status='ended'], .contract-status[data-status='declined'], .contract-status[data-status='withdrawn'] { color: var(--text-muted, #626d7d); background: var(--surface-muted, #f3f2ef); }
    .shipment-grid { display: grid; grid-template-columns: 1fr; gap: 1rem; }
    .tracking-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
    .shipment-filters { display: grid; grid-template-columns: minmax(15rem, 2fr) repeat(2, minmax(10rem, 1fr)) repeat(2, minmax(9rem, 1fr)) auto; align-items: end; gap: .8rem; padding: 1rem; border: 1px solid var(--border-color, #dfd9ce); border-radius: var(--radius-card, 14px); background: var(--surface, #fff); box-shadow: 0 6px 18px rgb(17 29 53 / 4%); }
    .shipment-filters label { display: grid; min-width: 0; gap: .4rem; color: var(--text-muted, #626d7d); font-size: .82rem; font-weight: 700; }
    .shipment-filters .form-control { min-width: 0; }
    .clear-shipment-filters { min-height: var(--control-height, 44px); white-space: nowrap; }
    .shipment-result-count { grid-column: 1 / -1; margin: 0; color: var(--text-muted, #626d7d); font-size: .86rem; }
    .shipment-empty-filter { margin: 0; padding: 1rem; border: 1px dashed var(--border-color, #dfd9ce); border-radius: var(--radius-control, 10px); color: var(--text-muted, #626d7d); background: var(--surface, #fff); }
    .shipment-card { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(17rem, .9fr); align-items: start; gap: .75rem 1rem; padding: .85rem; border-inline-start: 3px solid var(--gold, #c6a366); }
    .shipment-card:not(.has-controls) .shipment-summary { grid-column: 1 / -1; }
    .shipment-summary { display: grid; min-width: 0; align-content: start; gap: .55rem; }
    .shipment-card-heading { justify-content: space-between; align-items: center; padding-bottom: .5rem; border-bottom: 1px solid var(--border-color, #dfd9ce); }
    .shipment-card-heading .section-kicker { margin-bottom: .35rem; }
    .shipment-card-heading h3 { font-size: 1.05rem; }
    .request-readiness { flex: 0 0 auto; padding: .38rem .65rem; border-radius: 999px; font-size: .78rem; font-weight: 750; }
    .request-readiness[data-state='ready'] { color: var(--success, #166c4b); background: var(--success-bg, #e7f2ec); }
    .request-readiness[data-state='attention'] { color: var(--danger, #ae3238); background: var(--danger-bg, #fae9e9); }
    .request-readiness[data-state='requested'] { color: var(--text-primary, #182033); background: var(--surface-muted, #f3f2ef); }
    .request-readiness[data-state='waiting'] { color: var(--warning, #94610d); background: var(--warning-bg, #fff2d3); }
    .booking-shipment-context, .return-pickup-fields { display: grid; gap: .5rem; margin: 0; padding: .7rem .8rem; border: 1px solid var(--border-color, #dfd9ce); border-radius: var(--radius-control, 10px); background: var(--surface-muted, #f7f6f3); }
    .booking-context-heading { display: flex; align-items: center; gap: .7rem; }
    .booking-context-heading h4 { margin: .15rem 0 0; color: var(--primary, #111d35); font-size: 1.02rem; }
    .shipment-customer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .25rem .75rem; margin: 0; padding-bottom: .7rem; border-bottom: 1px solid var(--border-color, #dfd9ce); }
    .shipment-customer span { color: var(--text-muted, #626d7d); font-size: .86rem; }
    .shipment-customer strong { color: var(--text-primary, #182033); }
    .context-icon { width: 2rem; height: 2rem; border-radius: .65rem; color: var(--gold, #c6a366); font-size: 1.1rem; }
    .booking-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .4rem .7rem; }
    .booking-facts p { display: grid; gap: .2rem; margin: 0; }
    .booking-facts span { color: var(--text-muted, #626d7d); font-size: .77rem; }
    .booking-facts strong { color: var(--text-primary, #182033); font-size: .86rem; overflow-wrap: anywhere; }
    .booking-facts .booking-address { grid-column: 1 / -1; }
    .request-controls { display: grid; align-content: start; gap: .6rem; min-width: 0; padding: .15rem 0; }
    .control-label, .cargo-fields label { display: grid; gap: .45rem; color: var(--text-primary, #182033); font-weight: 650; }
    .form-control { box-sizing: border-box; width: 100%; min-height: var(--control-height, 44px); padding: .65rem .8rem; border: 1px solid var(--input-border, #a5adbb); border-radius: var(--radius-control, 10px); background: var(--surface, #fff); color: var(--text-primary, #182033); font: inherit; }
    .fee-summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: .45rem .75rem; padding: .75rem .9rem; border-inline-start: 3px solid var(--gold, #c6a366); border-radius: 0 .65rem .65rem 0; background: var(--surface-muted, #f7f6f3); }
    .fee-summary strong { color: var(--primary, #111d35); }
    .fee-summary small { margin-inline-start: auto; color: var(--text-muted, #626d7d); }
    .cargo-fields { align-items: flex-start; }
    .cargo-fields label { flex: 1 1 10rem; }
    .return-pickup-fields legend { padding-inline: .25rem; color: var(--primary, #111d35); font-weight: 700; }
    .return-pickup-fields small { color: var(--text-muted, #626d7d); font-weight: 400; }
    .return-toggle { display: flex !important; align-items: flex-start; gap: .6rem; font-weight: 550; line-height: 1.45; }
    .return-toggle input { margin-top: .25rem; accent-color: var(--primary, #111d35); }
    .request-actions { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding-top: .85rem; border-top: 1px solid var(--border-color, #dfd9ce); }
    .request-actions p { margin: 0; color: var(--text-muted, #626d7d); font-size: .88rem; line-height: 1.45; }
    .tracking-card { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto; align-items: center; gap: .7rem 1rem; padding: .75rem .9rem; }
    .tracking-card-heading { min-width: 0; }
    .tracking-card-heading .section-kicker { margin-bottom: .2rem; }
    .tracking-leg { display: grid; gap: .75rem; padding-top: .85rem; border-top: 1px solid var(--border-color, #dfd9ce); }
    .tracking-leg h4 { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; margin: 0; color: var(--primary, #111d35); }
    .tracking-leg-summary { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; }
    .contract-form, .contract-form fieldset { display: grid; gap: 1rem; }
    .contract-form fieldset label { display: inline-flex; align-items: center; gap: .4rem; margin: .25rem .75rem .25rem 0; }
    .contract-text { white-space: pre-wrap; font-size: .85rem; background: var(--surface-muted, #f3f2ef); padding: .9rem; border-radius: var(--radius-control, 10px); }
    .contract-signatures { display: flex; flex-wrap: wrap; gap: 1rem; margin-top: .5rem; }
    .contract-signatures img { border: 1px solid var(--border-color, #dfd9ce); background: #fff; border-radius: .5rem; }
    .empty-note, .limits-note { padding: .9rem 1rem; border: 1px dashed var(--border-color, #dfd9ce); border-radius: var(--radius-control, 10px); background: var(--surface, #fff); }
    .loading-state { color: var(--text-muted, #626d7d); }
    .page-alert { margin: 0; }
    .inline-note, .inline-error { margin: 0; padding: .75rem .9rem; border-radius: var(--radius-control, 10px); line-height: 1.5; }
    .inline-note { color: var(--text-muted, #626d7d); background: var(--surface-muted, #f3f2ef); }
    .inline-error { color: var(--danger, #ae3238); background: var(--danger-bg, #fae9e9); }
    .inline-error.existing-shipment-note { border-inline-start: 3px solid var(--gold, #c6a366); color: var(--text-muted, #626d7d); background: var(--surface-muted, #f3f2ef); }
    @media (max-width: 1100px) { .shipment-filters { grid-template-columns: repeat(3, minmax(0, 1fr)); } .shipment-search { grid-column: span 2; } .shipment-card { grid-template-columns: 1fr; } .contract-card { grid-template-columns: auto minmax(0, 1fr) auto; } .contract-facts, .row-actions { grid-column: 1 / -1; } }
    @media (max-width: 900px) { .partner-icon, .shipment-icon { width: 2.2rem; height: 2.2rem; } }
    @media (max-width: 680px) { .page { padding: var(--space-5, 1.5rem) var(--space-4, 1rem); gap: 1.15rem; } .page-hero { padding: 1.35rem; } .hero-mark { width: 3rem; height: 3rem; } .section-heading { align-items: flex-start; } .contract-grid, .shipment-grid, .tracking-grid { grid-template-columns: 1fr; } .contract-card, .tracking-card { grid-template-columns: 1fr; } .contract-facts, .booking-facts { grid-template-columns: 1fr 1fr; } .row-actions { justify-content: flex-start; } .shipment-filters { grid-template-columns: 1fr; padding: .85rem; } .shipment-search, .shipment-result-count { grid-column: auto; } .booking-facts .booking-address { grid-column: 1 / -1; } .request-actions { align-items: stretch; flex-direction: column; } .request-actions .btn { width: 100%; } }
  `],
})
export class DeliveryContractsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  downloadingContract = false;
  contractDownloadError = '';
  deliveryView: 'all' | 'contracts' | 'requests' | 'tracking' = 'all';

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
  private readonly bookings = inject(BookingService);
  contracts: DeliveryContract[] = [];
  providers: CompanyRecord[] = [];
  rows: ShippableRow[] = [];
  shipmentPage = 1;
  readonly shipmentPageSize = 5;
  trackingPage = 1;
  readonly trackingPageSize = 5;
  shipments: DeliveryShipment[] = [];
  bookingNames: Record<string, string> = {};
  bookingCreatedAt: Record<string, string> = {};
  shipmentSearch = '';
  shipmentLegFilter: 'all' | 'delivery' | 'return' = 'all';
  shipmentReadinessFilter: 'all' | 'ready' | 'attention' = 'all';
  shipmentDateFrom = '';
  shipmentDateTo = '';
  selectedShipmentGroup: TrackingShipmentGroup | null = null;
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

  get showContracts(): boolean { return this.deliveryView === 'all' || this.deliveryView === 'contracts'; }
  get showShipmentRequests(): boolean { return this.deliveryView === 'all' || this.deliveryView === 'requests'; }
  get showShipmentTracking(): boolean { return this.deliveryView === 'all' || this.deliveryView === 'tracking'; }

  async ngOnInit(): Promise<void> {
    const requestedView = this.route.snapshot.data['deliveryView'];
    if (requestedView === 'contracts' || requestedView === 'requests' || requestedView === 'tracking') this.deliveryView = requestedView;
    await this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      [this.contracts, this.providers, this.rows, this.shipments] = await Promise.all([
        this.cycle.contracts(), this.cycle.providers(),
        this.isProvider && this.showShipmentRequests ? this.cycle.shippable() : Promise.resolve([]),
        this.isProvider && this.showShipmentTracking ? this.cycle.myShipments() : Promise.resolve([]),
      ]);
      if (this.isProvider) {
        const bookings = await this.bookings.listByCompany(String(this.auth.user()?.companyId ?? '')).catch(() => [] as BookingRecord[]);
        this.bookingNames = Object.fromEntries(bookings.map((booking) => [String(booking.id), booking.serviceSnapshot?.name || 'Service booking']));
        this.bookingCreatedAt = Object.fromEntries(bookings.map((booking) => [String(booking.id), booking.createdAt]));
        this.rows = [...this.rows].sort((a, b) => this.rowCreatedAt(b) - this.rowCreatedAt(a));
      }
      this.shipmentPage = Math.min(this.shipmentPage, this.shipmentPageCount || 1);
      this.trackingPage = Math.min(this.trackingPage, this.trackingPageCount || 1);
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Delivery data could not be read.';
    } finally {
      this.loading = false;
    }
  }

  providerName(id: string): string { return this.providers.find((p) => p.id === id)?.name ?? `#${id}`; }

  isExistingShipment(row: ShippableRow): boolean {
    return row.problem === 'A delivery shipment already exists for this booking.';
  }

  get filteredRows(): ShippableRow[] {
    const query = this.shipmentSearch.trim().toLocaleLowerCase();
    return this.rows.filter((row) => {
      if (this.shipmentLegFilter !== 'all' && row.legType !== this.shipmentLegFilter) return false;
      if (this.shipmentReadinessFilter === 'ready' && row.problem) return false;
      if (this.shipmentReadinessFilter === 'attention' && !row.problem) return false;
      const eventDate = row.booking?.schedule.date ?? '';
      if (this.shipmentDateFrom && (!eventDate || eventDate < this.shipmentDateFrom)) return false;
      if (this.shipmentDateTo && (!eventDate || eventDate > this.shipmentDateTo)) return false;
      if (!query) return true;
      return [row.label, row.source.dropoff.name, row.source.dropoff.city, row.source.dropoff.address,
        row.booking?.serviceSnapshot.name, row.booking?.eventType, row.governorate]
        .filter(Boolean).join(' ').toLocaleLowerCase().includes(query);
    }).sort((a, b) => this.rowCreatedAt(b) - this.rowCreatedAt(a));
  }

  private rowCreatedAt(row: ShippableRow): number {
    const created = Date.parse(this.bookingCreatedAt[row.source.id] ?? '');
    if (Number.isFinite(created)) return created;
    const eventDate = Date.parse(`${row.booking?.schedule.date ?? ''}T00:00:00`);
    return Number.isFinite(eventDate) ? eventDate : 0;
  }

  clearShipmentFilters(): void {
    this.shipmentSearch = '';
    this.shipmentLegFilter = 'all';
    this.shipmentReadinessFilter = 'all';
    this.shipmentDateFrom = '';
    this.shipmentDateTo = '';
    this.shipmentPage = 1;
  }

  get shipmentPageCount(): number { return Math.ceil(this.filteredRows.length / this.shipmentPageSize); }
  get shipmentPageNumbers(): number[] { return Array.from({ length: this.shipmentPageCount }, (_, index) => index + 1); }
  get pagedRows(): ShippableRow[] {
    const start = (this.shipmentPage - 1) * this.shipmentPageSize;
    return this.filteredRows.slice(start, start + this.shipmentPageSize);
  }

  get trackingPageCount(): number { return Math.ceil(this.shipmentGroups.length / this.trackingPageSize); }
  get trackingPageNumbers(): number[] { return Array.from({ length: this.trackingPageCount }, (_, index) => index + 1); }
  get pagedShipmentGroups(): TrackingShipmentGroup[] {
    const start = (this.trackingPage - 1) * this.trackingPageSize;
    return this.shipmentGroups.slice(start, start + this.trackingPageSize);
  }

  /** Grouped by order/rental/booking, so a rental's outbound delivery and return pickup show as two separate
   * tracking journeys under one heading instead of one flattened list. */
  get shipmentGroups(): TrackingShipmentGroup[] {
    const groups = new Map<string, DeliveryShipment[]>();
    for (const s of this.shipments) {
      const key = s.orderId ? `order-${s.orderId}` : s.rentalId ? `rental-${s.rentalId}` : s.bookingId ? `booking-${s.bookingId}` : `shipment-${s.id}`;
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    return [...groups.values()].map((legs) => {
      const first = legs[0];
      const bookingId = String(first.bookingId ?? '');
      const sourceLabel = bookingId ? this.bookingNames[bookingId] || 'Service booking'
        : first.orderId ? 'Product order' : first.rentalId ? 'Equipment rental' : '';
      const carrier = this.providers.find((provider) => String(provider.id) === String(first.deliveryProviderCompanyId));
      return {
        label: first.shipmentNumber?.replace(/-[DR]$/, '') || first.id,
        associatedName: sourceLabel || carrier?.name || 'Delivery shipment',
        carrierName: carrier?.name || 'Delivery partner',
        legs: legs.map((shipment) => ({ shipment })),
      };
    });
  }

  trackingStepsOf(shipment: DeliveryShipment): TrackingStep[] { return shipmentTrackingSteps(shipment); }
  statusLabel(status: string): string { return status.replaceAll('_', ' '); }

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
    return selected ? quoteLeg(selected, { sourceType: row.source.type, legType: row.legType }) : null;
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
    return deliveryContractText({ supplierCompanyId: supplier, deliveryProviderCompanyId: this.providerId, serviceAreas: [...this.areas], feePerLeg: this.feeValue(), feePayer: this.contractPayer() }, SETTLEMENT_CONTRACT_VERSION);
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
  returnPickup: Record<string, string> = {};
  formatTime(value: string): string {
    const [hoursText, minutes] = value.split(':');
    const hours = Number(hoursText);
    if (!Number.isInteger(hours) || hours < 0 || hours > 23 || !minutes) return value;
    return `${hours % 12 || 12}:${minutes} ${hours >= 12 ? 'PM' : 'AM'}`;
  }
  returnPickupMinimum(row: ShippableRow): string | null {
    if (!row.booking) return null;
    const eventEnd = Date.parse(`${row.booking.schedule.date}T${row.booking.schedule.endTime}:00+03:00`);
    if (!Number.isFinite(eventEnd)) return null;
    const minute = Math.ceil((Math.max(eventEnd + 60_000, Date.now() + 60_000)) / 60_000) * 60_000;
    return new Date(minute + 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
  }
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
    const returnPickupAt = r.returnOnly ? this.returnPickup[key]?.trim() : undefined;
    if (r.returnOnly && !returnPickupAt) {
      this.error = 'A delivery already exists. Select return collection and its time, or refresh the page to leave this shipment unchanged.';
      return Promise.resolve();
    }
    const done = r.returnOnly ? 'Return collection requested. The provider was notified.'
      : 'Service delivery requested. The provider was notified.';
    return this.run(() => this.cycle.requestShipment(r, num(c.kg), num(c.m3), contractId, returnPickupAt), done);
  }
}
