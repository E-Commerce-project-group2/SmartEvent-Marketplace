import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getEventRole } from '../../features/customer/events/event.helpers';

// C19: event collaboration membership (Marwa's helper, read only). These checks run in the browser: MockAPI does not enforce them.
const event = { id: 'e1', userId: 'owner', team: [{ userId: 'ed', role: 'editor' }, { userId: 'vw', role: 'viewer' }, { userId: 'odd', role: 'admin' }] } as never;

test('C19-1: owner, editor and viewer are recognised; anyone else is not a member', () => {
  assert.equal(getEventRole(event, 'owner'), 'owner');
  assert.equal(getEventRole(event, 'ed'), 'editor');
  assert.equal(getEventRole(event, 'vw'), 'viewer');
  assert.equal(getEventRole(event, 'stranger'), null);
  assert.equal(getEventRole(event, 'odd'), null, 'an unknown role stored in the team gives no access');
});
