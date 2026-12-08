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
  updatedAt: string;
}

export interface SavedItem {
  type: 'product' | 'service';
  refId: string;
  addedAt: string;
}
