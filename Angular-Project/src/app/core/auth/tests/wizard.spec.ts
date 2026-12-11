// The registration wizard (Phase 02): step order, per-step validation, categories, drafts, submit and failures.
// The component class is driven directly (no browser). Layout and animation are CSS and are checked by the
// static stylesheet test and by eye in the browser.
import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RegisterComponent } from '../../../features/public/auth/pages/register/register.component';
import { AuthFailure, AuthService } from '../auth.service';
import { SERVICE_CATEGORY_SLUGS } from '../authorization.models';
import { CATEGORY_FIELDS, validateRegistration } from '../registration.models';
import type { RegisterInput } from '../registration.models';
import { CategoryService } from '../../services/category.service';
import { FULL_CATALOG, WITHOUT_DELIVERY, validAnswers } from './support';

class MemStorage {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
}
beforeEach(() => Object.defineProperty(globalThis, 'sessionStorage', { value: new MemStorage(), configurable: true, writable: true }));

async function make(catalog: readonly unknown[] = FULL_CATALOG, query: Record<string, string> = {}) {
  const calls: RegisterInput[] = [];
  const nav: string[] = [];
  const hooks = { register: async (_r: RegisterInput): Promise<unknown> => ({ id: 'u1' }) };
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: { register: (r: RegisterInput) => { calls.push(r); return hooks.register(r); } } },
      { provide: Router, useValue: { navigateByUrl: async (u: string) => { nav.push(u); return true; } } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: (k: string) => query[k] ?? null } } } },
      { provide: CategoryService, useValue: { list: async () => catalog } },
    ],
  });
  const c = runInInjectionContext(injector, () => new RegisterComponent());
  c.ngOnInit();
  await c.loadCatalog();
  return { c, calls, nav, hooks };
}
type Wizard = Awaited<ReturnType<typeof make>>['c'];

const fillAccount = (c: Wizard, email = 'cara@x.test') =>
  c.account.patchValue({ name: 'Cara Doe', email, phone: '079 000 0000', password: 'Passw0rd!', confirm: 'Passw0rd!' });
const PIC = 'data:image/jpeg;base64,AAAA';
/** The Business step: details, the trade licence and two photos (both kinds of business send them). */
const fillBusiness = (c: Wizard) => {
  c.business.patchValue({ name: 'Royal Chairs', email: 'biz@x.test', phone: '06 123 4567', governorate: 'Amman', city: 'Amman', address: '12 Rainbow Street', description: 'We rent premium chairs and tables for events.', logo: 'https://img.example/logo.png' });
  c.equipment.patchValue({ registrationNo: 'CR-200451', licenseDocument: PIC, gallery: [PIC, PIC] });
};
const ids = (c: Wizard) => c.steps().map((s) => s.id);

test('starts on the account type; Continue needs a choice', async () => {
  const { c } = await make();
  assert.equal(c.step(), 'type');
  c.next();
  assert.equal(c.step(), 'type');
  assert.equal(c.type.touched, true);
});

test('steps differ by account type: a customer has the shortest path', async () => {
  const { c } = await make();
  c.chooseType('customer');
  assert.deepEqual(ids(c), ['type', 'account', 'extras', 'review']);
  c.chooseType('company');
  assert.deepEqual(ids(c), ['type', 'account', 'business', 'review'], 'no Equipment step: sale or rental is chosen per product');
  c.chooseType('service_provider');
  assert.deepEqual(ids(c), ['type', 'account', 'category', 'business', 'details', 'review']);
  assert.ok(ids(c).length > 4);
});

test('the account step blocks bad input: required, email, phone, weak password, mismatch', async () => {
  const { c } = await make();
  c.chooseType('customer'); c.next();
  c.next();
  assert.equal(c.step(), 'account', 'empty');
  assert.match(c.msg(c.account.controls.name, 'Full name'), /required/);
  fillAccount(c, 'not-an-email'); c.next();
  assert.equal(c.step(), 'account');
  assert.match(c.msg(c.account.controls.email, 'Email'), /valid email/);
  fillAccount(c); c.account.patchValue({ phone: '123' }); c.next();
  assert.equal(c.step(), 'account');
  fillAccount(c); c.account.patchValue({ password: 'weak', confirm: 'weak' }); c.next();
  assert.equal(c.step(), 'account');
  assert.match(c.msg(c.account.controls.password, 'Password'), /8 characters/);
  fillAccount(c); c.account.patchValue({ confirm: 'Different1' }); c.next();
  assert.equal(c.step(), 'account', 'password mismatch');
  assert.equal(c.account.hasError('mismatch'), true);
  fillAccount(c); c.next();
  assert.equal(c.step(), 'extras');
});

