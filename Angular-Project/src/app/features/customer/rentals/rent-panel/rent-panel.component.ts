import { Component, Input, OnChanges } from '@angular/core';
import type { Product } from '../../../../core/models/product.model';
import { SharedModule } from '../../../../shared/shared.module';
import { AvailabilityService } from '../availability.service';
import { rentalCost, rentalDateError, rentalDays } from '../rental-estimate';

@Component({
  selector: 'app-rent-panel',
  standalone: true,
  imports: [SharedModule],
  templateUrl: './rent-panel.component.html',
})
export class RentPanelComponent implements OnChanges {
  @Input({ required: true }) product!: Product;
  @Input() eventId: string | null = null;
  startDate = '';
  endDate = '';
  quantity: number | null = 1;
  available: number | null = null;
  checking = false;
  availabilityError = '';
  private checkId = 0;

  constructor(private availability: AvailabilityService) {}

  ngOnChanges(): void {
    void this.checkAvailability();
  }

  get today(): string {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());
  }

  get dateError(): string {
    if (!this.product?.rental || !this.startDate || !this.endDate) return '';
    return rentalDateError(this.product.rental, this.startDate, this.endDate);
  }

  get estimate() {
    const terms = this.product?.rental;
    const quantity = this.quantity;
    if (!terms || this.available === null || this.checking || quantity === null ||
        !Number.isSafeInteger(quantity) || quantity < 1 || quantity > this.available) return null;
    return rentalCost(terms, rentalDays(this.startDate, this.endDate), quantity, true);
  }

  async checkAvailability(): Promise<void> {
    const id = ++this.checkId;
    this.available = null;
    this.availabilityError = '';
    this.checking = false;

    if (!this.product?.rental || !this.startDate || !this.endDate || this.dateError) return;

    this.checking = true;
    try {
      const available = await this.availability.availableUnits(this.product.id, this.startDate, this.endDate);
      if (id !== this.checkId) return;
      this.available = available;
      if (available > 0 && (this.quantity === null || this.quantity > available)) this.quantity = available;
    } catch {
      if (id === this.checkId) this.availabilityError = 'Could not check rental availability. Please try again.';
    } finally {
      if (id === this.checkId) this.checking = false;
    }
  }

  setQuantity(event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = input.valueAsNumber;
    this.quantity = Number.isFinite(value) && this.available
      ? Math.max(1, Math.min(this.available, Math.floor(value))) : null;
    input.value = this.quantity === null ? '' : String(this.quantity);
  }
}
