import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBudgetLedger, rentalMoney } from './event-budget-ledger';
import type { LedgerInput } from './event-budget-ledger';

// The browser test: a purchase of 24 JOD and a rental of 24 JOD plus a 7 JOD refundable deposit, both from accepted quotes.
const BUDGET = 500;
const buyQuote = { label: 'Quotation q3-1-v1', currency: 'JOD', items: [{ subtotal: 24, kind: 'purchase' }], rfqId: '3', quoteId: 'q3-1-v1' };
const rentQuote = { label: 'Quotation q4-1-v1', currency: 'JOD', items: [{ subtotal: 24, kind: 'rental' }], rfqId: '4', quoteId: 'q4-1-v1' };
const buyLink = { rfqId: '3', acceptedQuoteId: 'q3-1-v1' };
const rentLink = { rfqId: '4', acceptedQuoteId: 'q4-1-v1' };
const paidIn = (amount: number, refunds: number[] = []) => ({ status: refunds.length ? 'partially_refunded' : 'paid', currency: 'JOD', amount, refunds: refunds.map((a) => ({ amount: a })) });
const order = (over: object = {}) => ({ label: 'Order ORD-1', status: 'confirmed', payment: paidIn(24), ...buyLink, ...over });
const rental = (over: object = {}) => ({
  label: 'Rental RNT-1', status: 'pending', pricing: { total: 31, currency: 'JOD', deposit: 7, depositStatus: null as string | null }, ...rentLink, ...over,
});
const paidRental = (over: object = {}, refunds: number[] = [], depositStatus = 'held') =>
  rental({ status: 'delivered', payment: paidIn(31, refunds), pricing: { total: 31, currency: 'JOD', deposit: 7, depositStatus }, ...over });
const ledger = (over: Partial<LedgerInput>) => buildBudgetLedger({ budgetJod: BUDGET, orders: [], rentals: [], bookings: [], acceptedQuotes: [buyQuote, rentQuote], ...over });
const nums = (l: ReturnType<typeof buildBudgetLedger>) => ({ paid: l.paid, confirmed: l.confirmed, quoted: l.quoted, estimated: l.estimated, deposit: l.deposit.held, remaining: l.remaining });

test('RFQ-L1: accepted quotes with no order or rental yet are commitments (48)', () => {
  assert.deepEqual(nums(ledger({})), { paid: 0, confirmed: 0, quoted: 48, estimated: 0, deposit: 0, remaining: 452 });
});

test('RFQ-L2: a paid purchase moves 24 from Accepted quotations to Paid and stays visible as history', () => {
  const l = ledger({ orders: [order()] });
  assert.deepEqual(nums(l), { paid: 24, confirmed: 0, quoted: 24, estimated: 0, deposit: 0, remaining: 452 });
  assert.deepEqual(l.quoteHistory, [{ label: buyQuote.label, amount: 24, reason: 'order-counted' }]);
});

test('RFQ-L3: a rental request is pending, an approved one is committed; neither is paid, and the deposit is not part of the 24', () => {
  const requested = ledger({ orders: [order()], rentals: [rental()] });
  assert.deepEqual(nums(requested), { paid: 24, confirmed: 0, quoted: 0, estimated: 24, deposit: 0, remaining: 476 });
  assert.equal(requested.remainingIfAllAccepted, 452);
  const approved = ledger({ orders: [order()], rentals: [rental({ status: 'approved' })] });
  assert.deepEqual(nums(approved), { paid: 24, confirmed: 24, quoted: 0, estimated: 0, deposit: 0, remaining: 452 });
  assert.equal(approved.outstanding, 24);
  assert.deepEqual(approved.quoteHistory.map((h) => h.reason), ['order-counted', 'rental-counted']);
});

test('RFQ-L4 (the reported bug): both paid, rental with a 7 deposit = 48 spent, 7 held separately, no quote left', () => {
  const l = ledger({ orders: [order()], rentals: [paidRental()] });
  assert.deepEqual(nums(l), { paid: 48, confirmed: 0, quoted: 0, estimated: 0, deposit: 7, remaining: 452 });
  assert.deepEqual(l.deposit.lines, [{ label: 'Rental RNT-1', amount: 7 }]);
  assert.deepEqual(l.lines.paid, [{ label: 'Order ORD-1', amount: 24 }, { label: 'Rental RNT-1', amount: 24 }]);
  assert.equal(l.quoteHistory.length, 2);
});

