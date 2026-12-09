import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import type { Product } from '../../../core/models/product.model';
import { ProductService } from '../../../core/services/product.service';
import { StockService } from '../../../core/services/stock.service';
import { buildProductStats, topRequested } from '../../../core/services/product-stats';
import type { ProductStat } from '../../../core/services/product-stats';
import { todayInAmman, unitsRentedOut, unitsReserved, unitsSold, unitsWaiting } from '../../../core/services/stock-rules';
import { conditionLabel, conditionSuggestion, normalizeCondition } from '../../../core/services/condition';
import type { ConditionSuggestion } from '../../../core/services/condition';
import { inventoryConflicts, saleCountWarning } from '../../../core/services/inventory-conflicts';
import type { InventoryConflict } from '../../../core/services/inventory-conflicts';
import { OrderService } from '../../../features/customer/cart/order.service';
import type { OrderRecord } from '../../../features/customer/cart/order.service';
import { RentalService } from '../../../features/customer/rentals/rental.service';
import type { RentalRecord } from '../../../features/customer/rentals/rental.service';
import { ToastService } from '../../../shared/components/toast/toast.service';

/**
 * INV-01: a company sees the stock of its products and corrects it. Sale stock and rental stock are separate pools.
 * Sold, rented and reserved counts are calculated from the company's orders and rentals (Yaqeen's resources), never stored:
 * - Sold: units on confirmed, shipped, delivered and completed orders (they have left sale stock).
 * - Rented: units with customers now (delivered or overdue rentals).
 * - Reserved: units promised for a later hand-over (approved rentals and requests waiting for an answer).
 * - Waiting: units on orders the company has not confirmed yet. They are still in sale stock.
 */
