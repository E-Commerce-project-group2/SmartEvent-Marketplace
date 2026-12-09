import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerConcept, latestConcept, shareConcept } from './concept-exchange';

test('SP38-1: provider shares, customer asks for a revision, provider shares v2, customer approves; history is kept', () => {
  let r = shareConcept([], 'confirmed', 'Gold and white floral arch with warm lights.', 'https://cdn.example.com/a.png', 'p1', 't1');
  assert.equal(r.problem, '');
  assert.match(shareConcept(r.concepts, 'confirmed', 'Another idea for the hall.', '', 'p1', 't2').problem, /Wait for the customer/);
  r = answerConcept(r.concepts, 'revise', 'Less gold, more green.', 't2');
  assert.equal(latestConcept(r.concepts)!.status, 'revision_requested');
  r = shareConcept(r.concepts, 'confirmed', 'White and green floral arch with warm lights.', '', 'p1', 't3');
  r = answerConcept(r.concepts, 'approve', '', 't4');
  assert.deepEqual(r.concepts.map((c) => [c.version, c.status]), [[1, 'revision_requested'], [2, 'approved']]);
  assert.match(shareConcept(r.concepts, 'confirmed', 'A third concept text.', '', 'p1', 't5').problem, /already approved/);
});

test('SP38-2: only accepted bookings, https image addresses, and a reason for a revision', () => {
  assert.match(shareConcept([], 'pending', 'A valid concept text.', '', 'p', 't').problem, /accepted bookings/);
  assert.match(shareConcept([], 'confirmed', 'A valid concept text.', 'data:image/png;base64,AAAA', 'p', 't').problem, /https/);
  const r = shareConcept([], 'confirmed', 'A valid concept text.', '', 'p', 't');
  assert.match(answerConcept(r.concepts, 'revise', '', 't').problem, /what should change/);
  assert.match(answerConcept([], 'approve', '', 't').problem, /no concept waiting/);
});
