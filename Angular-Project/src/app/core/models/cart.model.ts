import type { CartServiceLine } from '../integration/service-cart';

export interface CartLine {
  lineId: string;
  productId: string;
  mode: 'buy' | 'rent';
  quantity: number;
  rental: { startDate: string; endDate: string } | null;
  unitPriceAtAdd: number;
  eventId: string | null;
  addedAt: string;
}

export interface Cart {
  id: string;
  userId: string;
  items: CartLine[];
  /** CART-07 service, venue and catering lines (core/integration/service-cart.ts). Optional: older carts have none. Signed-in carts only. */
  services?: CartServiceLine[];
  updatedAt: string;
}

export interface SavedItem {
  type: 'product' | 'service';
  refId: string;
  addedAt: string;
}
