// 03 recommendation, 04 comparison, 07 rental advisor, 08 availability, 12 package, 19 pricing.
import { EVENT_TYPES, PRODUCT_CATEGORIES } from '../../../core/ai/models/domain.models';
import type { Product } from '../../../core/ai/models/domain.models';
import { availableUnits, compareOffers, rentalNights, median, money, priceEvidence, rentalPrice, rentOrBuy, splitAcrossSuppliers } from '../../../core/ai/utils/maths';
import { arr, int, obj, oneOf, str } from '../../../core/ai/validators/schema';
import { cards, list, NO_CATALOG, table, text } from './kit';
import type { FeatureForm, Io, Values } from './kit';

async function chosen(v: Values, io: Io, min: number): Promise<{ picked: Product[]; all: Product[] }> {
  const all = await io.ai.catalog.products();
  if (!all.length) throw new Error(NO_CATALOG);
  const picked = all.filter((p) => v.ids('products').includes(p.id));
  if (picked.length < min) throw new Error(min > 1 ? `Select at least ${min} products.` : 'Select a product.');
  return { picked, all };
}

const quantity = { key: 'quantity', label: 'Quantity', type: 'number', required: true, value: 1 } as const;
const start = { key: 'start', label: 'From', type: 'date', required: true } as const;
const end = { key: 'end', label: 'To', type: 'date', required: true } as const;
const pickOne = { key: 'products', label: 'Product', type: 'products' } as const;

const recommend: FeatureForm = {
  button: 'Recommend equipment',
  fields: [
    { key: 'request', label: 'What do you need? (Arabic or English)', type: 'textarea', required: true, hint: 'مثال: عرس 150 شخص بحديقة، بدي كراسي وطاولات وإضاءة' },
    { key: 'guests', label: 'Guests', type: 'number' },
  ],
  async run(v, { ai, signal }) {
    const plan = await ai.structured<{ items: { category: string; quantity: number; offer: string; why: string }[]; questions: string[] }>({
      system: 'Turn the request into equipment categories and quantities. Use rent for one-off events and buy only if the user wants to keep the items. Put missing details in "questions".',
      user: `${ai.security.requireText(v.text('request'))}${v.num('guests') ? `\nGuests: ${v.num('guests')}` : ''}`,
      schema: obj({ items: arr(obj({ category: oneOf(PRODUCT_CATEGORIES), quantity: int(1, 20_000), offer: oneOf(['rent', 'buy']), why: str() }), 9), questions: arr(str(), 4) }),
      signal,
    });
    const products = await ai.catalog.products();
    const matched: Product[] = [];
    const rows = plan.items.map((item) => {
      const rent = item.offer === 'rent';
      const unit = (p: Product) => (rent ? p.rentPricePerDay : p.salePrice);
      const options = products
        .filter((p) => p.category === item.category && unit(p) > 0 && p.offerType !== (rent ? 'sale' : 'rent'))
        .sort((a, b) => unit(a) - unit(b));
      const best = options.find((p) => (rent ? p.rentQuantity : p.quantity) >= item.quantity) ?? options[0];
      matched.push(...options.slice(0, 2));
      const stock = best ? (rent ? best.rentQuantity : best.quantity) : 0;
      return [item.category, item.quantity, item.offer, item.why, best?.name ?? 'none listed', best ? money(unit(best) * item.quantity) : '-', best ? (stock >= item.quantity ? 'listed stock enough' : `only ${stock} listed`) : '-'];
    });
    return [
      table('Recommended equipment', ['Category', 'Qty', 'Rent/Buy', 'Why', 'Cheapest suitable listing', 'JOD (1 day for rent)', 'Stock'], rows),
      ...(plan.questions.length ? [list('To be more exact, tell me', plan.questions)] : []),
      ...(products.length ? [cards('Real products', matched)] : [text('Products', NO_CATALOG)]),
    ];
  },
};

