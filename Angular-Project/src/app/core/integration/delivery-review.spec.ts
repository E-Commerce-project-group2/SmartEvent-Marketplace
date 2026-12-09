import assert from 'node:assert/strict';
import { test } from 'node:test';
import { qualifyingDeliveryShipment } from './delivery-review';

const ship = (o: Record<string, unknown>) => ({
  id: 's1', recordType: 'shipment', shipmentNumber: 'SH-1', sourceType: 'order', orderId: 'o1', rentalId: null, legType: 'delivery',
  supplierCompanyId: '1', deliveryProviderCompanyId: 'P', status: 'delivered',
  pickup: { name: 'A', phone: '1', address: 'x', city: 'Amman' }, dropoff: { name: 'B', phone: '2', address: 'y', city: 'Amman' },
  vehicle: null, driver: null, tracking: [], ...o,
});
const mine = { orders: new Set(['o1']), rentals: new Set(['r1']) };

test('a delivered shipment of my own order by that provider qualifies', () => {
  assert.equal(qualifyingDeliveryShipment([ship({})], 'P', mine.orders, mine.rentals), 's1');
  assert.equal(qualifyingDeliveryShipment([ship({ id: 's2', sourceType: 'rental', orderId: null, rentalId: 'r1', legType: 'return' })], 'P', mine.orders, mine.rentals), 's2');
});

test('not delivered, another provider, another customer or a malformed row never qualifies', () => {
  assert.equal(qualifyingDeliveryShipment([ship({ status: 'in_transit' })], 'P', mine.orders, mine.rentals), null);
  assert.equal(qualifyingDeliveryShipment([ship({})], 'Q', mine.orders, mine.rentals), null);
  assert.equal(qualifyingDeliveryShipment([ship({ orderId: 'o9' })], 'P', mine.orders, mine.rentals), null);
  assert.equal(qualifyingDeliveryShipment([{ id: 'bad', orderId: 'o1', deliveryProviderCompanyId: 'P', status: 'delivered' }], 'P', mine.orders, mine.rentals), null);
  assert.equal(qualifyingDeliveryShipment([ship({ rentalId: 'r1' })], 'P', mine.orders, mine.rentals), null, 'both ids');
});
