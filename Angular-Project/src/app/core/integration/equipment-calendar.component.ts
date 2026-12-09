import { Component, OnInit, inject } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../auth/auth.service';
import { ProductService } from '../services/product.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import type { RentalRecord } from '../../features/customer/rentals/rental.service';
import type { Product } from '../models/product.model';
import { calendarMonth, heldAvailableQuantity, monthRentals, bufferOfProduct } from './equipment-calendar';
import type { CalendarDay, HoldWindow } from './equipment-calendar';

const jordanToday = (): string => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());

/**
 * /dashboard/company/calendar (O17): the equipment company's month view of one rental product: units held per day, including the
 * outbound/return trip days and units not yet back and inspected (ED04), plus the product's blocked days. Read only: rentals are still
 * approved on the rentals page; pending requests that would clash with a trip hold are flagged here.
 */
@Component({
  selector: 'app-equipment-calendar',
  standalone: true,
  imports: [SharedModule],
  template: `
    <app-page-header [title]="'ui.eqcal-title' | t" [description]="'ui.eqcal-subtitle' | t"></app-page-header>
    <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
    <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>

    <section *ngIf="!loading && !error">
      <p class="text-muted" *ngIf="!products.length">{{ 'ui.eqcal-no-products' | t }}</p>
      <div class="stack" *ngIf="products.length">
        <label>{{ 'ui.eqcal-product' | t }}
          <select class="form-control" name="product" [(ngModel)]="productId" (ngModelChange)="build()">
            <option *ngFor="let p of products" [value]="p.id">{{ p | localName }} · {{ p.stock.forRent }} {{ 'ui.eqcal-units' | t }}</option>
          </select>
        </label>
        <div>
          <button type="button" class="btn btn-secondary" (click)="move(-1)">{{ 'ui.eqcal-prev' | t }}</button>
          <strong> {{ year }}-{{ month < 10 ? '0' + month : month }} </strong>
          <button type="button" class="btn btn-secondary" (click)="move(1)">{{ 'ui.eqcal-next' | t }}</button>
        </div>
      </div>

      <table class="table" *ngIf="product">
        <caption>{{ 'ui.eqcal-legend' | t }}</caption>
        <thead><tr><th scope="col">{{ 'ui.eqcal-date' | t }}</th><th scope="col">{{ 'ui.eqcal-held' | t }}</th><th scope="col">{{ 'ui.eqcal-free' | t }}</th><th scope="col">{{ 'ui.eqcal-state' | t }}</th><th scope="col">{{ 'ui.eqcal-rentals' | t }}</th></tr></thead>
        <tbody>
          <tr *ngFor="let d of days" [class.table-warning]="d.state === 'full' || d.state === 'blocked'">
            <td>{{ d.date }}</td>
            <td>{{ d.held }}</td>
            <td>{{ d.state === 'blocked' || d.state === 'closed' ? '—' : d.free }}</td>
            <td>{{ ('ui.eqcal-state-' + d.state) | t }}<span *ngIf="d.note" class="text-muted"> · {{ d.note | tr }}</span></td>
            <td>
              <span *ngFor="let r of d.rentals; let last = last">{{ r.label }}<em *ngIf="r.transit"> ({{ 'ui.eqcal-transit' | t }})</em><em *ngIf="r.overdue"> ({{ 'ui.eqcal-overdue' | t }})</em>{{ last ? '' : ', ' }}</span>
            </td>
          </tr>
        </tbody>
      </table>

      <section *ngIf="product">
        <h2>{{ 'ui.eqcal-month-rentals' | t }}</h2>
        <p class="text-muted" *ngIf="!list.length">{{ 'ui.eqcal-none' | t }}</p>
        <ul>
          <li *ngFor="let x of list">
            {{ x.rental.rentalNumber || x.rental.id }} · {{ $any(x.rental.status) | tr }} · {{ x.rental.quantity }} {{ 'ui.eqcal-units' | t }} ·
            {{ x.rental.period.startDate }} → {{ x.rental.period.endDate }}
            <span class="text-muted">· {{ 'ui.eqcal-held-from' | t }} {{ x.window.from }} {{ 'ui.eqcal-until' | t }} {{ x.window.to }}</span>
            <span class="text-muted" *ngIf="x.window.transitBefore || x.window.transitAfter"> · {{ 'ui.eqcal-trip-days' | t }} {{ x.window.transitBefore + x.window.transitAfter }}</span>
            <strong *ngIf="x.window.overdue"> · {{ 'ui.eqcal-overdue' | t }}</strong>
            <strong *ngIf="clash(x.rental) !== null" class="text-danger"> · {{ 'ui.eqcal-clash' | t }} {{ clash(x.rental) }}</strong>
          </li>
        </ul>
        <p class="text-muted">{{ 'ui.eqcal-limits' | t }}</p>
      </section>
    </section>
  `,
})
export class EquipmentCalendarComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly productsApi = inject(ProductService);
  private readonly rentalsApi = inject(RentalService);

  loading = false;
  error = '';
  products: Product[] = [];
  rentals: RentalRecord[] = [];
  productId = '';
  product: Product | null = null;
  year = Number(jordanToday().slice(0, 4));
  month = Number(jordanToday().slice(5, 7));
  days: CalendarDay[] = [];
  list: { rental: RentalRecord; window: HoldWindow }[] = [];

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const user = this.auth.user();
    if (!user || user.role !== 'company' || !user.companyId) {
      this.error = 'Sign in as an equipment company to see the calendar.';
      return;
    }
    this.loading = true;
    try {
      const companyId = String(user.companyId);
      const [products, rentals] = await Promise.all([this.productsApi.listByCompany(companyId), this.rentalsApi.getByCompany(companyId)]);
      this.products = products.filter((p) => String(p.companyId) === companyId && p.offerType !== 'sale' && !!p.rental);
      this.rentals = rentals;
      this.productId = this.products[0]?.id ?? '';
      this.build();
    } catch {
      this.error = 'The calendar could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  move(step: number): void {
    this.month += step;
    if (this.month < 1) { this.month = 12; this.year -= 1; }
    if (this.month > 12) { this.month = 1; this.year += 1; }
    this.build();
  }

  build(): void {
    this.product = this.products.find((p) => String(p.id) === String(this.productId)) ?? null;
    if (!this.product) { this.days = []; this.list = []; return; }
    const mine = this.rentals.filter((r) => String(r.productId) === String(this.product!.id));
    const today = jordanToday();
    this.days = calendarMonth(this.product.stock.forRent, this.product.availability, mine, this.year, this.month, today);
    this.list = monthRentals(mine, this.year, this.month, today) as { rental: RentalRecord; window: HoldWindow }[];
  }

  /** For a pending request: how many units are really free once the other rentals' trip and inspection days are counted, if too few. */
  clash(rental: RentalRecord): number | null {
    if (rental.status !== 'pending' || !this.product) return null;
    const others = this.rentals.filter((r) => String(r.productId) === String(this.product!.id) && r.id !== rental.id);
    const free = heldAvailableQuantity(this.product.stock.forRent, others, rental.period.startDate, rental.period.endDate, jordanToday(), bufferOfProduct(this.product));
    return rental.quantity > free ? free : null;
  }
}
