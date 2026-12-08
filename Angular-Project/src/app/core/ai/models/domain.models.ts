// Read-only shapes the AI features work with. Filled from the External API (AiCatalogService) or from forms.
export interface Product {
  id: string;
  companyId: string;
  name: string;
  description: string;
  category: string;
  image: string;
  offerType: 'sale' | 'rent' | 'both';
  salePrice: number;
  rentPricePerDay: number;
  rentPricePerWeek: number;
  quantity: number; // for sale
  rentQuantity: number;
  deposit: number; // per rented unit
  deliveryFee: number;
  condition: string;
  rating: number;
  reviewCount: number;
  sustainability: string; // supplier-declared, not a certification
  rentalTerms: string;
  specs: string;
}

export interface Listing {
  id: string;
  companyId: string;
  kind: string; // service | venue | catering | package
  name: string;
  description: string;
  category: string;
  price: number;
  unit: string;
  capacity: number;
  location: string;
}

export interface Reservation {
  productId: string;
  quantity: number;
  start: string;
  end: string;
  status: string;
}

export interface OrderStatusRow {
  number: string;
  status: string;
  total: number;
}

export interface ScheduleItem {
  title: string;
  kind: string; // setup | session | activity | break | teardown
  start: string; // HH:mm
  end: string;
  room: string;
  speaker: string;
}

export const PRODUCT_CATEGORIES = ['Chairs', 'Tables', 'Tents', 'Sound', 'Lighting', 'Screens', 'Decoration', 'Stages', 'Other'] as const;
export const BUDGET_CATEGORIES = ['equipment', 'venue', 'catering', 'decoration', 'photography', 'services'] as const;
export const EVENT_TYPES = ['wedding', 'engagement', 'conference', 'exhibition', 'birthday', 'graduation', 'corporate', 'other'] as const;
