import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { DeliveryProgressInput, DeliveryShipment } from './delivery-rules';
import { listProviderDeliveries, listShipmentsForBooking, listShipmentsForOrder, listShipmentsForRental, normalizeDeliveryShipment, prepareDeliveryProgressUpdate } from './delivery-rules';
import { DELIVERIES_URL } from '../../../core/integration/delivery-api.config';
import { AuthService } from '../../../core/auth/auth.service';

/** Dana's provider-side access to the single deliveries resource. */
@Injectable({ providedIn: 'root' })
export class DeliveryApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  async listForProvider(companyId: string): Promise<DeliveryShipment[]> {
    if (!companyId.trim()) return [];
    try {
      const rows = await firstValueFrom(this.http.get<unknown[]>(DELIVERIES_URL, { params: { deliveryProviderCompanyId: companyId } }));
      return listProviderDeliveries(rows ?? [], companyId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  async listForOrder(orderId: string, supplierCompanyId: string): Promise<DeliveryShipment[]> {
    if (!orderId.trim() || !supplierCompanyId.trim()) return [];
    try {
      const rows = await firstValueFrom(this.http.get<unknown[]>(DELIVERIES_URL, { params: { orderId, supplierCompanyId } }));
      return listShipmentsForOrder(rows ?? [], orderId).filter((item) => String(item.supplierCompanyId) === supplierCompanyId.trim());
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  async listForRental(rentalId: string, supplierCompanyId: string): Promise<DeliveryShipment[]> {
    if (!rentalId.trim() || !supplierCompanyId.trim()) return [];
    try {
      const rows = await firstValueFrom(this.http.get<unknown[]>(DELIVERIES_URL, { params: { rentalId, supplierCompanyId } }));
      return listShipmentsForRental(rows ?? [], rentalId).filter((item) => String(item.supplierCompanyId) === supplierCompanyId.trim());
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  async hasDeliveredBookingDelivery(bookingId: string, supplierCompanyId: string): Promise<boolean> {
    if (!bookingId.trim() || !supplierCompanyId.trim()) return false;
    try {
      const rows = await firstValueFrom(this.http.get<unknown[]>(DELIVERIES_URL, { params: { bookingId, sourceType: 'booking' } }));
      return listShipmentsForBooking(rows ?? [], bookingId).some((item) =>
        String(item.supplierCompanyId) === supplierCompanyId.trim() && item.legType === 'delivery' && item.status === 'delivered');
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return false;
      throw error;
    }
  }

  /** Customer view: only shipment legs for this customer's service booking and its supplier. */
  async listForCustomerBooking(bookingId: string, customerId: string, supplierCompanyId: string): Promise<DeliveryShipment[]> {
    const actor = this.auth.user();
    if (!bookingId.trim() || !customerId.trim() || !supplierCompanyId.trim()
      || actor?.role !== 'customer' || String(actor.id) !== customerId.trim()) return [];
    try {
      const rows = await firstValueFrom(this.http.get<unknown[]>(DELIVERIES_URL, {
        params: { recordType: 'shipment', bookingId },
      }));
      if (this.auth.user()?.id !== actor.id) return [];
      return listShipmentsForBooking(rows ?? [], bookingId).filter((item) =>
        String(item.customerId ?? '') === customerId.trim()
        && String(item.supplierCompanyId) === supplierCompanyId.trim(),
      );
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  /** Re-reads the record and checks provider ownership/current status before saving. */
  async updateProgress(current: DeliveryShipment, companyId: string, input: DeliveryProgressInput, recordedAt = new Date().toISOString()): Promise<DeliveryShipment | null> {
    if (!companyId.trim()) return null;
    const url = `${DELIVERIES_URL}/${encodeURIComponent(current.id)}`;
    try {
      const latest = normalizeDeliveryShipment(await firstValueFrom(this.http.get<unknown>(url)));
      if (!latest || String(latest.deliveryProviderCompanyId) !== companyId || latest.status !== current.status) return null;
      if (latest.sourceType === 'booking' && latest.legType === 'return'
          && !await this.hasDeliveredBookingDelivery(String(latest.bookingId ?? ''), String(latest.supplierCompanyId))) return null;
      const changes = prepareDeliveryProgressUpdate(latest, input, recordedAt);
      if (!changes) return null;
      const saved = normalizeDeliveryShipment(await firstValueFrom(this.http.put<unknown>(url, changes)));
      return saved && String(saved.deliveryProviderCompanyId) === companyId ? saved : null;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }
}
