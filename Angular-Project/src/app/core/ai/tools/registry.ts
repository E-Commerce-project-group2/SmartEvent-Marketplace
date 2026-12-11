// The strict tool list of the assistant. Tools read live data and compute in TypeScript; none writes data.
import { ALL_ROLES, SELLER_ROLES } from '../../auth/auth.models';
import type { AiCard, ToolDefinition, ToolResult } from '../models/ai.models';
import { EVENT_TYPES, PRODUCT_CATEGORIES } from '../models/domain.models';
import type { Listing, OrderStatusRow, Product, Reservation } from '../models/domain.models';
import { allocate, availableUnits, compareOffers, defaultShares, rentalNights } from '../utils/maths';
import { arr, int, num, obj, oneOf, str } from '../validators/schema';
import { guidelineQuantities } from '../utils/guidelines';

export interface ToolDeps {
  catalog: {
    products(): Promise<Product[]>;
    listings(): Promise<Listing[]>;
    reservations(productIds?: string | string[]): Promise<Reservation[]>;
    myOrders(userId: string): Promise<OrderStatusRow[]>;
  };
  image(prompt: string, userId: string, signal?: AbortSignal): Promise<string>;
  /** Cart access for the assistant (optional so the tools can be built without it; then the cart tools report that they are unavailable). */
  cart?: {
    propose(input: { productId: string; mode: 'buy' | 'rent'; quantity: number; startDate?: string | null; endDate?: string | null; eventId?: string | null }): Promise<{ ok: true; proposal: CartProposalView } | { ok: false; reason: string }>;
    add(userId: string, input: { productId: string; mode: 'buy' | 'rent'; quantity: number; startDate?: string | null; endDate?: string | null; eventId?: string | null }, shown?: CartProposalView): Promise<{ confirmed: boolean; message: string }>;
  };
  /** REV-10 public supplier score: null unless every approved metric has evidence. Optional: without it the comparison omits it. */
  quality?: { publicScore(companyId: string): Promise<{ score: number; grade: string } | null> };
  /** Customer workspace (core/integration/ai-workspace.service.ts). Optional: without it these tools report they are unavailable. */
  workspace?: {
    suggestions(userId: string): Promise<unknown[]>;
    compareQuotations(userId: string, eventId: string): Promise<unknown[]>;
    createEvent(userId: string, input: { name: string; type: string; date: string; attendees: number; budget: number }): Promise<{ confirmed: boolean; message: string }>;
    addRequirement(userId: string, eventId: string, r: { label: string; category: string; quantity: number; notes?: string }): Promise<{ confirmed: boolean; message: string }>;
    createRfq(userId: string, eventId: string, requirementIds: string[], supplierIds: string[], expiresAt: string): Promise<{ confirmed: boolean; message: string }>;
    updateCartLine(userId: string, lineId: string, quantity: number | null): Promise<{ confirmed: boolean; message: string }>;
    requestBooking(userId: string, input: { serviceId: string; packageId: string | null; menuItemIds: string[]; eventType: string; schedule: { date: string; startTime: string; endTime: string }; guests: number; location: { address: string; city: string }; notes: string; eventId: string | null }): Promise<{ confirmed: boolean; message: string }>;
  };
}

export interface CartProposalView {
  productId: string;
  name: string;
  companyId: string;
  mode: 'buy' | 'rent';
  quantity: number;
  rental: { startDate: string; endDate: string } | null;
  eventId: string | null;
  unitPrice: number;
  estimatedTotal: number;
  unitsAvailable: number;
}

/** Only routes that exist and work. */
export const PAGES: Record<string, string> = {
  'ai-hub': '/ai',
  'event-designer': '/ai/event-designer',
  'room-scanner': '/ai/room-scanner',
  'budget-planner': '/ai/budget-planner',
  'schedule-generator': '/ai/schedule-generator',
  'venue-layout': '/ai/venue-layout-optimizer',
  'visual-search': '/ai/visual-product-search',
  companies: '/companies',
  profile: '/account',
  contact: '/contact',
};

export const productCard = (p: Product, note = ''): AiCard => ({
  title: p.name,
  subtitle: [p.offerType !== 'sale' && p.rentPricePerDay ? `Rent ${p.rentPricePerDay} JOD/day` : '', p.offerType !== 'rent' && p.salePrice ? `Buy ${p.salePrice} JOD` : '', note].filter(Boolean).join(' · '),
  image: p.image,
  link: `/products/${encodeURIComponent(p.id)}`,
  productId: p.id,
  offer: p.offerType,
  category: p.category,
});

