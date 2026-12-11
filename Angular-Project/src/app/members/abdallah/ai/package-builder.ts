import { AiError } from '../../../core/ai/models/ai.models';
import { EVENT_TYPES } from '../../../core/ai/models/domain.models';
import { arr, int, obj, oneOf, str } from '../../../core/ai/validators/schema';
import type { Product } from '../../../core/models/product.model';
import type { AiLike } from './ai-types';

/**
 * AI Equipment Package Builder (brief #12, AIF-12). The company gives an event type and a guest count; AI suggests a package
 * (name, description and items) built only from that company's own real, published products. Quantities and names are
 * reviewed, never saved automatically -- the company still presses Save on the normal package form, after optionally
 * editing what AI proposed, exactly like every other AI suggestion in this module (see ai-suggestions.ts's own rule).
 * Prices are never asked of the model: every price in the result is read back from the real product, after the model answers.
 */
export { EVENT_TYPES };

export const MAX_PACKAGE_ITEMS = 8;

export interface PackageBuilderRequest {
  eventType: string;
  guests: number;
  /** Optional extra detail the company types (e.g. "indoors", "needs a stage"). Free text, since a fixed list cannot cover this. */
  requirements: string;
}

interface RawPackage {
  name: string;
  description: string;
  items: { productId: string; quantity: number }[];
}

export interface PackageItemSuggestion {
  product: Product;
  quantity: number;
  /** The product's own real sale price, or real daily rental price -- never a number the model made up. */
  unitPrice: number;
  lineTotal: number;
}

export interface PackageSuggestion {
  name: string;
  description: string;
  items: PackageItemSuggestion[];
  /** Sum of lineTotal, at today's real prices (one day, if any item is a rental). */
  total: number;
  /** Ids or names the model proposed that were dropped: not a real product id, or no usable price. Always shown, never hidden. */
  dropped: string[];
}

const RULES = `You help an event-equipment company in Jordan build an equipment package (a bundle of their own products) for a
customer's event. Choose ONLY from the product ids given below; never invent a product, an id, or a price.
Suggest a sensible quantity for each chosen item given the number of guests (for example, one chair per guest, one table per
eight guests). "name": a short package name, 3 to 80 characters, naming the event type. "description": two to four plain
sentences about what the package suits and why these items. "items": 2 to ${MAX_PACKAGE_ITEMS} of the given ids with a quantity each.`;

/** One line per real product, for the model to choose from: id, name, category, real price(s) and real total stock. */
function catalogLine(p: Product, categoryName: (id: string) => string): string {
  const price = [p.sale ? `sale ${p.sale.price} JOD` : '', p.rental ? `rent ${p.rental.dailyPrice} JOD/day` : ''].filter(Boolean).join(', ');
  return `${p.id}: ${p.name} (${categoryName(p.categoryId)}) - ${price || 'no price set'} - stock ${p.stock.forSale + p.stock.forRent}`;
}

/** The company's own products a package can be built from: published, active, and priced (an unpriced listing cannot be costed). */
export function packageableProducts(products: readonly Product[], companyId: string): Product[] {
  return products.filter((p) => p.companyId === companyId && p.status === 'published' && p.isActive !== false && (p.sale || p.rental));
}

/** Turns the model's raw item ids into real, priced lines. Anything that is not a real id, or lost its price since the
 * catalog was read, is dropped and listed in `dropped` -- never silently kept or priced by guesswork. */