test('RFQ-L5: the deposit refund at return does not reduce spending again; a deduction for late fees or damage stays spending', () => {
  const clean = ledger({ orders: [order()], rentals: [paidRental({}, [7], 'refunded')] });
  assert.deepEqual(nums(clean), { paid: 48, confirmed: 0, quoted: 0, estimated: 0, deposit: 0, remaining: 452 });
  const deducted = ledger({ orders: [order()], rentals: [paidRental({}, [4], 'partially_refunded')] }); // 3 kept for a late fee
  assert.deepEqual(nums(deducted), { paid: 51, confirmed: 0, quoted: 0, estimated: 0, deposit: 0, remaining: 449 });
  const forfeited = ledger({ orders: [order()], rentals: [paidRental({}, [], 'forfeited')] });
  assert.deepEqual(nums(forfeited), { paid: 55, confirmed: 0, quoted: 0, estimated: 0, deposit: 0, remaining: 445 });
  // an early return refunds part of the rental while the deposit is still held
  assert.deepEqual(rentalMoney(paidRental({}, [5])), { spent: 19, held: 7 });
});

test('RFQ-L6: cancellation and refunds: nothing is counted twice and the quote does not come back', () => {
  const cancelled = ledger({ orders: [order()], rentals: [paidRental({ status: 'cancelled', payment: { ...paidIn(31, [31]), status: 'refunded' } }, [], 'refunded')] });
  assert.deepEqual(nums(cancelled), { paid: 24, confirmed: 0, quoted: 0, estimated: 0, deposit: 0, remaining: 476 });
  const refundedOrder = ledger({ orders: [order({ status: 'cancelled', payment: { ...paidIn(24, [24]), status: 'refunded' } })], rentals: [] });
  assert.deepEqual(nums(refundedOrder), { paid: 0, confirmed: 0, quoted: 24, estimated: 0, deposit: 0, remaining: 476 });
  const partRefund = ledger({ orders: [order({ payment: paidIn(24, [10]) })] });
  assert.equal(partRefund.paid, 14);
  // a cancelled request that was never paid is not counted, and its quote stays as history rather than becoming a commitment again
  const unpaid = ledger({ orders: [order()], rentals: [rental({ status: 'rejected' })] });
  assert.deepEqual(nums(unpaid), { paid: 24, confirmed: 0, quoted: 0, estimated: 0, deposit: 0, remaining: 476 });
  assert.equal(unpaid.quoteHistory[1].reason, 'rental-closed');
});

test('RFQ-L7: refresh rebuilds the same numbers from the saved records, in any order', () => {
  const input: LedgerInput = { budgetJod: BUDGET, orders: [order()], rentals: [paidRental()], bookings: [], acceptedQuotes: [buyQuote, rentQuote] };
  const first = buildBudgetLedger(input);
  const reloaded = buildBudgetLedger(JSON.parse(JSON.stringify(input)));
  assert.deepEqual(reloaded, first);
  assert.deepEqual(nums(buildBudgetLedger({ ...input, acceptedQuotes: [rentQuote, buyQuote] })), nums(first));
});

test('RFQ-L8: unrelated records and records that match only one id never suppress a quote', () => {
  const lookalikes = [
    {}, { rfqId: '3' }, { acceptedQuoteId: 'q3-1-v1' }, { rfqId: '9', acceptedQuoteId: 'q3-1-v1' }, { rfqId: '3', acceptedQuoteId: 'other' },
    { rfqId: null, acceptedQuoteId: null }, { rfqId: '4', acceptedQuoteId: 'q4-1-v1' } /* the other quote's link: wrong kind of record for the purchase */,
  ];
  for (const link of lookalikes) {
    const l = buildBudgetLedger({ budgetJod: BUDGET, orders: [order({ rfqId: undefined, acceptedQuoteId: undefined, ...link })], rentals: [], bookings: [], acceptedQuotes: [buyQuote] });
    assert.equal(l.quoted, 24, JSON.stringify(link));
    assert.equal(l.paid, 24, 'the unrelated order is still its own spending');
    assert.deepEqual(l.quoteHistory, [], JSON.stringify(link));
  }
  const rentals = [{}, { rfqId: '4' }, { acceptedQuoteId: 'q4-1-v1' }, { rfqId: '4', acceptedQuoteId: 'q3-1-v1' }];
  for (const link of rentals) {
    const l = buildBudgetLedger({ budgetJod: BUDGET, orders: [], rentals: [rental({ rfqId: undefined, acceptedQuoteId: undefined, ...link })], bookings: [], acceptedQuotes: [rentQuote] });
    assert.equal(l.quoted, 24, JSON.stringify(link));
    assert.equal(l.estimated, 24, 'the unrelated rental request is still its own pending cost');
  }
  // an order with the right ids does not cover a rental quote, and a rental does not cover a purchase quote
  assert.equal(buildBudgetLedger({ budgetJod: BUDGET, orders: [order({ ...rentLink })], rentals: [], bookings: [], acceptedQuotes: [rentQuote] }).quoted, 24);
  assert.equal(buildBudgetLedger({ budgetJod: BUDGET, orders: [], rentals: [paidRental({ ...buyLink })], bookings: [], acceptedQuotes: [buyQuote] }).quoted, 24);
});

