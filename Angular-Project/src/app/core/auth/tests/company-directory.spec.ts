// Phase 08 (COMP-04/05/06/08/09/10, SRCH-03): directory rules and CompanyService against an in-memory API.
// FRONTEND checks only: MockAPI has no authorization, so none of this is server-side security.
import '@angular/compiler';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../../data/mock-api.service';
import { CATEGORY_FIELDS } from '../registration.models';
import { SERVICE_CATEGORY_SLUGS } from '../authorization.models';
import { categoryOptions, categoryProfileRows, companyKind, toSearchHit, validateProfilePatch } from '../../data/company-directory';
import { FULL_CATALOG, WITHOUT_DELIVERY, build, company, sessionOf, user, validAnswers } from './support';

const owner = (o: Parameters<typeof user>[0] = {}) => user({ id: 'u2', firebaseUid: 'fb2', email: 'o@x.test', role: 'service_provider', companyId: 'c1', ...o });
const rows = FULL_CATALOG as never;

test('company type: stored value wins, an old row is derived from its business types', () => {
  assert.equal(companyKind({ companyType: 'service_provider', businessTypes: ['equipment'] }), 'service_provider');
  assert.equal(companyKind({ companyType: undefined as never, businessTypes: ['equipment'] }), 'equipment_company');
  assert.equal(companyKind({ companyType: undefined as never, businessTypes: ['venue', 'catering'] }), 'service_provider');
});

test('listing filters by company type, category, activity, governorate and city; approved only', async () => {
  const { api, companies } = build();
  api.data['companies']!.push(
    company({ id: 'e1', slug: 'e1', name: 'Rent Co', companyType: 'equipment_company', equipmentActivity: 'rent', address: { ...company().address, city: 'Sahab', governorate: 'Amman' } }),
    company({ id: 'e2', slug: 'e2', name: 'Sale Co', companyType: 'equipment_company', equipmentActivity: 'sale' }),
    company({ id: 'p1', slug: 'p1', name: 'Planner', companyType: 'service_provider', businessTypes: ['services'], serviceCategoryId: '1', serviceAreas: ['Irbid'] }),
    company({ id: 'p2', slug: 'p2', name: 'Hidden', companyType: 'service_provider', serviceCategoryId: '1', status: 'pending' }),
    company({ id: 'old', slug: 'old', name: 'Legacy', businessTypes: ['equipment'], companyType: undefined as never }),
  );
  const ids = async (q: object) => (await companies.searchPublic(q)).map((c) => c.id).sort();
  assert.deepEqual(await ids({ companyType: 'equipment_company' }), ['e1', 'e2', 'old']);
  assert.deepEqual(await ids({ companyType: 'service_provider' }), ['p1']);
  assert.deepEqual(await ids({ categoryId: '1' }), ['p1']); // pending p2 never shows
  assert.deepEqual(await ids({ activity: 'rent' }), ['e1']);
  assert.deepEqual(await ids({ governorate: 'Irbid' }), ['p1']); // covered area counts
  assert.deepEqual(await ids({ city: 'sah' }), ['e1']);
  assert.deepEqual(await ids({ text: 'planner' }), ['p1']);
  assert.deepEqual(await ids({ text: 'nothing like this' }), []);
});

test('an old row without company fields is normalised, not crashed on', async () => {
  const { api, companies } = build();
  const bare = { id: 'x', ownerUserId: 'u9', name: 'Bare', slug: 'bare', status: 'approved', businessTypes: ['equipment'] };
  api.data['companies']!.push(bare);
  const [c] = await companies.listPublic();
  assert.equal(c!.companyType, 'equipment_company');
  assert.deepEqual(c!.gallery, []);
  assert.equal(c!.address.city, '');
  assert.equal(c!.rating, 0);
});

test('Delivery directory: real category id, providers only, location filters; Transportation is not a substitute', async () => {
  const { api, companies, setCategories } = build();
  api.data['companies']!.push(
    company({ id: 'd1', slug: 'd1', companyType: 'service_provider', serviceCategoryId: '8', serviceAreas: ['Zarqa'] }),
    company({ id: 'd2', slug: 'd2', companyType: 'service_provider', serviceCategoryId: '8', status: 'suspended' }),
    company({ id: 't1', slug: 't1', companyType: 'service_provider', serviceCategoryId: '7' }),
    company({ id: 'e1', slug: 'e1', companyType: 'equipment_company', equipmentActivity: 'both', serviceCategoryId: '8' as never }),
  );
  assert.deepEqual((await companies.listDeliveryProviders()).map((c) => c.id), ['d1']);
  assert.deepEqual((await companies.listDeliveryProviders({ governorate: 'Zarqa' })).map((c) => c.id), ['d1']);
  assert.deepEqual(await companies.listDeliveryProviders({ governorate: 'Aqaba' }), []);
  setCategories(CATS_WITHOUT_DELIVERY()); // CAT-03 missing: nothing is faked
  assert.equal(await companies.deliveryCategoryId(), null);
  assert.deepEqual(await companies.listDeliveryProviders(), []);
});
function CATS_WITHOUT_DELIVERY() {
  return [{ id: '7', kind: 'service', slug: 'transport-delivery-setup', isActive: true }];
}

