import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeDeliveryShipment, prepareDeliveryProgressUpdate } from '../../members/dana/delivery/delivery-rules';
import type { DeliveryShipment } from '../../members/dana/delivery/delivery-rules';
import { buildShipment, contractFor, contractProblem, customerDeliveryCharge, nextShipmentNumber, normalizeContract, quoteLeg, shipmentProblem } from './delivery-cycle';
import type { ShipmentSource } from './delivery-cycle';
import { qualifyingDeliveryShipment } from './delivery-review';

// Isolated fixture: no live record is read or written. Category 15 is the real Delivery id read from the API on 2026-12-09.
const DELIVERY = '15';
const provider = { id: 'P', status: 'approved', companyType: 'service_provider', serviceCategoryId: DELIVERY, serviceAreas: ['Amman', 'Zarqa'] };
const place = { name: 'Supplier', phone: '0790000000', address: 'Warehouse 1', city: 'Amman' };
const home = { name: 'Customer', phone: '0791111111', address: 'Street 2', city: 'Amman' };
const contract = normalizeContract({ id: 'K1', recordType: 'contract', supplierCompanyId: 'S', deliveryProviderCompanyId: 'P', status: 'active', serviceAreas: ['Amman'], feePerLeg: 0, feePayer: 'customer', createdAt: '2026-12-01' })!;

function walk(row: Record<string, unknown>, id: string): Record<string, unknown> {
  // the STORED row gets each patch merged in, as the API does (a PUT merges fields); the stored row is returned
  let stored: Record<string, unknown> = { ...row, id };
  const steps = [
    { status: 'assigned', note: 'driver set', vehicle: { type: 'van', plateNumber: '1-1', model: 'H1', color: 'white' }, driver: { name: 'D', phone: '0792222222' } },
    { status: 'picked_up', note: 'picked up' }, { status: 'in_transit', note: 'on the way' }, { status: 'delivered', note: 'handed over' },
  ];
  for (const step of steps) {
    const current = normalizeDeliveryShipment(stored);
    assert.ok(current, 'the stored shipment passes Dana\'s validation');
    const patch = prepareDeliveryProgressUpdate(current as DeliveryShipment, step as never, '2026-12-10T10:00:00Z');
    assert.ok(patch, `transition to ${step.status}`);
    stored = { ...stored, ...patch };
  }
  return stored;
}

test('DEL-01: only an approved Delivery provider covering the areas can be contracted, never twice', () => {
  const base = { supplierCompanyId: 'S', provider, deliveryCategoryId: DELIVERY, serviceAreas: ['Amman'], feePerLeg: 5, feePayer: 'customer' };
  assert.equal(contractProblem(base, []), '');
  assert.match(contractProblem({ ...base, provider: { ...provider, status: 'pending' } }, []), /approved company in the Delivery category/);
  assert.match(contractProblem({ ...base, provider: { ...provider, serviceCategoryId: '7' } }, []), /Delivery category/, 'Transport & Setup is not Delivery');
  assert.match(contractProblem({ ...base, serviceAreas: ['Irbid'] }, []), /does not cover Irbid/);
  assert.match(contractProblem(base, [contract]), /already exists/);
  assert.match(contractProblem({ ...base, deliveryCategoryId: null }, []), /Delivery category/, 'no category id read = never eligible');
});

test('CART-08: zero stays zero, unknown stays unknown, supplier-paid fees never reach the customer', () => {
  assert.deepEqual(customerDeliveryCharge([quoteLeg(contract)]), 0);
  assert.equal(customerDeliveryCharge([quoteLeg({ ...contract, feePerLeg: null })]), null);
  // Delivery fee payer decision: no payer on the contract means the customer pays.
  assert.equal(customerDeliveryCharge([quoteLeg({ ...contract, feePerLeg: 2, feePayer: null })]), 2);
  assert.equal(customerDeliveryCharge([quoteLeg(null)]), null);
  assert.equal(customerDeliveryCharge([quoteLeg({ ...contract, feePerLeg: 4.5 }), quoteLeg({ ...contract, feePerLeg: 3, feePayer: 'supplier' })]), 4.5);
});

