import assert from 'node:assert/strict';
import { test } from 'node:test';
import { optionalEventQueryParams } from './services-event-links';

test('service navigation preserves a selected event id in its query params', () => {
  assert.deepEqual(optionalEventQueryParams('event-42'), { eventId: 'event-42' });
});

test('service navigation without a selected event omits event query params', () => {
  assert.equal(optionalEventQueryParams(null), null);
  assert.equal(optionalEventQueryParams('   '), null);
});

test('service navigation trims an event id read from a URL', () => {
  assert.deepEqual(optionalEventQueryParams(' event-42 '), { eventId: 'event-42' });
});
