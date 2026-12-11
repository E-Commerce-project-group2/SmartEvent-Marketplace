// AIF-32 AI Smart Cart: the customer describes what they need, the AI lists categories and quantities, and this file picks the real
// products. The choice and every price come from here, never from the model. With a budget, the plan must fit it.
import type { Product, Reservation } from '../../core/ai/models/domain.models';
import { availableUnits, money, rentalPrice } from '../../core/ai/utils/maths';

export interface Need {
  category: string;
  quantity: number;
  offer: 'rent' | 'buy';
  /** "must" items are kept; "nice" items are dropped first when the budget is short. */
  priority: 'must' | 'nice';
}

export interface PlanLine {
  need: Need;
  product: Product;
  /** May be lower than the need when no product has enough units. */
  quantity: number;
  mode: 'rent' | 'buy';
  /** Sale price, or the daily rental price. */
  unitPrice: number;
  /** Price for the quantity (rent for the whole period) plus the delivery fee. Counted against the budget. */
  cost: number;
  /** Refundable rental deposit, shown apart and not counted against the budget. */
  deposit: number;
  /** How many cheaper products could serve the same need. */
  cheaper: number;
}

export interface CartPlan {
  lines: PlanLine[];
  total: number;
  deposits: number;
  budget: number | null;
  fits: boolean;
  /** The lowest total that still covers every "must" item, when the budget cannot be met. */
  cheapestPossible: number | null;
  notes: string[];
}

interface Option { product: Product; quantity: number; unitPrice: number; cost: number; deposit: number; quality: number }

const CONDITION_BONUS: Record<string, number> = { new: 0.3, like_new: 0.2, good: 0.1 };

/** Higher is better: the rating when it has reviews (3 otherwise) plus a small bonus for the condition. */
export function quality(p: Pick<Product, 'rating' | 'reviewCount' | 'condition'>): number {
  const rating = p.reviewCount > 0 && Number.isFinite(p.rating) ? p.rating : 3;
  return rating + (CONDITION_BONUS[p.condition] ?? 0);
}

/** Every product that can serve the need, best quality first (cheaper first when equal). */
export function optionsFor(need: Need, products: readonly Product[], reservations: readonly Reservation[], start: string, end: string): Option[] {
  const rent = need.offer === 'rent';
  const out: Option[] = [];
  for (const p of products) {
    if (p.category !== need.category || p.offerType === (rent ? 'sale' : 'rent')) continue;
    const unitPrice = rent ? p.rentPricePerDay : p.salePrice;
    if (!(unitPrice > 0)) continue;
    let free: number;
    try {
      free = rent ? availableUnits(p, reservations, start, end) : p.quantity;
    } catch {
      continue;
    }
    const quantity = Math.min(need.quantity, free);
    if (quantity < 1) continue;
    if (rent) {
      if (p.minDays && rentalDays(start, end) < p.minDays) continue;
      if (p.maxDays && rentalDays(start, end) > p.maxDays) continue;
      let price;
      try {
        price = rentalPrice(p, quantity, start, end);
      } catch {
        continue;
      }
      out.push({ product: p, quantity, unitPrice, cost: money(price.subtotal + price.deliveryFee), deposit: price.deposit, quality: quality(p) });
    } else {
      out.push({ product: p, quantity, unitPrice, cost: money(unitPrice * quantity + (p.deliveryFee || 0)), deposit: 0, quality: quality(p) });
    }
  }
  // A product that covers the full quantity comes before one that does not.
  return out.sort((a, b) => Number(b.quantity >= need.quantity) - Number(a.quantity >= need.quantity) || b.quality - a.quality || a.cost - b.cost);
}

function rentalDays(start: string, end: string): number {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);
}

/**
 * Picks one product per need. Without a budget: the best quality. With a budget: starts from the best quality and, while the total is
 * over, swaps one line for a cheaper product, losing as little quality as possible; then drops "nice" items, most expensive first. If the "must"
 * items alone at their cheapest are still over, the plan does not fit and says the lowest total that would.
 */
export function planCart(needs: readonly Need[], products: readonly Product[], reservations: readonly Reservation[], start: string, end: string, budget: number | null): CartPlan {
  const notes: string[] = [];
  const picks: { need: Need; options: Option[]; at: number }[] = [];
  for (const need of needs) {
    const options = optionsFor(need, products, reservations, start, end);
    if (!options.length) {
      notes.push(`No listed product for ${need.quantity} x ${need.category} (${need.offer}) on these dates.`);
      continue;
    }
    // Cheaper alternatives must also cover the quantity when the best one does; otherwise they are not a fair swap.
    const full = options.filter((o) => o.quantity >= need.quantity);
    picks.push({ need, options: full.length ? full : options, at: 0 });
  }
  const total = () => money(picks.reduce((sum, p) => sum + p.options[p.at]!.cost, 0));
  const limit = budget !== null && budget > 0 ? budget : null;

  if (limit !== null) {
    // Swap the line that loses the least quality for a cheaper product (the bigger saving on a tie). Each swap lowers the total.
    while (total() > limit) {
      let best: { i: number; at: number; loss: number; saving: number } | null = null;
      picks.forEach((p, i) => {
        const now = p.options[p.at]!;
        p.options.forEach((o, at) => {
          if (o.cost >= now.cost) return;
          const loss = now.quality - o.quality;
          const saving = now.cost - o.cost;
          if (!best || loss < best.loss || (loss === best.loss && saving > best.saving)) best = { i, at, loss, saving };
        });
      });
      if (!best) break;
      const { i, at } = best as { i: number; at: number };
      picks[i]!.at = at;
    }
    while (total() > limit) {
      const nice = picks.map((p, i) => ({ i, p })).filter((x) => x.p.need.priority === 'nice').sort((a, b) => b.p.options[b.p.at]!.cost - a.p.options[a.p.at]!.cost)[0];
      if (!nice) break;
      notes.push(`Left out to stay within the budget: ${nice.p.need.quantity} x ${nice.p.need.category}.`);
      picks.splice(nice.i, 1);
    }
  }

  const lines: PlanLine[] = picks.map((p) => {
    const o = p.options[p.at]!;
    if (o.quantity < p.need.quantity) notes.push(`Only ${o.quantity} of ${p.need.quantity} ${p.need.category} are free; ask the supplier or add another product.`);
    return { need: p.need, product: o.product, quantity: o.quantity, mode: p.need.offer, unitPrice: o.unitPrice, cost: o.cost, deposit: o.deposit, cheaper: p.options.filter((x) => x.cost < o.cost).length };
  });
  const sum = total();
  const fits = limit === null || sum <= limit;
  const cheapestPossible = fits ? null : money(picks.filter((p) => p.need.priority === 'must').reduce((s, p) => s + Math.min(...p.options.map((o) => o.cost)), 0));
  return { lines, total: sum, deposits: money(lines.reduce((s, l) => s + l.deposit, 0)), budget: limit, fits, cheapestPossible, notes };
}