test('customer: the profile step is optional, a half address is not, and the answers survive Back and Continue', async () => {
  const { c } = await make();
  c.chooseType('customer'); c.next(); fillAccount(c); c.next();
  c.extras.patchValue({ line1: '5 Queen Rania St' }); c.next();
  assert.equal(c.step(), 'extras', 'street without a city');
  c.extras.patchValue({ line1: '', city: '' }); c.extras.patchValue({ avatar: 'not a link' }); c.next();
  assert.equal(c.step(), 'extras');
  c.extras.patchValue({ avatar: '' }); c.next();
  assert.equal(c.step(), 'review');
  c.back(); c.back();
  assert.equal(c.step(), 'account');
  assert.equal(c.account.controls.name.value, 'Cara Doe', 'preserved');
  assert.equal(c.account.controls.password.value, 'Passw0rd!', 'kept in memory only while the page is open');
});

test('goTo only goes back: a later step cannot be skipped to', async () => {
  const { c } = await make();
  c.chooseType('customer'); c.next();
  c.goTo('review');
  assert.equal(c.step(), 'account');
  fillAccount(c); c.next(); c.next();
  assert.equal(c.step(), 'review');
  c.goTo('account');
  assert.equal(c.step(), 'account');
});

test('customer submit: terms are required, the request has no company, and verification comes next', async () => {
  const { c, calls, nav } = await make();
  c.chooseType('customer'); c.next(); fillAccount(c); c.next(); c.next();
  await c.submit();
  assert.equal(calls.length, 0, 'terms not accepted');
  c.terms.setValue(true);
  await c.submit();
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.accountType, 'customer');
  assert.equal(calls[0]!.phone, '+962790000000');
  assert.equal(calls[0]!.company, undefined);
  assert.deepEqual(nav, ['/auth/enroll']);
  assert.equal(c.loading(), false);
  assert.equal((globalThis as any).sessionStorage.getItem('se.register.draft.v1'), null, 'draft cleared after success');
});

test('equipment company: the Business step asks the licence and 2 to 4 photos; the request stores Both and carries no status or owner', async () => {
  const { c, calls, nav } = await make();
  c.chooseType('company'); c.next(); fillAccount(c, 'seller@x.test'); c.next();
  c.next();
  assert.equal(c.step(), 'business', 'business details are required');
  c.business.patchValue({ name: 'Royal Chairs', email: 'biz@x.test', phone: '079 123 4567', governorate: 'Amman', city: 'Amman', address: '12 Rainbow Street', description: 'We rent premium chairs and tables for events.', logo: 'https://img.example/logo.png' });
  c.next();
  assert.equal(c.step(), 'business', 'a mobile number is not a business phone');
  assert.match(c.msg(c.business.controls.phone, 'Business phone'), /06/);
  c.business.patchValue({ phone: '06 123 4567' });
  c.next();
  assert.equal(c.step(), 'business', 'the licence and photos are required');
  c.equipment.patchValue({ registrationNo: 'CR-200451', taxNumber: 'abc', licenseDocument: PIC, gallery: [PIC] });
  c.next();
  assert.equal(c.step(), 'business', 'a tax number, when given, is digits only, and one photo is not enough');
  assert.match(c.msg(c.equipment.controls.gallery, 'Photos'), /at least 2/);
  c.equipment.patchValue({ taxNumber: '', gallery: [PIC, PIC] });
  c.next();
  assert.equal(c.step(), 'review');
  c.terms.setValue(true);
  await c.submit();
  const req = calls[0]!;
  assert.equal(req.accountType, 'company');
  assert.equal(req.company?.equipmentActivity, 'both');
  assert.deepEqual(req.company?.specializationCategoryIds, []);
  assert.equal(req.company?.commercialRegistrationNo, 'CR-200451');
  assert.equal(req.company?.taxNumber, '');
  assert.equal(req.company?.licenseDocument, PIC);
  assert.deepEqual(req.company?.gallery, [PIC, PIC]);
  assert.equal(req.company?.serviceCategoryId, undefined);
  assert.deepEqual(Object.keys(req).sort(), ['accountType', 'company', 'email', 'name', 'password', 'phone']);
  assert.ok(!Object.keys(req.company!).some((k) => ['status', 'ownerUserId', 'ownerFirebaseUid', 'role', 'featured', 'rating', 'serviceScope'].includes(k)));
  assert.deepEqual(nav, ['/auth/enroll']);
});

