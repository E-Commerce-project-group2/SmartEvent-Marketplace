import { periodError } from '../../../../../core/services/availability-periods';
import { bufferOfProduct } from '../../../../../core/integration/equipment-calendar';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CompanyService } from '../../../../../core/data/company.service';
import { availableQuantity, rentalCost, rentalDateError, rentalDays } from '../../rental-estimate';
import { RentalService } from '../../rental.service';
import type { RentalProduct, RentalRecord } from '../../rental.service';

@Component({
  selector: 'app-rental-details',
  standalone: false,
  templateUrl: './rental-details.component.html',
  styleUrls: ['./rental-details.component.css'],
})
export class RentalDetailsComponent implements OnInit {
  product: RentalProduct | null = null;
  companyName = '';
  reservations: RentalRecord[] = [];
  eventId: string | null = null;
  startDate = '';
  endDate = '';
  quantity: number | null = 1;
  deliveryMethod = 'delivery';
  demo = false;
  loading = false;
  errorMessage = '';

  constructor(
    private route: ActivatedRoute,
    private companies: CompanyService,
    private rentals: RentalService,
  ) {}

  ngOnInit(): void {
    void this.loadProduct();
  }

  async loadProduct(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('productId');
    if (!id || this.loading) return;

    const params = this.route.snapshot.queryParamMap;
    this.demo = id === '5' && params.get('demo') === '1';
    this.eventId = params.get('eventId');
    this.startDate = params.get('startDate') ?? '';
    this.endDate = params.get('endDate') ?? '';
    this.quantity = Number(params.get('quantity')) || 1;
    this.deliveryMethod = params.get('method') === 'pickup' ? 'pickup' : 'delivery';
    this.loading = true;
    this.errorMessage = '';
    this.product = null;

    try {
      const product = await this.rentals.getRentalProduct(id, this.demo);
      if (!product) return;

      const [company, reservations] = await Promise.all([
        this.companies.getById(product.companyId),
        this.rentals.getByProduct(product.id),
      ]);
      this.companyName = company?.name ?? 'Company details unavailable';
      this.reservations = reservations;
      this.product = product;
      this.limitQuantity();
    } catch {
      this.errorMessage = 'Could not load the rental details. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  get today(): string {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());
  }

  setStartDate(date: string): void {
    this.startDate = date;
    this.limitQuantity();
  }

  setEndDate(date: string): void {
    this.endDate = date;
    this.limitQuantity();
  }

  onQuantityInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.quantity = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null;
    this.limitQuantity();
    input.value = this.quantity === null ? '' : String(this.quantity);
  }

  private limitQuantity(): void {
    const available = this.available;
    if (available === 0) {
      this.quantity = null;
    } else if (available !== null && this.quantity !== null) {
      this.quantity = Math.max(1, Math.min(available, Math.floor(this.quantity)));
    }
  }

  get days(): number {
    return rentalDays(this.startDate, this.endDate);
  }

  get dateError(): string {
    const terms = this.product?.rental;
    if (this.startDate && this.startDate < this.today) return 'Start date cannot be in the past.';
    if (!terms || !this.startDate || !this.endDate) return '';
    return rentalDateError(terms, this.startDate, this.endDate) || periodError(this.product?.availability, this.startDate, this.endDate);
  }

  get available(): number | null {
    if (!this.product || !this.startDate || !this.endDate || this.dateError) return null;
    return availableQuantity(this.product.stock.forRent, this.reservations, this.startDate, this.endDate, bufferOfProduct(this.product));
  }

  get estimate() {
    const terms = this.product?.rental;
    const quantity = this.quantity;
    const available = this.available;
    if (!terms || available === null || available === 0) return null;
    if (quantity === null || !Number.isInteger(quantity) || quantity < 1 || quantity > available) return null;

    return rentalCost(terms, this.days, quantity, this.deliveryMethod === 'delivery');
  }
}
