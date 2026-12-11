// Registration rules (Phase 02): the shared validation that the wizard and AuthService.register() both use.
// These are FRONTEND rules. MockAPI performs no validation, so nothing here replaces server-side checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SERVICE_CATEGORY_SLUGS } from '../authorization.models';
import {
  CATEGORY_FIELDS, EQUIPMENT_ACTIVITIES, MAX_GALLERY_PHOTOS, PUBLIC_ACCOUNT_TYPES, availableCategoryCount, businessTypesFor, isAcceptableImageFile, MAX_IMAGE_DATA_LENGTH,
  isBusinessPhone, isEmail, isImageReference, isStrongPassword, normalizeJordanNumber, registrationErrorCode, sanitizeDraft, validateRegistration,
} from '../registration.models';
import { BIZ, FULL_CATALOG, WITHOUT_DELIVERY, companyInput, customerInput, providerInput } from './support';

const cat = { categories: FULL_CATALOG };
const fields = (r: ReturnType<typeof validateRegistration>) => r.map((i) => i.field);

test('exactly three public account types, and admin is not one of them', () => {
  assert.deepEqual([...PUBLIC_ACCOUNT_TYPES], ['customer', 'company', 'service_provider']);
  for (const t of ['admin', 'delivery', 'manager', 'company_manager', '', undefined]) {
    assert.deepEqual(fields(validateRegistration({ ...customerInput(), accountType: t as never }, cat)), ['accountType'], String(t));
  }
});

test('a valid customer passes, with or without the optional picture and address', () => {
  assert.deepEqual(validateRegistration(customerInput(), cat), []);
  const rich = customerInput({ avatar: 'https://img.example/me.png', address: { line1: '5 Queen Rania St', city: 'Amman', governorate: 'Amman' } });
  assert.deepEqual(validateRegistration(rich, cat), []);
});

test('customer field rules: name, email, phone, password, optional extras', () => {
  const bad = (o: object) => fields(validateRegistration(customerInput(o as never), cat));
  assert.deepEqual(bad({ name: ' A ' }), ['name']);
  assert.deepEqual(bad({ email: 'nope' }), ['email']);
  assert.deepEqual(bad({ email: 'a@b' }), ['email']);
  assert.deepEqual(bad({ phone: '0791234567' }), ['phone'], 'must already be normalised');
  assert.deepEqual(bad({ phone: '+962712345678' }), ['phone'], 'operator 71 is not a Jordanian mobile');
  assert.deepEqual(bad({ password: 'short1' }), ['password']);
  assert.deepEqual(bad({ password: 'onlyletters' }), ['password']);
  assert.deepEqual(bad({ password: '12345678' }), ['password']);
  assert.deepEqual(bad({ avatar: 'javascript:alert(1)' }), ['avatar']);
  assert.deepEqual(bad({ avatar: 'http://x' + 'a'.repeat(600) }), ['avatar']);
  assert.deepEqual(bad({ address: { line1: 'x', city: 'Amman', governorate: 'Amman' } }), ['address.line1']);
  assert.deepEqual(bad({ address: { line1: '5 Queen Rania St', city: 'Amman', governorate: 'Mars' } }), ['address.governorate']);
});

test('a customer cannot carry company data, and a business cannot carry a personal address', () => {
  assert.deepEqual(fields(validateRegistration({ ...customerInput(), company: companyInput().company }, cat)), ['company']);
  assert.ok(fields(validateRegistration({ ...companyInput(), address: { line1: '5 Queen Rania St', city: 'Amman', governorate: 'Amman' } }, cat)).includes('avatar'));
});

test('equipment company: sale, rental or both are accepted (sign-up sends both; products choose sale or rent)', () => {
  assert.deepEqual([...EQUIPMENT_ACTIVITIES], ['sale', 'rent', 'both']);
  for (const a of EQUIPMENT_ACTIVITIES) assert.deepEqual(validateRegistration(companyInput(a), cat), [], a);
  for (const a of ['lease', 'delivery', '', 'SALE', undefined]) {
    assert.deepEqual(fields(validateRegistration(companyInput('rent', { equipmentActivity: a }), cat)), ['company.equipmentActivity'], String(a));
  }
});

