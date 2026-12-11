import { Component, OnInit, inject } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { DeliveryTripsService } from './delivery-trips.service';
import { configuredFleet, predefinedVehicle } from './delivery-trips';
import type { FleetVehicle, Replan, TripReservation, VehicleDraft } from './delivery-trips';
import type { DeliveryParty } from '../../members/dana/delivery/delivery-rules';

type Row = Record<string, unknown>;
interface CalendarDay { date: string; number: number; deliveries: Row[]; returns: Row[] }

function emptyDraft(): VehicleDraft {
  return { type: '', plateNumber: '', model: '', color: '', payloadKg: null, volumeM3: null, driverName: '', driverPhone: '' };
}

function dateKey(d: Date): string { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

/** Up to 3 placeholder slots for *ngFor, so a day with many trips shows at most 3 dots per color, never overflows. */
function dots(count: number): number[] { return Array.from({ length: Math.min(count, 3) }); }

/**
 * Redesigned 2026-12-11: /dashboard/service-provider/delivery-trips ("Schedule" in the sidebar) is now the default
 * vehicle+driver card (Add/Edit Vehicle modals) plus a calendar of scheduled deliveries and returns, same layout
 * pattern as the service-provider availability calendar. Trip requests and accept/decline moved to the Deliveries
 * page; the settlement statement moved to Reports. Replans after an exception (SP67) stay here.
 * Visually redesigned 2026-12-11 (second pass) to match the approved reference: a single horizontal vehicle/driver
 * card, the calendar beside the selected day's trip list, today selected automatically, and no manual Refresh
 * button - every successful action and page entry reloads from the live data on its own.
 */
@Component({
  selector: 'app-delivery-trips',
  standalone: true,
  imports: [SharedModule],
  template: `
    <header class="page-heading">
      <span class="heading-icon" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>
      </span>
      <div class="heading-text">
        <h1>{{ 'ui.trip-title' | t }}</h1>
        <p>{{ 'ui.trip-subtitle' | t }}</p>
      </div>
    </header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
    <p class="status-block status-confirmed" *ngIf="message" role="status">{{ message | tr }}</p>

    <section *ngIf="!loading && allowed">
      <h2 class="section-heading"><span class="section-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11v9H3z"/><path d="M14 11h4l3 3v2h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17.5" cy="18" r="1.6"/></svg></span>{{ 'ui.trip-fleet' | t }}</h2>

      <article class="card card-body vehicle-card" *ngIf="vehicle as d; else noVehicle">
        <span class="vehicle-tile" aria-hidden="true">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11v9H3z"/><path d="M14 11h4l3 3v2h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17.5" cy="18" r="1.6"/></svg>
        </span>
        <div class="vehicle-main">
          <span class="badge-default">{{ 'ui.trip-default-vehicle' | t }}</span>
          <h3>{{ d.type }} &mdash; {{ d.plateNumber }}</h3>
          <p class="vehicle-specs">
            <span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 13l1.5-4.5A2 2 0 0 1 6.4 7h11.2a2 2 0 0 1 1.9 1.5L21 13"/><rect x="3" y="13" width="18" height="5" rx="1.5"/><circle cx="7.5" cy="18" r="1.3"/><circle cx="16.5" cy="18" r="1.3"/></svg>{{ d.model }}</span>
            <span *ngIf="d.color"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c4 5 6 7.5 6 10a6 6 0 0 1-12 0c0-2.5 2-5 6-10z"/></svg>{{ d.color }}</span>
          </p>
        </div>
        <div class="vehicle-driver">
          <span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.2"/><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6"/></svg>{{ d.driverName }}</span>
          <span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h3l1.5 5-2 1.5a12 12 0 0 0 6 6l1.5-2 5 1.5v3c0 1-1 2-2 2C11 20 4 13 4 5c0-1 1-2 2-2z"/></svg>{{ d.driverPhone }}</span>
        </div>
        <div class="vehicle-actions">
          <button type="button" class="btn btn-secondary" (click)="openEditVehicle(d)" [disabled]="busy"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>{{ 'ui.trip-edit-vehicle' | t }}</button>
          <button type="button" class="btn btn-primary" (click)="openAddVehicle()" [disabled]="busy"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>{{ 'ui.trip-add-vehicle' | t }}</button>
        </div>
      </article>
      <ng-template #noVehicle>
        <article class="card card-body vehicle-card vehicle-card-empty">
          <p class="text-muted">{{ 'ui.trip-no-fleet' | t }}</p>
          <button type="button" class="btn btn-primary" (click)="openAddVehicle()" [disabled]="busy"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>{{ 'ui.trip-add-vehicle' | t }}</button>
        </article>
      </ng-template>

      <ng-container *ngIf="additionalVehicles.length">
        <h3>{{ 'ui.trip-additional-vehicles' | t }}</h3>
        <ul class="additional-vehicles">
          <li *ngFor="let v of additionalVehicles">
            {{ v.type }} · {{ v.plateNumber }} · {{ v.model }} — {{ v.driverName }}
            <button type="button" class="btn btn-secondary" (click)="openEditVehicle(v)" [disabled]="busy">{{ 'ui.trip-edit-vehicle' | t }}</button>
            <button type="button" class="btn btn-secondary" (click)="deactivate(v)" [disabled]="busy">{{ 'ui.trip-deactivate' | t }}</button>
          </li>
        </ul>
      </ng-container>

      <app-modal [open]="vehicleModalOpen" [title]="(editingVehicle ? 'ui.trip-edit-vehicle' : 'ui.trip-add-vehicle') | t" [closeOnBackdrop]="!busy" (closed)="closeVehicleModal()">
        <form (ngSubmit)="saveVehicle()" class="stack">
          <label>{{ 'ui.trip-type' | t }} <input class="form-control" name="vtype" [(ngModel)]="draft.type" required /></label>
          <label>{{ 'ui.trip-plate' | t }} <input class="form-control" name="vplate" [(ngModel)]="draft.plateNumber" required /></label>
          <label>{{ 'ui.trip-model' | t }} <input class="form-control" name="vmodel" [(ngModel)]="draft.model" required /></label>
          <label>{{ 'ui.trip-color' | t }} <input class="form-control" name="vcolor" [(ngModel)]="draft.color" /></label>
          <label>{{ 'ui.trip-payload' | t }} <input class="form-control" type="number" min="0" step="any" name="vkg" [(ngModel)]="draft.payloadKg" required /></label>
          <label>{{ 'ui.trip-volume' | t }} <input class="form-control" type="number" min="0" step="any" name="vm3" [(ngModel)]="draft.volumeM3" required /></label>
          <label>{{ 'ui.trip-driver' | t }} <input class="form-control" name="vdname" [(ngModel)]="draft.driverName" required /></label>
          <label>{{ 'ui.trip-driver-phone' | t }} <input class="form-control" name="vdphone" [(ngModel)]="draft.driverPhone" required /></label>
          <button modal-footer class="btn btn-primary" type="submit" [disabled]="busy">{{ (editingVehicle ? 'ui.trip-save-vehicle' : 'ui.trip-add-vehicle') | t }}</button>
          <button modal-footer type="button" class="btn btn-secondary" (click)="closeVehicleModal()" [disabled]="busy">{{ 'ui.close' | t }}</button>
        </form>
      </app-modal>

      <h2 class="section-heading"><span class="section-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg></span>{{ 'ui.trip-scheduled' | t }}</h2>
      <div class="grid">
        <section class="col-8 card card-body calendar-panel">
          <div class="month-toolbar">
            <button type="button" class="btn-icon" [attr.aria-label]="'ui.previous-month' | t" (click)="moveMonth(-1)">‹</button>
            <h3>{{ monthLabel }}</h3>
            <button type="button" class="btn-icon" [attr.aria-label]="'ui.next-month' | t" (click)="moveMonth(1)">›</button>
            <div class="legend">
              <span><i class="dot delivery-dot"></i>{{ 'ui.trip-cal-delivery' | t }} ({{ monthCounts.deliveries }})</span>
              <span><i class="dot return-dot"></i>{{ 'ui.trip-cal-return' | t }} ({{ monthCounts.returns }})</span>
            </div>
          </div>
          <div class="calendar-grid" role="grid" [attr.aria-label]="'ui.trip-scheduled' | t">
            <span class="weekday">{{ 'ui.sun' | t }}</span><span class="weekday">{{ 'ui.mon' | t }}</span><span class="weekday">{{ 'ui.tue' | t }}</span><span class="weekday">{{ 'ui.wed' | t }}</span><span class="weekday">{{ 'ui.thu' | t }}</span><span class="weekday">{{ 'ui.fri' | t }}</span><span class="weekday">{{ 'ui.sat' | t }}</span>
            <span *ngFor="let day of calendarDays" class="day-wrap">
              <button *ngIf="day; else blank" type="button" class="day" [class.selected]="selectedDate === day.date" [class.has-delivery]="day.deliveries.length" [class.has-return]="day.returns.length" (click)="selectedDate = day.date">
                <span class="day-number">{{ day.number }}</span>
                <small class="day-count" *ngIf="selectedDate === day.date && (day.deliveries.length || day.returns.length)">{{ day.deliveries.length + day.returns.length }} {{ 'ui.trip-cal-trips' | t }}</small>
                <span class="day-dots" *ngIf="day.deliveries.length || day.returns.length">
                  <i class="dot delivery-dot" *ngFor="let _ of dots(day.deliveries.length)"></i>
                  <i class="dot return-dot" *ngFor="let _ of dots(day.returns.length)"></i>
                </span>
              </button>
              <ng-template #blank><span class="day blank" aria-hidden="true"></span></ng-template>
            </span>
          </div>
        </section>

        <aside class="col-4 card card-body day-panel">
          <h3>{{ selectedDate ? (selectedDateLabel) : ('ui.trip-cal-select-day' | t) }}<span class="badge-count" *ngIf="selectedDayTrips.length">{{ selectedDayTrips.length }} {{ 'ui.trip-cal-trips' | t }}</span></h3>
          <p class="text-muted" *ngIf="!selectedDate">{{ 'ui.trip-cal-select-day-hint' | t }}</p>
          <ul class="day-trips" *ngIf="selectedDayTrips.length">
            <li *ngFor="let s of selectedDayTrips">
              <span class="day-trip-icon" [attr.data-leg]="s['legType']" aria-hidden="true">
                <svg *ngIf="s['legType'] === 'delivery'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8l9 5 9-5Z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>
                <svg *ngIf="s['legType'] === 'return'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-2"/></svg>
              </span>
              <span class="day-trip-main">
                <strong>{{ s['shipmentNumber'] }}</strong>
                <span class="badge-leg" [attr.data-leg]="s['legType']">{{ ($any(s['legType']) | tr) | titlecase }}</span>
                <span class="day-trip-route text-muted">{{ routeFrom(s) }} &rarr; {{ routeTo(s) }}</span>
              </span>
              <span class="day-trip-time text-muted"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>{{ trip(s)!.scheduledPickupAt | date:'h:mm a' }}</span>
              <svg class="day-trip-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
            </li>
          </ul>
          <p class="text-muted" *ngIf="selectedDate && !selectedDayTrips.length">{{ 'ui.trip-cal-none-that-day' | t }}</p>
        </aside>
      </div>

      <h2 class="section-heading"><span class="section-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11v9H3z"/><path d="M14 11h4l3 3v2h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17.5" cy="18" r="1.6"/></svg></span>{{ 'ui.trip-all-scheduled' | t }}</h2>
      <p class="text-muted" *ngIf="!scheduled.length">{{ 'ui.trip-no-scheduled' | t }}</p>
      <div class="table-container trips-table" *ngIf="scheduled.length">
        <table class="data-table">
          <thead><tr><th>{{ 'ui.trip-id' | t }}</th><th>{{ 'ui.trip-type-col' | t }}</th><th>{{ 'ui.trip-company-customer' | t }}</th><th>{{ 'ui.trip-address' | t }}</th><th>{{ 'ui.trip-date-time' | t }}</th><th>{{ 'ui.trip-status-col' | t }}</th></tr></thead>
          <tbody>
            <tr *ngFor="let s of scheduled">
              <td><strong>{{ s['shipmentNumber'] }}</strong></td>
              <td><span class="badge-leg" [attr.data-leg]="s['legType']">{{ ($any(s['legType']) | tr) | titlecase }}</span></td>
              <td>{{ routeFrom(s) }}</td>
              <td>{{ addressFor(s) }}</td>
              <td>{{ trip(s)!.scheduledPickupAt | date:'d MMM y, h:mm a' }}</td>
              <td><span class="status-pill"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l4 4 10-10"/></svg>{{ statusLabel($any(s['status'])) | titlecase }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>

      <ng-container *ngIf="exceptions.length">
        <h2>{{ 'ui.trip-exceptions' | t }}</h2>
        <article class="card card-body" *ngFor="let s of exceptions">
          <h3>{{ s['shipmentNumber'] }} · {{ $any(s['status']) | tr }}</h3>
          <p>{{ $any(s['exception'])?.reason }}</p>
          <p *ngIf="replan(s) as r">{{ 'ui.trip-replan-status' | t }} {{ ('ui.trip-replan-' + r.status) | t }} · {{ r.newEta.slice(0, 16).replace('T', ' ') }}</p>
          <p *ngIf="$any(s['exception'])?.escalated" class="text-muted">{{ 'ui.trip-escalated' | t }}</p>
          <label>{{ 'ui.trip-new-eta' | t }} <input class="form-control" type="datetime-local" [name]="'eta' + s['id']" [(ngModel)]="newEta[id(s)]" /></label>
          <input class="form-control" [name]="'rn' + s['id']" [(ngModel)]="replanNote[id(s)]" [placeholder]="'ui.trip-replan-note' | t" [attr.aria-label]="'ui.trip-replan-note' | t" maxlength="500" />
          <button type="button" class="btn btn-primary" (click)="propose(s)" [disabled]="busy">{{ 'ui.trip-propose' | t }}</button>
          <button type="button" class="btn btn-secondary" (click)="escalate(s)" [disabled]="busy">{{ 'ui.trip-escalate' | t }}</button>
        </article>
      </ng-container>
    </section>
  `,
  styles: [`
    :host { display: block; }
    section > h2:not(:first-child), section > h3 { margin-top: var(--space-6); }

    .page-heading { display: flex; align-items: center; gap: var(--space-4); margin-bottom: var(--space-6); }
    .heading-icon { display: grid; place-items: center; flex: none; width: 56px; height: 56px; border-radius: var(--radius-control); background: var(--primary); color: var(--gold); }
    .heading-text h1 { margin: 0; color: var(--primary); font-family: var(--font-heading); font-size: 2rem; }
    .heading-text p { margin: var(--space-1) 0 0; color: var(--text-muted); }

    .section-heading { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4); color: var(--primary); font-family: var(--font-heading); }
    .section-icon { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: var(--radius-control); background: var(--primary); color: var(--gold); }

    /* ---- Vehicle & driver: one compact horizontal card, matching the approved reference ---- */
    .vehicle-card { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-5); margin-bottom: var(--space-4); }
    .vehicle-card-empty { justify-content: space-between; }
    .vehicle-tile { display: grid; place-items: center; flex: none; width: 72px; height: 72px; border: 1px solid var(--border-color); border-radius: var(--radius-control); background: var(--background); color: var(--text-muted); }
    .vehicle-main { flex: 1 1 14rem; padding-inline-end: var(--space-4); border-inline-end: 1px solid var(--border-color); }
    .badge-default { display: inline-block; margin-bottom: var(--space-2); padding: var(--space-1) var(--space-3); border-radius: var(--radius-pill); background: color-mix(in srgb, var(--gold) 20%, var(--background)); color: var(--gold-hover, var(--gold)); font-weight: 700; font-size: .8rem; }
    .vehicle-main h3 { margin: 0; color: var(--text-primary); font-family: var(--font-heading); font-size: 1.25rem; }
    .vehicle-specs { display: flex; flex-wrap: wrap; gap: var(--space-4); margin: var(--space-2) 0 0; color: var(--text-muted); }
    .vehicle-specs span, .vehicle-driver span { display: inline-flex; align-items: center; gap: var(--space-2); }
    .vehicle-driver { display: grid; gap: var(--space-2); flex: 1 1 14rem; padding-inline-end: var(--space-4); color: var(--text-primary); font-weight: 600; }
    .vehicle-actions { display: flex; flex-wrap: nowrap; gap: var(--space-3); flex: none; margin-inline-start: auto; }
    .vehicle-actions .btn { display: inline-flex; align-items: center; gap: var(--space-2); white-space: nowrap; }
    .additional-vehicles { list-style: none; padding: 0; display: grid; gap: var(--space-2); }

    /* ---- Trip-type pill: blue for deliveries, gold for returns ---- */
    .badge-leg { display: inline-flex; padding: 0 var(--space-2); border-radius: var(--radius-pill); font-size: .75rem; font-weight: 700; white-space: nowrap; }
    .badge-leg[data-leg='delivery'] { background: var(--info-bg); color: var(--info); }
    .badge-leg[data-leg='return'] { background: color-mix(in srgb, var(--gold) 20%, var(--background)); color: var(--gold-hover, var(--gold)); }

    .grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: var(--space-4); margin-block: var(--space-4); }
    .col-8 { grid-column: span 8; } .col-4 { grid-column: span 4; }
    .month-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4); }
    .month-toolbar h3 { min-width: 10rem; margin: 0; color: var(--text-primary); font-family: var(--font-heading); font-size: 1.4rem; }
    .btn-icon { display: inline-grid; place-items: center; width: 36px; height: 36px; border: 1px solid var(--border-color); border-radius: var(--radius-control); background: var(--surface); color: var(--text-primary); font-size: 1.1rem; line-height: 1; cursor: pointer; }
    .btn-icon:disabled { opacity: .6; cursor: wait; }
    .legend { display: flex; flex-wrap: wrap; gap: var(--space-4); margin-inline-start: auto; color: var(--text-muted); font-size: .875rem; }
    .legend span { display: inline-flex; align-items: center; gap: var(--space-2); }
    .dot { width: 10px; height: 10px; border-radius: var(--radius-pill); background: var(--surface); }
    .delivery-dot { background: var(--info); }
    .return-dot { background: var(--gold); }

    .calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--space-2); }
    .weekday { padding: var(--space-2); color: var(--text-muted); font-size: .8rem; font-weight: 700; text-align: center; }
    .day-wrap { min-width: 0; }
    .day { display: grid; width: 100%; min-height: 64px; justify-items: center; align-content: center; gap: var(--space-1); padding: var(--space-2); border: 1px solid var(--border-color); border-radius: var(--radius-control); background: var(--surface); color: var(--text-primary); cursor: pointer; }
    .day-number { font-weight: 600; }
    .day-count { color: inherit; font-size: .65rem; opacity: .85; }
    .day-dots { display: flex; gap: 3px; }
    .day.has-delivery:not(.has-return):not(.selected) { border-color: var(--info); background: var(--info-bg); }
    .day.has-return:not(.has-delivery):not(.selected) { background: color-mix(in srgb, var(--gold) 14%, var(--background)); }
    .day.has-delivery.has-return:not(.selected) { background: color-mix(in srgb, var(--primary) 6%, var(--surface)); }
    .day.selected { border-color: var(--primary); background: var(--primary); color: var(--on-primary); }
    .day.selected .day-count { color: var(--on-primary); }
    .day.blank { border: 0; background: transparent; cursor: default; }

    .day-panel h3 { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; margin: 0 0 var(--space-4); color: var(--text-primary); font-family: var(--font-heading); }
    .badge-count { padding: var(--space-1) var(--space-3); border-radius: var(--radius-pill); background: color-mix(in srgb, var(--gold) 20%, var(--background)); color: var(--gold-hover, var(--gold)); font-family: var(--font-body); font-size: .75rem; font-weight: 700; }
    .day-trips { display: grid; gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
    .day-trips li { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-3); border: 1px solid var(--border-color); border-radius: var(--radius-control); }
    .day-trip-icon { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: var(--radius-pill); background: color-mix(in srgb, var(--gold) 18%, var(--background)); color: var(--gold-hover, var(--gold)); }
    .day-trip-main { display: grid; gap: var(--space-1); flex: 1 1 auto; min-width: 0; }
    .day-trip-main strong { color: var(--text-primary); }
    .day-trip-route { font-size: .85rem; }
    .day-trip-time { display: inline-flex; align-items: center; gap: var(--space-1); flex: none; font-size: .85rem; white-space: nowrap; }
    .day-trip-chevron { flex: none; color: var(--text-muted); }

    .status-pill { display: inline-flex; align-items: center; gap: var(--space-1); padding: var(--space-1) var(--space-3); border-radius: var(--radius-pill); background: var(--success-bg); color: var(--success); font-weight: 700; font-size: .8rem; white-space: nowrap; }

    /* All scheduled trips: the shared data-table already gives a cream header, white rows and full width - this
       just gives the pills room to breathe and keeps the row height generous, matching the approved reference. */
    .trips-table .data-table td, .trips-table .data-table th { padding-block: var(--space-4); vertical-align: middle; }

    @media (max-width: 900px) {
      .grid { grid-template-columns: 1fr; }
      .col-8, .col-4 { grid-column: 1 / -1; }
      .day { min-height: 52px; font-size: .875rem; }
      .vehicle-main, .vehicle-driver { border-inline-end: 0; padding-inline-end: 0; }
      .vehicle-actions { margin-inline-start: 0; flex-basis: 100%; }
    }
  `],
})
export class DeliveryTripsComponent implements OnInit {
  private readonly trips = inject(DeliveryTripsService);

  loading = true;
  allowed = false;
  busy = false;
  error = '';
  message = '';
  /** The default vehicle+driver (the oldest configured one), or null when none is configured yet. */
  vehicle: FleetVehicle | null = null;
  fleet: FleetVehicle[] = [];
  vehicleModalOpen = false;
  /** null = adding a new vehicle; otherwise the vehicle being edited. */
  editingVehicle: FleetVehicle | null = null;
  shipments: Row[] = [];
  draft: VehicleDraft = emptyDraft();
  newEta: Record<string, string> = {};
  replanNote: Record<string, string> = {};

  month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  /** Today's date is selected automatically when the page opens (approved 2026-12-11). */
  selectedDate = dateKey(new Date());

  /** Bound so the template can call it directly as `dots(n)`. */
  readonly dots = dots;

  /** Configured, active vehicles other than the default - added only when needed, never a fleet-management list. */
  get additionalVehicles(): FleetVehicle[] {
    return configuredFleet(this.fleet).filter((v) => v.id !== this.vehicle?.id);
  }

  /** Accepted and still open: the one place that stays chronological, soonest pickup/return first. */
  get scheduled(): Row[] {
    return this.shipments
      .filter((s) => s['trip'] && !['delivered', 'failed', 'cancelled'].includes(String(s['status'])))
      .sort((a, b) => String(this.trip(a)?.scheduledPickupAt ?? '').localeCompare(String(this.trip(b)?.scheduledPickupAt ?? '')));
  }

  get exceptions(): Row[] {
    return this.shipments.filter((s) => { const e = s['exception'] as Row | null | undefined; return !!e?.['reason'] && e['resolved'] !== true; });
  }

  get monthLabel(): string { return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(this.month); }

  get calendarDays(): (CalendarDay | null)[] {
    const count = new Date(this.month.getFullYear(), this.month.getMonth() + 1, 0).getDate();
    const offset = this.month.getDay();
    return [
      ...Array.from({ length: offset }, () => null),
      ...Array.from({ length: count }, (_, index) => {
        const key = dateKey(new Date(this.month.getFullYear(), this.month.getMonth(), index + 1));
        const trips = this.scheduled.filter((s) => (this.trip(s)?.scheduledPickupAt ?? '').slice(0, 10) === key);
        return { date: key, number: index + 1, deliveries: trips.filter((s) => s['legType'] === 'delivery'), returns: trips.filter((s) => s['legType'] === 'return') };
      }),
    ];
  }

  get selectedDayTrips(): Row[] {
    if (!this.selectedDate) return [];
    return this.scheduled.filter((s) => (this.trip(s)?.scheduledPickupAt ?? '').slice(0, 10) === this.selectedDate);
  }

  get selectedDateLabel(): string {
    if (!this.selectedDate) return '';
    const [y, m, d] = this.selectedDate.split('-').map(Number);
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(y, m - 1, d));
  }

  /** Delivery/return counts for the month the calendar is currently showing, not an all-time total. */
  get monthCounts(): { deliveries: number; returns: number } {
    const prefix = `${this.month.getFullYear()}-${String(this.month.getMonth() + 1).padStart(2, '0')}`;
    const inMonth = this.scheduled.filter((s) => (this.trip(s)?.scheduledPickupAt ?? '').slice(0, 7) === prefix);
    return { deliveries: inMonth.filter((s) => s['legType'] === 'delivery').length, returns: inMonth.filter((s) => s['legType'] === 'return').length };
  }

  moveMonth(offset: number): void { this.month = new Date(this.month.getFullYear(), this.month.getMonth() + offset, 1); }

  id(s: Row): string { return String(s['id']); }
  trip(s: Row): TripReservation | null { return (s['trip'] as TripReservation | undefined) ?? null; }
  replan(s: Row): Replan | null { return (s['replan'] as Replan | undefined) ?? null; }
  statusLabel(status: string): string { return status.replaceAll('_', ' '); }

  /**
   * A delivery leg's pickup party is the supplier; a return leg's pickup party is the customer (see buildShipment in
   * delivery-cycle.ts). Showing it both ways, as "pickup -> dropoff", needs no company lookup: the names are already
   * on the shipment record.
   */
  routeFrom(s: Row): string { return (s['pickup'] as DeliveryParty | undefined)?.name ?? ''; }
  routeTo(s: Row): string {
    const dropoff = s['dropoff'] as DeliveryParty | undefined;
    if (!dropoff) return '';
    return s['legType'] === 'delivery' ? dropoff.city : dropoff.name;
  }
  addressFor(s: Row): string { return (s['dropoff'] as DeliveryParty | undefined)?.address ?? ''; }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading = true;
    try {
      await this.trips.providerId();
      [this.fleet, this.shipments] = await Promise.all([this.trips.fleet(), this.trips.shipments()]);
      this.vehicle = predefinedVehicle(this.fleet);
      this.allowed = true;
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The delivery records could not be loaded.';
    } finally {
      this.loading = false;
    }
  }

  private async run(action: () => Promise<unknown>, done: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      await action();
      if (done) this.message = done;
      await this.load();
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The change could not be saved.';
    } finally {
      this.busy = false;
    }
  }

  openAddVehicle(): void {
    this.editingVehicle = null;
    this.draft = emptyDraft();
    this.vehicleModalOpen = true;
  }

  openEditVehicle(v: FleetVehicle): void {
    this.editingVehicle = v;
    this.draft = { type: v.type, plateNumber: v.plateNumber, model: v.model, color: v.color, payloadKg: v.payloadKg, volumeM3: v.volumeM3, driverName: v.driverName, driverPhone: v.driverPhone };
    this.vehicleModalOpen = true;
  }

  closeVehicleModal(): void {
    if (!this.busy) this.vehicleModalOpen = false;
  }

  saveVehicle(): Promise<void> {
    const editing = this.editingVehicle;
    const d = { ...this.draft, payloadKg: this.draft.payloadKg === null ? null : Number(this.draft.payloadKg), volumeM3: this.draft.volumeM3 === null ? null : Number(this.draft.volumeM3) };
    return this.run(async () => {
      if (editing) await this.trips.updateVehicle(editing, d);
      else await this.trips.addVehicle(d);
      this.vehicleModalOpen = false;
    }, editing ? 'Vehicle and driver updated.' : 'Vehicle and driver added.');
  }

  deactivate(v: FleetVehicle): Promise<void> {
    return this.run(() => this.trips.setVehicleActive(v, false), 'Vehicle deactivated.');
  }

  /** Always keeps the same vehicle - a replan is only ever about a new time, never a different vehicle. */
  propose(s: Row): Promise<void> {
    return this.run(async () => {
      const result = await this.trips.proposeReplan(this.id(s), this.newEta[this.id(s)] ?? '', null, this.replanNote[this.id(s)] ?? '');
      this.message = result === 'applied' ? 'New plan applied. The supplier was notified.' : 'The new day was sent to the customer for approval.';
    }, '').then(() => undefined);
  }

  escalate(s: Row): Promise<void> {
    return this.run(() => this.trips.escalate(this.id(s), this.replanNote[this.id(s)] ?? ''), 'Escalated to the administrators.');
  }
}
