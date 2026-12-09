import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';

export interface LinkedShipment {
  id: string;
  recordType: 'shipment';
  shipmentNumber?: string;
  orderId?: string | number | null;
  rentalId?: string | number | null;
  supplierCompanyId: string | number;
  legType: 'delivery' | 'return';
  status: string;
}

@Injectable({ providedIn: 'root' })
export class OrderShipmentService {
  private readonly url = 'https://6b1945d8024dcaf4a4c20a42.mockapi.io/deliveries';

  constructor(private http: HttpClient, private auth: AuthService) {}

  async getLinked(source: 'order' | 'rental', id: string, companyId: string): Promise<LinkedShipment[]> {
    const actor = this.auth.user();
    if (!id || !companyId || actor?.role !== 'company' || actor.companyId !== companyId) return [];

    const link = source === 'order' ? 'orderId' : 'rentalId';
    const otherLink = source === 'order' ? 'rentalId' : 'orderId';
    const params = { recordType: 'shipment', supplierCompanyId: companyId, [link]: id };
    try {
      const shipments = await firstValueFrom(this.http.get<LinkedShipment[]>(this.url, { params }));
      if (this.auth.user()?.id !== actor.id || this.auth.user()?.companyId !== companyId) return [];
      return shipments.filter(shipment =>
        shipment.recordType === 'shipment' && String(shipment[link]) === id &&
        (shipment[otherLink] == null || shipment[otherLink] === '') &&
        String(shipment.supplierCompanyId) === companyId &&
        (shipment.legType === 'delivery' || (source === 'rental' && shipment.legType === 'return')),
      );
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return [];
      throw error;
    }
  }
}