test('equipment company: no service category, no provider details, equipment business type only', () => {
  assert.deepEqual(fields(validateRegistration(companyInput('rent', { serviceCategoryId: 'c8' }), cat)), ['company.serviceCategoryId']);
  assert.deepEqual(fields(validateRegistration(companyInput('rent', { serviceScope: 'delivery work' }), cat)), ['company']);
  assert.deepEqual(fields(validateRegistration(companyInput('rent', { businessTypes: ['services'] }), cat)), ['company.businessTypes']);
  assert.deepEqual(validateRegistration(companyInput('rent', { businessTypes: ['equipment'] }), cat), []);
  assert.deepEqual(businessTypesFor('company', null), ['equipment']);
});

test('equipment specialisations must be real, active product categories', () => {
  assert.deepEqual(validateRegistration(companyInput('rent', { specializationCategoryIds: ['p1', 'p2'] }), cat), []);
  assert.deepEqual(validateRegistration(companyInput('rent', { specializationCategoryIds: [] }), cat), [], 'optional');
  for (const ids of [['p3'], ['c1'], ['nope'], ['p1', 'p1']]) {
    assert.deepEqual(fields(validateRegistration(companyInput('rent', { specializationCategoryIds: ids }), cat)), ['company.specializationCategoryIds'], ids.join());
  }
});

test('business rules: required fields, business phone, description length, picture links', () => {
  const bad = (o: Record<string, unknown>) => fields(validateRegistration(companyInput('rent', o), cat));
  assert.deepEqual(bad({ name: '' }), ['company.name']);
  assert.deepEqual(bad({ email: 'x' }), ['company.email']);
  assert.deepEqual(bad({ phone: '12345' }), ['company.phone']);
  assert.deepEqual(bad({ governorate: 'Atlantis' }), ['company.governorate']);
  assert.deepEqual(bad({ city: '' }), ['company.city']);
  assert.deepEqual(bad({ address: 'x' }), ['company.address']);
  assert.deepEqual(bad({ description: 'too short' }), ['company.description']);
  assert.deepEqual(bad({ description: 'x'.repeat(501) }), ['company.description']);
  assert.deepEqual(bad({ logo: 'not a link' }), ['company.logo']);
  assert.deepEqual(bad({ cover: 'ftp://x' }), ['company.cover']);
  assert.deepEqual(validateRegistration(companyInput('rent', { cover: 'https://img.example/cover.jpg', phone: '+96261234567' }), cat), []);
  assert.deepEqual(bad({ phone: '+962791234567' }), ['company.phone'], 'a mobile is not a business phone: it must start with 06');
  assert.deepEqual(bad({ phone: '+96221234567' }), ['company.phone'], 'only 06 is accepted');
});

test('every one of the eight categories registers, with its own questions', () => {
  assert.equal(SERVICE_CATEGORY_SLUGS.length, 8);
  assert.equal(availableCategoryCount(cat), 8);
  for (const slug of SERVICE_CATEGORY_SLUGS) {
    assert.ok(CATEGORY_FIELDS[slug].length >= 3, `${slug} has category questions`);
    assert.deepEqual(validateRegistration(providerInput(slug), cat), [], slug);
  }
});

test('each category asks for exactly the fields of its brief section', () => {
  const keys = (s: (typeof SERVICE_CATEGORY_SLUGS)[number]) => CATEGORY_FIELDS[s].map((f) => f.key);
  assert.deepEqual(keys('venue-space-booking'), ['venueType', 'guestCapacity', 'facilities']);
  assert.deepEqual(keys('food-catering'), ['cuisines', 'cateringTypes', 'serviceCapacity']);
  assert.deepEqual(keys('event-planning'), ['eventTypes', 'planningSpecializations', 'organizationScope']);
  assert.deepEqual(keys('decoration-design'), ['decorationStyles', 'designSpecializations', 'settingScope']);
  assert.deepEqual(keys('photography-media'), ['photographySpecializations', 'mediaServices', 'eventTypes']);
  assert.deepEqual(keys('sound-lighting-technical'), ['technicalSpecializations', 'soundServices', 'lightingServices', 'capabilities']);
  assert.deepEqual(keys('transport-delivery-setup'), ['setupCapabilities', 'assemblyScope', 'equipmentTypes']);
  assert.deepEqual(keys('delivery'), ['cargoTypes', 'outboundDelivery', 'returnCollection']);
});

