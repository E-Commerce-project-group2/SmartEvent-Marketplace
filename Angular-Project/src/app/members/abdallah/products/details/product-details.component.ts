import { Component, DestroyRef, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProductService } from '../../../../core/services/product.service';
import { CategoryService } from '../../../../core/services/category.service';
import { CompanyService } from '../../../../core/data/company.service';
import type { Product } from '../../../../core/models/product.model';
import type { CompanyRecord } from '../../../../core/data/user-company.models';

@Component({
  selector: 'app-product-details',
  standalone: false,
  templateUrl: './product-details.component.html',
  styleUrls: ['./product-details.component.css'],
})
export class ProductDetailsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly productsApi = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly companiesApi = inject(CompanyService);

  product: Product | null = null;
  company: CompanyRecord | null = null;
  categoryName = '';
  similar: Product[] = [];
  selectedImage = 0;
  imageFailed = false;
  loading = true;
  notFound = false;
  error = '';
  private requestId = 0;

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      void this.load(params.get('id') ?? '');
    });
  }

  async load(id: string): Promise<void> {
    const request = ++this.requestId;
    this.loading = true;
    this.error = '';
    this.notFound = false;
    this.product = null;
    this.company = null;
    this.similar = [];
    this.selectedImage = 0;
    this.imageFailed = false;
    try {
      if (!id) { this.notFound = true; return; }
      const product = await this.productsApi.getById(id);
      if (request !== this.requestId) return;
      if (!product || product.status !== 'published' || !product.isActive) { this.notFound = true; return; }
      const company = await this.companiesApi.getById(product.companyId);
      if (request !== this.requestId) return;
      if (!company || company.status !== 'approved') { this.notFound = true; return; }
      this.product = product;
      this.company = company;
      const [categories, products] = await Promise.all([this.categoriesApi.listProducts(), this.productsApi.list()]);
      if (request !== this.requestId) return;
      this.categoryName = categories.find((category) => category.id === product.categoryId)?.name ?? 'Equipment';
      this.similar = products.filter((item) => item.id !== id && item.companyId === company.id &&
        item.categoryId === product.categoryId && item.status === 'published' && item.isActive).slice(0, 4);
    } catch {
      if (request === this.requestId) this.error = 'Product details could not be loaded. Please try again.';
    } finally {
      if (request === this.requestId) this.loading = false;
    }
  }

  selectImage(index: number): void { this.selectedImage = index; this.imageFailed = false; }
  retry(): void { void this.load(this.route.snapshot.paramMap.get('id') ?? ''); }
  get imageUrl(): string { return this.product?.images[this.selectedImage]?.url ?? ''; }
  get imageAlt(): string { return this.product?.images[this.selectedImage]?.alt || this.product?.name || 'Product photo'; }
  get conditionLabel(): string { return this.product?.condition.replace('_', ' ') ?? ''; }
  get dimensions(): string {
    const size = this.product?.specs?.dimensions;
    return size && size.width > 0 && size.depth > 0 && size.height > 0
      ? `${size.width} × ${size.depth} × ${size.height} ${size.unit}` : '';
  }
  get stockMessage(): string {
    if (!this.product) return '';
    if (this.product.stock.forSale <= 0 && this.product.stock.forRent <= 0) return 'No verified units are currently available.';
    return 'Confirm current stock and dates with the company before ordering.';
  }
  similarImage(product: Product): string { return product.images[0]?.url ?? ''; }
}
