import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agreementText, buildSignature, sha256Hex, signatureMatches, signatureProblem } from './rental-agreement';

const rental = { id: 'r1', rentalNumber: 'RNT-1', customerId: 'u1', companyId: 'c1', productSnapshot: { name: 'Chair' }, quantity: 10, period: { startDate: '2027-01-01', endDate: '2027-01-03' }, pricing: { total: 60, currency: 'JOD', deposit: 20, lateFeePerDay: 5 } };

test('the agreement text is deterministic and states money with 3 decimals', () => {
  const a = agreementText(rental, 'Royal');
  assert.equal(a, agreementText(rental, 'Royal'));
  assert.match(a, /Total: 60\.000 JOD/);
  assert.match(a, /simulated/);
  assert.match(agreementText({ ...rental, pricing: undefined }, 'Royal'), /not stated/);
});

test('SHA-256 is the standard digest', async () => {
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('signing needs consent and the account name; signed or closed rentals are refused', () => {
  assert.equal(signatureProblem('  Lina  Haddad ', 'lina haddad', true, null, 'approved'), '');
  assert.match(signatureProblem('Lina Haddad', 'Lina Haddad', false, null, 'approved'), /Tick/);
  assert.match(signatureProblem('Someone Else', 'Lina Haddad', true, null, 'approved'), /exactly/);
  assert.match(signatureProblem('Li', 'Li', true, null, 'approved'), /full name/);
  assert.match(signatureProblem('Lina Haddad', 'Lina Haddad', true, null, 'cancelled'), /no longer/);
});

test('a signature matches its text and detects a changed agreement', async () => {
  const text = agreementText(rental, 'Royal');
  const sig = await buildSignature(text, 'Lina Haddad', 'u1', '2026-12-09T10:00:00Z');
  assert.equal(sig.method, 'typed-name');
  assert.equal(await signatureMatches(sig, text), true);
  assert.equal(await signatureMatches(sig, agreementText({ ...rental, quantity: 11 }, 'Royal')), false);
  assert.equal(signatureProblem('Lina Haddad', 'Lina Haddad', true, sig, 'approved'), 'This agreement is already signed.');
});
