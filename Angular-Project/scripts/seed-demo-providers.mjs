// Demo service providers, one approved account per provider category (CAT-03, COMP-10, DEL-01, INT-09).
// DRY RUN by default: it only reads and prints what it would create.
//   node scripts/seed-demo-providers.mjs            dry run, nothing is written
//   node scripts/seed-demo-providers.mjs --apply    creates the demo Firebase logins and the MockAPI users + companies
// Writing needs BOTH --apply and SMARTEVENT_ALLOW_API_WRITES=yes (shared API, explicit authorization).
// Same pattern as seed-firebase-users.mjs: *@smartevent.test demo accounts, one shared DEMO password (SEED_PASSWORD), never a real one.
// Idempotent: an existing user (by email) or company (by slug) is reused, never duplicated. It never deletes anything.
// The companies are approved demo sample data, like the other sample companies; they are not real businesses.
// Category answers use only the options of CATEGORY_FIELDS in src/app/core/auth/registration.models.ts.
import { readFileSync } from 'node:fs';

const BASE = 'https://6b150c83aa93651fbc361e95.mockapi.io';
const CATEGORIES_URL = 'https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/categories';
const PASSWORD = process.env.SEED_PASSWORD ?? 'Smart2026!';
const apply = process.argv.includes('--apply');
if (apply && process.env.SMARTEVENT_ALLOW_API_WRITES !== 'yes') {
  console.error('--apply needs SMARTEVENT_ALLOW_API_WRITES=yes. Nothing was written.');
  process.exit(2);
}

const ADMIN_ID = '1';
const now = new Date().toISOString();
const week = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((day) => (day === 'fri'
  ? { day, open: '', close: '', closed: true }
  : { day, open: '09:00', close: '21:00', closed: false }));

/** Same mapping as businessTypesFor() in registration.models.ts. */
const businessTypesFor = (slug) => (slug === 'venue-space-booking' ? ['venue'] : slug === 'food-catering' ? ['catering'] : ['services']);

