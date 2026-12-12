import type { AdminReviewSource } from './admin-ai-review.component';
import { Component, inject } from '@angular/core';
import type { Product } from '../../core/models/product.model';
import { inventoryConflicts } from '../../core/services/inventory-conflicts';
import type { InventoryConflict } from '../../core/services/inventory-conflicts';
import { ACTIVE_RENTAL_STATUSES } from '../../core/services/product-archive';
import { ProductService } from '../../core/services/product.service';
import { todayInAmman } from '../../core/services/stock-rules';
import { TransactionReportDataService } from '../../core/services/transaction-report-data.service';
import { CompanyService } from '../../core/data/company.service';
import { trustedOrders, trustedRentals } from '../../core/services/record-identity';
import type { IdentityFlag } from '../../core/services/record-identity';
import { SharedModule } from '../../shared/shared.module';
import { AdminAiReviewComponent } from './admin-ai-review.component';
import { compareNewest } from './admin-records';

interface StockIssue {
  product: Product;
  findings: InventoryConflict[];
  /** INV-07: this product's own ambiguous order/rental matches (name mismatch, timing cannot rule out reuse). */
  identityFlags: IdentityFlag[];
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
  private readonly companiesApi = inject(CompanyService);
  issues: StockIssue[] = [];
  productCount = 0;
  loading = false;
  error = '';
  query = '';
  errorsOnly = false;
  /** Global UX rule: never show a raw company id to an admin; show the name they'd actually recognize. */
  private companyNames = new Map<string, string>();

  ngOnInit(): void { void this.load(); }

  get reviewSources(): AdminReviewSource[] {
    return this.visible.map((row) => ({
      ref: row.product.id, label: row.product.name,
      facts: { saleStock: row.product.stock.forSale, rentalStock: row.product.stock.forRent, findings: this.findingText(row.findings) },
    }));
  }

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
      const [products, orders, rentals, companies] = await Promise.all([
        this.catalog.list(), this.transactions.adminOrders(), this.transactions.adminRentals(), this.companiesApi.listAll().catch(() => []),
      ]);
      this.companyNames = new Map(companies.map((c) => [c.id, c.name]));
      const validDate = (value: string | undefined) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
      if (orders.some((order) => order.status === 'placed' && !Array.isArray(order.items)) ||
          rentals.some((rental) => ACTIVE_RENTAL_STATUSES.includes(rental.status) &&
            (!validDate(rental.period?.startDate) || (rental.status !== 'overdue' && !validDate(rental.period?.endDate))))) {
        this.error = 'Some active records are incomplete. Stock conflicts could not be verified.';
        return;
      }
      const today = todayInAmman();
      // INV-07: exclude only high-confidence stale lines (a reused productId) before computing conflicts; ambiguous
      // ones are kept in the count (never silently dropped) and listed per product for a human to review.
      const orderIdentity = trustedOrders(orders, products);
      const rentalIdentity = trustedRentals(rentals, products);
      this.issues = products
        .map((product) => ({
          product,
          findings: inventoryConflicts(product, orderIdentity.orders, rentalIdentity.rentals, today),
          identityFlags: [...orderIdentity.flags, ...rentalIdentity.flags].filter((flag) => flag.confidence === 'ambiguous' && flag.productId === product.id),
        }))
        .filter(({ findings, identityFlags }) => findings.length > 0 || identityFlags.length > 0)
        .sort((a, b) => compareNewest(a.product.createdAt, b.product.createdAt));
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

  /** The owning company's name, never its raw id, for the record's visible meta line. */
  companyName(companyId: string): string {
    return this.companyNames.get(companyId) ?? 'Unknown company';
  }
}