/** Page of a venue, catering or service listing, so a card can lead to the booking request. Packages have no page of their own. */
export const listingLink = (l: { id: string; kind: string }): string =>
  l.kind === 'venue' ? `/venues/${encodeURIComponent(l.id)}` : l.kind === 'catering' ? `/catering/${encodeURIComponent(l.id)}` : l.kind === 'service' ? `/services/${encodeURIComponent(l.id)}` : '';

const brief = (p: Product) => ({ id: p.id, name: p.name, category: p.category, offer: p.offerType, rentPerDayJOD: p.rentPricePerDay, salePriceJOD: p.salePrice, saleStock: p.quantity, rentUnits: p.rentQuantity, rating: p.reviewCount ? p.rating : 'no reviews' });
const matches = (text: string, query: string) => !query || query.toLowerCase().split(/\s+/).some((w) => w.length > 1 && text.toLowerCase().includes(w));
const arabicEquipment: Readonly<Record<string, (typeof PRODUCT_CATEGORIES)[number]>> = {
  كرسي: 'Chairs', كراسي: 'Chairs', مقعد: 'Chairs', مقاعد: 'Chairs',
  طاوله: 'Tables', طاولات: 'Tables', منضده: 'Tables', مناضد: 'Tables',
  خيمه: 'Tents', خيم: 'Tents', خيام: 'Tents',
  صوت: 'Sound', صوتي: 'Sound', صوتيه: 'Sound', صوتيات: 'Sound', سماعه: 'Sound', سماعات: 'Sound', مكبرات: 'Sound',
  ميكروفون: 'Sound', ميكروفونات: 'Sound', مايك: 'Sound', مايكات: 'Sound',
  اضاءه: 'Lighting', اناره: 'Lighting', اضواء: 'Lighting',
  شاشه: 'Screens', شاشات: 'Screens', بروجكتر: 'Screens', بروجيكتور: 'Screens',
  ديكور: 'Decoration', زينه: 'Decoration', تزيين: 'Decoration',
  مسرح: 'Stages', مسارح: 'Stages', منصه: 'Stages', منصات: 'Stages',
};

function arabicProductCategories(query: string) {
  const words = query.normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .match(/\p{Script=Arabic}+/gu) ?? [];
  return new Set<string>(words.flatMap(word => {
    const category = arabicEquipment[word] ?? arabicEquipment[word.replace(/^و?(?:ال)?/, '')];
    return category ? [category] : [];
  }));
}

/** The catalog adapter can return a category ID instead of the assistant's category label. */
const productKindTerms: Readonly<Record<string, RegExp>> = {
  Chairs: /\b(chairs?|stools?|seats?)\b/i,
  Tables: /\b(tables?|desks?)\b/i,
  Tents: /\b(tents?|canop(?:y|ies)|marquees?)\b/i,
  Sound: /\b(speakers?(?!\s+podium)|microphones?|mics?|mixers?|sound|audio|pa)\b/i,
  Lighting: /\b(lights?|lighting|spotlights?)\b/i,
  Screens: /\b(screens?|displays?|projectors?|video wall)\b/i,
  Decoration: /\b(decor|decorations?|backdrops?|centerpieces?|arches?)\b/i,
  Stages: /\b(stages?|platforms?|podiums?)\b/i,
};

function matchesProductKind(product: Product, category: string): boolean {
  if (product.category.toLowerCase() === category.toLowerCase()) return true;
  if (PRODUCT_CATEGORIES.some(kind => kind.toLowerCase() === product.category.toLowerCase())) return false;
  return productKindTerms[category]?.test(product.name) ?? false;
}

const none = 'No matching records in the live catalog.';

/** The text of a rule violation thrown by the date or price helpers, or null when the call is fine. */
const rule = (test: () => unknown): string | null => {
  try {
    test();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'invalid';
  }
};

const NOT_BUILT = (what: string) => `${what} is not available in the platform yet, so nothing was done. Do not say it was done.`;

const cartArgs = obj({ product_id: str(), mode: oneOf(['buy', 'rent']), quantity: int(1, 1000), start: str(), end: str(), event_id: str() }, ['product_id', 'mode', 'quantity']);
const toInput = (a: Record<string, unknown>) => ({
  productId: String(a['product_id']), mode: a['mode'] as 'buy' | 'rent', quantity: Number(a['quantity']),
  startDate: a['start'] ? String(a['start']) : null, endDate: a['end'] ? String(a['end']) : null, eventId: a['event_id'] ? String(a['event_id']) : null,
});

