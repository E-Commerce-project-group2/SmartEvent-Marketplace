import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { QuoteRequest } from '../../features/customer/events/models/quote-request.model';
import type { EventModel } from '../../features/customer/events/models/event.model';
import { buildSupplierQuote, eventBookingDetails, canQuoteProblem, quoteDraftErrors, quoteTotal, rfqSummary, rfqsForSupplier, supplierStatus, SupplierQuoteValidationError } from './supplier-rfq';

// Isolated fixture: nothing is read from or written to MockAPI.
const NOW = Date.parse('2027-03-01T12:00:00Z');
const base = (over: Partial<QuoteRequest> = {}): QuoteRequest => ({
  id: '3', eventId: '12', customerId: '2', supplierIds: ['1', '3'], status: 'open', acceptedQuoteId: null,
  createdAt: '2027-03-01T08:00:00Z', expiresAt: '2027-03-04T08:00:00Z', quotes: [],
  items: [
    { itemId: 'r1', name: 'Banquet Chair', quantity: 100, unit: 'item', notes: null },
    { itemId: 'r2', name: 'Round Table', quantity: 12, unit: 'item', notes: null },
  ],
  ...over,
});
const buy = (itemId: string, offeredQuantity: number, unitPrice: number) => ({ itemId, offeredQuantity, unitPrice, kind: 'purchase' as const, productId: `p-${itemId}` });
const draft = { lines: [buy('r1', 100, 2), buy('r2', 12, 6)], terms: '50% deposit', validUntil: '2027-03-03T12:00:00Z' };

test('RFQ-S1: a supplier sees only requests sent to it', () => {
  const list = rfqsForSupplier([base(), base({ id: '4', supplierIds: ['9'] })], '1');
  assert.deepEqual(list.map((r) => r.id), ['3']);
  assert.match(canQuoteProblem(base({ supplierIds: ['9'] }), '1', NOW), /not sent to your company/);
});

test('RFQ-S2: first quote is version 1 with server-side totals computed in TypeScript', () => {
  const q = buildSupplierQuote(base(), '1', draft, new Date(NOW));
  assert.equal(q.version, 1);
  assert.equal(q.currency, 'JOD');
  assert.equal(quoteTotal(q), 272);
  assert.equal(q.revisionRequest, null);
});

test('RFQ-S3: a revision becomes a new version, the old one stays unchanged', () => {
  const v1 = buildSupplierQuote(base(), '1', draft, new Date(NOW));
  const asked = base({ quotes: [{ ...v1, revisionRequest: { requestedBy: '2', message: 'Lower please', requestedAt: '2027-03-01T13:00:00Z' } }] });
  assert.equal(supplierStatus(asked, '1', NOW), 'revision-requested');
  const v2 = buildSupplierQuote(asked, '1', { ...draft, lines: [buy('r1', 100, 1.8)] }, new Date(NOW));
  assert.equal(v2.version, 2);
  assert.notEqual(v2.id, v1.id);
  assert.equal(supplierStatus({ ...asked, quotes: [...asked.quotes, v2] }, '1', NOW), 'quoted');
});

test('RFQ-S4: a quote built here meets every condition of the customer-side check (QuoteRequestService.canRespond)', () => {
  const future = base({ expiresAt: '2099-01-01T00:00:00Z' });
  const q = buildSupplierQuote(future, '1', { ...draft, validUntil: '2098-01-01T00:00:00Z' });
  assert.equal(q.rfqId, future.id);
  assert.ok(future.supplierIds.includes(q.companyId));
  assert.ok(Number.isInteger(q.version) && q.version >= 1);
  assert.equal(q.currency, 'JOD');
  assert.ok(Date.parse(q.validUntil) > Date.now());
  assert.equal(q.revisionRequest, null);
  assert.ok(q.items.length && q.items.every((i) => future.items.some((r) => r.itemId === i.itemId) && Number.isInteger(i.offeredQuantity) && i.offeredQuantity >= 1 && i.unitPrice >= 0));
});

