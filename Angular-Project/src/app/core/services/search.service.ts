import { Injectable, inject } from '@angular/core';
import { ProductService } from './product.service';
import { filterProducts } from './product-search';
import type { ProductSearchQuery } from './product-search';

/** PROD-02: read live products through ProductService, then search them in the browser. */
@Injectable({ providedIn: 'root' })
export class SearchService {
  private readonly products = inject(ProductService);

  async searchProducts(query: ProductSearchQuery = {}) {
    return filterProducts(await this.products.list(), query);
  }
}
