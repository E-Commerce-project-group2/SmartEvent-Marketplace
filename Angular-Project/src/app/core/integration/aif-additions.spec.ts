// AIF additions of 2026-12-11: inventory unit notes (23), team messages (26), package suggestions (12), background removal workflow (10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unitPlace, withUnitNote } from '../services/unit-codes';
import { keepUnitNotes } from '../services/product-record';
import { teamThread } from '../../features/customer/events/components/event-team-messages/event-team-messages.rules';
import { suggestPackage } from '../../features/ai/package-suggest';
import { fillWorkflow } from '../ai/services/ai-image-generation.service';
import type { CommentModel } from '../../features/customer/events/models/comment.model';
import type { AiService } from '../ai/services/ai.service';

const tracking = { prefix: 'CH', first: 1, count: 3 };
test('AIF-23 unit place: a rental wins, then the unit note, then the storage place', () => {
  const codes = ['CH-0001', 'CH-0002', 'CH-0003'];
  const first = codes[0]!;
  const t = withUnitNote({ ...tracking, location: 'Warehouse A' }, first, { location: 'Truck 2', condition: 'Scratch' }, '2026-12-11T00:00:00Z');
  assert.equal(unitPlace(t, first, 'R9'), 'With the customer (rental R9)');
  assert.equal(unitPlace(t, first, null), 'Truck 2');
  assert.equal(unitPlace(t, codes[1]!, null), 'Warehouse A');
  assert.equal(unitPlace({ ...tracking }, codes[1]!, null), 'Not recorded');
  assert.deepEqual(t.units?.[first], { location: 'Truck 2', condition: 'Scratch', updatedAt: '2026-12-11T00:00:00Z' });
  assert.equal(withUnitNote(t, first, { location: ' ', condition: '' }).units, undefined, 'blank values remove the note');
  assert.throws(() => withUnitNote(t, 'XX-9999', { location: 'a', condition: '' }), /outside the range/);
  assert.equal(withUnitNote(t, codes[1]!, { location: 'x'.repeat(500), condition: '' }).units?.[codes[1]!]?.location?.length, 120);
});

test('AIF-23 product form: changing the code range keeps the storage place and the notes of codes that still exist', () => {
  const old = withUnitNote(withUnitNote({ ...tracking, location: 'Store' }, 'CH-0001', { location: 'Shelf 1', condition: '' }), 'CH-0003', { location: 'Shelf 3', condition: '' });
  const next = keepUnitNotes({ prefix: 'CH', first: 1, count: 2 }, old);
  assert.equal(next.location, 'Store');
  assert.deepEqual(Object.keys(next.units ?? {}), ['CH-0001']);
  assert.deepEqual(keepUnitNotes({ prefix: 'CH', first: 1, count: 2 }, null), { prefix: 'CH', first: 1, count: 2 });
});

test('AIF-26 team thread: only published messages of this event, oldest first', () => {
  const m = (id: string, targetId: string, createdAt: string, status: 'published' | 'hidden' = 'published', targetType: CommentModel['targetType'] = 'event'): CommentModel => ({
    id, targetType, targetId, userId: 'u', authorName: 'A', authorRole: 'owner', parentId: null, body: id, reactions: { like: [], love: [] }, status, createdAt, editedAt: null,
  });
  const rows = [m('b', 'e1', '2026-12-02'), m('a', 'e1', '2026-12-01'), m('x', 'e2', '2026-12-01'), m('h', 'e1', '2026-12-03', 'hidden'), m('p', 'e1', '2026-12-01', 'published', 'product')];
  assert.deepEqual(teamThread(rows, 'e1').map((r) => r.id), ['a', 'b']);
});

test('AIF-12 package suggestion: only own product ids are kept, duplicates merge, prices are never asked of the model', async () => {
  let asked = '';
  const fake = {
    security: { clean: (t: string) => t, untrusted: (_: string, t: string) => t },
    structured: async (r: { system: string; user: string }) => {
      asked = r.system + r.user;
      return { name: ' Wedding set ', description: 'Chairs and a stage for a garden wedding. Rent for one day.', items: [{ id: 'P1', quantity: 100 }, { id: 'P1', quantity: 20 }, { id: 'P2', quantity: 1 }, { id: 'S7', quantity: 1 }] };
    },
  } as unknown as AiService;
  const s = await suggestPackage(fake, { type: 'wedding', guests: 120, requirements: '' }, [{ id: '1', name: 'Chair', category: 'Chairs' }, { id: '2', name: 'Stage', category: 'Stages' }], [{ id: '7', name: 'DJ', kind: 'service', price: 200, unit: 'event' }]);
  assert.equal(s.name, 'Wedding set');
  assert.deepEqual(s.items, [{ productId: '1', quantity: 120 }, { productId: '2', quantity: 1 }]);
  assert.deepEqual(s.services.map((x) => x.id), ['7']);
  assert.match(asked, /Do not mention prices/);
  await assert.rejects(() => suggestPackage(fake, { type: 'wedding', guests: 10, requirements: '' }, [{ id: '1', name: 'Chair', category: 'Chairs' }]), /at least two/);
});

