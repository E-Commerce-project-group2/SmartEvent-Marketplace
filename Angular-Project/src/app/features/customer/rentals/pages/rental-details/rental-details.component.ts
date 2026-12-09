import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CompanyService } from '../../../../../core/data/company.service';
import { MockApiService } from '../../../../../core/data/mock-api.service';
import { availableQuantity, rentalCost, rentalDays } from '../../rental-estimate';
import type { RentalTerms } from '../../rental-estimate';
import { RentalService } from '../../rental.service';
import type { RentalRecord } from '../../rental.service';

interface RentalProduct {
  id: string;
  name: string;
  companyId: string;
  offerType: string;
  status: string;
  stock: { forRent: number };
  rental: RentalTerms | null;
}

const demoProduct: RentalProduct = {
  id: '5',
  name: 'Chiavari Gold Chair',
  companyId: '1',
  offerType: 'both',
  status: 'published',
  stock: { forRent: 200 },
  rental: {
    dailyPrice: 2,
    weeklyPrice: 11,
    minDays: 1,
    maxDays: 30,
    deliveryFee: 5,
    deposit: 30,
    terms: [
      'Chairs must be returned clean and stacked.',
      'Damaged or missing chairs are charged at the sale price.',
      'Deposit is refunded within 3 days of a clean return.',
    ],
  },
};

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
  startDate = '';
  endDate = '';
  quantity: number | null = 1;
  deliveryMethod = 'delivery';
  demo = false;
  loading = false;
  errorMessage = '';

  constructor(
    private route: ActivatedRoute,
    private api: MockApiService,
    private companies: CompanyService,
    private rentals: RentalService,
  ) {}

  ngOnInit(): void {
    void this.loadProduct();
  }

  async loadProduct(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('productId');
    if (!id || this.loading) return;

    this.demo = id === demoProduct.id && this.route.snapshot.queryParamMap.get('demo') === '1';
    this.loading = true;
    this.errorMessage = '';
    this.product = null;

    try {
      const product = this.demo ? demoProduct : await this.api.get<RentalProduct>('products', id);
      if (!product?.rental || product.offerType === 'sale' || product.status !== 'published') return;

      const [company, reservations] = await Promise.all([
        this.companies.getById(product.companyId),
        this.rentals.getByProduct(product.id),
      ]);
      this.companyName = company?.name ?? 'Company details unavailable';
      this.reservations = reservations;
      this.product = product;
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
    if (!Number.isFinite(this.days) || this.days <= 0) return 'End date must be after the start date.';
    if (this.days < terms.minDays || this.days > terms.maxDays) {
      return `Choose a rental period between ${terms.minDays} and ${terms.maxDays} days.`;
    }
    return '';
  }

  get available(): number | null {
    if (!this.product || !this.startDate || !this.endDate || this.dateError) return null;
    return availableQuantity(this.product.stock.forRent, this.reservations, this.startDate, this.endDate);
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