test('service provider: all eight categories are shown, Delivery is unavailable while the API has no row', async () => {
  const { c } = await make(WITHOUT_DELIVERY);
  c.chooseType('service_provider'); c.next(); fillAccount(c, 'p@x.test'); c.next();
  const cats = c.providerCategories();
  assert.equal(cats.length, 8);
  assert.deepEqual(cats.map((x) => x.number), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(cats.filter((x) => x.available).length, 7);
  const delivery = cats.find((x) => x.slug === 'delivery')!;
  assert.equal(delivery.available, false);
  assert.equal(delivery.id, null, 'no invented id');
  c.chooseCategory('c8');
  assert.equal(c.category.value, null, 'a stale id of the missing category is ignored');
  c.next();
  assert.equal(c.step(), 'category');
  c.chooseCategory('c7');
  assert.equal(c.selectedSlug(), 'transport-delivery-setup', 'category 7 stays category 7, it never becomes Delivery');
  c.next();
  assert.equal(c.step(), 'business');
});

test('service provider: when the categories cannot be loaded nothing can be chosen and Continue stays blocked', async () => {
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: {} },
      { provide: Router, useValue: {} },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
      { provide: CategoryService, useValue: { list: async () => { throw new Error('down'); } } },
    ],
  });
  const c = runInInjectionContext(injector, () => new RegisterComponent());
  await c.loadCatalog();
  assert.equal(c.catalogState(), 'failed');
  assert.equal(c.providerCategories().every((x) => !x.available), true);
  c.chooseCategory('c1');
  assert.equal(c.category.value, null);
  assert.equal(c.stepValid('category'), false);
});

test('every category: its own questions appear, required ones block, and the request passes the shared rules', async () => {
  for (const [i, slug] of SERVICE_CATEGORY_SLUGS.entries()) {
    const { c, calls, nav } = await make();
    c.chooseType('service_provider'); c.next(); fillAccount(c, 'p@x.test'); c.next();
    c.chooseCategory(`c${i + 1}`); c.next();
    assert.equal(c.step(), 'business', slug);
    fillBusiness(c); c.next();
    assert.equal(c.step(), 'details', slug);
    assert.deepEqual(Object.keys(c.answers.controls), CATEGORY_FIELDS[slug].map((f) => f.key), `${slug}: category fields`);
    c.next();
    assert.equal(c.step(), 'details', `${slug}: required answers block`);
    c.details.patchValue({ scope: 'Weddings and conferences in Amman' });
    c.toggle(c.details.controls.locations, 'Amman', true);
    for (const [key, v] of Object.entries(validAnswers(slug))) c.answer(key).setValue(v);
    c.next();
    assert.equal(c.step(), 'review', slug);
    assert.deepEqual(c.issues(), [], slug);
    c.terms.setValue(true);
    await c.submit();
    const req = calls[0]!;
    assert.equal(req.company?.serviceCategoryId, `c${i + 1}`, slug);
    assert.deepEqual(validateRegistration(req, { categories: FULL_CATALOG }), [], slug);
    assert.deepEqual(nav, ['/auth/enroll'], slug);
  }
});

test('changing the category replaces its questions; answers of the old category are not sent', async () => {
  const { c } = await make();
  c.chooseType('service_provider'); c.next(); fillAccount(c, 'p@x.test'); c.next();
  c.chooseCategory('c1');
  c.answer('venueType').setValue('Hall');
  c.chooseCategory('c2');
  assert.deepEqual(Object.keys(c.answers.controls), ['cuisines', 'cateringTypes', 'serviceCapacity']);
  assert.equal(c.buildRequest()!.company!.categoryAnswers!['venueType'], undefined);
});

test('a number answer outside its range is refused', async () => {
  const { c } = await make();
  c.chooseType('service_provider'); c.chooseCategory('c1');
  c.answer('guestCapacity').setValue(0);
  assert.equal(c.answer('guestCapacity').valid, false);
  c.answer('guestCapacity').setValue(20001);
  assert.equal(c.answer('guestCapacity').valid, false);
  c.answer('guestCapacity').setValue(300);
  assert.equal(c.answer('guestCapacity').valid, true);
});

test('the draft never holds a password, and a restored wizard asks for it again', async () => {
  const first = await make();
  first.c.chooseType('customer'); first.c.next(); fillAccount(first.c); first.c.next();
  const raw = (globalThis as any).sessionStorage.getItem('se.register.draft.v1') as string;
  assert.ok(raw, 'a draft was kept');
  assert.ok(!raw.includes('Passw0rd!') && !/password|confirm/i.test(raw), raw);
  assert.ok(raw.includes('Cara Doe'), 'other answers are kept');
  const again = await make();
  assert.equal(again.c.type.value, 'customer');
  assert.equal(again.c.account.controls.name.value, 'Cara Doe');
  assert.equal(again.c.account.controls.password.value, '');
  assert.ok(['type', 'account'].includes(again.c.step()), 'goes back to the account step to type the password');
  assert.equal(again.c.restored(), true);
});

