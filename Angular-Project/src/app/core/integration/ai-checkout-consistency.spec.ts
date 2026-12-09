// R-01 and R-02 (2026-12-09): the AI and the transaction use ONE price and ONE availability rule.
// A real catalog product and real rental records go through the real adapters (toAiProduct, toAiReservations) into the AI maths, and
// the result must equal what checkout charges (rentalCost + rentalDays) and what the real AvailabilityService (used by product
// details, compare and the cart) reports, for identical inputs.
import '@angular/compiler';
import { Injector } from '@angular/core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableUnits, rentalPrice } from '../ai/utils/maths';
import { toAiProduct, toAiReservations } from '../../members/abdallah/ai/ai-product-adapter';
import { AvailabilityService } from '../../features/customer/rentals/availability.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { rentalCost, rentalDays } from '../../features/customer/rentals/rental-estimate';
import { checkCartProposal } from './ai-cart-proposal';
import type { Product } from '../models/product.model';
import { ProductService } from '../services/product.service';
import { rentableUnits } from './equipment-calendar';

const product = (over: Partial<Product> = {}): Product => ({
  id: 'p1', companyId: 'c1', categoryId: '8', name: 'Chair', description: '', images: [], offerType: 'both', sale: { price: 120, currency: 'JOD' },
  rental: { dailyPrice: 2.5, weeklyPrice: 12, minDays: 1, maxDays: 60, deposit: 40, deliveryFee: 7.5, lateFeePerDay: 1, earlyReturnPolicy: 'no_refund', terms: [] },
  stock: { forSale: 5, forRent: 20 }, condition: 'good', conditionNote: '', specs: {} as Product['specs'], tags: [], location: { city: 'Amman' }, rating: { avg: 0, count: 0 },
  status: 'published', isActive: true, createdAt: '', updatedAt: '', ...over,
} as Product);

const rental = (id: string, quantity: number, start: string, end: string, status = 'approved', delivery: Record<string, string | null> = {}) => ({
  id, productId: 'p1', quantity, status, period: { startDate: start, endDate: end },
  delivery: { deliveryDate: delivery['deliveryDate'] ?? start, returnDate: delivery['returnDate'] ?? end, actualReturnDate: delivery['actualReturnDate'] ?? null },
});

test('AI rental price equals the checkout price for the same product, dates and quantity', () => {
  const p = product();
  for (const [start, end, qty] of [['2099-05-01', '2099-05-02', 1], ['2099-05-01', '2099-05-04', 7], ['2099-05-01', '2099-05-08', 3], ['2099-05-01', '2099-05-11', 12], ['2099-05-01', '2099-06-30', 2]] as const) {
    const checkout = rentalCost(p.rental!, rentalDays(start, end), qty, true);
    const ai = rentalPrice(toAiProduct(p), qty, start, end);
    assert.deepEqual({ subtotal: ai.subtotal, deliveryFee: ai.deliveryFee, deposit: ai.deposit, total: ai.total }, checkout, `${start}..${end} x${qty}`);
    assert.equal(ai.days, rentalDays(start, end));
  }
  // weekly price used from 7 nights; deposit once for the line, not per unit
  assert.equal(rentalPrice(toAiProduct(p), 3, '2099-05-01', '2099-05-08').subtotal, 36);
  assert.equal(rentalPrice(toAiProduct(p), 3, '2099-05-01', '2099-05-08').deposit, 40);
  // the AI cart proposal (add_to_cart) quotes the same subtotal-based amount as checkout, without delivery
  const facts = { product: p, companyStatus: 'approved', reservations: [] };
  const proposal = checkCartProposal({ productId: 'p1', mode: 'rent', quantity: 3, startDate: '2099-05-01', endDate: '2099-05-08' }, facts as never);
  assert.equal(proposal.ok && proposal.proposal.estimatedTotal, rentalCost(p.rental!, 7, 3, false).total);
});

test('AI availability equals the real AvailabilityService (product details, compare, cart) for the same records', async () => {
  const p = product({ availability: { from: null, to: '2099-12-31', blocked: [{ from: '2099-07-01', to: '2099-07-03', reason: 'Maintenance' }], bufferDays: 1 } });
  const rentals = [
    rental('r1', 8, '2099-05-10', '2099-05-12', 'approved', { deliveryDate: '2099-05-09', returnDate: '2099-05-13' }),
    rental('r2', 5, '2099-05-11', '2099-05-15', 'pending'),
    rental('r3', 20, '2099-05-11', '2099-05-15', 'cancelled'),
    rental('r4', 20, '2099-05-11', '2099-05-15', 'returned'),
  ];
  const injector = Injector.create({ providers: [
    { provide: AvailabilityService, useClass: AvailabilityService, deps: [ProductService, RentalService] },
    { provide: ProductService, useValue: { getById: async () => p } },
    { provide: RentalService, useValue: { getByProduct: async () => rentals } },
  ] });
  const service = injector.get(AvailabilityService);
  const ranges: [string, string][] = [
    ['2099-05-01', '2099-05-05'], // free
    ['2099-05-07', '2099-05-08'], // buffer before r1's outbound trip
    ['2099-05-08', '2099-05-09'], // outbound transit day of r1 (with buffer)
    ['2099-05-11', '2099-05-12'], // r1 and r2 overlap: 20 - 8 - 5
    ['2099-05-15', '2099-05-16'], // r2's return day + buffer
    ['2099-05-18', '2099-05-20'], // free again
    ['2099-07-02', '2099-07-04'], // blocked period
    ['2100-01-01', '2100-01-02'], // outside the rental window
  ];
  for (const [start, end] of ranges) {
    const real = await service.availableUnits('p1', start, end);
    const ai = availableUnits(toAiProduct(p), toAiReservations(rentals), start, end);
    assert.equal(ai, real, `${start}..${end}`);
    assert.equal(rentableUnits(p.stock.forRent, p.availability, rentals, start, end, '2099-01-01'), real, `canonical ${start}..${end}`);
  }
  assert.equal(await service.availableUnits('p1', '2099-05-11', '2099-05-12'), 7);
  assert.equal(await service.availableUnits('p1', '2099-07-02', '2099-07-04'), 0);
});

test('the AI cart proposal refuses a blocked period, like checkout and company approval', () => {
  const p = product({ availability: { from: null, to: null, blocked: [{ from: '2099-07-01', to: '2099-07-03', reason: 'Maintenance' }] } });
  const r = checkCartProposal({ productId: 'p1', mode: 'rent', quantity: 1, startDate: '2099-07-02', endDate: '2099-07-04' }, { product: p, companyStatus: 'approved', reservations: [] } as never);
  assert.equal(r.ok, false);
});
