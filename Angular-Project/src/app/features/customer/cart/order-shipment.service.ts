import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { GOVERNORATES } from '../../../core/data/user-company.models';
import { governorateOfCity } from '../../../core/integration/delivery-cycle';
import { DELIVERIES_URL } from '../../../core/integration/delivery-api.config';
import { AuthService } from '../../../core/auth/auth.service';

export function withDeliveryGovernorate<T extends {
  delivery: { method: string; address?: { city: string; governorate?: string | null } | null };
}>(record: T): T {
  const { method, address } = record.delivery ?? {};
  if (method !== 'delivery' || !address || address.governorate?.trim()) return record;
  const governorate = governorateOfCity(address.city, GOVERNORATES);
  if (!governorate) return record;
  return { ...record, delivery: { ...record.delivery, address: { ...address, governorate } } };
}

export interface LinkedShipment {
  id: string;
  recordType: 'shipment';
  shipmentNumber?: string;
  orderId?: string | number | null;
  rentalId?: string | number | null;
  bookingId?: string | number | null;
  supplierCompanyId: string | number;
  /** The delivery company that carries this shipment (used to mark a company that failed before). */
  deliveryProviderCompanyId?: string | number;
  legType: 'delivery' | 'return';
  status: string;
  deliveredAt?: string | null;
}

export function deliveredShipment(shipments: LinkedShipment[], leg: LinkedShipment['legType']): LinkedShipment | undefined {
  return shipments.find(shipment => shipment.legType === leg && shipment.status === 'delivered');
}

export function carrierPickedUpOrder(shipments: LinkedShipment[]): boolean {
  return shipments.some(shipment => shipment.legType === 'delivery' &&
    ['picked_up', 'in_transit', 'delivered'].includes(shipment.status));
}

@Injectable({ providedIn: 'root' })
export class OrderShipmentService {
  private readonly url = DELIVERIES_URL;

  constructor(private http: HttpClient, private auth: AuthService) {}

  /** REV-09: raw shipment rows of one Delivery provider (validated by the caller with Dana's rules). 404 = none; other errors are thrown. */
  async forDeliveryProvider(providerCompanyId: string): Promise<unknown[]> {
    if (!providerCompanyId.trim() || !this.auth.user()) return [];
    try {
      const rows = await firstValueFrom(this.http.get<unknown[]>(this.url, { params: { recordType: 'shipment', deliveryProviderCompanyId: providerCompanyId } }));
      return Array.isArray(rows) ? rows : [];
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }

  /** Equipment companies ask this for 'order'/'rental'; a (non-Delivery) service provider asks it for its own 'booking'. */
  async getLinked(source: 'order' | 'rental' | 'booking', id: string, companyId: string): Promise<LinkedShipment[]> {
    const actor = this.auth.user();
    const expectedRole = source === 'booking' ? 'service_provider' : 'company';
    if (!id || !companyId || actor?.role !== expectedRole || actor.companyId !== companyId) return [];

    const link = source === 'order' ? 'orderId' : source === 'rental' ? 'rentalId' : 'bookingId';
    const otherLinks = (['orderId', 'rentalId', 'bookingId'] as const).filter((l) => l !== link);
    const params = { recordType: 'shipment', supplierCompanyId: companyId, [link]: id };
    try {
      const shipments = await firstValueFrom(this.http.get<LinkedShipment[]>(this.url, { params }));
      if (this.auth.user()?.id !== actor.id || this.auth.user()?.companyId !== companyId) return [];
      return shipments.filter(shipment =>
        shipment.recordType === 'shipment' && String(shipment[link]) === id &&
        otherLinks.every((l) => shipment[l] == null || shipment[l] === '') &&
        String(shipment.supplierCompanyId) === companyId &&
        (shipment.legType === 'delivery' || (source === 'rental' && shipment.legType === 'return')),
      );
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }
}
