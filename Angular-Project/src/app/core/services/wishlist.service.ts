import { Injectable } from '@angular/core';
import type { SavedItem } from '../models/cart.model';

// Account-scoped preview storage while the team confirms where the wishlist lives.
@Injectable({ providedIn: 'root' })
export class WishlistService {
  list(userId: string): SavedItem[] {
    try {
      const items: unknown = JSON.parse(localStorage.getItem(this.key(userId)) ?? '[]');
      return Array.isArray(items) ? items : [];
    } catch {
      return [];
    }
  }

  toggle(userId: string, type: SavedItem['type'], refId: string): SavedItem[] {
    const items = this.list(userId);
    const remaining = items.filter((item) => item.type !== type || item.refId !== refId);
    const updated = remaining.length === items.length ? [...items, { type, refId, addedAt: new Date().toISOString() }] : remaining;
    localStorage.setItem(this.key(userId), JSON.stringify(updated));
    return updated;
  }

  private key(userId: string): string {
    return 'ensemble.wishlist.' + userId;
  }
}
