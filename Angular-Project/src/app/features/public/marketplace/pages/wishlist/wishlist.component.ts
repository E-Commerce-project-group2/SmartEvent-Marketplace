import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../../core/auth/auth.service';
import type { SavedItem } from '../../../../../core/models/cart.model';
import { WishlistService } from '../../../../../core/services/wishlist.service';
import { ENSEMBLE_CATALOG } from '../../../../../members/nada/team-integrations';
import type { SavedListing } from '../../../../../members/nada/team-integrations';

@Component({
  selector: 'app-wishlist',
  standalone: false,
  templateUrl: './wishlist.component.html',
  styleUrls: ['../../../../../members/nada/ensemble-page.css'],
})
export class WishlistComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly wishlist = inject(WishlistService);
  private readonly catalog = inject(ENSEMBLE_CATALOG, { optional: true });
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
    if (!catalog) return;
    for (const item of this.items) {
      try {
        const listing = item.type === 'product' ? await catalog.product(item.refId) : await catalog.service(item.refId);
        if (listing) this.listings.set(this.key(item), listing);
      } catch {
        this.error = 'Some saved listings could not be refreshed.';
      }
    }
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
