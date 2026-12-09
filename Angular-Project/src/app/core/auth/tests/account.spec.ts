// Phase 06: My Profile, My Addresses, user lookup. UserService runs against the in-memory API fake; pages are created
// with fake services. Ownership and validation here are CLIENT-SIDE only: MockAPI has no authentication (docs/AUTHORIZATION.md).
import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthService } from '../auth.service';
import { CompanyService } from '../../data/company.service';
import { ApiError } from '../../data/mock-api.service';
import { UserService } from '../../data/user.service';
import { MyAddressesComponent } from '../../../features/customer/account/pages/my-addresses/my-addresses.component';
import { MyProfileComponent } from '../../../features/customer/account/pages/my-profile/my-profile.component';
import { build, company, sessionOf, user } from './support';

const addr = (id: string, o: Record<string, unknown> = {}) =>
  ({ id, label: 'Home', recipientName: 'Sam Lee', phone: '+962791234567', line1: 'Main street 1', line2: '', city: 'Amman', governorate: 'Amman', postalCode: '11118', country: 'Jordan', notes: '', isDefault: false, ...o }) as never;
const status = (p: Promise<unknown>, code: number) => assert.rejects(p, (e: ApiError) => e instanceof ApiError && e.status === code);

// ---------- ACC-02 profile ----------
test('profile: name, phone, photo link and preferences are validated again in the service', async () => {
  const { api, users } = build(sessionOf(user()));
  api.data['users']!.push(user());
  const prefs = user().preferences;
  assert.equal((await users.updateProfile('u1', { name: ' New Name ', phone: '+962791234567', avatar: 'https://x.test/a.png', preferences: { ...prefs, language: 'ar' } })).phone, '+962791234567');
  await status(users.updateProfile('u1', { name: 'A' }), 400);
  await status(users.updateProfile('u1', { name: 'x'.repeat(61) }), 400);
  await status(users.updateProfile('u1', { phone: '0791234567' }), 400); // must be the stored +962 form
  await status(users.updateProfile('u1', { phone: '+96261234567' }), 400); // not a mobile
  await status(users.updateProfile('u1', { avatar: 'javascript:alert(1)' }), 400);
  await status(users.updateProfile('u1', { preferences: { ...prefs, language: 'fr' as never } }), 400);
  assert.equal((await users.updateProfile('u1', { phone: '', avatar: '' })).phone, '', 'phone and photo can be cleared');
});

test('profile: role, status, company, category, email and ownership can never be changed by the owner', async () => {
  const { api, users } = build(sessionOf(user()));
  api.data['users']!.push(user());
  for (const field of ['role', 'status', 'companyId', 'serviceCategoryId', 'email', 'firebaseUid', 'id', 'emailVerified', 'statusReason']) {
    await status(users.updateProfile('u1', { [field]: 'x' } as never), 403);
  }
  assert.equal(api.data['users']![0].role, 'customer');
  assert.equal(api.data['users']![0].status, 'active');
});

test('profile: only your own account, only while it is active or pending, and nothing is written when the API cannot confirm it', async () => {
  const t = build(sessionOf(user()));
  t.api.data['users']!.push(user(), user({ id: 'u2', firebaseUid: 'fb2', email: 'b@x.test' }));
  await status(t.users.updateProfile('u2', { name: 'Hacked' }), 403);
  assert.equal(t.api.data['users']![1].name, 'A');
  t.api.data['users']![0].status = 'suspended';
  await status(t.users.updateProfile('u1', { name: 'Fine' }), 403);
  t.api.data['users']![0].status = 'rejected';
  await status(t.users.updateProfile('u1', { name: 'Fine' }), 403);
  t.signInAs(null);
  await status(t.users.updateProfile('u1', { name: 'Fine' }), 401);
});

function profilePage(record = user(), co = company({ id: 'c1', name: 'Acme Rentals' })) {
  const t = build(sessionOf(record));
  t.api.data['users']!.push(record);
  t.api.data['companies']!.push(co);
  const injector = Injector.create({
    providers: [
      { provide: AuthService, useValue: { user: () => sessionOf(record), refreshProfile: async () => {} } },
      { provide: UserService, useValue: t.users },
      { provide: CompanyService, useValue: t.companies },
    ],
  });
  return { ...t, c: runInInjectionContext(injector, () => new MyProfileComponent()) };
}

