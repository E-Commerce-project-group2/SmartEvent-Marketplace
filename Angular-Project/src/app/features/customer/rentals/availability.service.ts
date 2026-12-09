import { bufferOfProduct } from '../../../core/integration/equipment-calendar';
import { periodError } from '../../../core/services/availability-periods';
import { Injectable } from '@angular/core';
import type { Provider } from '@angular/core';
import { ProductService } from '../../../core/services/product.service';
import { ENSEMBLE_RENTAL_AVAILABILITY } from '../../../members/nada/team-integrations';
import { availableQuantity, rentalDateError } from './rental-estimate';
import { RentalService } from './rental.service';

@Injectable({ providedIn: 'root' })
export class AvailabilityService {
  constructor(private products: ProductService, private rentals: RentalService) {}

  async availableUnits(productId: string, startDate: string, endDate: string): Promise<number> {
    const product = await this.products.getById(productId);
    if (!product || !product.rental || product.offerType === 'sale' || product.status !== 'published' ||
        rentalDateError(product.rental, startDate, endDate)) return 0;

    // Decision 28: the company's rentable window and maintenance (blocked) periods, then the shared hold rule with its buffer.
    if (periodError(product.availability, startDate, endDate)) return 0;
    const reservations = await this.rentals.getByProduct(productId);
    return availableQuantity(product.stock.forRent, reservations, startDate, endDate, bufferOfProduct(product));
  }

  async isAvailable(productId: string, startDate: string, endDate: string, quantity: number): Promise<boolean> {
    return Number.isSafeInteger(quantity) && quantity > 0 &&
      quantity <= await this.availableUnits(productId, startDate, endDate);
  }
}

// The app provider owner can register this to connect Nada's root cart service.
export const RENTAL_AVAILABILITY_PROVIDER: Provider = {
  provide: ENSEMBLE_RENTAL_AVAILABILITY,
  useExisting: AvailabilityService,
};