test('DEL-01 + REV-09: an order shipment holds only orderId, runs the full cycle and then verifies the delivery review', () => {
  const order: ShipmentSource = { type: 'order', id: 'O1', supplierCompanyId: 'S', customerId: 'C', status: 'confirmed', dropoff: home };
  const k = contractFor([contract], 'S', 'Amman');
  assert.equal(shipmentProblem(order, 'delivery', k, []), '');
  assert.match(shipmentProblem({ ...order, status: 'placed' }, 'delivery', k, []), /cannot be requested/, 'not before supplier acceptance');
  assert.match(shipmentProblem(order, 'return', k, []), /does not support a return leg/);
  const row = buildShipment(order, 'delivery', k!, place, quoteLeg(k), '2026-12-10T09:00:00Z', 'SH-1');
  assert.equal('rentalId' in row, false);
  assert.match(shipmentProblem(order, 'delivery', k, [{ ...row, id: 'x' }]), /already exists/, 'no duplicate leg');
  assert.equal(qualifyingDeliveryShipment([{ ...row, id: 'sh1' }], 'P', new Set(['O1']), new Set()), null, 'not delivered yet');
  const done = walk(row, 'sh1');
  assert.equal(qualifyingDeliveryShipment([done], 'P', new Set(['O1']), new Set()), 'sh1');
  assert.equal(qualifyingDeliveryShipment([done], 'P', new Set(['O9']), new Set()), null, 'another customer');
});

test('DEL-02: a rental gets a delivery leg after approval and a return leg after hand-over, each with only rentalId', () => {
  const rental: ShipmentSource = { type: 'rental', id: 'R1', supplierCompanyId: 'S', customerId: 'C', status: 'approved', dropoff: home };
  assert.match(shipmentProblem(rental, 'return', contract, []), /cannot be requested/, 'no return before delivery');
  const out = buildShipment(rental, 'delivery', contract, place, quoteLeg(contract), 'now', 'SH-2');
  walk(out, 'sh2');
  const back = { ...rental, status: 'delivered' };
  assert.equal(shipmentProblem(back, 'return', contract, [{ ...out, id: 'sh2' }]), '');
  const ret = buildShipment(back, 'return', contract, place, quoteLeg(contract), 'now', 'SH-3');
  assert.equal('orderId' in ret, false);
  assert.deepEqual([ret['pickup'], ret['dropoff']], [home, place], 'the return goes from the customer back to the supplier');
  assert.equal(qualifyingDeliveryShipment([walk(ret, 'sh3')], 'P', new Set(), new Set(['R1'])), 'sh3');
});

test('DEL-02: confirmed service bookings can have an optional scheduled return leg', () => {
  const booking: ShipmentSource = { type: 'booking', id: 'B7', supplierCompanyId: 'S', customerId: 'C', status: 'confirmed', dropoff: home };
  assert.equal(shipmentProblem(booking, 'delivery', contract, []), '');
  assert.equal(shipmentProblem(booking, 'return', contract, []), '');
  const scheduled = '2026-12-12T22:00:00.000Z';
  const returnProviderContract = { ...contract, deliveryProviderCompanyId: 'P2', feePerLeg: 6 };
  const back = buildShipment(booking, 'return', returnProviderContract, place, quoteLeg(returnProviderContract, { sourceType: 'booking', legType: 'return' }), '2026-12-10T09:00:00.000Z', 'SH-B7-R', null, scheduled);
  assert.equal(back['sourceType'], 'booking');
  assert.equal(back['bookingId'], 'B7');
  assert.equal(back['legType'], 'return');
  assert.equal(back['scheduledPickupAt'], scheduled);
  assert.equal(back['feePayer'], 'supplier', 'the service provider pays for return collection');
  assert.equal(back['deliveryProviderCompanyId'], 'P2', 'return collection can use a separately selected delivery company');
  assert.deepEqual([back['pickup'], back['dropoff']], [home, place]);
  assert.match(shipmentProblem(booking, 'return', contract, [{ ...back, id: 'return-1' }]), /already exists for this booking/);
});