export function groundPackage(raw: RawPackage, products: readonly Product[]): PackageSuggestion {
  const dropped: string[] = [];
  const items: PackageItemSuggestion[] = [];
  const seen = new Set<string>();
  for (const line of raw.items ?? []) {
    const product = products.find((p) => p.id === line.productId);
    if (!product || seen.has(product.id)) { dropped.push(line.productId); continue; }
    const unitPrice = product.sale?.price ?? product.rental?.dailyPrice ?? 0;
    if (!(unitPrice > 0)) { dropped.push(product.name); continue; }
    seen.add(product.id);
    const quantity = Number.isFinite(line.quantity) && line.quantity > 0 ? Math.min(Math.round(line.quantity), 50) : 1;
    items.push({ product, quantity, unitPrice, lineTotal: Math.round(unitPrice * quantity * 1000) / 1000 });
  }
  const total = Math.round(items.reduce((sum, i) => sum + i.lineTotal, 0) * 1000) / 1000;
  return { name: String(raw.name ?? '').trim().slice(0, 80), description: String(raw.description ?? '').trim().slice(0, 2000), items, total, dropped };
}

/** Asks the shared engine for a package draft, grounded only in the company's own real, published, priced products. Throws
 * the engine's AiError when the model is unavailable, the inputs are incomplete, or nothing in the catalog can be used. */
export async function suggestPackage(
  ai: Pick<AiLike, 'structured' | 'security'>,
  request: PackageBuilderRequest,
  products: readonly Product[],
  categoryName: (id: string) => string,
  signal?: AbortSignal,
): Promise<PackageSuggestion> {
  if (!(EVENT_TYPES as readonly string[]).includes(request.eventType)) throw new AiError('input', 'Choose an event type.');
  if (!(request.guests > 0)) throw new AiError('input', 'Enter how many guests, more than 0.');
  if (!products.length) throw new AiError('input', 'You have no published, priced products yet, so a package cannot be built from your real catalog.');
  const requirements = ai.security.clean(request.requirements, 500);
  const catalog = products.map((p) => catalogLine(p, categoryName)).join('\n');
  const schema = obj({
    name: str(), description: str(),
    items: arr(obj({ productId: oneOf(products.map((p) => p.id)), quantity: int(1, 50) }), MAX_PACKAGE_ITEMS),
  });
  const user = `Event type: ${request.eventType}. Guests: ${request.guests}.`
    + (requirements ? ` Extra requirements: ${ai.security.untrusted('requirements', requirements)}` : '')
    + `\n${ai.security.untrusted('my catalog', catalog)}`;
  const raw = await ai.structured<RawPackage>({ system: RULES, user, schema, signal });
  const grounded = groundPackage(raw, products);
  if (!grounded.items.length) throw new AiError('input', 'AI could not match its suggestion to any of your real products. Try different requirements.');
  return grounded;
}

/** What the Packages tab's AI panel is doing. Plain state the template reads, the same shape as SuggestionPanel
 * (ai-suggestions.ts) for every other AI panel in this module -- a separate class because a package's "suggestion" is one
 * whole draft (name, description, several items), not one value for one form field, so Suggestion/applySuggestion do not fit. */
export class PackageBuilderPanel {
  busy = false;
  status = '';
  error = '';
  /** Why the panel is switched off, from the availability check. Empty when AI is usable. */
  unavailable = '';
  draft: PackageSuggestion | null = null;
  private abort: AbortController | null = null;

  async run(job: (signal: AbortSignal, status: (message: string) => void) => Promise<PackageSuggestion>): Promise<void> {
    this.cancel();
    const abort = new AbortController();
    this.abort = abort;
    this.busy = true;
    this.error = '';
    this.draft = null;
    try {
      const result = await job(abort.signal, (message) => { this.status = message; });
      if (abort.signal.aborted) return;
      this.draft = result;
    } catch (error) {
      if (!abort.signal.aborted) this.error = error instanceof AiError && error.code === 'cancelled' ? '' : error instanceof AiError ? error.message : 'AI could not finish. You can still build the package yourself.';
    } finally {
      if (this.abort === abort) { this.busy = false; this.status = ''; this.abort = null; }
    }
  }

  cancel(): void {
    this.abort?.abort();
    this.abort = null;
    this.busy = false;
    this.status = '';
  }

  clear(): void {
    this.cancel();
    this.draft = null;
    this.error = '';
  }
}