test('RFQ-S5: invalid drafts are refused', () => {
  const e = quoteDraftErrors(base(), { lines: [{ itemId: 'r1', offeredQuantity: 101, unitPrice: -1 }], terms: '', validUntil: '2027-03-05T00:00:00Z' }, NOW);
  assert.ok(e['qty-r1'] && e['price-r1'] && e['terms'] && e['validUntil']);
  assert.ok(quoteDraftErrors(base(), { ...draft, lines: [{ itemId: 'zz', offeredQuantity: 1, unitPrice: 1 }] }, NOW)['lines']);
  assert.ok(quoteDraftErrors(base(), { ...draft, lines: [{ itemId: 'r1', offeredQuantity: 0, unitPrice: 1 }] }, NOW)['lines']);
});

test('RFQ-S6: no quote after award, close or expiry', () => {
  const v1 = buildSupplierQuote(base(), '1', draft, new Date(NOW));
  const awarded = base({ status: 'awarded', acceptedQuoteId: v1.id, quotes: [v1] });
  assert.equal(supplierStatus(awarded, '1', NOW), 'awarded-to-you');
  assert.equal(supplierStatus(awarded, '3', NOW), 'awarded-other');
  assert.throws(() => buildSupplierQuote(awarded, '3', draft, new Date(NOW)), /already been awarded/);
  assert.throws(() => buildSupplierQuote(base({ status: 'closed' }), '1', draft, new Date(NOW)), /closed/);
  assert.equal(supplierStatus(base(), '1', Date.parse('2027-03-05T00:00:00Z')), 'expired');
});

test('RFQ-S7: admin summary counts invited, responders and open revisions', () => {
  const v1 = buildSupplierQuote(base(), '1', draft, new Date(NOW));
  const s = rfqSummary(base({ quotes: [{ ...v1, revisionRequest: { requestedBy: '2', message: 'x', requestedAt: 'y' } }] }), NOW);
  assert.deepEqual(s, { invited: 2, responded: 1, versions: 1, openRevisions: 1, state: 'open' });
  assert.equal(rfqSummary(base(), Date.parse('2027-03-05T00:00:00Z')).state, 'expired');
});

test('RFQ-S8: the linked event supplies current booking details and reports every missing field', () => {
  const event = {
    type: 'Conference', date: '2027-03-10', startTime: '09:00', endTime: '11:00', attendees: 120,
    venue: { mode: 'own', bookingId: null, address: 'Conference Centre, Amman' },
  } as EventModel;
  assert.deepEqual(eventBookingDetails(event), {
    details: {
      eventType: 'Conference', schedule: { date: '2027-03-10', startTime: '09:00', endTime: '11:00' },
      guests: 120, location: { address: 'Conference Centre, Amman', city: 'Amman' },
    },
    missing: [],
  });

  const incomplete = { ...event, endTime: '', attendees: 0, venue: { ...event.venue, address: 'Conference Centre' } };
  assert.deepEqual(eventBookingDetails(incomplete).missing, ['End time', 'Guest count', 'Venue city']);
  assert.equal(eventBookingDetails(event, { address: 'Other venue', city: 'Irbid' }).details.location.address, event.venue.address);
  assert.equal(eventBookingDetails(incomplete, { address: 'Conference Centre', city: 'Irbid' }).details.location.city, 'Irbid');
});

test('RFQ-S9: a revision rejects field errors without modifying the previous offer', () => {
  const v1 = buildSupplierQuote(base(), '1', draft, new Date(NOW));
  const request = base({ quotes: [v1] });
  const invalid = { ...draft, lines: [buy('r1', NaN, NaN)], deliveryFee: -1, validUntil: '2027-03-01T11:59:00Z' };
  assert.throws(() => buildSupplierQuote(request, '1', invalid, new Date(NOW)), (error: unknown) => {
    return error instanceof SupplierQuoteValidationError
      && ['qty-r1', 'price-r1', 'deliveryFee', 'validUntil'].every((key) => !!error.fields[key]);
  });
  assert.equal(request.quotes.length, 1);
  assert.equal(request.quotes[0].version, 1);
  assert.ok(quoteDraftErrors(request, { ...draft, validUntil: '2027-03-05T00:00:00Z' }, NOW)['validUntil']);
});
