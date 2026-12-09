import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyService } from '../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../core/data/user-company.models';
import type { Category } from '../../../../core/models/category.model';
import type { Product } from '../../../../core/models/product.model';
import { CategoryService } from '../../../../core/services/category.service';
import { buildRecord, emptyDraft, MAX_IMAGES, toDraft, validateDraft } from '../../../../core/services/product-record';
import type { ProductDraft } from '../../../../core/services/product-record';
import { ProductService } from '../../../../core/services/product.service';
import { StockService } from '../../../../core/services/stock.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';

/** PROD-06: a company adds, edits and deletes its own products (prices, offer type, stock, photos, specifications). */
@Component({
  selector: 'app-manage-products',
  standalone: false,
  templateUrl: './manage-products.component.html',
  styleUrls: ['./manage-products.component.css'],
})
export class ManageProductsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);
  private readonly productsApi = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly stock = inject(StockService);
  private readonly toast = inject(ToastService);

  readonly maxImages = MAX_IMAGES;
  readonly conditions = [
    { value: 'new', label: 'New' },
    { value: 'like_new', label: 'Like new' },
    { value: 'good', label: 'Good' },
    { value: 'fair', label: 'Fair' },
  ];

  companyId = '';
  company: CompanyRecord | null = null;
  products: Product[] = [];
  categories: Category[] = [];
  loading = true;
  error = '';

  query = '';
  statusFilter = '';

  /** The product being edited, or null while adding a new one. */
  editing: Product | null = null;
  formOpen = false;
  draft: ProductDraft = emptyDraft();
  errors: Record<string, string> = {};
  saving = false;
  saveError = '';

  deleting: Product | null = null;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    this.companyId = this.auth.user()?.companyId ?? '';
    try {
      if (!this.companyId) return;
      const [products, categories, company] = await Promise.all([
        this.productsApi.listByCompany(this.companyId), this.categoriesApi.listProducts(), this.companies.getById(this.companyId),
      ]);
      this.products = products;
      this.categories = categories;
      this.company = company;
    } catch {
      this.error = 'Your products could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  /** Only an approved company may sell. (Client-side check; MockAPI cannot enforce it.) */
  get approved(): boolean {
    return this.company?.status === 'approved';
  }

  get visible(): Product[] {
    const text = this.query.trim().toLowerCase();
    return this.products.filter((p) => (!this.statusFilter || p.status === this.statusFilter) &&
      (!text || `${p.name} ${p.nameAr}`.toLowerCase().includes(text)));
  }

  categoryName(id: string): string {
    return this.categories.find((c) => c.id === id)?.name ?? 'Unknown category';
  }

  offerLabel(p: Product): string {
    return p.offerType === 'both' ? 'Sale + rental' : p.offerType === 'sale' ? 'For sale' : 'For rent';
  }

  statusClass(p: Product): string {
    return p.status === 'published' ? 'status-confirmed' : p.status === 'suspended' ? 'status-error' : p.status === 'draft' ? 'status-info' : 'status-pending';
  }

  isLow(p: Product): boolean {
    return this.stock.isLow(p);
  }

  // ---------- add and edit ----------
  openAdd(): void {
    this.editing = null;
    this.draft = emptyDraft();
    this.errors = {};
    this.saveError = '';
    this.formOpen = true;
  }

  openEdit(p: Product): void {
    if (p.companyId !== this.companyId) return;
    this.editing = p;
    this.draft = toDraft(p);
    this.errors = {};
    this.saveError = '';
    this.formOpen = true;
  }

  closeForm(): void {
    if (!this.saving) this.formOpen = false;
  }

  addImage(): void {
    if (this.draft.images.length < MAX_IMAGES) this.draft.images.push({ url: '', alt: '' });
  }

  removeImage(index: number): void {
    this.draft.images.splice(index, 1);
  }

  /** After a failed save, keep the messages in step with what the user types. */
  revalidate(): void {
    if (Object.keys(this.errors).length) this.errors = validateDraft(this.draft);
  }

  async save(): Promise<void> {
    this.errors = validateDraft(this.draft);
    if (Object.keys(this.errors).length) return;
    this.saving = true;
    this.saveError = '';
    try {
      const record = buildRecord(this.draft, this.companyId, this.editing ?? undefined);
      const forRent = (record['stock'] as { forRent: number }).forRent;
      if (this.editing && forRent < this.editing.stock.forRent) {
        try {
          await this.stock.assertRentStock(this.editing.id, forRent); // active rentals still need these units
        } catch (error) {
          this.saveError = error instanceof Error ? error.message : 'The rental stock could not be checked. Please try again.';
          return;
        }
      }
      if (this.editing) await this.productsApi.update(this.editing.id, record);
      else await this.productsApi.create(record);
      this.toast.success(this.editing ? 'Product saved' : 'Product added');
      this.formOpen = false;
      this.products = await this.productsApi.listByCompany(this.companyId);
    } catch {
      this.saveError = 'The product could not be saved. Please try again.';
    } finally {
      this.saving = false;
    }
  }

  // ---------- delete ----------
  askDelete(p: Product): void {
    if (p.companyId === this.companyId) this.deleting = p;
  }

  async confirmDelete(): Promise<void> {
    const p = this.deleting;
    this.deleting = null;
    if (!p) return;
    try {
      await this.productsApi.remove(p.id);
      this.products = this.products.filter((x) => x.id !== p.id);
      this.toast.success('Product deleted');
    } catch {
      this.toast.error('The product could not be deleted. Please try again.');
    }
  }
}
