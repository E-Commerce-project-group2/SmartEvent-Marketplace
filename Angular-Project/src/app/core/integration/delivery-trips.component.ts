import { Component, OnInit, inject } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { DeliveryTripsService } from './delivery-trips.service';
import { cargoOf } from './delivery-trips';
import type { FleetVehicle, Replan, SettlementStatement, TripReservation, VehicleDraft, VehicleMatch } from './delivery-trips';

type Row = Record<string, unknown>;

/**
 * /dashboard/service-provider/delivery-trips: the Delivery provider's fleet (SP57), trip matching and acceptance (SP61, SP62),
 * replans after an exception (SP67) and the settlement statement (SP68). Pickup/delivery progress stays on Dana's deliveries page.
 */
@Component({
  selector: 'app-delivery-trips',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.trip-title' | t" [description]="'ui.trip-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
    <p class="status-block status-confirmed" *ngIf="message" role="status">{{ message | tr }}</p>

    <section *ngIf="!loading && allowed">
      <h2>{{ 'ui.trip-fleet' | t }}</h2>
      <p class="text-muted" *ngIf="!fleet.length">{{ 'ui.trip-no-fleet' | t }}</p>
      <ul>
        <li *ngFor="let v of fleet">
          {{ v.type }} · {{ v.plateNumber }} · {{ v.model }} · {{ v.payloadKg }} {{ 'ui.unit-kg' | t }} · {{ v.volumeM3 }} {{ 'ui.unit-m3' | t }} ·
          {{ (v.active ? 'ui.trip-active' : 'ui.trip-inactive') | t }}
          <button type="button" class="btn btn-secondary" (click)="toggle(v)" [disabled]="busy">{{ (v.active ? 'ui.trip-deactivate' : 'ui.trip-activate') | t }}</button>
        </li>
      </ul>
      <form (ngSubmit)="addVehicle()" class="stack">
        <label>{{ 'ui.trip-type' | t }} <input class="form-control" name="vtype" [(ngModel)]="draft.type" required /></label>
        <label>{{ 'ui.trip-plate' | t }} <input class="form-control" name="vplate" [(ngModel)]="draft.plateNumber" required /></label>
        <label>{{ 'ui.trip-model' | t }} <input class="form-control" name="vmodel" [(ngModel)]="draft.model" required /></label>
        <label>{{ 'ui.trip-color' | t }} <input class="form-control" name="vcolor" [(ngModel)]="draft.color" /></label>
        <label>{{ 'ui.trip-payload' | t }} <input class="form-control" type="number" min="0" step="any" name="vkg" [(ngModel)]="draft.payloadKg" required /></label>
        <label>{{ 'ui.trip-volume' | t }} <input class="form-control" type="number" min="0" step="any" name="vm3" [(ngModel)]="draft.volumeM3" required /></label>
        <button class="btn btn-primary" type="submit" [disabled]="busy">{{ 'ui.trip-add-vehicle' | t }}</button>
      </form>

      <h2>{{ 'ui.trip-requests' | t }}</h2>
      <p class="text-muted" *ngIf="!pending.length">{{ 'ui.trip-no-requests' | t }}</p>
      <article class="card card-body" *ngFor="let s of pending">
        <h3>{{ s['shipmentNumber'] }} · {{ $any(s['legType']) | tr }}</h3>
        <p>{{ $any(s['pickup'])?.city }} → {{ $any(s['dropoff'])?.city }} ·
          <ng-container *ngIf="cargo(s) as c; else noCargo">{{ c.weightKg }} {{ 'ui.unit-kg' | t }} · {{ c.volumeM3 }} {{ 'ui.unit-m3' | t }}</ng-container>
          <ng-template #noCargo><span class="text-muted">{{ 'ui.trip-cargo-unknown' | t }}</span></ng-template>
        </p>
        <ng-container *ngIf="!trip(s); else accepted">
          <ng-container *ngIf="isRentalTrip(s); else chooseDayAndTime">
            <ng-container *ngIf="rentalPickupDays[id(s)] as day; else missingRentalDate">
              <p>{{ 'Scheduled pickup day' | tr }} &middot; {{ day | date:'mediumDate' }}</p>
              <label>{{ 'Pickup time (Amman time)' | tr }}
                <input class="form-control" type="time" [name]="'at' + s['id']" [(ngModel)]="pickupAt[id(s)]" (change)="findVehicles(s)" />
              </label>
            </ng-container>
            <ng-template #missingRentalDate><p class="status-block status-pending">{{ 'The rental schedule is unavailable.' | tr }}</p></ng-template>
          </ng-container>
          <ng-template #chooseDayAndTime>
            <label>{{ 'ui.trip-pickup' | t }} <input class="form-control" type="datetime-local" [name]="'at' + s['id']" [(ngModel)]="pickupAt[id(s)]" (change)="findVehicles(s)" /></label>
          </ng-template>
          <p class="text-muted" *ngIf="matches[id(s)] && !matches[id(s)].cargoKnown && matches[id(s)].candidates.length">{{ 'ui.trip-confirm-cargo' | t }}</p>
          <p class="status-block status-pending" *ngIf="matches[id(s)]?.reason">{{ matches[id(s)].reason | tr }}</p>
          <label *ngIf="matches[id(s)]?.candidates?.length">{{ 'ui.trip-vehicle' | t }}
            <select class="form-control" [name]="'v' + s['id']" [(ngModel)]="vehicleFor[id(s)]">
              <option *ngFor="let v of matches[id(s)].candidates" [value]="v.id">{{ v.plateNumber }} · {{ v.type }} · {{ v.payloadKg }} {{ 'ui.unit-kg' | t }}</option>
            </select>
          </label>
          <button type="button" class="btn btn-primary" (click)="accept(s)" [disabled]="busy || !vehicleFor[id(s)] || !pickupTimestamp(s)">{{ 'ui.trip-accept' | t }}</button>
          <input class="form-control" [name]="'r' + s['id']" [(ngModel)]="reasons[id(s)]" [placeholder]="'ui.trip-decline-reason' | t" [attr.aria-label]="'ui.trip-decline-reason' | t" maxlength="500" />
          <button type="button" class="btn btn-secondary" (click)="decline(s)" [disabled]="busy">{{ 'ui.trip-decline' | t }}</button>
        </ng-container>
        <ng-template #accepted>
          <p>{{ 'ui.trip-reserved' | t }} {{ trip(s)!.plateNumber }} · {{ trip(s)!.scheduledPickupAt.slice(0, 16).replace('T', ' ') }}</p>
          <label>{{ 'ui.trip-driver' | t }} <input class="form-control" [name]="'dn' + s['id']" [(ngModel)]="driverName[id(s)]" /></label>
          <label>{{ 'ui.trip-driver-phone' | t }} <input class="form-control" [name]="'dp' + s['id']" [(ngModel)]="driverPhone[id(s)]" /></label>
          <button type="button" class="btn btn-primary" (click)="assign(s)" [disabled]="busy">{{ 'ui.trip-assign' | t }}</button>
        </ng-template>
      </article>

      <h2>{{ 'ui.trip-exceptions' | t }}</h2>
      <p class="text-muted" *ngIf="!exceptions.length">{{ 'ui.trip-no-exceptions' | t }}</p>
      <article class="card card-body" *ngFor="let s of exceptions">
        <h3>{{ s['shipmentNumber'] }} · {{ $any(s['status']) | tr }}</h3>
        <p>{{ $any(s['exception'])?.reason }}</p>
        <p *ngIf="replan(s) as r">{{ 'ui.trip-replan-status' | t }} {{ ('ui.trip-replan-' + r.status) | t }} · {{ r.newEta.slice(0, 16).replace('T', ' ') }}</p>
        <p *ngIf="$any(s['exception'])?.escalated" class="text-muted">{{ 'ui.trip-escalated' | t }}</p>
        <label>{{ 'ui.trip-new-eta' | t }} <input class="form-control" type="datetime-local" [name]="'eta' + s['id']" [(ngModel)]="newEta[id(s)]" /></label>
        <label>{{ 'ui.trip-vehicle' | t }}
          <select class="form-control" [name]="'rv' + s['id']" [(ngModel)]="replanVehicle[id(s)]">
            <option value="">{{ 'ui.trip-same-vehicle' | t }}</option>
            <option *ngFor="let v of activeFleet" [value]="v.id">{{ v.plateNumber }} · {{ v.type }}</option>
          </select>
        </label>
        <input class="form-control" [name]="'rn' + s['id']" [(ngModel)]="replanNote[id(s)]" [placeholder]="'ui.trip-replan-note' | t" [attr.aria-label]="'ui.trip-replan-note' | t" maxlength="500" />
        <button type="button" class="btn btn-primary" (click)="propose(s)" [disabled]="busy">{{ 'ui.trip-propose' | t }}</button>
        <button type="button" class="btn btn-secondary" (click)="escalate(s)" [disabled]="busy">{{ 'ui.trip-escalate' | t }}</button>
      </article>

      <h2>{{ 'ui.trip-settlement' | t }}</h2>
      <ng-container *ngIf="statement">
        <p>{{ 'ui.trip-ready-total' | t }} {{ statement.readyTotal | money }} · {{ 'ui.trip-held' | t }} {{ statement.heldCount }}</p>
        <table class="table" *ngIf="statement.lines.length">
          <thead><tr><th>{{ 'ui.trip-shipment' | t }}</th><th>{{ 'ui.trip-fee' | t }}</th><th>{{ 'ui.trip-payer' | t }}</th><th>{{ 'ui.trip-line-status' | t }}</th></tr></thead>
          <tbody>
            <tr *ngFor="let l of statement.lines">
              <td>{{ l.shipmentNumber }}</td><td>{{ l.fee === null ? '—' : (l.fee | money) }}</td><td>{{ l.payer ? (('del.payer.' + l.payer) | t) : '—' }}</td>
              <td>{{ ('ui.trip-line-' + l.status) | t }}<span *ngIf="l.reason"> · {{ l.reason | tr }}</span></td>
            </tr>
          </tbody>
        </table>
      </ng-container>
      <p class="text-muted">{{ 'ui.trip-limits' | t }}</p>
    </section>
  `,
})
export class DeliveryTripsComponent implements OnInit {
  private readonly trips = inject(DeliveryTripsService);

  loading = true;
  allowed = false;
  busy = false;
  error = '';
  message = '';
  fleet: FleetVehicle[] = [];
  shipments: Row[] = [];
  statement: SettlementStatement | null = null;
  draft: VehicleDraft = { type: '', plateNumber: '', model: '', color: '', payloadKg: null, volumeM3: null };
  pickupAt: Record<string, string> = {};
  rentalPickupDays: Record<string, string> = {};
  matches: Record<string, VehicleMatch> = {};
  vehicleFor: Record<string, string> = {};
  reasons: Record<string, string> = {};
  driverName: Record<string, string> = {};
  driverPhone: Record<string, string> = {};
  newEta: Record<string, string> = {};
  replanVehicle: Record<string, string> = {};
  replanNote: Record<string, string> = {};

  get activeFleet(): FleetVehicle[] { return this.fleet.filter((v) => v.active); }
  get pending(): Row[] { return this.shipments.filter((s) => s['status'] === 'pending'); }
  get exceptions(): Row[] {
    return this.shipments.filter((s) => { const e = s['exception'] as Row | null | undefined; return !!e?.['reason'] && e['resolved'] !== true; });
  }

  id(s: Row): string { return String(s['id']); }
  trip(s: Row): TripReservation | null { return (s['trip'] as TripReservation | undefined) ?? null; }
  replan(s: Row): Replan | null { return (s['replan'] as Replan | undefined) ?? null; }
  cargo(s: Row) { return cargoOf(s); }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading = true;
    try {
      await this.trips.providerId();
      [this.fleet, this.shipments, this.statement] = await Promise.all([this.trips.fleet(), this.trips.shipments(), this.trips.myStatement()]);
      const rentalRequests = this.pending.filter(shipment => !this.trip(shipment) && this.isRentalTrip(shipment));
      this.rentalPickupDays = Object.fromEntries(await Promise.all(rentalRequests.map(async shipment =>
        [this.id(shipment), await this.trips.rentalPickupDay(shipment).catch(() => '')] as const,
      )));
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

  addVehicle(): Promise<void> {
    const d = { ...this.draft, payloadKg: this.draft.payloadKg === null ? null : Number(this.draft.payloadKg), volumeM3: this.draft.volumeM3 === null ? null : Number(this.draft.volumeM3) };
    return this.run(async () => {
      await this.trips.addVehicle(d);
      this.draft = { type: '', plateNumber: '', model: '', color: '', payloadKg: null, volumeM3: null };
    }, 'Vehicle added to your fleet.');
  }

  toggle(v: FleetVehicle): Promise<void> {
    return this.run(() => this.trips.setVehicleActive(v, !v.active), 'Vehicle updated.');
  }

  isRentalTrip(shipment: Row): boolean {
    return this.trips.isRentalTrip(shipment);
  }

  pickupTimestamp(shipment: Row): string {
    const id = this.id(shipment);
    const value = this.pickupAt[id] ?? '';
    if (!this.isRentalTrip(shipment)) return value;
    const day = this.rentalPickupDays[id];
    return day && /^\d{2}:\d{2}$/.test(value) ? day + 'T' + value + ':00+03:00' : '';
  }

  async findVehicles(s: Row): Promise<void> {
    this.vehicleFor[this.id(s)] = '';
    delete this.matches[this.id(s)];
    if (!this.pickupTimestamp(s)) return;
    try {
      this.matches[this.id(s)] = await this.trips.match(s, this.pickupTimestamp(s));
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The vehicles could not be checked.';
    }
  }

  accept(s: Row): Promise<void> {
    return this.run(() => this.trips.accept(this.id(s), this.vehicleFor[this.id(s)], this.pickupTimestamp(s)), 'Trip accepted. The supplier was notified.');
  }

  decline(s: Row): Promise<void> {
    return this.run(() => this.trips.decline(this.id(s), this.reasons[this.id(s)] ?? ''), 'Trip declined. The supplier was notified.');
  }

  assign(s: Row): Promise<void> {
    return this.run(() => this.trips.assignDriver(this.id(s), this.driverName[this.id(s)] ?? '', this.driverPhone[this.id(s)] ?? ''), 'Driver assigned.');
  }

  propose(s: Row): Promise<void> {
    return this.run(async () => {
      const result = await this.trips.proposeReplan(this.id(s), this.newEta[this.id(s)] ?? '', this.replanVehicle[this.id(s)] || null, this.replanNote[this.id(s)] ?? '');
      this.message = result === 'applied' ? 'New plan applied. The supplier was notified.' : 'The new day was sent to the customer for approval.';
    }, '').then(() => undefined);
  }

  escalate(s: Row): Promise<void> {
    return this.run(() => this.trips.escalate(this.id(s), this.replanNote[this.id(s)] ?? ''), 'Escalated to the administrators.');
  }
}