test('RFQ-L9: a mixed quote is counted once: the part nobody represents yet stays a commitment; the delivery fee follows the first line', () => {
  const mixed = { label: 'Quotation mixed', currency: 'JOD', items: [{ subtotal: 24, kind: 'purchase' }, { subtotal: 24, kind: 'rental' }], deliveryFee: 5, rfqId: '7', quoteId: 'q7' };
  const link = { rfqId: '7', acceptedQuoteId: 'q7' };
  const only = buildBudgetLedger({ budgetJod: BUDGET, orders: [order({ ...link, payment: paidIn(29) })], rentals: [], bookings: [], acceptedQuotes: [mixed] });
  assert.deepEqual([only.paid, only.quoted], [29, 24], 'order (24 + 5 delivery) counted, the rental part still quoted');
  const both = buildBudgetLedger({ budgetJod: BUDGET, orders: [order({ ...link, payment: paidIn(29) })], rentals: [paidRental({ ...link })], bookings: [], acceptedQuotes: [mixed] });
  assert.deepEqual([both.paid, both.quoted, both.deposit.held, both.quoteHistory[0].amount], [53, 0, 7, 53]);
  // with the service part booked too, nothing is double counted
  const withService = { ...mixed, items: [...mixed.items, { subtotal: 100, kind: 'service' }] };
  const booked = buildBudgetLedger({ budgetJod: BUDGET, orders: [order({ ...link, payment: paidIn(29) })], rentals: [paidRental({ ...link })],
    bookings: [{ label: 'Photo', status: 'pending', pricing: { total: 100, currency: 'JOD' }, ...link }], acceptedQuotes: [withService] });
  assert.deepEqual([booked.paid, booked.estimated, booked.quoted, booked.deposit.held], [53, 100, 0, 7]);
});

test('RFQ-L10: a text-only quote (no line kinds) is covered by any linked transaction; existing booking behaviour is unchanged', () => {
  const legacy = { label: 'Quotation old', currency: 'JOD', items: [{ subtotal: 24 }], rfqId: '3', quoteId: 'q3-1-v1' };
  assert.equal(buildBudgetLedger({ budgetJod: BUDGET, orders: [order()], rentals: [], bookings: [], acceptedQuotes: [legacy] }).quoted, 0);
  const b = buildBudgetLedger({ budgetJod: BUDGET, orders: [], rentals: [], acceptedQuotes: [legacy], bookings: [{ label: 'B', status: 'pending', pricing: { total: 24, currency: 'JOD' }, ...buyLink }] });
  assert.deepEqual([b.quoted, b.estimated, b.quoteHistory[0].reason], [0, 24, 'booking-counted']);
});

test('RFQ-L11: an unpaid rental with no saved price, or in another currency, is listed as unknown, never counted as 0', () => {
  const l = ledger({ rentals: [rental({ pricing: null }), rental({ label: 'Rental USD', pricing: { total: 31, currency: 'USD', deposit: 7 } })] });
  assert.deepEqual(l.unknown, ['Rental RNT-1', 'Rental USD']);
  assert.equal(buildBudgetLedger({ budgetJod: BUDGET, orders: [], bookings: [], acceptedQuotes: [], rentals: [paidRental({ payment: { ...paidIn(31), currency: 'USD' } })] }).unknown.length, 1);
});
