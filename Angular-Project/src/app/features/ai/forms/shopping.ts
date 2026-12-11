// 03 recommendation, 04 comparison, 07 rental advisor, 08 availability, 12 package, 19 pricing.
import { EVENT_TYPES, PRODUCT_CATEGORIES } from '../../../core/ai/models/domain.models';
import type { Product } from '../../../core/ai/models/domain.models';
import { availableUnits, categoryDemand, compareOffers, rentalNights, median, money, priceEvidence, rentalPrice, rentOrBuy, splitAcrossSuppliers } from '../../../core/ai/utils/maths';
import { arr, int, obj, oneOf, str } from '../../../core/ai/validators/schema';
import { cards, list, NO_CATALOG, table, text } from './kit';
import type { Block, FeatureForm, Io, Values } from './kit';
import { PACKAGE_HANDOFF_KEY, suggestPackage } from '../package-suggest';
import { planCart } from '../cart-plan';
import type { Need } from '../cart-plan';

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
    { key: 'priority', label: 'What matters most to you?', type: 'select', options: ['lowest total', 'best rating', 'full quantity available', 'no delivery fee', 'lowest deposit'], value: 'lowest total' },
  ],
  async run(v, io) {
    const { picked } = await chosen(v, io, 2);
    const priority = v.text('priority') || 'lowest total';
    const mode = v.text('mode') as 'rent' | 'buy';
    const dated = mode === 'rent' && v.text('start') && v.text('end');
    const days = dated ? rentalNights(v.text('start'), v.text('end')) : 1;
    const reservations = dated ? await io.ai.catalog.reservations() : [];
    const rows = compareOffers(picked, v.num('quantity'), days, mode, (p) =>
      mode === 'buy' ? p.quantity : dated ? availableUnits(p, reservations, v.text('start'), v.text('end')) : p.rentQuantity,
    );
    // The customer's criterion decides the order; ties fall back to the lowest total.
    const key: Record<string, (r: (typeof rows)[number]) => number> = {
      'lowest total': (r) => r.total,
      'best rating': (r) => -(r.product.reviewCount ? r.product.rating : 0),
      'full quantity available': (r) => (r.meets ? 0 : 1),
      'no delivery fee': (r) => r.product.deliveryFee,
      'lowest deposit': (r) => r.deposit,
    };
    const by = key[priority] ?? key['lowest total']!;
    rows.sort((a, b) => by(a) - by(b) || a.total - b.total);
    const facts = rows.map((r) => `${r.product.name}: total ${r.total} JOD, deposit ${r.deposit}, available ${r.free}, rating ${r.product.reviewCount ? r.product.rating : 'none'}, terms: ${r.product.rentalTerms || 'not stated'}`);
    const verdict = await io.ai.structured<{ best: string; reasons: string[] }>({
      system: `Pick the best offer for the user, whose main criterion is "${priority}", and explain with the figures given. Do not recalculate or add facts.`,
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
      list(`Best by "${priority}" (calculated): ${rows[0]!.product.name}`, [`Sorted by your criterion; the AI pick below explains it.`], 'ok'),
      list(`AI pick: ${verdict.best}`, verdict.reasons),
      cards('Offers', rows.map((r) => r.product)),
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
      cards('This offer', [p]),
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
      return [list('Available', [`${p.name}: ${mine} free for ${days} day(s). Rental cost ${rentalPrice(p, need, v.text('start'), v.text('end')).total} JOD.`], 'ok'), cards('Book it', [p])];
    }
    const { parts, missing } = splitAcrossSuppliers(all.filter((o) => o.category === p.category).map((product) => ({ product, free: free(product) })), need);
    return [
      list('Not enough in one listing', [`${p.name}: only ${mine} of ${need} free.`], 'warn'),
      table('Split across listings', ['Product', 'Quantity', 'Rental JOD'], parts.map((s) => [s.product.name, s.quantity, rentalPrice(s.product, s.quantity, v.text('start'), v.text('end')).total])),
      cards('Listings in the split', parts.map((x) => x.product)),
      missing ? list('Still missing', [`${missing} units cannot be covered for these dates.`], 'warn') : list('Covered', ['The split covers the full quantity.'], 'ok'),
    ];
  },
};

