import '@angular/compiler';
import { Injector } from '@angular/core';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { of, throwError } from 'rxjs';
import { OrderService } from '../../features/customer/cart/order.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import type { EventModel } from '../../features/customer/events/models/event.model';
import { CommentService } from '../../features/customer/events/services/comment.service';
import { EventService } from '../../features/customer/events/services/event.service';
import { QuoteRequestService } from '../../features/customer/events/services/quote-request.service';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import { NotificationService } from '../data/notification.service';
import { BookingService } from '../services/booking.service';
import type { AiService } from '../ai/services/ai.service';
import { EventAiAccessService } from './event-ai-access.service';
import { buildReviewFacts, cleanReview, runPlanReview } from './event-plan-review';
import type { ReviewRecord } from './event-plan-review';
import { checkDraft, cleanDraft, planPermissions, runTeamPlan } from './event-team-plan';

const TODAY = '2026-12-11';
const baseEvent = (over: Partial<EventModel> = {}): EventModel => ({
  id: 'e1', userId: 'owner', name: 'Ahmad Wedding', type: 'Wedding', date: '2027-01-20', startTime: '18:00', endTime: '23:00', attendees: 120,
  venue: { mode: 'own', bookingId: null, address: 'Amman' }, description: '',
  budget: { total: 5000, currency: 'JOD', allocations: [{ category: 'Catering', planned: 2000 }, { category: 'Decor', planned: 1500 }] },
  requirements: [{ id: 'r1', label: 'Chairs', category: 'Chairs', quantity: 120, status: 'open', notes: '' }],
  schedule: [{ id: 's1', start: '18:00', end: '19:00', title: 'Welcome', speaker: '', kind: 'session' }],
  tasks: [{ id: 't1', title: 'Book DJ', assigneeUserId: '', dueDate: '2026-12-01', status: 'open' }, { id: 't2', title: 'Send invites', assigneeUserId: 'owner', dueDate: '', status: 'done' }],
  team: [{ userId: 'owner', role: 'owner', name: 'Owner' }, { userId: 'ed', role: 'editor', name: 'Edith' }, { userId: 'vw', role: 'viewer', name: 'Victor' }],
  status: 'planning', createdAt: '2026-11-01T00:00:00Z', ...over,
});

// ---- AIF-25 review facts: everything shown comes from the saved records ------------------------------------------------
const records: ReviewRecord[] = [
  { kind: 'booking', label: 'DJ', status: 'confirmed', supplier: 'Sound Co', payment: 'paid', amountJod: 300 },
  { kind: 'booking', label: 'Hall', status: 'pending', supplier: 'Hall Co', payment: 'unpaid', amountJod: 900 },
  { kind: 'order', label: 'Order 7', status: 'placed', supplier: 'Sound Co', payment: 'unpaid', amountJod: null },
];

test('AIF-25 facts: statuses, payments, allocations and progress are counted from the records, and gaps are listed as missing', () => {
  const f = buildReviewFacts({ event: baseEvent(), records, ledger: null, unavailable: [], today: TODAY });
  assert.deepEqual(f.bookings.byStatus, { confirmed: 1, pending: 1 });
  assert.deepEqual(f.bookings.suppliers, ['Sound Co', 'Hall Co']);
  assert.equal(f.payments.paid, 1);
  assert.equal(f.payments.unpaid, 2);
  assert.equal(f.budget.allocated, 3500);
  assert.equal(f.budget.unallocated, 1500);
  assert.equal(f.tasks.pct, 50);
  assert.equal(f.tasks.overdue, 1);
  assert.equal(f.tasks.unassigned, 1);
  assert.ok(f.missing.some((m) => /budget ledger/.test(m)));
  const empty = buildReviewFacts({ event: baseEvent({ tasks: [], schedule: [], requirements: [] }), records: [], ledger: null, unavailable: ['orders'], today: TODAY });
  assert.ok(empty.missing.some((m) => /No tasks/.test(m)) && empty.missing.some((m) => /No schedule/.test(m)) && empty.missing.some((m) => /orders could not be loaded/.test(m)));
  assert.equal(empty.tasks.pct, null);
});

