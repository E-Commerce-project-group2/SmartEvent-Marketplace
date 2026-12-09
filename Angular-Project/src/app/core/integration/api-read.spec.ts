// R-05: every response category of a list read, through the real MockApiService and SupplierRfqService with a controlled HttpClient.
import '@angular/compiler';
import { Injector } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { of, throwError } from 'rxjs';
import { ApiError, MockApiService } from '../data/mock-api.service';
import { ListReadError, listFailure } from '../data/api-read';
import { AuthService } from '../auth/auth.service';
import { NotificationService } from '../data/notification.service';
import { FaqService } from './faq.service';
import { SupplierRfqService } from './supplier-rfq.service';

type Answer = { body: unknown } | { status: number };
function injector(answer: Answer) {
  const http = { get: () => ('body' in answer ? of(answer.body) : throwError(() => new HttpErrorResponse({ status: answer.status }))) };
  return Injector.create({ providers: [
    { provide: MockApiService, useClass: MockApiService, deps: [] },
    { provide: SupplierRfqService, useClass: SupplierRfqService, deps: [] },
    { provide: FaqService, useClass: FaqService, deps: [] },
    { provide: HttpClient, useValue: http },
    { provide: AuthService, useValue: { user: () => ({ id: 'u1', role: 'company', companyId: 'c1' }), hasRole: () => true } },
    { provide: NotificationService, useValue: {} },
  ] });
}

const api = (a: Answer) => injector(a).get(MockApiService);

test('R-05 MockApiService.list: real rows and a real empty list', async () => {
  assert.deepEqual(await api({ body: [{ id: '1' }] }).list('companies'), [{ id: '1' }]);
  assert.deepEqual(await api({ body: [] }).list('companies'), []);
});

test('R-05 MockApiService.list: a 404 is empty only for a filtered query', async () => {
  assert.deepEqual(await api({ status: 404 }).list('users', { email: 'nobody@example.test' }), []);
  await assert.rejects(api({ status: 404 }).list('users'), (e: unknown) => e instanceof ApiError && e.status === 404 && /not found/.test(e.message));
  await assert.rejects(api({ status: 404 }).list('users', { email: '' }), ApiError); // an empty filter is not a filter
});

test('R-05 MockApiService.list: malformed body, network, unauthorized, forbidden, rate limit and server errors are errors', async () => {
  await assert.rejects(api({ body: { error: 'Not found' } }).list('companies'), (e: unknown) => e instanceof ApiError && /cannot read/.test(e.message));
  await assert.rejects(api({ body: 'html page' }).list('companies', { status: 'approved' }), ApiError);
  for (const [status, text] of [[0, /reach the server/], [401, /sign in/], [403, /permission/], [429, /Too many/], [500, /could not complete/], [503, /could not complete/]] as const) {
    await assert.rejects(api({ status }).list('companies', { status: 'approved' }), (e: unknown) => e instanceof ApiError && e.status === status && text.test(e.message), String(status));
  }
});

test('R-05 SupplierRfqService: the whole-resource read never turns a missing resource, a server error or bad data into "no requests"', async () => {
  const rfq = (a: Answer) => injector(a).get(SupplierRfqService);
  assert.deepEqual((await rfq({ body: [{ id: 'q1', supplierIds: ['c1'], quotes: [], createdAt: '2026' }] }).forMyCompany()).requests.map((r) => r.id), ['q1']);
  assert.deepEqual((await rfq({ body: [] }).forMyCompany()).requests, []);
  for (const a of [{ status: 404 }, { status: 500 }, { status: 0 }, { body: { not: 'a list' } }] as Answer[]) {
    await assert.rejects(rfq(a).forMyCompany(), Error, JSON.stringify(a));
  }
});

test('R-05 FAQ: "not configured" stays a supported state with no request (the Contact page keeps its built-in questions)', async () => {
  let called = false;
  const i = Injector.create({ providers: [
    { provide: FaqService, useClass: FaqService, deps: [] },
    { provide: HttpClient, useValue: { get: () => { called = true; return of([]); } } },
    { provide: AuthService, useValue: { user: () => null, hasRole: () => false } },
  ] });
  const faq = i.get(FaqService);
  assert.equal(faq.configured, false);
  assert.deepEqual(await faq.published(), []);
  assert.equal(called, false);
});

test('R-05 classifier: each status maps to its own kind; only a filtered 404 is empty', () => {
  assert.equal(listFailure(404, true), null);
  assert.equal(listFailure(404, false), 'missing-resource');
  assert.equal(listFailure(0, true), 'network');
  assert.equal(listFailure(408, true), 'timeout');
  assert.equal(listFailure(200, true, true), 'timeout');
  assert.equal(listFailure(401, true), 'unauthorized');
  assert.equal(listFailure(403, true), 'forbidden');
  assert.equal(listFailure(429, true), 'rate-limited');
  assert.equal(listFailure(502, true), 'server');
  assert.equal(new ListReadError('invalid-data', 200).message, 'The server answered with data the app cannot read.');
});
