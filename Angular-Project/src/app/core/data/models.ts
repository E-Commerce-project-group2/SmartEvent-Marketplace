export type OfferType = 'sale' | 'rent' | 'both';
export type OrderStatus = 'pending' | 'confirmed' | 'delivered' | 'returned' | 'cancelled';
export type CatalogType = 'product' | 'service' | 'venue' | 'catering';

export interface Company { id: string; name: string; logo?: string; location?: string; rating?: number }

export interface Product {
  id: string; companyId: string; name: string; category: string; images: string[];
  offerType: OfferType; salePrice?: number; rentPricePerDay?: number; quantity: number;
}
export interface Service { id: string; companyId: string; name: string; category: string; price: number }
export interface Venue { id: string; companyId: string; name: string; capacity: number; pricePerDay: number }

export interface Rental {
  id: string; productId: string; userId: string; quantity: number;
  start: string; end: string; total: number; status: OrderStatus;
}
export interface Order { id: string; userId: string; items: { productId: string; quantity: number }[]; total: number; status: OrderStatus }
export interface Booking { id: string; userId: string; targetId: string; type: Exclude<CatalogType, 'product'>; date: string; guests?: number; status: OrderStatus }
export interface EventPlan { id: string; userId: string; name: string; type: string; date: string; attendees: number; budget: number }
export interface Review { id: string; userId: string; targetId: string; rating: number; comment: string }

export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }
export interface Query { search?: string; category?: string; page?: number; pageSize?: number }