const packageBuilder: FeatureForm = {
  button: 'Build package',
  note: 'The suggestion uses only your own products. Open it in Manage Products to change lines and quantities, see the price, and publish.',
  fields: [
    { key: 'type', label: 'Event type', type: 'select', options: EVENT_TYPES, value: 'wedding' },
    { key: 'guests', label: 'Guests', type: 'number', required: true },
    { key: 'requirements', label: 'Requirements', type: 'textarea' },
  ],
  async run(v, { ai, signal }) {
    const ctx = ai.context();
    const mine = <T extends { companyId: string }>(rows: T[]) => (ctx.role === 'admin' ? rows : rows.filter((r) => r.companyId === ctx.companyId));
    const [products, listings] = [mine(await ai.catalog.products()), mine(await ai.catalog.listings())];
    if (products.length < 2) throw new Error('Your company needs at least two published products in the External API to build a package.');
    const s = await suggestPackage(
      ai,
      { type: v.text('type'), guests: v.num('guests'), requirements: v.text('requirements') },
      products.map((p) => ({ id: p.id, name: p.name, category: p.category })),
      listings.filter((l) => l.kind !== 'package').map((l) => ({ id: l.id, name: l.name, kind: l.kind, price: l.price, unit: l.unit })),
      signal,
    );
    let sale = 0;
    let rent = 0;
    const rows = s.items.map((i) => {
      const p = products.find((x) => x.id === i.productId)!;
      const saleLine = p.offerType !== 'rent' && p.salePrice ? money(p.salePrice * i.quantity) : null;
      const rentLine = p.offerType !== 'sale' && p.rentPricePerDay ? money(p.rentPricePerDay * i.quantity) : null;
      sale = saleLine === null || Number.isNaN(sale) ? NaN : money(sale + saleLine);
      rent = rentLine === null || Number.isNaN(rent) ? NaN : money(rent + rentLine);
      return [p.name, i.quantity, saleLine ?? '-', rentLine ?? '-'];
    });
    const fmt = (n: number) => (Number.isNaN(n) ? 'not every product offers this' : n);
    if (ctx.role === 'company') {
      try {
        sessionStorage.setItem(PACKAGE_HANDOFF_KEY, JSON.stringify({ companyId: ctx.companyId, suggestion: s }));
      } catch {
        // storage full or blocked: the page still shows the suggestion
      }
    }
    return [
      text(s.name, s.description),
      table('Package lines (verified prices from your products)', ['Product', 'Qty', 'Buy JOD', 'Rent JOD / day'], [...rows, ['Initial total', '', fmt(sale), fmt(rent)]]),
      ...(s.services.length ? [table('Your services to offer with it (booked separately)', ['Service', 'Type', 'Price JOD', 'Per'], s.services.map((x) => [x.name, x.kind, x.price, x.unit]))] : []),
      ...(ctx.role === 'company'
        ? [{ kind: 'cards' as const, title: 'Edit and publish', cards: [{ title: 'Open this package in Manage Products', subtitle: 'Change lines and quantities, check the price, then save as draft or publish.', image: '', link: '/dashboard/company/products?aiPackage=1' }] }]
        : []),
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
    const demand = categoryDemand(p, all, await io.ai.catalog.reservations());
    const saleMedian = median(all.filter((o) => o.id !== p.id && o.category === p.category && o.salePrice > 0).map((o) => o.salePrice));
    return [
      table('Evidence', ['Measure', 'Value'], [
        ['Your daily price (JOD)', p.rentPricePerDay || 'none'],
        ['Median of comparables (JOD)', evidence.medianDaily ?? 'no data'],
        ['Comparable listings', evidence.comparables],
        ['Utilisation, last 90 days', evidence.utilisation === null ? 'no rental history' : `${Math.round(evidence.utilisation * 100)}%`],
        ['Median sale price (JOD)', saleMedian ?? 'no data'],
        ['Category rentals, last 12 months (unit-days)', demand.rentalsLastYear],
        ['Category stock booked, next 60 days', demand.demandAhead === null ? 'no rentable stock' : `${Math.round(demand.demandAhead * 100)}%`],
        ['This month', demand.season],
        ['Busy months (category)', demand.busyMonths.length ? demand.busyMonths.map(monthName).join(', ') : 'none found'],
        ['Quiet months (category)', demand.quietMonths.length ? demand.quietMonths.map(monthName).join(', ') : 'none found'],
      ]),
      list('Why', evidence.reasons),
      text('Suggested daily price', evidence.suggestion === null ? 'Not enough data to suggest one.' : `${evidence.suggestion} JOD`),
      list('Season and demand (calculated from stored rentals, not a forecast)', seasonAdvice(demand, evidence.suggestion)),
    ];
  },
};

const monthName = (m: number) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]!;

function seasonAdvice(d: ReturnType<typeof categoryDemand>, base: number | null): string[] {
  if (!d.rentalsLastYear) return ['No rentals in this category in the last 12 months, so no seasonal advice.'];
  const out: string[] = [];
  if (base !== null && d.busyMonths.length) out.push(`In busy months (${d.busyMonths.map(monthName).join(', ')}) a price near ${money(base * 1.1)} JOD/day is supported by demand.`);
  if (base !== null && d.quietMonths.length) out.push(`In quiet months (${d.quietMonths.map(monthName).join(', ')}) consider about ${money(base * 0.9)} JOD/day or a weekly price.`);
  if (d.demandAhead !== null && d.demandAhead > 0.6) out.push('More than 60% of the category is already booked for the next 60 days: demand is high.');
  if (d.demandAhead !== null && d.demandAhead < 0.15) out.push('Less than 15% of the category is booked for the next 60 days: demand is low.');
  return out.length ? out : ['Demand is about average; keep the suggested price.'];
}