const comparison: FeatureForm = {
  button: 'Compare',
  fields: [
    { key: 'products', label: 'Products to compare', type: 'products', multiple: true },
    quantity,
    { key: 'mode', label: 'Rent or buy', type: 'select', options: ['rent', 'buy'], value: 'rent' },
    { key: 'start', label: 'Rental from', type: 'date' },
    { key: 'end', label: 'Rental to', type: 'date' },
  ],
  async run(v, io) {
    const { picked } = await chosen(v, io, 2);
    const mode = v.text('mode') as 'rent' | 'buy';
    const dated = mode === 'rent' && v.text('start') && v.text('end');
    const days = dated ? rentalNights(v.text('start'), v.text('end')) : 1;
    const reservations = dated ? await io.ai.catalog.reservations() : [];
    const rows = compareOffers(picked, v.num('quantity'), days, mode, (p) =>
      mode === 'buy' ? p.quantity : dated ? availableUnits(p, reservations, v.text('start'), v.text('end')) : p.rentQuantity,
    );
    const facts = rows.map((r) => `${r.product.name}: total ${r.total} JOD, deposit ${r.deposit}, available ${r.free}, rating ${r.product.reviewCount ? r.product.rating : 'none'}, terms: ${r.product.rentalTerms || 'not stated'}`);
    const verdict = await io.ai.structured<{ best: string; reasons: string[] }>({
      system: 'Pick the best offer for the user and explain with the figures given. Do not recalculate or add facts.',
      user: io.ai.security.untrusted('offers', facts.join('\n')),
      schema: obj({ best: oneOf(rows.map((r) => r.product.name)), reasons: arr(str(), 4) }),
      signal: io.signal,
    });
    return [
      table(
        `Offers for ${v.num('quantity')} units${mode === 'rent' ? `, ${days} day(s)` : ''}`,
        ['Product', 'Unit JOD', 'Total JOD', 'Deposit', 'Delivery', 'Available', 'Rating', 'Specs', 'Terms', 'Pros', 'Cons'],
        rows.map((r) => [r.product.name, r.unit, r.total, r.deposit, r.product.deliveryFee, r.free, r.product.reviewCount ? `${r.product.rating} (${r.product.reviewCount})` : 'none', r.product.specs || '-', r.product.rentalTerms || '-', r.pros.join('; '), r.cons.join('; ')]),
      ),
      list(`AI pick: ${verdict.best}`, verdict.reasons),
    ];
  },
};

const rentalAdvisor: FeatureForm = {
  button: 'Rent or buy?',
  fields: [pickOne, quantity, start, end, { key: 'transport', label: 'Your own transport cost if you buy (JOD)', type: 'number' }],
  async run(v, io) {
    const { picked, all } = await chosen(v, io, 1);
    const p = picked[0]!;
    const result = rentOrBuy(p, v.num('quantity'), v.text('start'), v.text('end'));
    const buy = result.buyTotal === null ? null : money(result.buyTotal + v.num('transport'));
    const advice = result.rentTotal !== null && buy !== null ? (result.rentTotal <= buy ? 'Renting is cheaper.' : 'Buying is cheaper (storage and resale are not counted).') : result.advice === 'rent' ? 'This supplier only rents it.' : result.advice === 'buy' ? 'This supplier only sells it.' : 'No price is listed.';
    const others = all.filter((o) => o.id !== p.id && o.category === p.category).slice(0, 6);
    return [
      table('Totals', ['Option', 'JOD'], [['Rent (with delivery)', result.rentTotal ?? 'not offered'], ['Refundable deposit if rented', result.deposit], ['Buy (with delivery and transport)', buy ?? 'not offered']]),
      text('Advice', advice),
      cards('Other offers in this category', others),
    ];
  },
};

const availability: FeatureForm = {
  button: 'Check availability',
  note: 'Calculated from stored reservations. It is not a reservation and must be re-checked when ordering.',
  fields: [pickOne, quantity, start, end],
  async run(v, io) {
    const { picked, all } = await chosen(v, io, 1);
    const p = picked[0]!;
    const need = v.num('quantity');
    const reservations = await io.ai.catalog.reservations();
    const free = (o: Product) => (o.offerType === 'sale' ? 0 : availableUnits(o, reservations, v.text('start'), v.text('end')));
    const days = rentalNights(v.text('start'), v.text('end'));
    const mine = free(p);
    if (mine >= need) {
      return [list('Available', [`${p.name}: ${mine} free for ${days} day(s). Rental cost ${rentalPrice(p, need, v.text('start'), v.text('end')).total} JOD.`], 'ok')];
    }
    const { parts, missing } = splitAcrossSuppliers(all.filter((o) => o.category === p.category).map((product) => ({ product, free: free(product) })), need);
    return [
      list('Not enough in one listing', [`${p.name}: only ${mine} of ${need} free.`], 'warn'),
      table('Split across listings', ['Product', 'Quantity', 'Rental JOD'], parts.map((s) => [s.product.name, s.quantity, rentalPrice(s.product, s.quantity, v.text('start'), v.text('end')).total])),
      missing ? list('Still missing', [`${missing} units cannot be covered for these dates.`], 'warn') : list('Covered', ['The split covers the full quantity.'], 'ok'),
    ];
  },
};

