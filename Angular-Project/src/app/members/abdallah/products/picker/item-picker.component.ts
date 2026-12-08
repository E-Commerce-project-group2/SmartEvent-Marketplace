import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CompanyService } from '../../../../core/data/company.service';
import type { Category } from '../../../../core/models/category.model';
import type { Product } from '../../../../core/models/product.model';
import { CategoryService } from '../../../../core/services/category.service';
import { filterProducts, ofApprovedCompanies } from '../../../../core/services/product-search';
import { ProductService } from '../../../../core/services/product.service';
import { SharedModule } from '../../../../shared/shared.module';

/** What the picker gives back. Event requirements store the id and the name. */
export type PickedItem =
  | { type: 'product'; id: string; name: string; categoryId: string }
  | { type: 'category'; id: string; name: string };

/**
 * PROD-08: a dialog to pick a product or a category.
 *
 * <app-item-picker [open]="picking" mode="both" (picked)="add($event)" (closed)="picking = false"></app-item-picker>
 *
 * mode "product" shows only products, "category" only categories, "both" lets the user switch.
 */
@Component({
  selector: 'app-item-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedModule],
  templateUrl: './item-picker.component.html',
  styleUrls: ['./item-picker.component.css'],
})
export class ItemPickerComponent implements OnChanges {
  private readonly productsApi = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly companiesApi = inject(CompanyService);

  @Input() open = false;
  @Input() mode: 'product' | 'category' | 'both' = 'both';
  @Output() readonly picked = new EventEmitter<PickedItem>();
  @Output() readonly closed = new EventEmitter<void>();

  tab: 'product' | 'category' = 'product';
  query = '';
  products: Product[] = [];
  categories: Category[] = [];
  loading = false;
  error = '';
  private loaded = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['mode']) this.tab = this.mode === 'category' ? 'category' : 'product';
    if (changes['open'] && this.open) {
      this.query = '';
      if (!this.loaded) void this.load();
    }
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const [products, categories, companies] = await Promise.all([this.productsApi.list(), this.categoriesApi.listProducts(), this.companiesApi.listPublic()]);
      this.products = ofApprovedCompanies(products, new Set(companies.map((c) => c.id)));
      this.categories = categories;
      this.loaded = true;
    } catch {
      this.error = 'The catalog could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  get productResults(): Product[] {
    return filterProducts(this.products, { text: this.query, sort: 'name' });
  }

  get categoryResults(): Category[] {
    const text = this.query.trim().toLowerCase();
    return this.categories.filter((c) => !text || `${c.name} ${c.nameAr}`.toLowerCase().includes(text));
  }

  categoryName(id: string): string {
    return this.categories.find((c) => c.id === id)?.name ?? 'Equipment';
  }

  pickProduct(p: Product): void {
    this.picked.emit({ type: 'product', id: p.id, name: p.name, categoryId: p.categoryId });
    this.closed.emit();
  }

  pickCategory(c: Category): void {
    this.picked.emit({ type: 'category', id: c.id, name: c.name });
    this.closed.emit();
  }
}
