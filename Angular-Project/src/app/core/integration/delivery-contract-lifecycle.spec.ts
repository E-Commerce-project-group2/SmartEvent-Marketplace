import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contractFor, contractForProvider, contractProblem, contractTransition, normalizeContract } from './delivery-cycle';
import type { DeliveryContract } from './delivery-cycle';
import { contractAttention, deliveryReport, openExceptions } from './delivery-report';

// Isolated fixture: nothing is read from or written to MockAPI.
const NOW = new Date('2026-12-09T10:00:00Z');
const proposed = normalizeContract({ id: 'K1', recordType: 'contract', supplierCompanyId: 'S', deliveryProviderCompanyId: 'P', status: 'proposed', serviceAreas: ['Amman'], feePerLeg: 3, feePayer: 'customer', createdAt: '2026-12-01T00:00:00Z' })!;
const active: DeliveryContract = { ...proposed, status: 'active' };

test('DEL-C1: a proposal is not used for shipments until the provider accepts', () => {
  assert.equal(proposed.status, 'proposed');
  assert.equal(contractFor([proposed], 'S', 'Amman'), null);
  assert.equal(contractFor([active], 'S', 'Amman')?.id, 'K1');
});

test('DEL-C5 (Phase 1): contractForProvider never crosses to a different provider than asked', () => {
  const otherProvider: DeliveryContract = { ...active, id: 'K2', deliveryProviderCompanyId: 'Q' };
  assert.equal(contractForProvider([active, otherProvider], 'S', 'P', 'Amman')?.id, 'K1');
  assert.equal(contractForProvider([active, otherProvider], 'S', 'P', 'Zarqa'), null, 'the governorate still has to be covered');
  assert.equal(contractForProvider([otherProvider], 'S', 'P', 'Amman'), null, 'a contract with a different provider is never returned');
  assert.equal(contractForProvider([{ ...active, status: 'ended' }], 'S', 'P', 'Amman'), null, 'an ended contract is never reused');
});

test('DEL-C2: only the provider accepts or declines, only the supplier withdraws', () => {
  assert.deepEqual(contractTransition(proposed, 'provider', 'accept', '', NOW), { status: 'active', respondedAt: NOW.toISOString() });
  assert.equal(contractTransition(proposed, 'provider', 'decline', '', NOW).status, 'declined');
  assert.equal(contractTransition(proposed, 'supplier', 'withdraw', '', NOW).status, 'withdrawn');
  assert.throws(() => contractTransition(proposed, 'supplier', 'accept'), /Only the delivery provider/);
  assert.throws(() => contractTransition(proposed, 'provider', 'withdraw'), /Only the supplier/);
  assert.throws(() => contractTransition(active, 'provider', 'accept'), /no longer waiting/);
});

test('DEL-C3: either party ends an active contract, with a reason', () => {
  const end = contractTransition(active, 'provider', 'end', 'Fleet reduced', NOW);
  assert.deepEqual(end, { status: 'ended', endedAt: NOW.toISOString(), endedBy: 'provider', endReason: 'Fleet reduced' });
  assert.throws(() => contractTransition(active, 'supplier', 'end', '  '), /reason/);
  assert.throws(() => contractTransition(proposed, 'supplier', 'end', 'x'), /Only an active contract/);
});

test('DEL-C4: no second proposal while one is waiting; old active-only records still read', () => {
  const provider = { id: 'P', status: 'approved', companyType: 'service_provider', serviceCategoryId: '15', serviceAreas: ['Amman'] };
  const input = { supplierCompanyId: 'S', provider, deliveryCategoryId: '15', serviceAreas: ['Amman'], feePerLeg: 3, feePayer: 'customer' };
  assert.match(contractProblem(input, [proposed]), /already exists/);
  assert.equal(contractProblem(input, [{ ...proposed, status: 'declined' }]), '');
  assert.equal(normalizeContract({ ...active, status: 'active' })?.status, 'active');
  assert.equal(normalizeContract({ ...active, status: 'weird' }), null);
});

