export interface QuoteRequestItem {
  itemId: string;
  name: string;
  quantity: number;
  unit: string;
  notes: string | null;
}

/** What the supplier agrees to do for one line. Missing on quotes sent before fulfillment details existed (text-only). */
export type QuoteLineKind = 'purchase' | 'rental' | 'service';

/**
 * Fulfillment details of a SERVICE quote, in Dana's booking contract (BookingRecord: serviceId, package, eventType,
 * schedule, guests, location, notes). One per quote; a quote has at most one service line.
 */
export interface ServiceFulfillment {
  serviceId: string;
  packageId: string | null;
  eventType: string;
  schedule: { date: string; startTime: string; endTime: string };
  guests: number;
  location: { address: string; city: string };
  notes?: string;
}

export interface SupplierQuote {
  id: string;
  rfqId: string;
  companyId: string;
  version: number;
  items: {
    itemId: string; name: string; offeredQuantity: number; unit: string; unitPrice: number; subtotal: number;
    /** purchase | rental (equipment, needs productId, offerMode and rentalPeriod) | service (needs serviceId; fulfillment is on the quote). */
    kind?: QuoteLineKind;
    productId?: string;
    offerMode?: 'sale' | 'rent';
    rentalPeriod?: { startDate: string; endDate: string };
    serviceId?: string;
    packageId?: string | null;
  }[];
  /** Service quotes only: what to book. Frozen with the version. */
  fulfillment?: ServiceFulfillment | null;
  /** JOD, added once to the quote total (not per line). Optional, 0 when absent. */
  deliveryFee?: number;
  /** JOD refundable rental deposit. NOT part of the total or the budget: it is held and returned. Needs a rental line. */
  deposit?: number;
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
