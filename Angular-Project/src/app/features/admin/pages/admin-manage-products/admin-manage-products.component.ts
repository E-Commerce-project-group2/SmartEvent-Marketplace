import type { AdminReviewSource } from '../../admin-ai-review.component';
import { Component, inject } from '@angular/core';
import { ProductService } from '../../../../core/services/product.service';
import type { Product } from '../../../../core/models/product.model';
import { AdminRecords } from '../../admin-records';

@Component({
  selector: 'app-admin-manage-products',
  standalone: false,
  templateUrl: './admin-manage-products.component.html',
  styleUrls: ['../../admin-page.css', './admin-manage-products.component.css'],
})
export class AdminManageProductsComponent {
  private readonly products = inject(ProductService);
  readonly records = new AdminRecords<Product>();
  query = '';
  status = '';

  ngOnInit(): void { void this.load(); }

  load(): Promise<void> {
    // PROD-12: packages are moderated the same way as ordinary products (same status field, same setStatus call);
    // ProductService.list() leaves them out on purpose everywhere else, so they are added back in here only.
    return this.records.load(async () => [...(await this.products.list()), ...(await this.products.listPackages())]);
  }

  get reviewSources(): AdminReviewSource[] {
    return this.visible.map((product) => ({
      ref: product.id, label: product.name,
      facts: { title: product.name, offerType: product.offerType, status: product.status, hasDescription: !!product.description,
        salePriceJod: product.sale?.price, dailyRentalJod: product.rental?.dailyPrice },
    }));
  }

  get visible(): Product[] {
    const text = this.query.trim().toLowerCase();
    return this.records.rows.filter((product) =>
      (!this.status || product.status === this.status) &&
      `${product.name} ${product.nameAr}`.toLowerCase().includes(text),
    );
  }

  change(product: Product): Promise<boolean> {
    return this.records.save(() => this.products.setStatus(
      product.id, product.status === 'suspended' ? 'published' : 'suspended',
    ));
  }
}