test('category answers: required, known keys only, valid options only', () => {
  const answers = (o: object) => providerInput('food-catering', FULL_CATALOG, { categoryAnswers: o });
  assert.deepEqual(fields(validateRegistration(answers({}), cat)).sort(), ['categoryAnswers.cateringTypes', 'categoryAnswers.cuisines']);
  assert.ok(fields(validateRegistration(answers({ cuisines: ['Martian'], cateringTypes: ['Buffet'] }), cat)).includes('categoryAnswers.cuisines'));
  assert.ok(fields(validateRegistration(answers({ cuisines: ['Arabic'], cateringTypes: ['Buffet'], venueType: 'Hall' }), cat)).includes('categoryAnswers.venueType'), 'an answer of another category');
  assert.ok(fields(validateRegistration(answers({ cuisines: ['Arabic'], cateringTypes: ['Buffet'], serviceCapacity: 0 }), cat)).includes('categoryAnswers.serviceCapacity'));
  assert.ok(fields(validateRegistration(answers({ cuisines: ['Arabic', 'Arabic'], cateringTypes: ['Buffet'] }), cat)).includes('categoryAnswers.cuisines'), 'duplicates');
  assert.deepEqual(validateRegistration(answers({ cuisines: ['Arabic'], cateringTypes: ['Buffet'], serviceCapacity: 120 }), cat), []);
});

test('service provider: exactly one valid category, covered locations and scope are required', () => {
  const bad = (o: Record<string, unknown>) => fields(validateRegistration(providerInput('delivery', FULL_CATALOG, o), cat));
  assert.deepEqual(bad({ serviceCategoryId: undefined }), ['company.serviceCategoryId']);
  assert.deepEqual(bad({ serviceCategoryId: '' }), ['company.serviceCategoryId']);
  assert.deepEqual(bad({ serviceCategoryId: ['c1', 'c2'] }), ['company.serviceCategoryId'], 'two categories are not one');
  assert.deepEqual(bad({ serviceCategoryId: 'p1' }), ['company.serviceCategoryId'], 'a product category is not a service category');
  assert.deepEqual(bad({ coveredLocations: [] }), ['company.coveredLocations']);
  assert.deepEqual(bad({ coveredLocations: ['Amman', 'Amman'] }), ['company.coveredLocations']);
  assert.deepEqual(bad({ coveredLocations: ['Gotham'] }), ['company.coveredLocations']);
  assert.deepEqual(bad({ serviceScope: 'short' }), ['company.serviceScope']);
  assert.deepEqual(bad({ equipmentActivity: 'rent' }), ['company']);
  assert.deepEqual(bad({ specializationCategoryIds: ['p1'] }), ['company']);
});

test('Delivery missing from the API: it cannot be registered and category 7 is never a stand-in', () => {
  const noDelivery = { categories: WITHOUT_DELIVERY };
  assert.equal(availableCategoryCount(noDelivery), 7);
  const req = providerInput('delivery', FULL_CATALOG); // would use id c8
  assert.deepEqual(fields(validateRegistration(req, noDelivery)), ['company.serviceCategoryId']);
  assert.equal(registrationErrorCode(validateRegistration(req, noDelivery)), 'auth/invalid-category');
  const substitute = providerInput('delivery', FULL_CATALOG, { serviceCategoryId: 'c7' }); // category 7 with delivery answers
  assert.ok(fields(validateRegistration(substitute, noDelivery)).some((f) => f.startsWith('categoryAnswers.')), 'category 7 does not accept delivery answers');
  // inactive or unknown slug rows are not usable either
  const inactive = { categories: FULL_CATALOG.map((c) => (c.slug === 'delivery' ? { ...c, isActive: false } : c)) };
  assert.deepEqual(fields(validateRegistration(req, inactive)), ['company.serviceCategoryId']);
  const madeUp = { categories: [...WITHOUT_DELIVERY, { id: 'x9', kind: 'service', slug: 'made-up', isActive: true }] };
  assert.deepEqual(fields(validateRegistration(providerInput('delivery', FULL_CATALOG, { serviceCategoryId: 'x9' }), madeUp)), ['company.serviceCategoryId']);
});

