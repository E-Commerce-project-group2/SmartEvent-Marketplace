export interface QuoteRequestItem {
  itemId: string;
  name: string;
  quantity: number;
  unit: string;
  notes: string | null;
}

export interface SupplierQuote {
  id: string;
  rfqId: string;
  companyId: string;
  version: number;
  items: { itemId: string; name: string; offeredQuantity: number; unit: string; unitPrice: number; subtotal: number }[];
  currency: string;
  terms: string;
  revisionRequest: { requestedBy: string; message: string; requestedAt: string } | null;
  createdAt: string;
  validUntil: string;
}

export interface QuoteRequest {
  id: string;
  eventId: string;
  customerId: string;
  supplierIds: string[];
  items: QuoteRequestItem[];
  status: 'open' | 'awarded' | 'closed';
  acceptedQuoteId: string | null;
  createdAt: string;
  expiresAt: string;
  quotes: SupplierQuote[];
}