/**
 * Cart tools. `preview_cart_item` only reads and checks. `add_to_cart` is a confirmed write: the agent asks the customer first, authorizes again,
 * and this tool checks everything again and answers `confirmed: true` only when CartService kept the line.
 */
function cartTools(deps: ToolDeps): ToolDefinition[] {
  const cart = deps.cart;
  const unavailable = cart ? undefined : NOT_BUILT('The shopping cart');
  const customerOnly = ['customer'] as const;
  return [
    {
      name: 'preview_cart_item', description: 'Call this immediately when the customer asks to put equipment in their cart, including Arabic such as ضيف الكرسي للكارت. Required inputs: product_id, buy or rent, and quantity. Buy needs no dates or event details. Rent needs start and end. This checks the proposal without saving.',
      parameters: cartArgs, roles: customerOnly, needsConfirm: false, unavailable,
      async execute(a) {
        const r = await cart!.propose(toInput(a));
        if (!r.ok) return { data: { ok: false, problem: r.reason } };
        const p = r.proposal;
        return { data: { ok: true, ...p, note: 'Nothing was added. If the customer requested the addition, call add_to_cart now with the same values. The application shows the Allow / No dialog before saving.' }, cards: [{ title: p.name, subtitle: `${p.mode === 'rent' ? `Rent ${p.quantity} from ${p.rental!.startDate} to ${p.rental!.endDate}` : `Buy ${p.quantity}`} · about ${p.estimatedTotal} JOD`, image: '', link: '' }] };
      },
    },
    {
      name: 'add_to_cart', description: 'For an explicit request to add an item to the cart, call this immediately after a successful preview with the same inputs. The application pauses for Allow / No before saving. Do not ask for a separate chat confirmation. Adding to the cart does not place an order or charge the customer.',
      parameters: cartArgs, roles: customerOnly, needsConfirm: true, write: true, unavailable,
      async execute(a, ctx) {
        const input = toInput(a);
        const result = await cart!.add(ctx.userId, input);
        return { data: { message: result.message }, confirmed: result.confirmed };
      },
    },
  ];
}

/**
 * Customer workspace tools. Reads are plain; every write asks the customer first (agent confirmation), is authorized again, and is
 * reported as done only when the service returns confirmed: true from the saved record.
 */
function workspaceTools(deps: ToolDeps): ToolDefinition[] {
  const w = deps.workspace;
  const unavailable = w ? undefined : NOT_BUILT('The event workspace');
  const roles = ['customer'] as const;
  const write = (name: string, description: string, parameters: ToolDefinition['parameters'], run: (a: Record<string, unknown>, userId: string) => Promise<{ confirmed: boolean; message: string }>): ToolDefinition => ({
    name, description, parameters, roles, needsConfirm: true, write: true, unavailable,
    async execute(a, ctx) {
      const r = await run(a, ctx.userId);
      return { data: { message: r.message }, confirmed: r.confirmed };
    },
  });
  return [
    {
      name: 'get_event_suggestions', description: "Reminders from the customer's own upcoming events: open requirements and open tasks. Done items are never listed.",
      parameters: obj({}, []), roles, needsConfirm: false, unavailable,
      async execute(_a, ctx) {
        const rows = await w!.suggestions(ctx.userId);
        return { data: rows.length ? rows : 'No upcoming event has open requirements or tasks.' };
      },
    },
    {
      name: 'compare_quotations', description: "Compare the quotations received for one of the customer's events. Totals are computed by the platform.",
      parameters: obj({ event_id: str() }), roles, needsConfirm: false, unavailable,
      async execute(a, ctx) {
        const rows = await w!.compareQuotations(ctx.userId, String(a['event_id']));
        return { data: rows.length ? rows : 'No quotation requests for this event.' };
      },
    },
    write('create_event', 'Create a new event in planning status.', obj({ name: str(), type: oneOf(['Wedding', 'Conference', 'Exhibition', 'Birthday', 'Other']), date: str(), attendees: int(1, 20_000), budget: num() }, ['name', 'type', 'date', 'attendees']),
      (a, userId) => w!.createEvent(userId, { name: String(a['name']), type: String(a['type']), date: String(a['date']), attendees: Number(a['attendees']), budget: Number(a['budget'] ?? 0) })),
    write('update_event', "Add one requirement (item and quantity) to the customer's own event.", obj({ event_id: str(), label: str(), category: str(), quantity: int(1, 20_000), notes: str() }, ['event_id', 'label', 'quantity']),
      (a, userId) => w!.addRequirement(userId, String(a['event_id']), { label: String(a['label']), category: String(a['category'] ?? ''), quantity: Number(a['quantity']), notes: a['notes'] ? String(a['notes']) : '' })),
    write('create_rfq', 'Send a request for quotation for some requirements of an event to approved suppliers.', obj({ event_id: str(), requirement_ids: arr(str(), 50), supplier_ids: arr(str(), 10), expires_at: str() }),
      (a, userId) => w!.createRfq(userId, String(a['event_id']), a['requirement_ids'] as string[], a['supplier_ids'] as string[], String(a['expires_at']))),
    write('update_cart', 'Change the quantity of a cart line, or remove it (quantity 0).', obj({ line_id: str(), quantity: int(0, 1000) }),
      (a, userId) => w!.updateCartLine(userId, String(a['line_id']), Number(a['quantity']) === 0 ? null : Number(a['quantity']))),
    write('create_booking_request', 'Put a service, venue or catering booking request in the cart (sent from the cart; no payment).', obj({
      service_id: str(), package_id: str(), event_type: str(), date: str(), start_time: str(), end_time: str(), guests: int(1, 20_000), address: str(), city: str(), notes: str(), event_id: str(),
    }, ['service_id', 'event_type', 'date', 'start_time', 'end_time', 'guests', 'address', 'city']),
      (a, userId) => w!.requestBooking(userId, {
        serviceId: String(a['service_id']), packageId: a['package_id'] ? String(a['package_id']) : null, menuItemIds: [], eventType: String(a['event_type']),
        schedule: { date: String(a['date']), startTime: String(a['start_time']), endTime: String(a['end_time']) }, guests: Number(a['guests']),
        location: { address: String(a['address']), city: String(a['city']) }, notes: a['notes'] ? String(a['notes']) : '', eventId: a['event_id'] ? String(a['event_id']) : null,
      })),
  ];
}