test('a provider may not choose a business type of its own', () => {
  assert.deepEqual(fields(validateRegistration(providerInput('venue-space-booking', FULL_CATALOG, { businessTypes: ['equipment'] }), cat)), ['company.businessTypes']);
  assert.deepEqual(validateRegistration(providerInput('venue-space-booking', FULL_CATALOG, { businessTypes: ['venue'] }), cat), []);
  assert.deepEqual(businessTypesFor('service_provider', 'food-catering'), ['catering']);
  assert.deepEqual(businessTypesFor('service_provider', 'delivery'), ['services']);
});

test('field manipulation: nothing privileged can ride along with the request', () => {
  const extra = (o: object) => fields(validateRegistration({ ...customerInput(), ...(o as object) } as never, cat));
  assert.deepEqual(extra({ status: 'active' }), ['status']);
  assert.deepEqual(extra({ role: 'admin' }), ['role']);
  assert.deepEqual(extra({ companyId: '7' }), ['companyId']);
  assert.deepEqual(extra({ emailVerified: true }), ['emailVerified']);
  assert.deepEqual(extra({ serviceCategoryId: 'c1' }), ['serviceCategoryId']);
  assert.deepEqual(fields(validateRegistration(companyInput('rent', { status: 'approved' }), cat)), ['company.status']);
  assert.deepEqual(fields(validateRegistration(companyInput('rent', { ownerUserId: 'u1' }), cat)), ['company.ownerUserId']);
  assert.deepEqual(fields(validateRegistration(companyInput('rent', { featured: true, rating: 5 }), cat)), ['company.featured', 'company.rating']);
});

test('a business request without company data is refused', () => {
  for (const t of ['company', 'service_provider'] as const) {
    const issues = validateRegistration({ ...customerInput(), accountType: t }, cat);
    assert.deepEqual(fields(issues), ['company']);
    assert.equal(registrationErrorCode(issues), 'auth/missing-company');
  }
});

test('small format helpers', () => {
  assert.ok(isEmail('a@b.co') && !isEmail('a@b') && !isEmail('a b@c.co') && !isEmail('@c.co'));
  assert.ok(isStrongPassword('abcdefg1') && !isStrongPassword('abcdefgh') && !isStrongPassword('1234567') && !isStrongPassword('a'.repeat(129) + '1'));
  assert.ok(isBusinessPhone('06 123 4567') && isBusinessPhone('+96261234567') && isBusinessPhone('00962 6 123 4567') && !isBusinessPhone('0123'));
  assert.ok(!isBusinessPhone('079 123 4567') && !isBusinessPhone('077 123 4567') && !isBusinessPhone('02 123 4567'), 'only 06 numbers');
  assert.equal(normalizeJordanNumber('079 123 4567'), '+962791234567');
  assert.equal(normalizeJordanNumber('06-123-4567'), '+96261234567');
  assert.equal(normalizeJordanNumber('00962791234567'), '+962791234567');
  assert.equal(normalizeJordanNumber('+962791234567'), '+962791234567');
  assert.ok(isImageReference('') && isImageReference('https://a.b/c.png') && !isImageReference('//a.b/c.png'));
  // an uploaded picture is kept as a data address: JPG, PNG or WEBP only, and never larger than MAX_IMAGE_DATA_LENGTH
  assert.ok(isImageReference('data:image/jpeg;base64,/9j/4AAQ==') && isImageReference('data:image/png;base64,AAAA'));
  assert.ok(!isImageReference('data:image/svg+xml;base64,AAAA') && !isImageReference('data:text/html;base64,AAAA'));
  assert.ok(!isImageReference('data:image/png;base64,AA AA') && !isImageReference('data:image/png,<svg>'));
  assert.ok(!isImageReference('data:image/jpeg;base64,' + 'A'.repeat(MAX_IMAGE_DATA_LENGTH)));
});