test('profile page: loads the record and the company, validates, saves, and explains a refused save', async () => {
  const p = profilePage(user({ id: 'u1', role: 'company', companyId: 'c1', name: 'Owner One' }));
  await p.c.ngOnInit();
  assert.equal(p.c.record()?.name, 'Owner One');
  assert.equal(p.c.company()?.name, 'Acme Rentals');
  p.c.profileForm.patchValue({ name: '' });
  await p.c.saveProfile();
  assert.equal(p.c.profileForm.controls.name.touched, true, 'invalid form: nothing saved');
  assert.equal(p.api.data['users']![0].name, 'Owner One');
  p.c.profileForm.patchValue({ name: 'Owner Two', phone: '079 123 4567' });
  await p.c.saveProfile();
  assert.equal(p.c.profileMsg()?.ok, true);
  assert.equal(p.api.data['users']![0].phone, '+962791234567');
  p.api.data['users']![0].status = 'suspended';
  await p.c.saveProfile();
  assert.equal(p.c.profileMsg()?.ok, false);
  assert.match(p.c.profileMsg()?.text ?? '', /could not be confirmed/);
});

test('profile page: a customer has no company block; a load failure is shown, not hidden', async () => {
  const p = profilePage();
  await p.c.ngOnInit();
  assert.equal(p.c.company(), null);
  const gone = profilePage();
  gone.api.data['users']!.length = 0;
  await gone.c.ngOnInit();
  assert.match(gone.c.loadError(), /Could not load/);
  assert.equal(gone.c.loading(), false);
});

// ---------- ACC-03 addresses ----------
test('addresses: every required field, the governorate, the phone and the single default are enforced in the service', async () => {
  const { api, users } = build(sessionOf(user()));
  api.data['users']!.push(user());
  await users.setAddresses('u1', [addr('a1', { isDefault: true }), addr('a2', { governorate: 'Aqaba', city: 'Aqaba' })]);
  await status(users.setAddresses('u1', [addr('a1', { isDefault: true, governorate: 'Narnia' })]), 400);
  await status(users.setAddresses('u1', [addr('a1', { isDefault: true, city: '' })]), 400);
  await status(users.setAddresses('u1', [addr('a1', { isDefault: true, line1: 'ab' })]), 400);
  await status(users.setAddresses('u1', [addr('a1', { isDefault: true, recipientName: '' })]), 400);
  await status(users.setAddresses('u1', [addr('a1', { isDefault: true, phone: '12345' })]), 400);
  await status(users.setAddresses('u1', [addr('a1', { isDefault: true, postalCode: 'ABC' })]), 400);
  await status(users.setAddresses('u1', [addr('a1', { isDefault: true, country: 'Egypt' })]), 400);
  await status(users.setAddresses('u1', [addr('a1', { isDefault: true }), addr('a1')]), 400); // duplicate id
  await status(users.setAddresses('u1', [addr('a1'), addr('a2')]), 400); // no default
  await status(users.setAddresses('u1', [addr('a1', { isDefault: true }), addr('a2', { isDefault: true })]), 400); // two defaults
  await status(users.setAddresses('u1', Array.from({ length: 11 }, (_, i) => addr(`a${i}`, { isDefault: i === 0 }))), 400);
  assert.equal(api.data['users']![0].addresses.length, 2, 'refused saves changed nothing');
  await users.setAddresses('u1', []); // an empty list is allowed
});

test('addresses: nobody can read-modify another account\'s addresses, and the shape checkout uses is unchanged', async () => {
  const t = build(sessionOf(user()));
  t.api.data['users']!.push(user({ addresses: [addr('a1', { isDefault: true })] }), user({ id: 'u2', firebaseUid: 'fb2', email: 'b@x.test', addresses: [addr('b1', { isDefault: true })] }));
  await status(t.users.setAddresses('u2', [addr('x', { isDefault: true })]), 403);
  assert.equal(t.api.data['users']![1].addresses[0].id, 'b1');
  const saved = (await t.users.setAddresses('u1', [addr('a1', { isDefault: true })])).addresses[0];
  assert.deepEqual(Object.keys(saved).sort(), ['city', 'country', 'governorate', 'id', 'isDefault', 'label', 'line1', 'line2', 'notes', 'phone', 'postalCode', 'recipientName']);
});

function addressPage(addresses: unknown[] = []) {
  const record = user({ addresses: addresses as never });
  const t = build(sessionOf(record));
  t.api.data['users']!.push(record);
  const injector = Injector.create({
    providers: [{ provide: AuthService, useValue: { user: () => sessionOf(record) } }, { provide: UserService, useValue: t.users }],
  });
  return { ...t, c: runInInjectionContext(injector, () => new MyAddressesComponent()) };
}
const fill = (c: MyAddressesComponent, o: Record<string, unknown> = {}) =>
  c.form.patchValue({ label: 'Home', recipientName: 'Sam Lee', phone: '079 123 4567', line1: 'Main street 1', city: 'Amman', governorate: 'Amman', ...o } as never);

