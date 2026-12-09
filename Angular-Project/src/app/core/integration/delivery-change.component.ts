import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { DeliveryTripsService } from './delivery-trips.service';
import type { Replan } from './delivery-trips';

/** /delivery-changes/:id (DFD SP67): the customer approves or rejects a change of delivery day proposed by the delivery provider. */
@Component({
  selector: 'app-delivery-change',
  standalone: true,
  imports: [SharedModule],
  template: `
    <section class="page">
      <h1>{{ 'ui.change-title' | t }}</h1>
      <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
      <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>
      <p class="status-block status-confirmed" *ngIf="message" role="status">{{ message | tr }}</p>
      <ng-container *ngIf="shipmentNumber">
        <p>{{ 'ui.trip-shipment' | t }} {{ shipmentNumber }}</p>
        <p *ngIf="exceptionReason">{{ 'ui.change-problem' | t }} {{ exceptionReason }}</p>
        <ng-container *ngIf="replan">
          <p>{{ 'ui.trip-new-eta' | t }} {{ replan.newEta.slice(0, 16).replace('T', ' ') }}</p>
          <p>{{ replan.note }}</p>
          <p>{{ 'ui.trip-replan-status' | t }} {{ ('ui.trip-replan-' + replan.status) | t }}</p>
          <div *ngIf="replan.status === 'awaiting-customer'">
            <button type="button" class="btn btn-primary" (click)="answer(true)" [disabled]="busy">{{ 'ui.change-approve' | t }}</button>
            <button type="button" class="btn btn-secondary" (click)="answer(false)" [disabled]="busy">{{ 'ui.change-reject' | t }}</button>
          </div>
        </ng-container>
        <p class="text-muted" *ngIf="!replan">{{ 'ui.change-none' | t }}</p>
      </ng-container>
    </section>
  `,
})
export class DeliveryChangeComponent implements OnInit {
  private readonly trips = inject(DeliveryTripsService);
  private readonly route = inject(ActivatedRoute);

  loading = true;
  busy = false;
  error = '';
  message = '';
  shipmentNumber = '';
  exceptionReason = '';
  replan: Replan | null = null;

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    try {
      const s = await this.trips.forCustomer(this.route.snapshot.paramMap.get('id') ?? '');
      this.shipmentNumber = String(s['shipmentNumber'] ?? s['id']);
      this.exceptionReason = String((s['exception'] as { reason?: string } | null)?.reason ?? '');
      this.replan = (s['replan'] as Replan | undefined) ?? null;
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The delivery could not be loaded.';
    } finally {
      this.loading = false;
    }
  }

  async answer(approve: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      await this.trips.customerRespond(this.route.snapshot.paramMap.get('id') ?? '', approve);
      this.message = approve ? 'You approved the new delivery time.' : 'You rejected the change. The delivery provider and the administrators were informed.';
      await this.load();
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Your answer could not be saved.';
    } finally {
      this.busy = false;
    }
  }
}