test('all eight categories are offered; Delivery has no id until its row exists', () => {
  const full = categoryOptions(rows);
  assert.equal(full.length, 8);
  assert.ok(full.every((o) => o.id !== null));
  const without = categoryOptions(WITHOUT_DELIVERY as never);
  assert.equal(without.find((o) => o.slug === 'delivery')!.id, null);
  assert.equal(without.find((o) => o.slug === 'transport-delivery-setup')!.id, 'c7');
});

test('category profile rows: every category shows its own registration answers, in question order', () => {
  for (const slug of SERVICE_CATEGORY_SLUGS) {
    const answers = validAnswers(slug);
    const shown = categoryProfileRows(slug, answers);
    assert.equal(shown.length, Object.keys(answers).length, slug);
    const labels = CATEGORY_FIELDS[slug].filter((f) => f.key in answers).map((f) => f.label);
    assert.deepEqual(shown.map((r) => r.label), labels, slug);
  }
  assert.deepEqual(categoryProfileRows(null, { x: 'y' }), []);
  assert.deepEqual(categoryProfileRows('delivery', undefined), []);
  assert.deepEqual(categoryProfileRows('delivery', { unknownKey: 'ignored' }), []); // only questions of that category
});

test('search hit has the public fields only and a profile link', () => {
  const hit = toSearchHit(company({ id: 'h', slug: 'h-co', companyType: 'service_provider', serviceCategoryId: '1', ownerUserId: 'secret' }));
  assert.equal(hit.kind, 'company');
  assert.equal(hit.link, '/companies/h-co');
  assert.ok(!('ownerUserId' in hit) && !('contact' in hit) && !('statusHistory' in hit));
});

test('searchProvider returns hits through the same approved-only search', async () => {
  const { api, companies } = build();
  api.data['companies']!.push(company({ id: 'a', slug: 'a' }), company({ id: 'b', slug: 'b', status: 'rejected' }));
  const hits = await companies.searchProvider.search({});
  assert.deepEqual(hits.map((h) => h.id), ['a']);
  assert.equal(companies.searchProvider.id, 'companies');
});

// ---------- profile edit validation ----------
const provider = (o: Parameters<typeof company>[0] = {}) => company({ companyType: 'service_provider', serviceCategoryId: 'c1', businessTypes: ['venue'], ownerUserId: 'u2', ...o });
const bad = (patch: object, c = provider(), slug: Parameters<typeof validateProfilePatch>[2] = 'venue-space-booking') => validateProfilePatch(patch as never, c, slug);

test('profile edit validation: images, contact, hours, location, texts', () => {
  assert.ok(bad({ logo: '' }).length);
  assert.ok(bad({ logo: 'javascript:alert(1)' }).length);
  assert.ok(bad({ logo: 'data:text/html;base64,AAAA' }).length);
  assert.equal(bad({ logo: 'data:image/jpeg;base64,/9j/4AAQ==' }).length, 0); // a logo uploaded at registration stays editable
  assert.equal(bad({ logo: 'https://img.example/x.png', cover: '' }).length, 0);
  assert.ok(bad({ gallery: ['not a link'] }).length);
  assert.ok(bad({ contact: { email: 'nope', phone: '', whatsapp: '', website: '' } }).length);
  assert.ok(bad({ contact: { email: '', phone: '12345', whatsapp: '', website: '' } }).length);
  assert.ok(bad({ contact: { email: '', phone: '', whatsapp: '061234567', website: '' } }).length); // landline is not WhatsApp
  assert.ok(bad({ contact: { email: '', phone: '', whatsapp: '', website: 'ftp://x' } }).length);
  assert.equal(bad({ contact: { email: 'a@b.co', phone: '+96261234567', whatsapp: '+962791234567', website: 'https://x.jo' } }).length, 0);
  assert.ok(bad({ address: { line1: '', city: '', governorate: 'Amman', country: 'Jordan', lat: null, lng: null } }).length);
  assert.ok(bad({ address: { line1: '', city: 'Amman', governorate: 'Atlantis', country: 'Jordan', lat: null, lng: null } }).length);
  assert.ok(bad({ address: { line1: '', city: 'Amman', governorate: 'Amman', country: 'Jordan', lat: 200, lng: null } }).length);
  assert.ok(bad({ name: 'A' }).length);
  assert.ok(bad({ description: 'too short' }).length);
  assert.ok(bad({ tagline: 'x'.repeat(101) }).length);
  assert.ok(bad({ workingHours: [] }).length);
  assert.ok(bad({ foundedYear: 1800 }).length);
  assert.ok(bad({ serviceAreas: [] }).length); // a provider covers somewhere
  assert.ok(bad({ serviceAreas: ['Mars'] }).length);
});

