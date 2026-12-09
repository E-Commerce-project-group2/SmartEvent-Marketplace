import type { CartLine } from '../../../core/models/cart.model';
import type { Product } from '../../../core/models/product.model';

/** A date `offset` days from today, as YYYY-MM-DD (the rental rules refuse dates in the past). */
export function day(offset: number): string {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());
  return new Date(Date.parse(today) + offset * 86_400_000).toISOString().slice(0, 10);
}

/** The Banquet Chair as it is in MockAPI after the approved stock update (10 for sale, 10 for rent). */
export function chair(overrides: Partial<Product> = {}): Product {
  return {
    id: '1', companyId: '1', categoryId: '8', name: 'Banquet Chair', description: 'Padded stackable chair with a steel frame.',
    offerType: 'both', status: 'published', isActive: true, isAvailable: true, quantity: 20, availableQuantity: 20,
    sale: { price: 32, currency: 'JOD' },
    rental: { dailyPrice: 2.5, weeklyPrice: 13.75, minDays: 1, maxDays: 30, deposit: 0, deliveryFee: 0, lateFeePerDay: 0, earlyReturnPolicy: 'no_refund', terms: [] },
    stock: { forSale: 10, forRent: 10 },
    nameAr: 'كرسي ولائم', descriptionAr: '', slug: 'banquet-chair', currency: 'JOD', condition: 'good', conditionNote: '', createdAt: '2026-12-08T22:05:34Z', updatedAt: '2026-12-08T22:07:22Z',
    specs: { brand: 'Unspecified', material: 'steel', color: 'Unspecified', dimensions: { width: 45, depth: 48, height: 92, unit: 'cm' } },
    specifications: { details: 'steel; 45 × 48 × 92 cm' }, reviewCount: 0,
    images: [], tags: [], rating: { avg: 0, count: 0 }, location: { city: 'Sahab' },
    ...overrides,
  } as unknown as Product;
}

export function cartRent(start: string, end: string, quantity: number, productId = '1'): CartLine {
  return { lineId: `rent-${productId}-${start}-${end}`, productId, mode: 'rent', quantity, rental: { startDate: start, endDate: end }, unitPriceAtAdd: 2.5, eventId: null, addedAt: '' };
}

export function cartBuy(quantity: number, productId = '1', lineId = `buy-${productId}`): CartLine {
  return { lineId, productId, mode: 'buy', quantity, rental: null, unitPriceAtAdd: 32, eventId: null, addedAt: '' };
}

export function reservation(start: string, end: string, quantity: number, status = 'approved', productId = '1') {
  return { productId, quantity, status, period: { startDate: start, endDate: end } };
}
