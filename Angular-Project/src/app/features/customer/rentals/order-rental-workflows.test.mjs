import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

// Compile the owned files in memory so these tests can run without Angular DI or MockAPI.
const customer = new URL('../', import.meta.url);
const decorators = { Injectable: () => () => {}, Component: () => () => {} };
const localDependencies = new Set(['rental-estimate', 'rental-return-settlement', 'checkout-events']);

function load(sourceUrl) {
  const filename = fileURLToPath(sourceUrl);
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true,
    },
  });
  const module = { exports: {} };
  function resolveImport(specifier) {
    if (specifier === '@angular/core') return decorators;
    const name = specifier.split('/').at(-1);
    if (localDependencies.has(name)) return load(new URL(specifier + '.ts', sourceUrl));
    // Angular service dependencies are passed to each class as test doubles.
    return {};
  }
  new Function('require', 'module', 'exports', outputText)(resolveImport, module, module.exports);
  return module.exports;
}

const { calculateReturnSettlement } = load(new URL('rentals/rental-return-settlement.ts', customer));
const { RentalOrderDetailsComponent } = load(new URL(
  'rentals/pages/rental-order-details/rental-order-details.component.ts', customer,
));
const { CartCheckoutService } = load(new URL('cart/cart-checkout.service.ts', customer));

function rentalRecord() {
  return {
    status: 'approved',
    productId: 'product-1',
    companyId: 'company-1',
    quantity: 2,
    period: { startDate: '2099-01-01', endDate: '2099-01-04' },
    delivery: { returnDate: '2099-01-04' },
    pricing: { deposit: 30, depositStatus: 'held', lateFeePerDay: 4 },
    payment: { provider: 'mock', status: 'paid', amount: 55 },
  };
}

test('returns the full held deposit for an on-time return without damage', () => {
  const result = calculateReturnSettlement(rentalRecord(), '2099-01-04', 0);
  assert.equal(result.depositRefund, 30);
  assert.equal(result.depositDeducted, 0);
  assert.equal(result.balanceDue, 0);
});

test('deducts late and damage charges from the held deposit', () => {
  const result = calculateReturnSettlement(rentalRecord(), '2099-01-06', 10);
  assert.equal(result.lateFee, 8);
  assert.equal(result.depositDeducted, 18);
  assert.equal(result.depositRefund, 12);
});

test('quotes only the extra days and clears the quote when stock is unavailable', async () => {
  let reservations = [];
  const rentals = {
    getRentalProduct: async () => ({
      companyId: 'company-1',
      status: 'published',
      offerType: 'rent',
      stock: { forRent: 3 },
      rental: { dailyPrice: 2, maxDays: 10 },
    }),
    getByProduct: async () => reservations,
  };
  const details = new RentalOrderDetailsComponent(null, null, rentals, null);
  details.rental = rentalRecord();

  details.changeExtensionDate('2099-01-06');
  await details.previewExtension();
  assert.equal(details.extensionPrice, 8);
  assert.equal(details.rental.period.endDate, '2099-01-04');

  reservations = [{
    status: 'approved',
    quantity: 2,
    period: { startDate: '2099-01-05', endDate: '2099-01-06' },
  }];
  await details.previewExtension();
  assert.equal(details.extensionPrice, null);
  assert.match(details.extensionMessage, /unavailable/);

  details.changeExtensionDate('2099-01-12');
  await details.previewExtension();
  assert.match(details.extensionMessage, /maximum rental period/);
});

test('retries a partially saved checkout without duplicating the first order', async () => {
  const address = { id: 'address-1' };
  let items = ['1', '2'].map(id => ({ lineId: id, productId: id, quantity: 1, mode: 'buy' }));
  const orders = [];
  let failSecondWrite = true;
  const carts = {
    open: async () => ({ items }),
    get: async () => ({ items }),
    remove: async (_customerId, lineId) => { items = items.filter(item => item.lineId !== lineId); },
  };
  const products = {
    getById: async id => ({
      id, companyId: id, status: 'published', name: id, images: [],
      stock: { forSale: 2 }, sale: { price: 10 },
    }),
  };
  const users = { getById: async () => ({ addresses: [address] }) };
  const orderService = {
    getByCustomer: async () => orders,
    create: async order => {
      if (order.companyId === '2' && failSecondWrite) {
        failSecondWrite = false;
        throw new Error('Simulated write failure');
      }
      const savedOrder = { ...order, id: order.companyId };
      orders.push(savedOrder);
      return savedOrder;
    },
  };
  const draftStore = new Map();
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: key => draftStore.get(key) ?? null,
      setItem: (key, value) => draftStore.set(key, value),
    },
  });

  try {
    const checkout = new CartCheckoutService(carts, products, users, orderService, {
      getByCustomer: async () => [],
    }, {});
    const quote = await checkout.quote('customer-1');
    const id = checkout.start('customer-1', address, quote);
    await assert.rejects(checkout.pay(checkout.get(id, 'customer-1'), 'card'), /Simulated write failure/);
    assert.equal(orders.length, 1);
    assert.equal(items.length, 2);

    assert.equal(await checkout.pay(checkout.get(id, 'customer-1'), 'card'), '1');
    assert.equal(await checkout.pay(checkout.get(id, 'customer-1'), 'card'), '1');
    assert.equal(orders.length, 2);
    assert.equal(orders[0].payment.transactionRef, orders[1].payment.transactionRef);
    assert.equal(items.length, 0);
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'sessionStorage', oldStorage);
    else delete globalThis.sessionStorage;
  }
});