const AMMAN = { line1: '', city: 'Amman', governorate: 'Amman', country: 'Jordan' };
const PROVIDERS = [
  {
    categorySlug: 'venue-space-booking',
    user: { email: 'venue1@smartevent.test', name: 'Rami Nasser', phone: '+962795000001' },
    company: {
      name: 'Olive Garden Hall', slug: 'olive-garden-hall', tagline: 'Indoor hall and garden for weddings and conferences',
      description: 'Demo venue provider: an indoor hall and a garden in Dabouq for weddings, engagements and corporate events.',
      address: { ...AMMAN, line1: 'Dabouq, King Abdullah II St', lat: 31.9895, lng: 35.8282 }, serviceAreas: ['Amman'],
      serviceScope: 'Hall and garden rental for weddings, engagements and corporate events, up to 600 guests.',
      categoryProfile: { venueType: 'Garden', guestCapacity: 600, facilities: 'Parking for 150 cars, kitchen, stage, air conditioning, bridal room.' },
    },
  },
  {
    categorySlug: 'food-catering',
    user: { email: 'catering1@smartevent.test', name: 'Hala Saleh', phone: '+962795000002' },
    company: {
      name: 'Saffron Table Catering', slug: 'saffron-table-catering', tagline: 'Buffets, live stations and mansaf',
      description: 'Demo catering provider: Jordanian and international buffets, live stations and desserts for 30 to 800 guests.',
      address: { ...AMMAN, line1: 'Khalda, Wasfi Al Tal St', lat: 32.0000, lng: 35.8370 }, serviceAreas: ['Amman', 'Zarqa', 'Balqa'],
      serviceScope: 'Buffet and plated catering with live stations and coffee service, 30 to 800 guests.',
      categoryProfile: { cuisines: ['Jordanian', 'Levantine', 'International'], cateringTypes: ['Buffet', 'Live stations', 'Coffee and beverages'], serviceCapacity: 800 },
    },
  },
  {
    categorySlug: 'event-planning',
    user: { email: 'planner1@smartevent.test', name: 'Nour Abbadi', phone: '+962795000003' },
    company: {
      name: 'Milestone Event Planners', slug: 'milestone-event-planners', tagline: 'From the first idea to the last guest',
      description: 'Demo event planner: full planning and day-of coordination for weddings, graduations and corporate events.',
      address: { ...AMMAN, line1: 'Shmeisani, Abdul Hameed Sharaf St', lat: 31.9700, lng: 35.9000 }, serviceAreas: ['Amman', 'Zarqa', 'Madaba'],
      serviceScope: 'Full planning, budgeting and vendor management, or day-of coordination only.',
      categoryProfile: { eventTypes: ['Wedding', 'Graduation', 'Corporate event'], planningSpecializations: ['Full planning', 'Day-of coordination', 'Vendor management'], organizationScope: 'We plan the timeline and budget, book vendors and run the day itself.' },
    },
  },
  {
    categorySlug: 'decoration-design',
    user: { email: 'decor1@smartevent.test', name: 'Yara Haddadin', phone: '+962795000004' },
    company: {
      name: 'Petal & Frame Decor', slug: 'petal-and-frame-decor', tagline: 'Floral stages, tables and backdrops',
      description: 'Demo decoration provider: floral arrangements, stage design and entrance backdrops, indoor and outdoor.',
      address: { ...AMMAN, line1: 'Sweifieh, Al Wakalat St', lat: 31.9550, lng: 35.8600 }, serviceAreas: ['Amman', 'Balqa', 'Madaba'],
      serviceScope: 'Stage, table and entrance decoration with fresh flowers and lighting ambience.',
      categoryProfile: { decorationStyles: ['Floral', 'Modern', 'Luxury'], designSpecializations: ['Stage design', 'Table settings', 'Floral arrangements'], settingScope: 'Indoor and outdoor' },
    },
  },
  {
    categorySlug: 'photography-media',
    user: { email: 'photo1@smartevent.test', name: 'Zaid Qudah', phone: '+962795000005' },
    company: {
      name: 'Lightbox Studio', slug: 'lightbox-studio', tagline: 'Event photography, video and drone',
      description: 'Demo photography provider: event coverage, wedding photography, videography and drone shots.',
      address: { ...AMMAN, line1: 'Jabal Amman, Rainbow St', lat: 31.9510, lng: 35.9230 }, serviceAreas: ['Amman', 'Zarqa', 'Irbid', 'Aqaba'],
      serviceScope: 'Photo and video coverage of the event, with edited albums and a highlight reel.',
      categoryProfile: { photographySpecializations: ['Weddings', 'Event coverage', 'Drone'], mediaServices: ['Videography', 'Editing and albums', 'Highlight reels'], eventTypes: ['Wedding', 'Engagement', 'Corporate event'] },
    },
  },
  {
    categorySlug: 'sound-lighting-technical',
    user: { email: 'sound1@smartevent.test', name: 'Tamer Shdeifat', phone: '+962795000006' },
    company: {
      name: 'Amplify AV Services', slug: 'amplify-av-services', tagline: 'Sound, lighting and LED screens, installed and operated',
      description: 'Demo technical provider: PA systems, stage lighting and LED screens, with technicians during the event.',
      address: { ...AMMAN, line1: 'Al Qweismeh Industrial Area', lat: 31.9110, lng: 35.9480 }, serviceAreas: ['Amman', 'Zarqa', 'Balqa', 'Madaba'],
      serviceScope: 'Sound and lighting installation, operation during the event and dismantling.',
      categoryProfile: { technicalSpecializations: ['Sound engineering', 'Stage lighting', 'LED screens'], soundServices: ['PA systems', 'Microphones'], lightingServices: ['Stage lighting', 'Ambient lighting'], capabilities: ['Installation', 'Operation during the event', 'Dismantling'] },
    },
  },
  {
    categorySlug: 'transport-delivery-setup',
    user: { email: 'setup1@smartevent.test', name: 'Faris Momani', phone: '+962795000007' },
    company: {
      name: 'Raise Up Event Setup', slug: 'raise-up-event-setup', tagline: 'Stages, tents and furniture set up on site',
      description: 'Demo setup provider: assembly and dismantling of stages, tents and furniture at the event venue.',
      address: { ...AMMAN, line1: 'Marj Al Hamam', lat: 31.8997, lng: 35.8452 }, serviceAreas: ['Amman', 'Balqa', 'Madaba', 'Zarqa'],
      serviceScope: 'On-site assembly and dismantling of stages, tents, furniture and decorations.',
      categoryProfile: { setupCapabilities: ['Furniture setup', 'Stage setup', 'Tent and canopy setup'], assemblyScope: ['Assembly', 'Dismantling'], equipmentTypes: ['Furniture', 'Stages', 'Tents'] },
    },
  },
  {
    categorySlug: 'delivery',
    user: { email: 'delivery1@smartevent.test', name: 'Omar Haddad', phone: '+962794000001' },
    company: {
      name: 'Swift Event Logistics', slug: 'swift-event-logistics', tagline: 'Delivery and return pickup for event equipment',
      description: 'Demo delivery provider: vans and box trucks for chairs, tables, stages and sound equipment, with return pickup after rentals.',
      address: { ...AMMAN, line1: 'Marka Industrial Area', lat: 31.9722, lng: 35.9839 }, serviceAreas: ['Amman', 'Zarqa', 'Balqa', 'Madaba'],
      serviceScope: 'Outbound delivery and rental return pickup',
      categoryProfile: { cargoTypes: ['Furniture', 'Large equipment', 'Electronics'], outboundDelivery: ['Delivery to venues', 'Scheduled delivery'], returnCollection: 'Yes' },
    },
  },
  {
    categorySlug: 'delivery',
    user: { email: 'delivery2@smartevent.test', name: 'Lina Khasawneh', phone: '+962794000002' },
    company: {
      name: 'North Route Delivery', slug: 'north-route-delivery', tagline: 'Same-day delivery across the north and Amman',
      description: 'Demo delivery provider: fragile items, decorations and catering supplies, same-day or scheduled.',
      address: { line1: 'Al Hassan Industrial Estate', city: 'Irbid', governorate: 'Irbid', country: 'Jordan', lat: 32.5556, lng: 35.8500 },
      serviceAreas: ['Irbid', 'Ajloun', 'Jerash', 'Mafraq', 'Amman'],
      serviceScope: 'Outbound delivery and rental return pickup',
      categoryProfile: { cargoTypes: ['Fragile items', 'Decorations', 'Food'], outboundDelivery: ['Delivery to venues', 'Same-day delivery'], returnCollection: 'Yes' },
    },
  },
];