function fakeAi(answer: unknown, log: { authorized: number; asked: { user: string; system: string }[] } = { authorized: 0, asked: [] }, fail = false) {
  return {
    ai: {
      authorized: async () => { log.authorized++; },
      security: { untrusted: (_: string, t: string) => t },
      structured: async (r: { user: string; system: string }) => { log.asked.push(r); if (fail) throw new Error('The local AI server is not running.'); return answer; },
    } as unknown as AiService,
    log,
  };
}

test('AIF-25 review tool: calls the shared AI service with the selected event only, orders by priority, keeps missing data visible', async () => {
  const facts = buildReviewFacts({ event: baseEvent(), records, ledger: null, unavailable: [], today: TODAY });
  const { ai, log } = fakeAi({ summary: 'Mostly on track.', gaps: [{ area: 'tasks', issue: 'A task is overdue', action: 'Assign Book DJ', priority: 'low' }, { area: 'payments', issue: 'Hall unpaid', action: 'Pay the hall', priority: 'high' }], nextSteps: [{ step: 'Pay the hall', priority: 'high' }], cannotDetermine: [] });
  const review = await runPlanReview(ai, facts);
  assert.equal(log.authorized, 1);
  assert.equal(log.asked.length, 1);
  assert.match(log.asked[0]!.user, /Ahmad Wedding/);
  assert.match(log.asked[0]!.system, /ONLY the saved facts/);
  assert.deepEqual(review.gaps.map((g) => g.priority), ['high', 'low']);
  assert.ok(review.cannotDetermine.length > 0, 'what the records cannot show is added in code');
  assert.throws(() => cleanReview({ summary: '', gaps: [], nextSteps: [], cannotDetermine: [] }, facts), /empty/);
});

test('AIF-25 review tool: an unavailable AI service is an explicit failure, never an empty or invented review', async () => {
  const facts = buildReviewFacts({ event: baseEvent(), records: [], ledger: null, unavailable: [], today: TODAY });
  await assert.rejects(runPlanReview(fakeAi(null, undefined, true).ai, facts), /not running/);
});

// ---- AIF-26 draft rules --------------------------------------------------------------------------------------------------
test('AIF-26 draft: assignees come from the roster only, dates stay inside today..event date, duplicates and an empty answer are refused', () => {
  const e = baseEvent();
  const d = cleanDraft({ tasks: [
    { title: 'Confirm catering', assigneeId: 'ed', dueDate: '2027-01-10' },
    { title: 'Print signs', assigneeId: 'ghost', dueDate: '2030-01-01' },
    { title: 'book dj', assigneeId: 'none', dueDate: '' },
    { title: 'Test sound', assigneeId: 'none', dueDate: '2020-01-01' },
  ], message: ' Hello team ' }, e, TODAY);
  assert.deepEqual(d.tasks.map((t) => [t.title, t.assigneeUserId, t.dueDate]), [['Confirm catering', 'ed', '2027-01-10'], ['Print signs', '', ''], ['Test sound', '', '']]);
  assert.equal(d.message, 'Hello team');
  assert.throws(() => cleanDraft({ tasks: [{ title: 'Book DJ', assigneeId: 'none', dueDate: '' }] }, e, TODAY), /No new tasks/);
  // an owner-only roster: everything stays unassigned or goes to the owner
  const solo = baseEvent({ team: [{ userId: 'owner', role: 'owner' }] });
  assert.equal(cleanDraft({ tasks: [{ title: 'X', assigneeId: 'ed', dueDate: '' }] }, solo, TODAY).tasks[0]!.assigneeUserId, '');
});

test('AIF-26 edited draft is re-checked: someone outside the roster, a past date or a date after the event are flagged', () => {
  const e = baseEvent();
  const draft = { message: '', tasks: [
    { key: 'a', title: 'Ok', assigneeUserId: 'vw', dueDate: '2027-01-01' },
    { key: 'b', title: 'Bad person', assigneeUserId: 'stranger', dueDate: '' },
    { key: 'c', title: 'Late', assigneeUserId: '', dueDate: '2027-02-01' },
    { key: 'd', title: 'Past', assigneeUserId: '', dueDate: '2026-01-01' },
    { key: 'e', title: '  ', assigneeUserId: '', dueDate: '' },
  ] };
  const c = checkDraft(e, draft, TODAY);
  assert.deepEqual(Object.keys(c.tasks).sort(), ['b', 'c', 'd', 'e']);
  assert.equal(c.ok, false);
  assert.equal(checkDraft(e, { message: '', tasks: [draft.tasks[0]!] }, TODAY).ok, true);
  assert.deepEqual(planPermissions('viewer'), { tasks: false, message: true });
  assert.deepEqual(planPermissions(null), { tasks: false, message: false });
});