test('DEL-R1: report counts legs, statuses, exceptions; unquoted fees are not 0', () => {
  const rows = [
    { recordType: 'contract', id: 'K1' },
    { recordType: 'shipment', id: '1', contractId: 'K1', legType: 'delivery', status: 'delivered', deliveryFee: 3, quoteStatus: 'quoted', exception: null },
    { recordType: 'shipment', id: '2', contractId: 'K1', legType: 'return', status: 'in_transit', deliveryFee: null, quoteStatus: 'pending', exception: { code: 'late', reason: 'Traffic', reportedAt: '2026-12-08', resolved: false } },
    { recordType: 'shipment', id: '3', contractId: 'K1', legType: 'delivery', status: 'failed', deliveryFee: 2.5, exception: { code: 'x', reason: 'y', reportedAt: '2026-12-07', resolved: true } },
  ];
  const r = deliveryReport(rows);
  assert.equal(r.shipments, 3);
  assert.equal(r.deliveryLegs, 2);
  assert.equal(r.returnLegs, 1);
  assert.equal(r.open, 1);
  assert.equal(r.delivered, 1);
  assert.equal(r.failed, 1);
  assert.equal(r.quotedFees, 5.5);
  assert.equal(r.unquotedLegs, 1);
  assert.equal(r.openExceptions, 1);
  assert.equal(r.resolvedExceptions, 1);
  assert.deepEqual(openExceptions(rows).map((s) => s['id']), ['2']);
});

test('DEL-R2: attention lists stale proposals and unused active contracts', () => {
  const unusedActive: DeliveryContract = { ...active, id: 'K2' };
  const a = contractAttention([proposed, active, unusedActive], [{ recordType: 'shipment', contractId: 'K1' }], NOW.getTime());
  assert.deepEqual(a.stale.map((c) => c.id), ['K1']);
  assert.deepEqual(a.unused.map((c) => c.id), ['K2']);
});

// ---- DFD SP21: delivery legs for a service provider's confirmed bookings ----
import { buildShipment, governorateOfCity, quoteLeg, shipmentProblem } from './delivery-cycle';
import { listShipmentsForBooking, listShipmentsForOrder, listShipmentsForRental, normalizeDeliveryShipment } from '../../members/dana/delivery/delivery-rules';
import type { ShipmentSource } from './delivery-cycle';

const bookingSource: ShipmentSource = { type: 'booking', id: 'B7', supplierCompanyId: 'S', customerId: 'C', status: 'confirmed', dropoff: { name: 'Lina', phone: '0790000000', address: 'Hall 2', city: 'Amman' } };

test('SP21-1: a confirmed booking gets one delivery leg, never a return leg', () => {
  assert.equal(shipmentProblem(bookingSource, 'delivery', active, []), '');
  assert.match(shipmentProblem({ ...bookingSource, status: 'pending' }, 'delivery', active, []), /cannot be requested/);
  assert.match(shipmentProblem(bookingSource, 'return', active, []), /Only a rental has a return leg/);
  assert.match(shipmentProblem(bookingSource, 'delivery', proposed, []), /No active delivery contract/);
  assert.match(shipmentProblem(bookingSource, 'delivery', active, [{ recordType: 'shipment', bookingId: 'B7', legType: 'delivery', status: 'pending' }]), /already exists for this booking/);
});

test('SP21-2: the shipment holds only bookingId and is read back by Dana\'s rules', () => {
  const pickup = { name: 'Decor Co', phone: '0780000000', address: 'Workshop', city: 'Amman' };
  const row = buildShipment(bookingSource, 'delivery', active, pickup, quoteLeg(active), '2026-12-09T10:00:00Z', 'SH-BB7-D');
  assert.equal(row['bookingId'], 'B7');
  assert.equal('orderId' in row || 'rentalId' in row, false);
  assert.equal(row['sourceType'], 'booking');
  const saved = { ...row, id: '99' };
  const s = normalizeDeliveryShipment(saved);
  assert.equal(s?.bookingId, 'B7');
  assert.equal(listShipmentsForBooking([saved], 'B7').length, 1);
  assert.equal(listShipmentsForOrder([saved], 'B7').length, 0);
  assert.equal(listShipmentsForRental([saved], 'B7').length, 0);
  assert.equal(normalizeDeliveryShipment({ ...saved, sourceType: 'booking', bookingId: '' }), null);
});

test('SP21-3: the governorate comes from the city only when it is a governorate name', () => {
  assert.equal(governorateOfCity(' amman ', ['Amman', 'Zarqa']), 'Amman');
  assert.equal(governorateOfCity('Sweifieh', ['Amman', 'Zarqa']), '');
});