test('AIF-10 background removal workflow: uses ComfyUI\'s own nodes and fills every placeholder', () => {
  const template = JSON.parse(readFileSync('public/ai/workflows/product-cutout.json', 'utf8'));
  const filled = fillWorkflow(template, { IMAGE: 'in.jpg', PREFIX: 'p', BGMODEL: 'birefnet.safetensors' }) as Record<string, { class_type: string; inputs: Record<string, unknown> }>;
  assert.deepEqual(Object.values(filled).map((n) => n.class_type), ['LoadImage', 'LoadBackgroundRemovalModel', 'RemoveBackground', 'InvertMask', 'JoinImageWithAlpha', 'SaveImage']);
  assert.equal(filled['model']!.inputs['bg_removal_name'], 'birefnet.safetensors');
  assert.doesNotMatch(JSON.stringify(filled), /%[A-Z]+%/);
});

// AIF-25 / AIF-26 / AIF-28: event team, tasks and milestone reminders
import { addMember, canTickTask, changeRole, everyone, removeMember, sortTasks, taskProblem, taskProgress } from '../../features/customer/events/components/event-team/event-team.rules';
import { eventMilestones } from '../services/event-milestones';
import type { EventModel, EventTask } from '../../features/customer/events/models/event.model';

const ev = (over: Partial<EventModel> = {}): EventModel => ({
  id: 'e1', userId: 'owner', name: 'Gala', type: 'Conference', date: '2027-03-20', startTime: '09:00', endTime: '17:00', attendees: 100,
  venue: { mode: 'undecided', bookingId: null, address: '' }, description: '', budget: { total: 0, currency: 'JOD', allocations: [] },
  requirements: [], schedule: [], tasks: [], team: [{ userId: 'owner', role: 'owner' }], status: 'planning', createdAt: '', ...over,
});

test('AIF-26: only the owner invites, nobody twice, and removing a person unassigns their open tasks', () => {
  const e = ev();
  const team = addMember(e, 'owner', { id: 'u2', name: 'Lina' }, 'editor');
  assert.deepEqual(team.at(-1), { userId: 'u2', role: 'editor', name: 'Lina' });
  assert.throws(() => addMember(e, 'u2', { id: 'u3', name: 'X' }, 'viewer'), /Only the event owner/);
  assert.throws(() => addMember({ ...e, team }, 'owner', { id: 'u2', name: 'Lina' }, 'viewer'), /already/);
  assert.throws(() => addMember(e, 'owner', { id: 'owner', name: 'Me' }, 'viewer'), /already/);
  const withRole = changeRole({ ...e, team }, 'owner', 'u2', 'viewer');
  assert.equal(withRole.find((m) => m.userId === 'u2')?.role, 'viewer');
  assert.throws(() => changeRole({ ...e, team }, 'owner', 'owner', 'viewer'), /owner role/);
  const tasks: EventTask[] = [{ id: 't1', title: 'Chairs', assigneeUserId: 'u2', dueDate: '', status: 'open' }, { id: 't2', title: 'Hall', assigneeUserId: 'u2', dueDate: '', status: 'done' }];
  const after = removeMember({ ...e, team, tasks }, 'owner', 'u2');
  assert.deepEqual([after.team.length, after.tasks[0].assigneeUserId, after.tasks[1].assigneeUserId], [1, '', 'u2']);
  assert.deepEqual(everyone({ ...e, team }).map((m) => m.role), ['owner', 'editor']);
});

