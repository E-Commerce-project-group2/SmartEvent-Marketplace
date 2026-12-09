import '@angular/compiler';
import { Injector } from '@angular/core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommentService } from '../../features/customer/events/services/comment.service';
import { ENSEMBLE_REVIEW_LINKS } from '../../members/nada/team-integrations';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import { NADA_MOCK_API } from '../services/nada-mock-api';
import { ReviewService } from '../services/review.service';

/** Scenario 08: publish, hide, restore and delete a review; the stored aggregate always equals the published reviews. */
function setup(role: 'customer' | 'admin', purchase: { type: 'order'; refId: string } | null) {
  const rows = new Map<string, Record<string, unknown>>([
    ['r0', { id: 'r0', targetType: 'product', targetId: 'p1', companyId: 'c1', userId: 'u0', rating: 2, status: 'published' }],
  ]);
  let next = 1;
  const ratings: { average: number; count: number }[] = [];
  const api = {
    list: async (_r: string, q: Record<string, string>) => [...rows.values()].filter((x) => Object.entries(q).every(([k, v]) => String(x[k]) === v)),
    get: async (_r: string, id: string) => rows.get(id) ?? null,
    create: async (_r: string, body: Record<string, unknown>) => { const id = `r${next++}`; rows.set(id, { ...body, id }); return rows.get(id); },
    update: async (_r: string, id: string, patch: Record<string, unknown>) => { rows.set(id, { ...rows.get(id), ...patch }); return rows.get(id); },
    remove: async (_r: string, id: string) => { rows.delete(id); },
  };
  let user = { id: 'u1', role };
  const injector = Injector.create({ providers: [
    { provide: ReviewService, useClass: ReviewService, deps: [] },
    { provide: NADA_MOCK_API, useValue: api },
    { provide: AuthService, useValue: { user: () => user, hasRole: (r: string[]) => r.includes(user.role) } },
    { provide: CompanyService, useValue: {} },
    { provide: CommentService, useValue: {} },
    { provide: ENSEMBLE_REVIEW_LINKS, useValue: { verifyPurchase: async () => purchase, updateRating: async (_t: unknown, average: number, count: number) => void ratings.push({ average, count }) } },
  ] });
  return { svc: injector.get(ReviewService), rows, ratings, as: (r: 'customer' | 'admin') => (user = { id: r === 'admin' ? 'a1' : 'u1', role: r }) };
}
const target = { targetType: 'product' as const, targetId: 'p1', companyId: 'c1' };

test('publish, hide, restore and delete keep the aggregate equal to the published reviews', async () => {
  const { svc, ratings, as } = setup('customer', { type: 'order', refId: 'o1' });
  const review = await svc.create(target, 4, 'Good', 'Chairs were clean.');
  assert.equal(review.verified, true);
  assert.deepEqual(ratings.at(-1), { average: 3, count: 2 });
  as('admin');
  await svc.setVisibility(review.id, 'hidden');
  assert.deepEqual(ratings.at(-1), { average: 2, count: 1 }, 'hidden review excluded');
  await svc.setVisibility(review.id, 'published');
  assert.deepEqual(ratings.at(-1), { average: 3, count: 2 }, 'restored review included again');
  as('customer');
  await svc.remove('u1', review.id);
  assert.deepEqual(ratings.at(-1), { average: 2, count: 1 });
});

test('without a qualifying purchase the review is saved as not verified', async () => {
  const { svc } = setup('customer', null);
  const review = await svc.create(target, 5, 'Nice', 'Looked good.');
  assert.equal(review.verified, false);
  assert.equal(review.sourceRef, null);
});

test('only an admin can hide a review', async () => {
  const { svc } = setup('customer', null);
  await assert.rejects(svc.setVisibility('r0', 'hidden'));
});