test('profile edit validation: type, category and category answers follow the registration rules', () => {
  assert.ok(bad({ businessTypes: ['equipment'] }).length); // provider cannot become equipment
  assert.ok(bad({ businessTypes: ['catering'] }).length); // type follows the category (venue)
  assert.equal(bad({ businessTypes: ['venue'] }).length, 0);
  const eq = company({ companyType: 'equipment_company', equipmentActivity: 'sale' });
  assert.ok(validateProfilePatch({ businessTypes: ['venue'] }, eq, null).length);
  assert.ok(validateProfilePatch({ serviceScope: 'Only providers have a service scope' }, eq, null).length);
  assert.ok(validateProfilePatch({ specializationCategoryIds: ['p1'] }, provider(), 'venue-space-booking').length);
  assert.equal(validateProfilePatch({ specializationCategoryIds: ['p1'] }, eq, null).length, 0);
  assert.ok(bad({ serviceScope: 'short' }).length);
  assert.ok(bad({ categoryProfile: {} }).length); // required questions missing
  assert.ok(bad({ categoryProfile: { ...validAnswers('venue-space-booking'), invented: 'x' } }).length); // another category's key
  for (const slug of SERVICE_CATEGORY_SLUGS) assert.equal(bad({ categoryProfile: validAnswers(slug) }, provider(), slug).length, 0, slug);
  assert.ok(bad({ categoryProfile: validAnswers('food-catering') }, provider(), 'venue-space-booking').length); // food answers on a venue
});

test('owner edit through the service: validated, 400 for bad values, 403 for protected fields, saved otherwise', async () => {
  const t = build(sessionOf(owner()));
  t.api.data['users']!.push(owner());
  t.api.data['companies']!.push(provider({ id: 'c1', serviceCategoryId: '1' }));
  t.setCategories([{ id: '1', kind: 'service', slug: 'venue-space-booking', isActive: true }]);
  const saved = await t.companies.updateOwnProfile('c1', { tagline: 'New tagline', serviceScope: 'Halls across Amman and Zarqa' });
  assert.equal(saved.tagline, 'New tagline');
  assert.equal((t.api.data['companies']![0] as { tagline: string }).tagline, 'New tagline'); // really stored
  await assert.rejects(t.companies.updateOwnProfile('c1', { logo: 'not-a-link' }), (e: ApiError) => e.status === 400);
  const before = JSON.stringify(t.api.data['companies']![0]);
  await assert.rejects(t.companies.updateOwnProfile('c1', { contact: { email: 'bad', phone: '', whatsapp: '', website: '' } }), (e: ApiError) => e.status === 400);
  assert.equal(JSON.stringify(t.api.data['companies']![0]), before); // nothing written on a refused edit
  for (const protectedPatch of [{ companyType: 'equipment_company' }, { serviceCategoryId: '2' }, { equipmentActivity: 'both' }, { status: 'approved' }, { ownerUserId: 'u9' }, { rating: 5 }, { slug: 'x' }]) {
    await assert.rejects(t.companies.updateOwnProfile('c1', protectedPatch as never), (e: ApiError) => e.status === 403, JSON.stringify(protectedPatch));
  }
});

test('the Delivery directory path cannot be taken as a company slug', async () => {
  const { companies } = build();
  const c = await companies.create({ ownerUserId: 'u2', ownerFirebaseUid: 'fb2', name: 'Delivery Partners', businessTypes: ['services'], governorate: 'Amman', companyType: 'service_provider', serviceCategoryId: '8' });
  assert.notEqual(c.slug, 'delivery-partners');
});
