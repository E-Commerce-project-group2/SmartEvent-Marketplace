import { Component, inject } from '@angular/core';
import type { Product } from '../../core/models/product.model';
import { inventoryConflicts } from '../../core/services/inventory-conflicts';
import type { InventoryConflict } from '../../core/services/inventory-conflicts';
import { ACTIVE_RENTAL_STATUSES } from '../../core/services/product-archive';
import { ProductService } from '../../core/services/product.service';
import { todayInAmman } from '../../core/services/stock-rules';
import { TransactionReportDataService } from '../../core/services/transaction-report-data.service';
import { SharedModule } from '../../shared/shared.module';
import { AdminAiReviewComponent } from './admin-ai-review.component';

interface StockIssue {
  product: Product;
  findings: InventoryConflict[];
}

@Component({
  selector: 'app-admin-inventory-review',
  standalone: true,
  imports: [SharedModule, AdminAiReviewComponent],
  templateUrl: './admin-inventory-review.component.html',
  styleUrls: ['./admin-page.css'],
})
export class AdminInventoryReviewComponent {
  private readonly catalog = inject(ProductService);
  private readonly transactions = inject(TransactionReportDataService);
  issues: StockIssue[] = [];
  productCount = 0;
  loading = false;
  error = '';
  query = '';
  errorsOnly = false;

  ngOnInit(): void { void this.load(); }

  get visible(): StockIssue[] {
    const query = this.query.trim().toLowerCase();
    return this.issues.filter(({ product, findings }) =>
      (!this.errorsOnly || findings.some(({ level }) => level === 'error')) &&
      [product.id, product.name, product.nameAr, product.companyId].some((value) => value?.toLowerCase().includes(query)),
    );
  }

  async load(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.error = '';
    this.issues = [];
    this.productCount = 0;
    try {
      const [products, orders, rentals] = await Promise.all([
        this.catalog.list(), this.transactions.adminOrders(), this.transactions.adminRentals(),
      ]);
      const validDate = (value: string | undefined) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
      if (orders.some((order) => order.status === 'placed' && !Array.isArray(order.items)) ||
          rentals.some((rental) => ACTIVE_RENTAL_STATUSES.includes(rental.status) &&
            (!validDate(rental.period?.startDate) || (rental.status !== 'overdue' && !validDate(rental.period?.endDate))))) {
        this.error = 'Some active records are incomplete. Stock conflicts could not be verified.';
        return;
      }
      const today = todayInAmman();
      this.issues = products.map((product) => ({ product, findings: inventoryConflicts(product, orders, rentals, today) }))
        .filter(({ findings }) => findings.length > 0);
      this.productCount = products.length;
    } catch {
      this.error = 'Products, orders or rentals could not be loaded. Stock conflicts could not be verified.';
    } finally {
      this.loading = false;
    }
  }

  findingText(findings: InventoryConflict[]): string {
    return findings.map(({ message }) => message).join(' ');
  }
}
