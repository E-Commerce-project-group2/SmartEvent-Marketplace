import { catalogIllustration } from '../../../../../members/abdallah/products/catalog-photo';
import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../../core/auth/auth.service';
import type { SavedItem } from '../../../../../core/models/cart.model';
import { CompanyService } from '../../../../../core/data/company.service';
import { ProductService } from '../../../../../core/services/product.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import { WishlistService } from '../../../../../core/services/wishlist.service';
import { ENSEMBLE_CATALOG } from '../../../../../members/nada/team-integrations';
import type { SavedListing } from '../../../../../members/nada/team-integrations';

@Component({
  selector: 'app-wishlist',
  standalone: false,
  templateUrl: './wishlist.component.html',
  styleUrls: ['../../../../../members/nada/ensemble-page.css', './wishlist.component.css'],
})
export class WishlistComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly wishlist = inject(WishlistService);
  private readonly catalog = inject(ENSEMBLE_CATALOG, { optional: true });
  private readonly companies = inject(CompanyService);
  private readonly products = inject(ProductService);
  private readonly services = inject(ServiceCatalogService);
  items: SavedItem[] = [];
  listings = new Map<string, SavedListing>();
  error = '';

  ngOnInit(): void {
    const id = this.auth.user()?.id;
    if (id) {
      this.items = this.wishlist.list(id);
      void this.loadListings();
    }
  }

  key(item: SavedItem): string { return item.type + ':' + item.refId; }

  private async loadListings(): Promise<void> {
    const catalog = this.catalog;
    if (!this.items.length) return;
    const approved = catalog ? Promise.resolve(new Set<string>()) :
      this.companies.listPublic().then(rows => new Set(rows.map(row => row.id)));
    await Promise.all(this.items.map(async item => {
      try {
        const listing = catalog
          ? await (item.type === 'product' ? catalog.product(item.refId) : catalog.service(item.refId))
          : await this.publicListing(item, approved);
        if (listing) {
          const imageUrl = item.type === 'product'
            ? catalogIllustration({ id: item.refId, name: listing.name }) ?? listing.imageUrl
            : listing.imageUrl;
          this.listings.set(this.key(item), { ...listing, imageUrl });
        }
      } catch {
        this.error = 'Some saved listings could not be refreshed.';
      }
    }));
  }

  private async publicListing(item: SavedItem, approved: Promise<Set<string>>): Promise<SavedListing | null> {
    const [companyIds, listing] = await Promise.all([
      approved, item.type === 'product' ? this.products.getById(item.refId) : this.services.getById(item.refId),
    ]);
    if (!listing || listing.status !== 'published' || !companyIds.has(listing.companyId) ||
        ('isActive' in listing && !listing.isActive)) return null;
    return { name: listing.name, imageUrl: listing.images[0]?.url };
  }

  remove(item: SavedItem): void {
    const id = this.auth.user()?.id;
    if (!id) return;
    this.error = '';
    try {
      this.items = this.wishlist.toggle(id, item.type, item.refId);
    } catch {
      this.error = 'The item could not be removed. Please try again.';
    }
  }
}
