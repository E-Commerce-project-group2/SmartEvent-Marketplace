// The strict tool list of the assistant. Tools read live data and compute in TypeScript; none writes data.
import { ALL_ROLES, SELLER_ROLES } from '../../auth/auth.models';
import type { AiCard, ToolDefinition, ToolResult } from '../models/ai.models';
import { EVENT_TYPES, PRODUCT_CATEGORIES } from '../models/domain.models';
import type { Listing, OrderStatusRow, Product, Reservation } from '../models/domain.models';
import { allocate, availableUnits, compareOffers, dayCount, defaultShares } from '../utils/maths';
import { arr, int, num, obj, oneOf, str } from '../validators/schema';
import { guidelineQuantities } from '../utils/guidelines';

export interface ToolDeps {
  catalog: {
    products(): Promise<Product[]>;
    listings(): Promise<Listing[]>;
    reservations(): Promise<Reservation[]>;
    myOrders(userId: string): Promise<OrderStatusRow[]>;
  };
  image(prompt: string, userId: string, signal?: AbortSignal): Promise<string>;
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
  link: '',
});

const brief = (p: Product) => ({ id: p.id, name: p.name, category: p.category, offer: p.offerType, rentPerDayJOD: p.rentPricePerDay, salePriceJOD: p.salePrice, saleStock: p.quantity, rentUnits: p.rentQuantity, rating: p.reviewCount ? p.rating : 'no reviews' });
const matches = (text: string, query: string) => !query || query.toLowerCase().split(/\s+/).some((w) => w.length > 1 && text.toLowerCase().includes(w));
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
      'Search the live product catalog. Always set category when the user names a kind of item. Product names are mostly English, so write query in English or leave it out.',
      obj({ query: str(), category: oneOf(PRODUCT_CATEGORIES), max_price: num(), offer: oneOf(['rent', 'buy']) }, []),
      async (a) => {
        const pool = (await deps.catalog.products())
          .filter((p) => !a['category'] || p.category === a['category'])
          .filter((p) => !a['offer'] || p.offerType !== (a['offer'] === 'rent' ? 'sale' : 'rent'))
          .filter((p) => a['max_price'] === undefined || (a['offer'] === 'buy' ? p.salePrice : p.rentPricePerDay || p.salePrice) <= Number(a['max_price']));
        const named = pool.filter((p) => matches(`${p.name} ${p.category} ${p.description}`, String(a['query'] ?? '')));
        // an Arabic or too specific query must not hide a category that has stock
        const found = (named.length || !a['category'] ? named : pool).slice(0, 8);
        return { data: found.length ? found.map(brief) : none, cards: found.map((p) => productCard(p)) };
      },
    ),
    read('search_services', 'Search venues, catering, services and packages.', obj({ query: str(), kind: oneOf(['venue', 'catering', 'service', 'package']), location: str() }, []), async (a) => {
      const found = (await deps.catalog.listings())
        .filter((l) => (!a['kind'] || l.kind === a['kind']) && matches(l.location, String(a['location'] ?? '')) && matches(`${l.name} ${l.category} ${l.description}`, String(a['query'] ?? '')))
        .slice(0, 8);
      return {
        data: found.length ? found.map((l) => ({ id: l.id, name: l.name, kind: l.kind, priceJOD: l.price, unit: l.unit, capacity: l.capacity || 'not stated', location: l.location })) : none,
        cards: found.map((l) => ({ title: l.name, subtitle: `${l.price} JOD / ${l.unit} · ${l.location}`, image: '', link: '' })),
      };
    }),
    read('get_product_details', 'Full details of one product.', obj({ product_id: str() }), async (a) => {
      const p = await find(String(a['product_id']));
      return { data: p, cards: [productCard(p)] };
    }),
    read('compare_offers', 'Compare products with totals computed by the platform.', obj({ product_ids: arr(str(), 6), quantity: int(1), days: int(1, 365), mode: oneOf(['rent', 'buy']) }, ['product_ids', 'quantity', 'mode']), async (a) => {
      const ids = a['product_ids'] as string[];
      const chosen = (await deps.catalog.products()).filter((p) => ids.includes(p.id));
      if (chosen.length < 2) throw new Error('Need at least two valid product ids.');
      const rows = compareOffers(chosen, Number(a['quantity']), Number(a['days'] ?? 1), a['mode'] as 'rent' | 'buy', (p) => (a['mode'] === 'rent' ? p.rentQuantity : p.quantity));
      return { data: rows.map((r) => ({ name: r.product.name, totalJOD: r.total, depositJOD: r.deposit, pros: r.pros, cons: r.cons })), cards: rows.map((r) => productCard(r.product, `Total ${r.total} JOD`)) };
    }, { check: (a) => (new Set(a['product_ids'] as string[]).size < 2 ? 'Give at least two different product ids.' : null) }),
    read('check_availability', 'Rental units free for a date range (YYYY-MM-DD).', obj({ product_id: str(), quantity: int(1), start: str(), end: str() }), async (a) => {
      const p = await find(String(a['product_id']));
      dayCount(String(a['start']), String(a['end']));
      const free = p.offerType === 'sale' ? 0 : availableUnits(p, await deps.catalog.reservations(), String(a['start']), String(a['end']));
      return { data: { name: p.name, freeUnits: free, enough: free >= Number(a['quantity']), note: 'Based on stored reservations; it must be re-checked when ordering.' }, cards: [productCard(p, `${free} free`)] };
    }, { check: (a) => rule(() => dayCount(String(a['start']), String(a['end']))) }),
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
    missing('create_event', 'Create an event.', 'Saving events'),
    missing('update_event', 'Change an event.', 'Saving events'),
    missing('add_to_cart', 'Add a product to the cart.', 'The shopping cart'),
    missing('update_cart', 'Change the cart.', 'The shopping cart'),
    missing('create_booking_request', 'Request a booking.', 'Booking requests'),
    { ...missing('create_rfq', 'Create a request for quotation.', 'Requests for quotation'), roles: ['customer'] },
    { ...missing('compare_quotations', 'Compare received quotes.', 'Requests for quotation'), roles: ['customer', ...SELLER_ROLES] },
  ];
}