test('AIF-26 team plan tool: calls the shared AI service with the selected event and roster, and creates a draft only (no write)', async () => {
  const { ai, log } = fakeAi({ tasks: [{ title: 'Confirm catering', assigneeId: 'ed', dueDate: '2027-01-10' }], message: 'Kickoff Monday' });
  const draft = await runTeamPlan(ai, baseEvent(), TODAY);
  assert.equal(log.authorized, 1);
  assert.match(log.asked[0]!.user, /"roster"/);
  assert.match(log.asked[0]!.user, /Edith/);
  assert.doesNotMatch(log.asked[0]!.user, /"email"/);
  assert.equal(draft.tasks.length, 1);
  await assert.rejects(runTeamPlan(fakeAi(null, undefined, true).ai, baseEvent(), TODAY), /not running/);
});

// ---- access and writes ----------------------------------------------------------------------------------------------------
function setup(user: { id: string; role: string; status?: string } | null, stored: EventModel = baseEvent()) {
  const calls = { orders: 0, bookings: 0, updates: [] as EventModel[], comments: [] as { targetId: string; body: string }[], notes: [] as string[] };
  let current = structuredClone(stored);
  const injector = Injector.create({ providers: [
    { provide: EventAiAccessService, useClass: EventAiAccessService, deps: [] },
    { provide: AuthService, useValue: { user: () => (user ? { status: 'active', name: 'Me', ...user } : null) } },
    { provide: EventService, useValue: {
      getEvent: (id: string) => (id === current.id ? of(structuredClone(current)) : throwError(() => new Error('404'))),
      updateEvent: (e: EventModel) => { calls.updates.push(e); current = structuredClone(e); return of(e); },
    } },
    { provide: CommentService, useValue: { getComments: () => of([]), createComment: (c: { targetId: string; body: string }) => { calls.comments.push(c); return of(c); } } },
    { provide: NotificationService, useValue: { notifyUser: async (u: string) => { calls.notes.push(u); return true; } } },
    { provide: OrderService, useValue: { getByEvent: async () => { calls.orders++; return []; } } },
    { provide: RentalService, useValue: { getByEvent: async () => [] } },
    { provide: BookingService, useValue: { getByEvent: async () => { calls.bookings++; return []; } } },
    { provide: QuoteRequestService, useValue: { list: () => of([]) } },
    { provide: CompanyService, useValue: { findBySlugOrId: async () => null } },
  ] });
  return { svc: injector.get(EventAiAccessService), calls, change: (e: EventModel) => { current = structuredClone(e); } };
}

const goodDraft = { message: 'Kickoff Monday', tasks: [{ key: 'k1', title: 'Confirm catering', assigneeUserId: 'ed', dueDate: '2027-01-10' }] };

test('access: owner and collaborators open the event; an unrelated customer, a non-customer and a missing event get the same refusal', async () => {
  for (const id of ['owner', 'ed', 'vw']) assert.equal((await setup({ id, role: 'customer' }).svc.open('e1')).event.id, 'e1');
  const refusals = [];
  for (const user of [{ id: 'stranger', role: 'customer' }, null, { id: 'owner', role: 'company' }, { id: 'owner', role: 'customer', status: 'suspended' }]) {
    refusals.push(await setup(user).svc.open('e1').then(() => 'opened', (e: Error) => e.message));
  }
  assert.ok(refusals.every((r) => r !== 'opened'));
  assert.equal(refusals[0], await setup({ id: 'stranger', role: 'customer' }).svc.open('nope').then(() => 'opened', (e: Error) => e.message));
});