@Component({
  selector: 'app-inventory',
  standalone: false,
  templateUrl: './inventory.component.html',
  styleUrls: ['./inventory.component.css'],
})
export class InventoryComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly productsApi = inject(ProductService);
  private readonly stock = inject(StockService);
  private readonly ordersApi = inject(OrderService);
  private readonly rentalsApi = inject(RentalService);
  private readonly toast = inject(ToastService);

  companyId = '';
  products: Product[] = [];
  orders: OrderRecord[] = [];
  rentals: RentalRecord[] = [];
  /** False when the orders or rentals could not be read; the counts then show a dash instead of a wrong number. */
  countsReady = false;
  loading = true;
  error = '';

  query = '';
  filter = '';

  /** The product whose stock is being corrected. */
  editing: Product | null = null;
  forSale: number | null = 0;
  forRent: number | null = 0;
  stockError = '';
  saving = false;
  /** INV-06: the product whose condition is being updated after a worse return. */
  conditionBusy = '';
  conditionError = '';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    this.companyId = this.auth.user()?.companyId ?? '';
    try {
      if (this.companyId) {
        this.products = await this.productsApi.listByCompany(this.companyId);
        await this.loadCounts();
      }
    } catch {
      this.error = 'Your inventory could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  private async loadCounts(): Promise<void> {
    try {
      [this.orders, this.rentals] = await Promise.all([this.ordersApi.getByCompany(this.companyId), this.rentalsApi.getByCompany(this.companyId)]);
      this.countsReady = true;
    } catch {
      this.orders = [];
      this.rentals = [];
      this.countsReady = false;
    }
  }

  /** PROD-09: the company's most requested products, from the same orders and rentals as the counts above. */
  get topProducts(): ProductStat[] {
    return this.countsReady ? topRequested(buildProductStats(this.products, this.orders, this.rentals), 5) : [];
  }

  sold(p: Product): number { return unitsSold(this.orders, p.id); }
  waiting(p: Product): number { return unitsWaiting(this.orders, p.id); }
  rentedOut(p: Product): number { return unitsRentedOut(this.rentals, p.id); }
  reserved(p: Product): number { return unitsReserved(this.rentals, p.id); }
  /**
   * INV-04: where the sale pool or the rental pool can no longer cover what customers were promised from it.
   * Needs the orders and rentals, so it is empty while they could not be read.
   */
  conflictsOf(p: Product): InventoryConflict[] {
    return this.countsReady ? inventoryConflicts(p, this.orders, this.rentals, todayInAmman()) : [];
  }

  /**
   * INV-06: the latest return (last 30 days) that left the equipment worse than the listing says. Read from the rentals already
   * loaded; empty while they could not be read.
   */
  conditionOf(p: Product): ConditionSuggestion | null {
    return this.countsReady ? conditionSuggestion(p, this.rentals, todayInAmman()) : null;
  }

  label = conditionLabel;

  /** The company confirms: the listing's condition becomes the proposed grade. Nothing else on the product changes. */
  async updateCondition(p: Product): Promise<void> {
    const suggestion = this.conditionOf(p);
    if (!suggestion || p.companyId !== this.companyId || this.conditionBusy) return;
    this.conditionBusy = p.id;
    this.conditionError = '';
    try {
      const latest = await this.productsApi.getById(p.id); // read again: the listing may have changed meanwhile
      if (!latest || latest.companyId !== this.companyId) throw new Error('This product is no longer available.');
      if (normalizeCondition(latest.condition) !== suggestion.current) {
        this.products = await this.productsApi.listByCompany(this.companyId);
        throw new Error('The condition of this product changed meanwhile. Check the list and try again.');
      }
      await this.productsApi.update(p.id, { condition: suggestion.proposed });
      this.toast.success(`Condition set to ${conditionLabel(suggestion.proposed)}`);
      this.products = await this.productsApi.listByCompany(this.companyId);
    } catch (error) {
      this.conditionError = error instanceof Error ? error.message : 'The condition could not be updated. Please try again.';
    } finally {
      this.conditionBusy = '';
    }
  }

  get conflictCount(): number {
    return this.listed.filter((p) => this.conflictsOf(p).length > 0).length;
  }

  /** Shown while correcting the stock: fewer sale units than the orders waiting for the company. */
  get saleNote(): string {
    const p = this.editing;
    return p?.sale && this.countsReady && this.forSale !== null && Number.isInteger(Number(this.forSale)) ? saleCountWarning(Number(this.forSale), this.waiting(p)) : '';
  }

  /** PROD-10: archived products are off the market, so they are not part of the stock list (Manage products restores them). */
  get listed(): Product[] {
    return this.products.filter((p) => p.status !== 'archived');
  }

  get archivedCount(): number {
    return this.products.length - this.listed.length;
  }

  get visible(): Product[] {
    const text = this.query.trim().toLowerCase();
    return this.listed.filter((p) => {
      if (text && !`${p.name} ${p.nameAr}`.toLowerCase().includes(text)) return false;
      if (this.filter === 'out') return !this.hasStock(p);
      if (this.filter === 'low') return this.hasStock(p) && this.stock.isLow(p);
      if (this.filter === 'conflict') return this.conflictsOf(p).length > 0;
      return true;
    });
  }

  get totalUnits(): number {
    return this.listed.reduce((sum, p) => sum + p.stock.forSale + p.stock.forRent, 0);
  }

  get outCount(): number {
    return this.listed.filter((p) => !this.hasStock(p)).length;
  }

  get lowCount(): number {
    return this.listed.filter((p) => this.hasStock(p) && this.stock.isLow(p)).length;
  }

  hasStock(p: Product): boolean {
    return p.stock.forSale + p.stock.forRent > 0;
  }

  isLow(p: Product): boolean {
    return this.stock.isLow(p);
  }

  openEdit(p: Product): void {
    if (p.companyId !== this.companyId) return;
    this.editing = p;
    this.forSale = p.stock.forSale;
    this.forRent = p.stock.forRent;
    this.stockError = '';
  }

  closeEdit(): void {
    if (!this.saving) this.editing = null;
  }

  async saveStock(): Promise<void> {
    const p = this.editing;
    if (!p) return;
    const sale = p.sale ? Number(this.forSale) : 0;
    const rent = p.rental ? Number(this.forRent) : 0;
    if (![sale, rent].every((n) => Number.isInteger(n) && n >= 0)) {
      this.stockError = 'Enter a whole number of units, 0 or more.';
      return;
    }
    this.saving = true;
    this.stockError = '';
    try {
      await this.stock.set(p.id, sale, rent); // reads the product again right before writing; refuses rental stock below active rentals
      this.toast.success('Stock updated');
      this.editing = null;
      this.products = await this.productsApi.listByCompany(this.companyId);
      await this.loadCounts();
    } catch (error) {
      this.stockError = error instanceof Error ? error.message : 'The stock could not be updated. Please try again.';
    } finally {
      this.saving = false;
    }
  }
}