test('AIF-25: task checks, who may tick a task, progress and order', () => {
  const e = ev({ team: [{ userId: 'owner', role: 'owner' }, { userId: 'v', role: 'viewer' }] });
  assert.equal(taskProblem(e, { title: ' ', assigneeUserId: '', dueDate: '' }), 'Enter what needs to be done.');
  assert.equal(taskProblem(e, { title: 'Book DJ', assigneeUserId: 'stranger', dueDate: '' }), 'Choose someone from the event team.');
  assert.equal(taskProblem(e, { title: 'Book DJ', assigneeUserId: 'v', dueDate: '2027-03-01' }), '');
  const mine: EventTask = { id: 'a', title: 'A', assigneeUserId: 'v', dueDate: '2027-03-01', status: 'open' };
  const other: EventTask = { ...mine, id: 'b', assigneeUserId: 'owner' };
  assert.deepEqual([canTickTask('viewer', 'v', mine), canTickTask('viewer', 'v', other), canTickTask('editor', 'x', other), canTickTask(null, 'v', mine)], [true, false, true, false]);
  const list: EventTask[] = [{ ...mine, id: '1', status: 'done' }, { ...mine, id: '2', dueDate: '' }, { ...mine, id: '3', dueDate: '2027-02-01' }];
  assert.deepEqual(taskProgress(list, '2027-02-10'), { total: 3, done: 1, overdue: 1, pct: 33 });
  assert.deepEqual(sortTasks(list).map((t) => t.id), ['3', '2', '1']);
  assert.equal(taskProgress([], '2027-02-10').pct, null);
});

test('AIF-28: an event gives the day reminder, a one-week check while requirements are open, and the member\'s own task due dates', () => {
  const e = ev({
    requirements: [{ id: 'r', label: 'Chairs', category: 'Equipment', quantity: 10, status: 'open', notes: '' }],
    tasks: [{ id: 't', title: 'Confirm menu', assigneeUserId: 'u2', dueDate: '2027-03-10', status: 'open' },
      { id: 'x', title: 'Done one', assigneeUserId: 'u2', dueDate: '2027-03-11', status: 'done' }],
  });
  const forU2 = eventMilestones(e, 'u2');
  assert.deepEqual(forU2.map((r) => [r.type, r.date]), [['event_upcoming', '2027-03-20'], ['event_milestone', '2027-03-13'], ['task_due', '2027-03-10']]);
  assert.match(forU2[1].message ?? '', /1 requirements still have no supplier\. Check on 2027-03-13\.$/);
  assert.deepEqual(eventMilestones({ ...e, requirements: [] }, 'owner').map((r) => r.type), ['event_upcoming']);
});

// AIF-30: event outcomes from stored records only
import { eventOutcomes } from './post-event-analytics';

test('AIF-30: supplier performance, booking efficiency, the customer\'s reviews and issues come from the records', () => {
  const sup = { id: 'c1', name: 'Hall Co' };
  const links = {
    orders: [{ id: 'o1', name: 'Chairs', status: 'delivered', supplier: sup, delivery: { method: 'delivery', scheduledOn: '2027-03-01', completedOn: '2027-03-02' } }],
    rentals: [{ id: 'r1', name: 'Screen', status: 'returned', supplier: sup, delivery: { method: 'pickup', returnOn: '2027-03-05', returnedOn: '2027-03-05' } }],
    bookings: [{ id: 'b1', name: 'DJ', status: 'cancelled', supplier: { id: 'c2', name: 'Sound Co' } }],
  };
  const e = ev({ status: 'completed', requirements: [{ id: 'q', label: 'Stage', category: 'Equipment', quantity: 1, status: 'open', notes: '' }, { id: 'q2', label: 'Chairs', category: 'Equipment', quantity: 1, status: 'done', notes: '' }],
    tasks: [{ id: 't', title: 'Pay hall', assigneeUserId: '', dueDate: '2027-03-01', status: 'open' }] });
  const reviews = [{ rating: 2, title: 'Late', status: 'published', sourceRef: { refId: 'o1' } }, { rating: 5, title: 'Great', status: 'published', sourceRef: { refId: 'r1' } },
    { rating: 4, title: 'Other event', status: 'published', sourceRef: { refId: 'zz' } }, { rating: 1, title: 'Hidden', status: 'hidden', sourceRef: { refId: 'r1' } }];
  const o = eventOutcomes(e, links, reviews, '2027-03-10');
  assert.deepEqual(o.suppliers.find((s) => s.id === 'c1'), { id: 'c1', name: 'Hall Co', records: 2, completed: 2, cancelled: 0, late: 1, rating: 3.5, reviews: 2 });
  assert.deepEqual(o.efficiency, { records: 3, completed: 2, cancelled: 1, completedPct: 67, requirementsLinkedPct: 50 });
  assert.deepEqual([o.feedback.count, o.feedback.average], [2, 3.5]);
  assert.deepEqual(o.issues, ['Chairs: late delivery (Hall Co)', 'DJ: cancelled (Sound Co)', 'Requirements without a supplier: Stage', 'Tasks left open after their due date: Pay hall', 'Low rating (2/5): Chairs']);
});
