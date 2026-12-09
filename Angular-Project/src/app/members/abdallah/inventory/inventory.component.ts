import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import type { Product } from '../../../core/models/product.model';
import { ProductService } from '../../../core/services/product.service';
import { StockService } from '../../../core/services/stock.service';
import { ToastService } from '../../../shared/components/toast/toast.service';

/**
 * INV-01: a company sees the stock of its products and corrects it. Sold and rented counts come from the orders and
 * rentals (Yaqeen's resources); they are not connected yet, so only the available units are managed here.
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
  private readonly toast = inject(ToastService);

  companyId = '';
  products: Product[] = [];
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

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    this.companyId = this.auth.user()?.companyId ?? '';
    try {
      if (this.companyId) this.products = await this.productsApi.listByCompany(this.companyId);
    } catch {
      this.error = 'Your inventory could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  get visible(): Product[] {
    const text = this.query.trim().toLowerCase();
    return this.products.filter((p) => {
      if (text && !`${p.name} ${p.nameAr}`.toLowerCase().includes(text)) return false;
      if (this.filter === 'out') return !this.hasStock(p);
      if (this.filter === 'low') return this.hasStock(p) && this.stock.isLow(p);
      return true;
    });
  }

  get totalUnits(): number {
    return this.products.reduce((sum, p) => sum + p.stock.forSale + p.stock.forRent, 0);
  }

  get outCount(): number {
    return this.products.filter((p) => !this.hasStock(p)).length;
  }

  get lowCount(): number {
    return this.products.filter((p) => this.hasStock(p) && this.stock.isLow(p)).length;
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
      await this.stock.set(p.id, sale, rent); // reads the product again right before writing
      this.toast.success('Stock updated');
      this.editing = null;
      this.products = await this.productsApi.listByCompany(this.companyId);
    } catch (error) {
      this.stockError = error instanceof Error ? error.message : 'The stock could not be updated. Please try again.';
    } finally {
      this.saving = false;
    }
  }
}
