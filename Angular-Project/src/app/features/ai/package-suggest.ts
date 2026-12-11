// AIF-12 AI Package Builder: one suggestion function, used by the /ai page and by the Packages tab of Manage Products.
import type { AiService } from '../../core/ai/services/ai.service';
import { arr, int, obj, oneOf, str } from '../../core/ai/validators/schema';

export interface PackageCandidate { id: string; name: string; category: string }
export interface ServiceCandidate { id: string; name: string; kind: string; price: number; unit: string }

export interface PackageSuggestion {
  name: string;
  description: string;
  /** Only ids of the company's own products, checked in code; quantities 1 to 20,000. */
  items: { productId: string; quantity: number }[];
  /** The company's own services that fit the package. An equipment package stores products only, so these are offered alongside it. */
  services: ServiceCandidate[];
}

/** Where the /ai page leaves a suggestion for the Packages tab to open. Kept in this tab only, and only for the same company. */
export const PACKAGE_HANDOFF_KEY = 'smartevent.ai.package-suggestion';

/**
 * The model chooses from the company's own catalog by id and never writes a price: prices and stock always come from the products
 * (package-rules.ts). The company edits every line and decides whether to publish.
 */
export async function suggestPackage(
  ai: AiService,
  input: { type: string; guests: number; requirements: string },
  products: readonly PackageCandidate[],
  services: readonly ServiceCandidate[] = [],
  signal?: AbortSignal,
): Promise<PackageSuggestion> {
  if (products.length < 2) throw new Error('You need at least two published products to build a package.');
  if (!(input.guests > 0)) throw new Error('Enter the number of guests.');
  const ids = [...products.map((p) => `P${p.id}`), ...services.map((s) => `S${s.id}`)].slice(0, 80);
  const catalog = [...products.map((p) => `P${p.id}: ${p.name} (${p.category})`), ...services.map((s) => `S${s.id}: ${s.name} (${s.kind})`)].slice(0, 80);
  const draft = await ai.structured<{ name: string; description: string; items: { id: string; quantity: number }[] }>({
    system: 'Compose one event package from the catalog, using only ids from the list. Equipment quantities must suit the guest count. Write a short name and a customer-facing description of at least two sentences. Do not mention prices.',
    user: `Event ${input.type}, ${input.guests} guests. ${ai.security.clean(input.requirements) || ''}\n${ai.security.untrusted('my catalog', catalog.join('\n'))}`,
    schema: obj({ name: str(), description: str(), items: arr(obj({ id: oneOf(ids), quantity: int(1, 20_000) }), 20) }),
    signal,
  });
  const items: PackageSuggestion['items'] = [];
  for (const line of draft.items) {
    if (!line.id.startsWith('P')) continue;
    const productId = line.id.slice(1);
    const same = items.find((i) => i.productId === productId);
    if (same) same.quantity += line.quantity;
    else if (products.some((p) => p.id === productId)) items.push({ productId, quantity: line.quantity });
  }
  const picked = new Set(draft.items.filter((l) => l.id.startsWith('S')).map((l) => l.id.slice(1)));
  return {
    name: draft.name.trim().slice(0, 80),
    description: draft.description.trim().slice(0, 2000),
    items,
    services: services.filter((s) => picked.has(s.id)),
  };
}
