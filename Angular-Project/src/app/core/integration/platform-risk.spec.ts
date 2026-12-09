import assert from 'node:assert/strict';
import test from 'node:test';
import { platformRisks, riskCounts, riskPrompt } from './platform-risk';

const now = new Date('2026-12-09T12:00:00Z');

test('RISK-1: late delivery, overdue return and failed payment are found', () => {
  const r = platformRisks([
    { id: '1', label: 'ORD-1', kind: 'order', status: 'shipped', deliveryDate: '2026-12-05' },
    { id: '2', label: 'REN-2', kind: 'rental', status: 'delivered', endDate: '2026-12-08' },
    { id: '3', label: 'ORD-3', kind: 'order', status: 'placed', paymentStatus: 'failed' },
    { id: '4', label: 'ORD-4', kind: 'order', status: 'delivered', deliveryDate: '2026-12-01' },
  ], [], [], now);
  assert.deepEqual(r.map((x) => x.code), ['late-delivery', 'overdue-return', 'payment-failed']);
  assert.match(r[0].reason, /4 day/);
});

test('RISK-2: unconfirmed requests are flagged only when they are close', () => {
  const r = platformRisks([
    { id: '1', label: 'ORD-1', kind: 'order', status: 'placed', deliveryDate: '2026-12-11' },
    { id: '2', label: 'ORD-2', kind: 'order', status: 'placed', deliveryDate: '2026-12-30' },
    { id: '3', label: 'REN-3', kind: 'rental', status: 'pending', date: '2026-12-10' },
  ], [
    { id: 'b1', bookingNumber: 'BK-1', status: 'pending', schedule: { date: '2026-12-08' } },
    { id: 'b2', status: 'pending', schedule: { date: '2027-01-20' } },
    { id: 'b3', status: 'confirmed', schedule: { date: '2026-12-10' } },
  ], [], now);
  assert.deepEqual(r.map((x) => `${x.code}:${x.id}:${x.level}`), ['booking-unconfirmed-soon:b1:high', 'unconfirmed-soon:3:medium', 'unconfirmed-soon:1:medium']);
});

test('RISK-3: shipments with open exceptions or waiting too long; resolved ones are ignored', () => {
  const r = platformRisks([], [], [
    { recordType: 'shipment', id: 's1', shipmentNumber: 'SH-1', status: 'in_transit', exception: { reason: 'Road closed', resolved: false } },
    { recordType: 'shipment', id: 's2', status: 'in_transit', exception: { reason: 'Late', resolved: true } },
    { recordType: 'shipment', id: 's3', status: 'pending', createdAt: '2026-12-06T08:00:00Z' },
    { recordType: 'shipment', id: 's4', status: 'pending', createdAt: '2026-12-09T08:00:00Z' },
    { recordType: 'contract', id: 'c1', status: 'pending' },
  ], now);
  assert.deepEqual(r.map((x) => `${x.code}:${x.id}`), ['delivery-exception:s1', 'shipment-waiting:s3']);
});

test('RISK-4: a missing date is "needs verification", never guessed; counts and prompt', () => {
  const r = platformRisks([{ id: '1', label: 'ORD-1', kind: 'order', status: 'confirmed' }], [{ id: 'b', status: 'pending', schedule: null }], [], now);
  assert.deepEqual(r.map((x) => `${x.code}:${x.level}`), ['missing-date:low', 'missing-date:low']);
  assert.deepEqual(riskCounts(r), { high: 0, medium: 0, low: 2 });
  const p = riskPrompt(r);
  assert.match(p, /Do not add risks/);
  assert.match(p, /ORD-1/);
});
