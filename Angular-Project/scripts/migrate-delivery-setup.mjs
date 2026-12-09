// Delivery setup migration (CAT-03, DEL-01, DEL-02). DRY RUN by default: it only reads (GET) and prints what it would change.
//   node scripts/migrate-delivery-setup.mjs                          dry run, nothing is written
//   node scripts/migrate-delivery-setup.mjs --apply                  creates ONLY the missing Delivery category
//   node scripts/migrate-delivery-setup.mjs --apply --contracts      also creates the missing active delivery contract(s)
// Writing needs BOTH --apply and the environment variable SMARTEVENT_ALLOW_API_WRITES=yes (shared API, explicit authorization).
// Idempotent: it looks for an existing matching record first and never creates a duplicate. It never updates or deletes anything.
// The URLs are the ones the app uses (read from the services), never placeholders. Override with the CATEGORIES_URL, COMPANIES_URL, DELIVERIES_URL variables.
import { readFileSync } from 'node:fs';

const urls = {
  categories: process.env.CATEGORIES_URL ?? 'https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/categories',
  companies: process.env.COMPANIES_URL ?? 'https://6b150c83aa93651fbc361e95.mockapi.io/companies',
  deliveries: process.env.DELIVERIES_URL ?? 'https://6b1945d8024dcaf4a4c20a42.mockapi.io/deliveries',
};
const apply = process.argv.includes('--apply');
const withContracts = process.argv.includes('--contracts');
const writesAllowed = apply && process.env.SMARTEVENT_ALLOW_API_WRITES === 'yes';

for (const [name, u] of Object.entries(urls)) {
  if (/YOUR_PROJECT_ID|XXXXXXXX|example\.com|localhost/i.test(u) || !/^https:\/\/[a-z0-9]+\.mockapi\.io\//.test(u)) {
    console.error(`Refusing to run: ${name} URL is a placeholder or not a MockAPI project: ${u}`);
    process.exit(2);
  }
}
if (apply && !writesAllowed) {
  console.error('--apply needs SMARTEVENT_ALLOW_API_WRITES=yes. Nothing was written.');
  process.exit(2);
}

async function read(name) {
  const r = await fetch(urls[name]);
  if (r.status === 404) return []; // MockAPI answers 404 for an empty collection
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  const rows = await r.json();
  if (!Array.isArray(rows)) throw new Error(`${name}: unexpected response shape`);
  return rows;
}
async function create(name, body) {
  const r = await fetch(urls[name], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`POST ${name}: HTTP ${r.status}`);
  return r.json();
}

const [categories, companies, deliveries] = await Promise.all([read('categories'), read('companies'), read('deliveries')]);
const report = { mode: writesAllowed ? 'APPLY' : 'DRY RUN', proposed: [], blockers: [], done: [] };

// 1. Delivery category: independent of "transport-delivery-setup"
const transport = categories.find((c) => c.slug === 'transport-delivery-setup');
let delivery = categories.find((c) => c.slug === 'delivery');
if (delivery) {
  if (delivery.kind !== 'service' || delivery.isActive !== true) report.blockers.push(`category "delivery" exists (id ${delivery.id}) but is kind=${delivery.kind}, isActive=${delivery.isActive}; fix it by hand, this script never edits`);
} else {
  const template = transport ?? categories.find((c) => c.kind === 'service') ?? {};
  const body = {
    name: 'Delivery', nameAr: 'التوصيل', slug: 'delivery', kind: 'service', icon: template.icon ?? '', parentId: null,
    description: 'Independent delivery providers: outbound delivery and return shipments for rented and purchased equipment.',
    sortOrder: Math.max(0, ...categories.map((c) => Number(c.sortOrder) || 0)) + 1, isActive: true,
  };
  report.proposed.push({ resource: 'categories', action: 'create', body });
  if (writesAllowed) {
    delivery = await create('categories', body);
    report.done.push(`created category delivery with id ${delivery.id}`);
  }
}

// 2. Eligible delivery providers: approved company in the Delivery category (by the REAL id), service provider
const deliveryId = delivery?.id ? String(delivery.id) : null;
const providers = deliveryId
  ? companies.filter((c) => String(c.serviceCategoryId) === deliveryId && c.status === 'approved' && c.companyType === 'service_provider') // same rule as isEligibleDeliveryProvider in the app
  : [];
if (!providers.length) report.blockers.push('no approved company exists in the Delivery category: register one through the wizard and approve it as an admin (never fabricate one)');

// 3. Legacy shipment records
const legacy = deliveries.filter((d) => !d.recordType);
const known = new Set(companies.map((c) => String(c.id)));
const dangling = deliveries.filter((d) => d.deliveryProviderCompanyId && !known.has(String(d.deliveryProviderCompanyId)));
const both = deliveries.filter((d) => d.orderId && d.rentalId);
report.legacy = {
  total: deliveries.length,
  withoutRecordType: legacy.length,
  referencingBothOrderAndRental: both.length,
  referencingMissingProviderCompany: dangling.length,
  note: 'Legacy rows are left untouched. The app treats rows without recordType as invalid shipments (see core delivery validation).',
};

// 4. Active contract: supplier company 1 -> an eligible provider that covers Amman. Only proposed when both companies are verified.
const supplier = companies.find((c) => String(c.id) === '1' && c.status === 'approved');
const provider = providers.find((c) => (c.serviceAreas ?? []).includes('Amman'));
const hasContract = deliveries.some((d) => d.recordType === 'contract' && d.status === 'active' && String(d.supplierCompanyId) === '1' && provider && String(d.deliveryProviderCompanyId) === String(provider.id));
if (!supplier) report.blockers.push('supplier company 1 is not an approved company in the API, so no contract is proposed for it');
else if (!provider) report.blockers.push('no approved Delivery provider covers Amman, so no contract is proposed');
else if (!hasContract) {
  // same schema as normalizeContract in core/integration/delivery-cycle.ts; fee and payer stay null (quote pending) until the supplier sets them
  const body = { recordType: 'contract', supplierCompanyId: String(supplier.id), deliveryProviderCompanyId: String(provider.id), status: 'active', serviceAreas: ['Amman'], feePerLeg: null, feePayer: null, createdAt: new Date().toISOString() };
  report.proposed.push({ resource: 'deliveries', action: 'create', body, note: 'needs --contracts to be written' });
  if (writesAllowed && withContracts) {
    const saved = await create('deliveries', body);
    report.done.push(`created active contract ${saved.id}`);
  }
}

// 5. Re-verify after writes
if (report.done.length) {
  const after = await read('categories');
  report.verified = { deliveryCategoryPresent: after.some((c) => c.slug === 'delivery'), duplicates: after.filter((c) => c.slug === 'delivery').length };
}
console.log(JSON.stringify(report, null, 2));
