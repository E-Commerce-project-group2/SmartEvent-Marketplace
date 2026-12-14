import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { catchError, defer, distinctUntilChanged, map, of, startWith, Subject, switchMap } from 'rxjs';
import { CompanyService } from '../../../../core/data/company.service';
import { LanguageService } from '../../../../core/i18n/language.service';
import type { Category } from '../../../../core/models/category.model';
import type { Product } from '../../../../core/models/product.model';
import { CategoryService } from '../../../../core/services/category.service';
import { ProductService } from '../../../../core/services/product.service';
import { SafeImageComponent } from '../../../../shared/components/safe-image/safe-image.component';
import { SharedModule } from '../../../../shared/shared.module';

type DetailsState =
  | { status: 'loading' | 'error' | 'not-found' }
  | { status: 'ready'; product: Product; companyName: string; category: Category | null; itemNames: Map<string, Product> };

@Component({
  selector: 'app-admin-product-details',
  standalone: true,
  imports: [SharedModule, SafeImageComponent],
  templateUrl: './admin-product-details.component.html',
  styleUrls: ['../../admin-page.css', './admin-product-details.component.css'],
})
export class AdminProductDetailsComponent {
  private readonly products = inject(ProductService);
  private readonly companies = inject(CompanyService);
  private readonly categories = inject(CategoryService);
  readonly language = inject(LanguageService);
  readonly retry = new Subject<void>();

  readonly view = inject(ActivatedRoute).paramMap.pipe(
    map((params) => params.get('id') ?? ''),
    distinctUntilChanged(),
    switchMap((id) => this.retry.pipe(
      startWith(undefined),
      switchMap(() => defer(() => this.load(id)).pipe(
        catchError(() => of<DetailsState>({ status: 'error' })),
        startWith<DetailsState>({ status: 'loading' }),
      )),
    )),
  );

  private async load(id: string): Promise<DetailsState> {
    const product = id ? await this.products.getById(id) : null;
    if (!product) return { status: 'not-found' };
    const [company, category, items] = await Promise.all([
      product.companyId ? this.companies.getById(product.companyId).catch(() => null) : null,
      product.categoryId ? this.categories.getById(product.categoryId).catch(() => null) : null,
      product.package?.items?.length ? this.products.list().catch(() => []) : [],
    ]);
    return {
      status: 'ready', product, companyName: company?.name || product.companyId, category,
      itemNames: new Map(items.map((item) => [String(item.id), item])),
    };
  }
}