test('a picture file is accepted before shrinking only if it is JPG, PNG or WEBP and at most 10 MB', () => {
  assert.ok(isAcceptableImageFile({ type: 'image/png', size: 1000 }));
  assert.ok(!isAcceptableImageFile({ type: 'image/svg+xml', size: 1000 }));
  assert.ok(!isAcceptableImageFile({ type: 'application/pdf', size: 1000 }));
  assert.ok(isAcceptableImageFile({ type: 'image/jpeg', size: 4 * 1024 * 1024 }));
  assert.ok(!isAcceptableImageFile({ type: 'image/png', size: 11 * 1024 * 1024 }));
  assert.ok(!isAcceptableImageFile({ type: 'image/png', size: 0 }));
});

test('drafts never contain a password, at any depth', () => {
  const draft = sanitizeDraft({ account: { name: 'A', password: 'Secret123', confirm: 'Secret123', nested: [{ token: 'x', ok: 1 }] }, idToken: 'abc', step: 'account' });
  const text = JSON.stringify(draft);
  assert.ok(!/Secret123|password|confirm|token|abc/i.test(text.replace('"step"', '')), text);
  assert.equal((draft as any).account.name, 'A');
  assert.equal((draft as any).account.nested[0].ok, 1);
});

test('business licence and photos: registration number and licence picture required, tax number digits, 2 to 4 photos; providers too', () => {
  const c = { categories: FULL_CATALOG };
  const pic = 'data:image/jpeg;base64,AAAA';
  assert.deepEqual(validateRegistration(companyInput('rent', { taxNumber: '1234567', gallery: [pic, pic] }), c), []);
  assert.deepEqual(validateRegistration(companyInput('sale', { taxNumber: '' }), c), [], 'tax number may be empty');
  for (const bad of [undefined, '', 'ab', 'CR 12', 'x'.repeat(31)]) {
    assert.deepEqual(fields(validateRegistration(companyInput('rent', { commercialRegistrationNo: bad }), c)), ['company.commercialRegistrationNo'], String(bad));
  }
  for (const bad of ['12345', 'TX123456', 12345678]) {
    assert.deepEqual(fields(validateRegistration(companyInput('rent', { taxNumber: bad }), c)), ['company.taxNumber'], String(bad));
  }
  const tooMany = Array.from({ length: MAX_GALLERY_PHOTOS + 1 }, () => pic);
  for (const bad of [tooMany, [pic], [], [''], ['not a picture'], 'x']) {
    assert.deepEqual(fields(validateRegistration(companyInput('rent', { gallery: bad }), c)), ['company.gallery'], JSON.stringify(bad).slice(0, 40));
  }
  for (const bad of [undefined, '', 'not a picture']) {
    assert.deepEqual(fields(validateRegistration(companyInput('rent', { licenseDocument: bad }), c)), ['company.licenseDocument'], String(bad));
    assert.deepEqual(fields(validateRegistration(providerInput('photography-media', FULL_CATALOG, { licenseDocument: bad }), c)), ['company.licenseDocument'], 'provider ' + String(bad));
  }
  assert.deepEqual(validateRegistration(providerInput('photography-media', FULL_CATALOG, { taxNumber: '1234567' }), c), [], 'a provider sends the licence too');
  assert.deepEqual(fields(validateRegistration(providerInput('photography-media', FULL_CATALOG, { gallery: [pic] }), c)), ['company.gallery']);
});

test('Venue & Space Booking (kind venue) and Food & Catering (kind catering) are real service categories a provider can pick', () => {
  const c = { categories: FULL_CATALOG };
  assert.equal(availableCategoryCount(c), SERVICE_CATEGORY_SLUGS.length, 'all eight categories are selectable');
  for (const slug of ['venue-space-booking', 'food-catering'] as const) {
    assert.deepEqual(validateRegistration(providerInput(slug), c), [], slug);
  }
  const productOnly = { categories: FULL_CATALOG.map((r) => (r.slug === 'food-catering' ? { ...r, kind: 'product' } : r)) };
  assert.deepEqual(fields(validateRegistration(providerInput('food-catering', productOnly.categories), productOnly)), ['company.serviceCategoryId'], 'a product row is never a service category');
});