const packageBuilder: FeatureForm = {
  button: 'Build package',
  note: 'You edit the draft before using it. Publishing packages is not available on the platform yet.',
  fields: [
    { key: 'type', label: 'Event type', type: 'select', options: EVENT_TYPES, value: 'wedding' },
    { key: 'guests', label: 'Guests', type: 'number', required: true },
    { key: 'requirements', label: 'Requirements', type: 'textarea' },
  ],
  async run(v, { ai, signal }) {
    const ctx = ai.context();
    const mine = <T extends { companyId: string }>(rows: T[]) => (ctx.role === 'admin' ? rows : rows.filter((r) => r.companyId === ctx.companyId));
    const [products, listings] = [mine(await ai.catalog.products()), mine(await ai.catalog.listings())];
    if (!products.length && !listings.length) throw new Error('Your company has no products or services in the External API yet, so a package cannot be built from real items.');
    const ids = [...products.map((p) => `P${p.id}`), ...listings.map((l) => `S${l.id}`)].slice(0, 60);
    const catalog = [...products.map((p) => `P${p.id}: ${p.name} (${p.category})`), ...listings.map((l) => `S${l.id}: ${l.name} (${l.kind})`)].slice(0, 60);
    const draft = await ai.structured<{ name: string; description: string; items: { id: string; quantity: number }[] }>({
      system: 'Compose a package using only ids from the list. Do not mention prices.',
      user: `Event ${v.text('type')}, ${v.num('guests')} guests. ${ai.security.clean(v.text('requirements'))}\n${ai.security.untrusted('my catalog', catalog.join('\n'))}`,
      schema: obj({ name: str(), description: str(), items: arr(obj({ id: oneOf(ids), quantity: int(1, 20_000) }), 12) }),
      signal,
    });
    let total = 0;
    const rows = draft.items.map((i) => {
      const product = i.id.startsWith('P') ? products.find((p) => `P${p.id}` === i.id) : undefined;
      const listing = product ? undefined : listings.find((l) => `S${l.id}` === i.id);
      const unit = product ? product.rentPricePerDay || product.salePrice : (listing?.price ?? 0);
      const qty = listing && listing.unit !== 'person' ? 1 : i.quantity;
      const line = money(unit * qty);
      total = money(total + line);
      return [product?.name ?? listing?.name ?? i.id, qty, unit, line];
    });
    return [
      table('Package lines (verified prices, one day)', ['Item', 'Qty', 'Unit JOD', 'Line JOD'], [...rows, ['Total', '', '', total]]),
      { kind: 'draft', title: 'Editable description', text: `${draft.name}\n\n${draft.description}\n\nTotal at list prices: ${total} JOD` },
    ];
  },
};

const pricing: FeatureForm = {
  button: 'Analyse price',
  note: 'Suggestion only. Nothing is changed; you decide.',
  fields: [pickOne],
  async run(v, io) {
    const { picked, all } = await chosen(v, io, 1);
    const p = picked[0]!;
    const ctx = io.ai.context();
    if (ctx.role !== 'admin' && p.companyId !== ctx.companyId) throw new Error('Choose one of your own products.');
    const evidence = priceEvidence(p, all, await io.ai.catalog.reservations());
    const saleMedian = median(all.filter((o) => o.id !== p.id && o.category === p.category && o.salePrice > 0).map((o) => o.salePrice));
    return [
      table('Evidence', ['Measure', 'Value'], [
        ['Your daily price (JOD)', p.rentPricePerDay || 'none'],
        ['Median of comparables (JOD)', evidence.medianDaily ?? 'no data'],
        ['Comparable listings', evidence.comparables],
        ['Utilisation, last 90 days', evidence.utilisation === null ? 'no rental history' : `${Math.round(evidence.utilisation * 100)}%`],
        ['Median sale price (JOD)', saleMedian ?? 'no data'],
      ]),
      list('Why', evidence.reasons),
      text('Suggested daily price', evidence.suggestion === null ? 'Not enough data to suggest one.' : `${evidence.suggestion} JOD`),
    ];
  },
};

export const SHOPPING_FORMS: Record<string, FeatureForm> = {
  'equipment-recommendation': recommend,
  'offer-comparison': comparison,
  'rental-advisor': rentalAdvisor,
  'availability-assistant': availability,
  'package-builder': packageBuilder,
  'pricing-advisor': pricing,
};