async function getJson(url) {
  const r = await fetch(url);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`GET ${url}: HTTP ${r.status}`);
  return r.json();
}
async function send(method, url, body) {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${url}: HTTP ${r.status}`);
  return r.json();
}

// Firebase login, same calls as seed-firebase-users.mjs (public web apiKey only)
const apiKey = /apiKey:\s*'([^']+)'/.exec(readFileSync('src/environments/environment.ts', 'utf8'))?.[1];
if (!apiKey) throw new Error('apiKey not found in src/environments/environment.ts (run from Angular-Project)');
async function firebase(path, body) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${path}?key=${apiKey}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: r.ok, data: await r.json() };
}
async function ensureLogin(email) {
  const body = { email, password: PASSWORD, returnSecureToken: true };
  const created = await firebase('signUp', body);
  if (created.ok) return created.data.localId;
  if (created.data?.error?.message === 'EMAIL_EXISTS') {
    const login = await firebase('signInWithPassword', body);
    if (login.ok) return login.data.localId;
    throw new Error(`${email} exists in Firebase with a different password (set SEED_PASSWORD)`);
  }
  throw new Error(`${email}: ${created.data?.error?.message ?? 'unknown Firebase error'}`);
}

const seedOf = (p) => p.company.slug;

// Every field is sent: MockAPI fills an omitted field with a fake value (see docs/MOCKAPI-USERS-COMPANIES.md).
function userBody(p, firebaseUid, companyId) {
  return {
    createdAt: now, updatedAt: now, firebaseUid, email: p.user.email, emailVerified: true, name: p.user.name, phone: p.user.phone,
    avatar: `https://picsum.photos/seed/smartevent-user-${seedOf(p)}/200/200`, role: 'service_provider', status: 'active', statusReason: '',
    statusChangedAt: now, statusChangedBy: ADMIN_ID, companyId, addresses: [],
    preferences: { language: 'en', currency: 'JOD', emailNotifications: true, smsNotifications: false, marketingEmails: false, favoriteCategoryIds: [] },
    lastLoginAt: null,
  };
}
function companyBody(p, ownerUserId, ownerFirebaseUid, categoryId) {
  const c = p.company;
  return {
    createdAt: now, updatedAt: now, ownerUserId, ownerFirebaseUid, name: c.name, slug: c.slug, legalName: `${c.name} Co. L.L.C`, tagline: c.tagline,
    description: c.description, companyType: 'service_provider', serviceCategoryId: categoryId, equipmentActivity: null, businessTypes: businessTypesFor(p.categorySlug),
    logo: `https://picsum.photos/seed/smartevent-logo-${seedOf(p)}/200/200`, cover: `https://picsum.photos/seed/smartevent-cover-${seedOf(p)}/1200/400`,
    gallery: [], portfolio: [],
    contact: { email: p.user.email, phone: p.user.phone, whatsapp: p.user.phone, website: '' },
    social: { instagram: '', facebook: '', tiktok: '' },
    address: c.address, serviceAreas: c.serviceAreas, workingHours: week, foundedYear: null,
    commercialRegistrationNo: '', taxNumber: '', offersDelivery: false, languages: ['en', 'ar'],
    status: 'approved', statusReason: '',
    statusHistory: [{ status: 'pending', reason: '', byUserId: null, at: now }, { status: 'approved', reason: '', byUserId: ADMIN_ID, at: now }],
    reviewedBy: ADMIN_ID, reviewedAt: now, featured: false, rating: 0, reviewCount: 0,
    serviceScope: c.serviceScope, specializationCategoryIds: [], categoryProfile: c.categoryProfile,
  };
}

