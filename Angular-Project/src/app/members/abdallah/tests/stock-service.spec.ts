import '@angular/compiler';
import { Injector } from '@angular/core';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RentalService } from '../../../features/customer/rentals/rental.service';
import { ProductService } from '../../../core/services/product.service';
import { StockService } from '../../../core/services/stock.service';
import type { Product } from '../../../core/models/product.model';
import { chair, day, reservation } from './fixtures';

/** StockService with an in-memory product and a list of rentals instead of MockAPI. */
function setup(product: Product, rentals: ReturnType<typeof reservation>[] | Error = []) {
  const store = { product: structuredClone(product), writes: 0 };
  const products = {
    getById: async (id: string) => (id === store.product.id ? structuredClone(store.product) : null),
    update: async (_id: string, changes: Record<string, unknown>) => { store.writes++; store.product = { ...store.product, ...changes } as Product; return structuredClone(store.product); },
  };
  const rentalsApi = { getByProduct: async () => { if (rentals instanceof Error) throw rentals; return rentals; } };
  const injector = Injector.create({
    providers: [
      { provide: ProductService, useValue: products },
      { provide: RentalService, useValue: rentalsApi },
      { provide: StockService, useClass: StockService, deps: [] },
    ],
  });
  return { service: injector.get(StockService), store };
}

test('StockService.reduce: confirming an order for all 10 chairs works, the 11th unit is refused and nothing is written', async () => {
  const { service, store } = setup(chair());
  await service.reduce('1', 'sale', 10);
  assert.deepEqual(store.product.stock, { forSale: 0, forRent: 10 });
  assert.equal(store.writes, 1);
  await assert.rejects(service.reduce('1', 'sale', 1), /not enough units in sale stock/);
  assert.equal(store.writes, 1);
});

test('StockService: sale and rental stock stay separate, and the flat fields follow', async () => {
  const { service, store } = setup(chair());
  await service.reduce('1', 'sale', 4);
  assert.deepEqual([store.product.stock.forSale, store.product.stock.forRent, store.product.quantity, store.product.availableQuantity], [6, 10, 16, 16]);
  await service.restore('1', 'sale', 4);
  assert.deepEqual([store.product.stock.forSale, store.product.stock.forRent, store.product.quantity, store.product.availableQuantity], [10, 10, 20, 20]);
});

test('StockService: a product that no longer exists is reported', async () => {
  const { service } = setup(chair());
  await assert.rejects(service.reduce('404', 'sale', 1), /no longer exists/);
});

test('StockService.set: rental stock cannot drop below what active rentals need, and nothing is written', async () => {
  const { service, store } = setup(chair(), [reservation(day(2), day(6), 7, 'approved')]);
  await assert.rejects(service.set('1', 10, 6), /cannot go below 7/);
  assert.equal(store.writes, 0);
  await service.set('1', 10, 7); // exactly what the rentals need
  assert.equal(store.writes, 1);
  assert.deepEqual(store.product.stock, { forSale: 10, forRent: 7 });
  assert.equal(store.product.quantity, 17);
});

test('StockService.set: raising stock or lowering sale stock never needs the rentals', async () => {
  const { service, store } = setup(chair(), new Error('rentals are down'));
  await service.set('1', 2, 12);
  assert.deepEqual(store.product.stock, { forSale: 2, forRent: 12 });
});

test('StockService.set: if the rentals cannot be read, lowering rental stock is refused (fails closed)', async () => {
  const { service, store } = setup(chair(), new Error('rentals are down'));
  await assert.rejects(service.set('1', 10, 5), /could not be checked/);
  assert.equal(store.writes, 0);
});

test('StockService.set: Banquet Chair 10 + 10 gives quantity 20', async () => {
  const { service, store } = setup(chair({ stock: { forSale: 10, forRent: 0 }, quantity: 10, availableQuantity: 10 }));
  await service.set('1', 10, 10);
  assert.deepEqual([store.product.stock, store.product.quantity, store.product.availableQuantity, store.product.isAvailable], [{ forSale: 10, forRent: 10 }, 20, 20, true]);
});

test('StockService.isLow: each pool is judged on its own', () => {
  const { service } = setup(chair());
  assert.equal(service.isLow(chair()), false);
  assert.equal(service.isLow(chair({ stock: { forSale: 10, forRent: 3 } })), true);
  assert.equal(service.isLow(chair({ sale: null, stock: { forSale: 0, forRent: 10 } })), false); // sale pool is not offered
});