export function buildTools(deps: ToolDeps): ToolDefinition[] {
  const read = (name: string, description: string, parameters: ToolDefinition['parameters'], execute: ToolDefinition['execute'], extra: Partial<ToolDefinition> = {}): ToolDefinition =>
    ({ name, description, parameters, roles: ALL_ROLES, needsConfirm: false, execute, ...extra });
  const missing = (name: string, description: string, what: string): ToolDefinition =>
    read(name, description, obj({}, []), async () => ({ data: null }), { unavailable: NOT_BUILT(what) });
  const find = async (id: string) => {
    const product = (await deps.catalog.products()).find((p) => p.id === id);
    if (!product) throw new Error('Unknown product id. Search first and use an id from the results.');
    return product;
  };
  const open = async (page: string): Promise<ToolResult> => ({ data: { opened: page }, navigate: PAGES[page]! });

  return [
    read(
      'search_products',
      'Search the live product catalog for actual recommendations. Use a short item name in Arabic or English, or set a category. Search each equipment kind separately when needed. Keep the date, guest count and total event budget out of the item query.',
      obj({ query: str(), category: oneOf(PRODUCT_CATEGORIES), max_price: num(), offer: oneOf(['rent', 'buy']) }, []),
      async (a) => {
        const query = String(a['query'] ?? '');
        const categories = arabicProductCategories(query);
        const pool = (await deps.catalog.products())
          .filter((p) => a['category'] ? matchesProductKind(p, String(a['category'])) : !categories.size || [...categories].some(category => matchesProductKind(p, category)))
          .filter((p) => !a['offer'] || p.offerType !== (a['offer'] === 'rent' ? 'sale' : 'rent'))
          .filter((p) => a['max_price'] === undefined || (a['offer'] === 'buy' ? p.salePrice : p.rentPricePerDay || p.salePrice) <= Number(a['max_price']));
        const named = pool.filter((p) => matches(`${p.name} ${p.category} ${p.description}`, query));
        // A known category can offer alternatives when none of its names match the query.
        const found = (named.length || (!a['category'] && !categories.size) ? named : pool).slice(0, 8);
        return { data: found.length ? found.map(brief) : none, cards: found.map((p) => productCard(p)) };
      },
    ),
    read('search_services', 'Search venues, catering, services and packages.', obj({ query: str(), kind: oneOf(['venue', 'catering', 'service', 'package']), location: str() }, []), async (a) => {
      const found = (await deps.catalog.listings())
        .filter((l) => (!a['kind'] || l.kind === a['kind']) && matches(l.location, String(a['location'] ?? '')) && matches(`${l.name} ${l.category} ${l.description}`, String(a['query'] ?? '')))
        .slice(0, 8);
      return {
        data: found.length ? found.map((l) => ({ id: l.id, name: l.name, kind: l.kind, priceJOD: l.price, unit: l.unit, capacity: l.capacity || 'not stated', location: l.location })) : none,
        cards: found.map((l) => ({ title: l.name, subtitle: `${l.price} JOD / ${l.unit} · ${l.location}`, image: '', link: listingLink(l) })),
      };
    }),
    read('get_product_details', 'Full details of one product.', obj({ product_id: str() }), async (a) => {
      const p = await find(String(a['product_id']));
      return { data: p, cards: [productCard(p)] };
    }),
    read('compare_offers', 'Compare products with totals computed by the platform (rental: days = rental nights, the checkout price incl. deposit).', obj({ product_ids: arr(str(), 6), quantity: int(1), days: int(1, 365), mode: oneOf(['rent', 'buy']) }, ['product_ids', 'quantity', 'mode']), async (a) => {
      const ids = a['product_ids'] as string[];
      const chosen = (await deps.catalog.products()).filter((p) => ids.includes(p.id));
      if (chosen.length < 2) throw new Error('Need at least two valid product ids.');
      const rows = compareOffers(chosen, Number(a['quantity']), Number(a['days'] ?? 1), a['mode'] as 'rent' | 'buy', (p) => (a['mode'] === 'rent' ? p.rentQuantity : p.quantity));
      const scores = await Promise.all(rows.map((r) => (deps.quality ? deps.quality.publicScore(String(r.product.companyId)).catch(() => null) : Promise.resolve(null))));
      return {
        data: rows.map((r, i) => ({ name: r.product.name, totalJOD: r.total, depositJOD: r.deposit, pros: r.pros, cons: r.cons,
          supplierQuality: scores[i] ? `${scores[i]!.score} / 100 (${scores[i]!.grade})` : 'Insufficient data' })),
        cards: rows.map((r) => productCard(r.product, `Total ${r.total} JOD`)),
      };
    }, { check: (a) => (new Set(a['product_ids'] as string[]).size < 2 ? 'Give at least two different product ids.' : null) }),
    read('check_availability', 'Rental units free for a date range (YYYY-MM-DD, end date = return day, not rented).', obj({ product_id: str(), quantity: int(1), start: str(), end: str() }), async (a) => {
      const p = await find(String(a['product_id']));
      rentalNights(String(a['start']), String(a['end']));
      const free = p.offerType === 'sale' ? 0 : availableUnits(p, await deps.catalog.reservations(p.id), String(a['start']), String(a['end']));
      return { data: { name: p.name, freeUnits: free, enough: free >= Number(a['quantity']), note: 'Based on stored reservations; it must be re-checked when ordering.' }, cards: [productCard(p, `${free} free`)] };
    }, { check: (a) => rule(() => rentalNights(String(a['start']), String(a['end']))) }),
    read('calculate_budget', 'Split a total budget (JOD) into categories.', obj({ budget: num(1), event_type: oneOf(EVENT_TYPES) }), async (a) => ({
      data: { lines: allocate(Number(a['budget']), defaultShares(String(a['event_type']))), note: 'Planning guideline, not market prices.' },
    })),
    read('recommend_equipment', 'Starting quantities of equipment for a guest count.', obj({ guests: int(1, 20_000), event_type: oneOf(EVENT_TYPES) }), async (a) => ({
      data: { items: guidelineQuantities(Number(a['guests']), String(a['event_type'])), note: 'Planning guideline. Use search_products for real offers.' },
    })),
    read('get_order_status', "Status of the signed-in user's own orders and rentals.", obj({}, []), async (_a, ctx) => {
      const rows = await deps.catalog.myOrders(ctx.userId);
      return { data: rows.length ? rows.slice(0, 10) : 'No orders or rentals are recorded for this account.' };
    }),
    read('navigate_to_page', 'Open a page of the platform.', obj({ page: oneOf(Object.keys(PAGES)) }), (a) => open(String(a['page']))),
    read('analyze_venue', 'Open the room scanner, where the user uploads venue photos.', obj({}, []), () => open('room-scanner')),
    read('redesign_venue', 'Open the room scanner to redesign a venue photo.', obj({}, []), () => open('room-scanner')),
    read('generate_event_schedule', 'Open the schedule generator.', obj({}, []), () => open('schedule-generator')),
    read(
      'generate_image',
      'Generate a conceptual event image from a description.',
      obj({ description: str() }),
      async (a, ctx, signal) => ({ data: { generated: true, label: 'conceptual image' }, imageUrl: await deps.image(String(a['description']), ctx.userId, signal) }),
      { needsConfirm: true },
    ),
    ...cartTools(deps),
    ...workspaceTools(deps),
  ];
}