const categories = await getJson(CATEGORIES_URL);
const categoryIdOf = (slug) => categories.find((c) => c.slug === slug && c.isActive === true)?.id;
const missing = [...new Set(PROVIDERS.map((p) => p.categorySlug))].filter((s) => !categoryIdOf(s));
if (missing.length) { console.error(`No active category for: ${missing.join(', ')}. Nothing was written.`); process.exit(2); }
const [users, companies] = await Promise.all([getJson(`${BASE}/users`), getJson(`${BASE}/companies`)]);

const report = { mode: apply ? 'APPLY' : 'DRY RUN', actions: [] };
for (const p of PROVIDERS) {
  const categoryId = String(categoryIdOf(p.categorySlug));
  let user = users.find((u) => u.email === p.user.email);
  let company = companies.find((c) => c.slug === p.company.slug);
  if (user && company) { report.actions.push(`exists: ${p.company.name} [${p.categorySlug}] (company ${company.id}, user ${user.id})`); continue; }
  if (!apply) {
    report.actions.push(`would create: ${p.company.name} [${p.categorySlug} = ${categoryId}] login ${p.user.email}${user ? ' (user exists)' : ''}${company ? ' (company exists)' : ''}`);
    continue;
  }
  const uid = user?.firebaseUid ?? await ensureLogin(p.user.email);
  if (!user) user = await send('POST', `${BASE}/users`, userBody(p, uid, null));
  if (!company) company = await send('POST', `${BASE}/companies`, companyBody(p, String(user.id), uid, categoryId));
  if (String(user.companyId ?? '') !== String(company.id)) await send('PUT', `${BASE}/users/${user.id}`, { companyId: String(company.id), updatedAt: new Date().toISOString() });
  report.actions.push(`created: ${p.company.name} [${p.categorySlug}] (company ${company.id}, user ${user.id}, login ${p.user.email})`);
}
console.log(JSON.stringify(report, null, 2));