test('addresses page: the first address becomes the default; adding, editing, switching default and deleting keep exactly one default', async () => {
  const p = addressPage();
  await p.c.ngOnInit();
  p.c.startAdd();
  assert.equal(p.c.form.controls.isDefault.value, true);
  fill(p.c);
  await p.c.save();
  assert.equal(p.c.addresses().length, 1);
  p.c.startAdd();
  fill(p.c, { label: 'Work', line1: 'Second street 2' });
  await p.c.save();
  assert.deepEqual(p.c.addresses().map((a) => a.isDefault), [true, false]);
  await p.c.makeDefault(p.c.addresses()[1]);
  assert.deepEqual(p.c.addresses().map((a) => a.isDefault), [false, true]);
  p.c.startEdit(p.c.addresses()[0]);
  p.c.form.patchValue({ city: 'Irbid', governorate: 'Irbid', isDefault: true });
  await p.c.save();
  assert.deepEqual(p.c.addresses().map((a) => a.isDefault), [true, false]);
  assert.equal(p.c.addresses()[0].city, 'Irbid');
  (globalThis as { confirm?: () => boolean }).confirm = () => true;
  await p.c.remove(p.c.addresses()[0]);
  assert.equal(p.c.addresses().length, 1);
  assert.equal(p.c.addresses()[0].isDefault, true, 'the remaining address is promoted');
  assert.equal(p.api.data['users']![0].addresses.length, 1);
});

test('addresses page: invalid input never reaches the API, and a refused save shows its reason', async () => {
  const p = addressPage();
  await p.c.ngOnInit();
  p.c.startAdd();
  fill(p.c, { phone: '123', city: '' });
  await p.c.save();
  assert.equal(p.api.data['users']![0].addresses.length, 0);
  assert.equal(p.c.form.invalid, true);
  fill(p.c);
  p.api.data['users']![0].status = 'suspended';
  await p.c.save();
  assert.match(p.c.error(), /could not be confirmed/);
  assert.equal(p.api.data['users']![0].addresses.length, 0);
});

// ---------- ACC-05 lookup ----------
test('lookup: derives the requester from the session, returns only id, name and avatar, and only for another active customer', async () => {
  const t = build(sessionOf(user()));
  t.api.data['users']!.push(
    user(),
    user({ id: 'u2', firebaseUid: 'fb2', email: 'b@x.test', name: 'B', phone: '+962791111111', addresses: [addr('a')] }),
    user({ id: 'u3', firebaseUid: 'fb3', email: 'c@x.test', status: 'suspended' }),
    user({ id: 'u4', firebaseUid: 'fb4', email: 'd@x.test', role: 'company' }),
    user({ id: 'u5', firebaseUid: 'fb5', email: 'e@x.test', status: 'pending' }),
  );
  const hit = await t.users.lookupForInvitation(' B@X.test ');
  assert.deepEqual(Object.keys(hit!).sort(), ['avatar', 'id', 'name']);
  for (const email of ['c@x.test', 'd@x.test', 'e@x.test', 'a@x.test', 'nobody@x.test']) assert.equal(await t.users.lookupForInvitation(email), null, email);
  await status(t.users.lookupForInvitation('nope'), 400);
  await status(t.users.lookupForInvitation('b@x.test', 'u9'), 403); // a requester id that is not the session
});

test('lookup: refused for a signed-out, suspended or non-customer requester, and for a session the API does not confirm', async () => {
  const t = build(sessionOf(user()));
  t.api.data['users']!.push(user(), user({ id: 'u2', firebaseUid: 'fb2', email: 'b@x.test' }));
  t.api.data['users']![0].status = 'suspended'; // suspended after sign in; the cached session still says active
  await status(t.users.lookupForInvitation('b@x.test'), 403);
  t.api.data['users']![0].status = 'active';
  t.api.data['users']![0].role = 'company';
  await status(t.users.lookupForInvitation('b@x.test'), 403);
  t.api.data['users']![0].role = 'customer';
  t.signInAs(null);
  await status(t.users.lookupForInvitation('b@x.test'), 401);
  t.signInAs(sessionOf(user({ id: 'u9' })));
  await status(t.users.lookupForInvitation('b@x.test'), 403); // no such record
});

test('lookup: guessing is rate limited per signed-in account', async () => {
  const t = build(sessionOf(user()));
  t.api.data['users']!.push(user());
  for (let i = 0; i < 10; i++) await t.users.lookupForInvitation(`g${i}@x.test`);
  await status(t.users.lookupForInvitation('g11@x.test'), 429);
});
