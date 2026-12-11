// Runs the real OrderService, RentalService and BookingService with controlled dependencies: only the signed-in customer can create
// an order, a rental or a booking request for themself. Company, provider, admin and signed-out callers are refused BEFORE any write
// (the AI tools and every page go through these same methods). Client-side only: MockAPI itself accepts any write.
import '@angular/compiler';
import { Injector } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { of } from 'rxjs';
import { OrderService } from '../../features/customer/cart/order.service';
import { OrderRentalAlerts } from '../../features/customer/cart/order-rental-alerts';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { AuthService } from '../auth/auth.service';
import { BookingService } from '../services/booking.service';
import { DANA_MOCK_API } from '../../members/dana/dana-mock-api';
import { OrderShipmentService } from '../../features/customer/cart/order-shipment.service';
import { MasterOrderService } from '../../features/customer/cart/master-order.service';
import { ProductService } from '../services/product.service';
import { StockService } from '../services/stock.service';

function setup(user: { id: string; role: string } | null) {
  const posts: string[] = [];
  const injector = Injector.create({ providers: [
    { provide: OrderService, useClass: OrderService, deps: [HttpClient, ProductService, StockService] },
    { provide: RentalService, useClass: RentalService, deps: [HttpClient, ProductService] },
    { provide: BookingService, useClass: BookingService, deps: [] },
    // BookingService now writes through Dana's own MockAPI client (DANA_MOCK_API, PR #50); a write is recorded like the HTTP posts
    // BookingService also reads delivery shipments (delivery gate); creating a booking request never calls it
    { provide: OrderShipmentService, useValue: {} },
    { provide: MasterOrderService, useValue: { addAllocation: async () => undefined } },
    { provide: DANA_MOCK_API, useValue: { create: async (resource: string, body: object) => (posts.push(resource), { ...body, id: 'new' }) } },
    { provide: HttpClient, useValue: { post: (url: string, body: object) => (posts.push(url), of({ ...body, id: 'new' })) } },
    { provide: AuthService, useValue: { user: () => user } },
    { provide: OrderRentalAlerts, useValue: { orderPlaced: () => undefined, rentalRequested: () => undefined } },
    { provide: ProductService, useValue: {} },
    { provide: StockService, useValue: {} },
  ] });
  return { injector, posts };
}

const order = { customerId: 'u1', companyId: 'c1', items: [] };
const booking = { customerId: 'u1', companyId: 'c1', serviceId: 's1', status: 'pending' } as never;

test('a non-customer, another customer or a signed-out user cannot create orders, rentals or bookings', async () => {
  for (const user of [null, { id: 'u1', role: 'company' }, { id: 'u1', role: 'service_provider' }, { id: 'u1', role: 'admin' }, { id: 'u2', role: 'customer' }]) {
    const { injector, posts } = setup(user);
    await assert.rejects(injector.get(OrderService).create(order), /Only the signed-in customer/);
    await assert.rejects(injector.get(RentalService).create(order), /Only the signed-in customer/);
    await assert.rejects(injector.get(BookingService).create(booking), /Only the signed-in customer/);
    assert.deepEqual(posts, [], JSON.stringify(user));
  }
});

test('the signed-in customer creates their own order, rental and booking request', async () => {
  const { injector, posts } = setup({ id: 'u1', role: 'customer' });
  assert.equal((await injector.get(OrderService).create(order)).id, 'new');
  assert.equal((await injector.get(RentalService).create(order)).id, 'new');
  const saved = await injector.get(BookingService).create(booking);
  assert.equal(saved.paymentRequired, true); // decision 10 applies to every new booking
  assert.equal(posts.length, 3);
});