test('access: only the owner review includes bookings, orders, rentals and payments; a collaborator gets none of them', async () => {
  const owner = setup({ id: 'owner', role: 'customer' });
  const ownerInput = await owner.svc.reviewInput(await owner.svc.open('e1'));
  assert.equal(owner.calls.orders, 1);
  assert.equal(ownerInput.unavailable.length, 0);
  const member = setup({ id: 'ed', role: 'customer' });
  const input = await member.svc.reviewInput(await member.svc.open('e1'));
  assert.equal(member.calls.orders + member.calls.bookings, 0);
  assert.match(input.unavailable[0]!, /only the event owner/);
  assert.ok(buildReviewFacts(input).missing.some((m) => /only the event owner/.test(m)), 'shown as missing, not as an empty list');
});

test('AIF-26 save: confirmed tasks go to the selected event, the assignee is told, the message is posted with the same event id', async () => {
  const { svc, calls } = setup({ id: 'ed', role: 'customer' });
  const out = await svc.applyTeamPlan('e1', goodDraft, { saveTasks: true, sendMessage: true });
  assert.equal(calls.updates.length, 1);
  assert.equal(calls.updates[0]!.id, 'e1');
  assert.deepEqual(calls.updates[0]!.tasks.map((t) => t.title), ['Book DJ', 'Send invites', 'Confirm catering']);
  assert.deepEqual(calls.notes, [], 'a person assigned to themselves is not notified');
  assert.equal(calls.comments[0]!.targetId, 'e1');
  assert.equal(out.savedTasks, 1);
  assert.equal(out.messageSent, true);
  const owner = setup({ id: 'owner', role: 'customer' });
  await owner.svc.applyTeamPlan('e1', goodDraft, { saveTasks: true, sendMessage: false });
  assert.deepEqual(owner.calls.notes, ['ed']);
  assert.equal(owner.calls.comments.length, 0);
});

test('AIF-26 save refuses without writing: viewer, unrelated customer, access removed after the preview, assignee who left, nothing selected', async () => {
  const viewer = setup({ id: 'vw', role: 'customer' });
  await assert.rejects(viewer.svc.applyTeamPlan('e1', goodDraft, { saveTasks: true, sendMessage: false }), /owner or an editor/);
  const stranger = setup({ id: 'stranger', role: 'customer' });
  await assert.rejects(stranger.svc.applyTeamPlan('e1', goodDraft, { saveTasks: true, sendMessage: true }), /unavailable to your account/);
  const removed = setup({ id: 'ed', role: 'customer' });
  removed.change(baseEvent({ team: [{ userId: 'owner', role: 'owner' }] })); // the editor was removed after the preview was shown
  await assert.rejects(removed.svc.applyTeamPlan('e1', goodDraft, { saveTasks: true, sendMessage: true }), /unavailable to your account/);
  const left = setup({ id: 'owner', role: 'customer' });
  left.change(baseEvent({ team: [{ userId: 'owner', role: 'owner' }] })); // the assignee left the roster
  await assert.rejects(left.svc.applyTeamPlan('e1', goodDraft, { saveTasks: true, sendMessage: false }), /no longer fits/);
  const none = setup({ id: 'owner', role: 'customer' });
  await assert.rejects(none.svc.applyTeamPlan('e1', goodDraft, { saveTasks: false, sendMessage: false }), /Nothing is selected/);
  for (const s of [viewer, stranger, removed, left, none]) assert.deepEqual([s.calls.updates.length, s.calls.comments.length, s.calls.notes.length], [0, 0, 0]);
  // a viewer may still write a team message (a member), but cannot save tasks
  const msg = setup({ id: 'vw', role: 'customer' });
  assert.equal((await msg.svc.applyTeamPlan('e1', goodDraft, { saveTasks: false, sendMessage: true })).messageSent, true);
  assert.equal(msg.calls.updates.length, 0);
});

test('Event Details keeps no inline Tasks, Event team or Team messages panels, still lists the AI tools and still notifies a schedule change', () => {
  const dir = `${process.cwd()}/src/app/features/customer/events/pages/event-details/`;
  const html = readFileSync(`${dir}event-details.component.html`, 'utf8');
  const ts = readFileSync(`${dir}event-details.component.ts`, 'utf8');
  assert.doesNotMatch(html, /app-event-tasks|app-event-team|app-event-team-messages/);
  assert.match(html, /workspace-tools/);
  assert.match(html, /'design'\]/);
  assert.match(ts, /tellTeamScheduleChanged\(updatedEvent\)/);
  assert.match(ts, /'event_updated', 'Schedule changed'/);
});