/**
 * AIF-32 AI Smart Cart. The model only turns the request into categories, quantities and priorities. planCart() picks the real products
 * and prices; with a budget the plan must fit it. The cart block adds the lines only after the customer's click and a fresh check.
 */
const smartCart: FeatureForm = {
  button: 'Build my cart',
  note: 'The AI suggests what you need; the products, prices and stock come from the marketplace. Nothing is added until you click "Add all to cart".',
  fields: [
    { key: 'request', label: 'Describe your event and what you need (Arabic or English)', type: 'textarea', required: true, hint: 'مثال: بدي أعمل عرس لـ 150 شخص بحديقة، بدي كراسي وطاولات وإضاءة وديكور' },
    { key: 'guests', label: 'Guests', type: 'number' },
    { key: 'budget', label: 'Budget for these items in JOD (optional)', type: 'number', hint: 'With a budget, every product together must fit it.' },
    { key: 'start', label: 'From (rental start)', type: 'date', required: true },
    { key: 'end', label: 'To (rental end)', type: 'date', required: true },
    { key: 'event', label: 'Link the items to my event (optional)', type: 'event' },
  ],
  async run(v, { ai, signal, status }) {
    const start = v.text('start');
    const end = v.text('end');
    if (!start || !end || end <= start) throw new Error('The end date must be after the start date.');
    const products = await ai.catalog.products();
    if (!products.length) throw new Error(NO_CATALOG);
    status('Reading your request…');
    const plan = await ai.structured<{ items: Need[]; budget: number; questions: string[] }>({
      system: 'Turn the event request into the equipment to get: category, quantity, rent or buy, and priority. "must" is what the event cannot do without; '
        + '"nice" is decoration or extras that can be left out. Use rent for one-off events and buy only if the user wants to keep the items. '
        + 'Size quantities to the guests. If the user states a budget in JOD, put it in "budget", otherwise 0. Put missing details in "questions".',
      // The form already gives the dates and maybe the budget, so the model is told and does not ask for them again.
      user: `${ai.security.requireText(v.text('request'))}${v.num('guests') ? `\nGuests: ${v.num('guests')}` : ''}\nDates: ${start} to ${end} (already known)`
        + (v.num('budget') > 0 ? `\nBudget: ${v.num('budget')} JOD (already known)` : ''),
      schema: obj({
        items: arr(obj({ category: oneOf(PRODUCT_CATEGORIES), quantity: int(1, 20_000), offer: oneOf(['rent', 'buy']), priority: oneOf(['must', 'nice']) }), 9),
        budget: int(0, 10_000_000),
        questions: arr(str(), 4),
      }),
      signal,
    });
    const budget = v.num('budget') > 0 ? v.num('budget') : plan.budget > 0 ? plan.budget : null;
    status('Checking prices and stock…');
    const wanted = new Set(plan.items.filter((i) => i.offer === 'rent').map((i) => i.category));
    const reservations = wanted.size ? await ai.catalog.reservations(products.filter((p) => wanted.has(p.category) && p.offerType !== 'sale').map((p) => p.id)) : [];
    const result = planCart(plan.items, products, reservations, start, end, budget);
    const blocks: Block[] = [{
      kind: 'cart',
      // The total and whether it fits are shown live by the cart block, since the customer can remove lines.
      title: 'Your cart plan',
      budget,
      eventId: v.text('event'),
      lines: result.lines.map((l) => ({
        productId: l.product.id, name: l.product.name, category: l.need.category, priority: l.need.priority, mode: l.mode, quantity: l.quantity,
        unitPrice: l.unitPrice, cost: l.cost, deposit: l.deposit, startDate: start, endDate: end,
      })),
    }];
    if (!result.fits && result.cheapestPossible !== null) {
      blocks.push(list('Budget', [`The cheapest products that cover the essential items cost ${result.cheapestPossible} JOD, which is more than ${budget} JOD.`, 'Raise the budget, lower the quantities in your request, or remove lines.'], 'warn'));
    }
    if (result.notes.length) blocks.push(list('Notes', result.notes, 'warn'));
    if (plan.questions.length) blocks.push(list('To be more exact, tell me', plan.questions));
    if (result.lines.length) blocks.push(cards('The chosen products', result.lines.map((l) => l.product), (p) => {
      const l = result.lines.find((x) => x.product.id === p.id)!;
      return l.cheaper ? `${l.cheaper} cheaper option(s) exist` : 'The cheapest suitable option';
    }));
    return blocks;
  },
};

export const SHOPPING_FORMS: Record<string, FeatureForm> = {
  'equipment-recommendation': recommend,
  'offer-comparison': comparison,
  'rental-advisor': rentalAdvisor,
  'availability-assistant': availability,
  'package-builder': packageBuilder,
  'pricing-advisor': pricing,
  'smart-cart': smartCart,
};
