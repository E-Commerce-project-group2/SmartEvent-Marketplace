import assert from 'node:assert/strict';
import { test } from 'node:test';
import { triage } from './support-triage';

test('TRI-1: topics in English and Arabic, other when nothing matches', () => {
  assert.equal(triage('Refund please', '').topic, 'payment');
  assert.equal(triage('', 'السائق تأخر عن موعد التوصيل').topic, 'delivery');
  assert.equal(triage('My booking', 'I want to cancel').topic, 'order');
  assert.equal(triage('لا أستطيع الدخول إلى حسابي', '').topic, 'account');
  assert.equal(triage('Hello', 'Nice site').topic, 'other');
});

test('TRI-2: urgent words raise the priority', () => {
  assert.equal(triage('Urgent', 'chairs broken').priority, 'high');
  assert.equal(triage('', 'عاجل جداً').priority, 'high');
  assert.equal(triage('Question', 'When do you open?').priority, 'normal');
});