test('a broken or hostile draft is ignored', async () => {
  for (const raw of ['{not json', JSON.stringify({ type: 'admin' }), JSON.stringify({ type: 'company', step: 'nowhere', account: 5 })]) {
    (globalThis as any).sessionStorage.setItem('se.register.draft.v1', raw);
    const { c } = await make();
    assert.notEqual(c.type.value, 'admin');
    assert.ok(['type', 'account'].includes(c.step()));
  }
});

test('double click: the second submit is ignored while the first runs', async () => {
  const { c, calls, hooks } = await make();
  c.chooseType('customer'); c.next(); fillAccount(c); c.next(); c.next(); c.terms.setValue(true);
  let release!: () => void;
  hooks.register = () => new Promise((res) => { release = () => res({}); });
  const first = c.submit();
  const second = c.submit();
  assert.equal(c.loading(), true);
  release();
  await Promise.all([first, second]);
  assert.equal(calls.length, 1);
  assert.equal(c.loading(), false);
});

test('failures: an existing email returns to the account step; other failures stay and show a message; no success is claimed', async () => {
  const { c, nav, hooks } = await make();
  c.chooseType('customer'); c.next(); fillAccount(c); c.next(); c.next(); c.terms.setValue(true);
  hooks.register = async () => { throw new AuthFailure('auth/email-already-in-use', 'An account with this email already exists.'); };
  await c.submit();
  assert.equal(c.step(), 'account');
  assert.match(c.error(), /already exists/);
  assert.deepEqual(nav, []);
  c.next(); c.next();
  hooks.register = async () => { throw new AuthFailure('auth/profile-unavailable', 'The service is not available.'); };
  await c.submit();
  assert.equal(c.step(), 'review');
  assert.match(c.error(), /not available/);
  assert.deepEqual(nav, [], 'still no navigation');
  hooks.register = async () => { throw new Error('boom'); };
  await c.submit();
  assert.match(c.error(), /Something went wrong/);
  assert.equal(c.loading(), false);
});

test('a category the API refused sends the person back to the category step', async () => {
  const { c, hooks } = await make();
  c.chooseType('service_provider'); c.next(); fillAccount(c, 'p@x.test'); c.next();
  c.chooseCategory('c3'); c.next(); fillBusiness(c); c.next();
  c.details.patchValue({ scope: 'Weddings and conferences in Amman' }); c.toggle(c.details.controls.locations, 'Amman', true);
  for (const [k, v] of Object.entries(validAnswers('event-planning'))) c.answer(k).setValue(v);
  c.next(); c.terms.setValue(true);
  hooks.register = async () => { throw new AuthFailure('auth/invalid-category', 'Choose one valid service category.'); };
  await c.submit();
  assert.equal(c.step(), 'category');
});

test('responsive layout: the stylesheet has tablet and phone breakpoints, a sticky action bar and reduced-motion support', () => {
  const css = readFileSync('src/app/features/public/auth/pages/register/register.component.css', 'utf8');
  assert.match(css, /@media \(max-width: 720px\)/);
  assert.match(css, /@media \(max-width: 560px\)/);
  assert.match(css, /position: sticky/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /focus-visible/);
  const html = readFileSync('src/app/features/public/auth/pages/register/register.component.html', 'utf8');
  assert.match(html, /aria-current/);
  assert.match(html, /role="radiogroup"/);
  assert.ok(!/localStorage/.test(readFileSync('src/app/features/public/auth/pages/register/register.component.ts', 'utf8')), 'nothing in localStorage');
});

test('arriving on a step shows no errors yet: nothing is touched until Continue is pressed on it', async () => {
  const { c } = await make();
  c.chooseType('service_provider'); c.next(); fillAccount(c, 'p@x.test'); c.next();
  c.chooseCategory('c2'); c.next();
  assert.equal(c.step(), 'business');
  assert.equal(c.business.touched, false);
  assert.equal(c.msg(c.business.controls.name, 'Business name'), '');
  fillBusiness(c); c.next();
  assert.equal(c.step(), 'details');
  assert.equal(c.details.touched, false);
  assert.equal(c.answers.touched, false);
});

test('guest shopping: a visitor who registers after "Sign in to check out" is sent to enrollment with the checkout address', async () => {
  const { c, nav } = await make(FULL_CATALOG, { returnUrl: '/cart/checkout' });
  c.chooseType('customer'); c.next(); fillAccount(c); c.next(); c.next();
  c.terms.setValue(true);
  await c.submit();
  assert.deepEqual(nav, ['/auth/enroll?returnUrl=%2Fcart%2Fcheckout']);
  assert.equal(c.returnUrl, '/cart/checkout');
});