test('service booking delivery fees have separate payers: customer outbound, provider return', () => {
  const contractWithSupplierPaidTerms = { ...contract, feePerLeg: 8, feePayer: 'supplier' as const };
  const delivery = quoteLeg(contractWithSupplierPaidTerms, { sourceType: 'booking', legType: 'delivery' });
  const returnCollection = quoteLeg(contractWithSupplierPaidTerms, { sourceType: 'booking', legType: 'return' });
  assert.ok(delivery.quoteStatus === 'quoted' && delivery.feePayer === 'customer' && delivery.customerCharge === 8);
  assert.ok(returnCollection.quoteStatus === 'quoted' && returnCollection.feePayer === 'supplier' && returnCollection.customerCharge === 0);
  assert.equal(customerDeliveryCharge([delivery, returnCollection]), 8, 'only the outbound fee reaches the customer');
});

test('legacy rows holding both ids, or no recordType, are never contracts or shipments', () => {
  assert.equal(normalizeContract({ id: '1', status: 'active', supplierCompanyId: 10, deliveryProviderCompanyId: 20 }), null);
  assert.equal(qualifyingDeliveryShipment([{ id: '5', status: 'delivered', orderId: '5004', rentalId: '7004', deliveryProviderCompanyId: 20 }], '20', new Set(['5004']), new Set(['7004'])), null);
});

test('Delivery fee payer: carrier cost stays apart from the customer charge; legs are quoted independently', () => {
  const supplierPaid = quoteLeg({ ...contract, feePerLeg: 6, feePayer: 'supplier' });
  assert.ok(supplierPaid.quoteStatus === 'quoted' && supplierPaid.carrierCost === 6 && supplierPaid.customerCharge === 0);
  const free = quoteLeg({ ...contract, feePerLeg: 0, feePayer: 'customer' });
  assert.ok(free.quoteStatus === 'quoted' && free.customerCharge === 0, 'confirmed zero = free delivery');
  const outbound = quoteLeg({ ...contract, feePerLeg: 5, feePayer: null });
  const returnLeg = quoteLeg({ ...contract, feePerLeg: null });
  assert.equal(customerDeliveryCharge([outbound]), 5);
  assert.equal(customerDeliveryCharge([outbound, returnLeg]), null, 'a pending return fee is unknown, not zero');
  const serviceReturnPending = quoteLeg({ ...contract, feePerLeg: null }, { sourceType: 'booking', legType: 'return' });
  assert.equal(serviceReturnPending.feePayer, 'supplier');
  assert.equal(customerDeliveryCharge([outbound, serviceReturnPending]), 5, 'unknown supplier-paid service return fee does not block customer payment');
});

test('a shipment requested again after a failed or cancelled one gets its own number', () => {
  assert.equal(nextShipmentNumber('SH-O12-D', []), 'SH-O12-D', 'the first shipment keeps the plain number');
  const failed = { recordType: 'shipment', shipmentNumber: 'SH-O12-D', status: 'failed' };
  assert.equal(nextShipmentNumber('SH-O12-D', [failed]), 'SH-O12-D2');
  const cancelled = { recordType: 'shipment', shipmentNumber: 'SH-O12-D2', status: 'cancelled' };
  assert.equal(nextShipmentNumber('SH-O12-D', [failed, cancelled]), 'SH-O12-D3');
  const otherLeg = { recordType: 'shipment', shipmentNumber: 'SH-O12-R', status: 'failed' };
  assert.equal(nextShipmentNumber('SH-O12-D', [otherLeg]), 'SH-O12-D', 'another leg does not change the number');
});
