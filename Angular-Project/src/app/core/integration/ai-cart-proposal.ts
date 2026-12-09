import { periodError } from '../services/availability-periods';
import { bufferOfProduct } from './equipment-calendar';
import { Injectable, inject } from '@angular/core';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { availableQuantity, rentalCost, rentalDateError, rentalDays } from '../../features/customer/rentals/rental-estimate';
import { CompanyService } from '../data/company.service';
import type { Cart, CartLine } from '../models/cart.model';
import type { Product } from '../models/product.model';
import { CartService } from '../services/cart.service';
import { ProductService } from '../services/product.service';

/**
 * What the assistant may ask for. The product id must be one the catalog returned; everything else (price, stock, dates) is checked here
 * against the real records, never trusted from the model.
 */
export interface CartProposalInput {
  productId: string;
  mode: 'buy' | 'rent';
  quantity: number;
  startDate?: string | null;
  endDate?: string | null;
  eventId?: string | null;
}

export interface CartProposal {
  productId: string;
  name: string;
  companyId: string;
  mode: 'buy' | 'rent';
  quantity: number;
  rental: { startDate: string; endDate: string } | null;
  eventId: string | null;
  /** Current unit price (sale price, or the daily rental price) read just now. */
  unitPrice: number;
  /** For rentals: the total the rental calculator gives (rent for the period + deposit), delivery not included. */
  estimatedTotal: number;
  unitsAvailable: number;
}

export type ProposalCheck = { ok: true; proposal: CartProposal } | { ok: false; reason: string };

export interface ProposalFacts {
  product: Product | null;
  /** Approval status of the owning company, read fresh. */
  companyStatus: string | null;
  /** Rentals of this product (all customers), for the availability check. */
  reservations: { quantity: number; status: string; period: { startDate: string; endDate: string } }[];
}

const isId = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 64;

/** Pure rules: steps 2 to 7 and 9 of the confirmation protocol. Same input and facts always give the same answer. */
export function checkCartProposal(input: CartProposalInput, facts: ProposalFacts): ProposalCheck {
  const fail = (reason: string): ProposalCheck => ({ ok: false, reason });
  if (!isId(input.productId)) return fail('Unknown product. Search first and use an id from the results.');
  if (input.mode !== 'buy' && input.mode !== 'rent') return fail('Choose buy or rent.');
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1) return fail('The quantity must be a whole number of at least 1.');
  const p = facts.product;
  if (!p || p.status !== 'published' || p.isActive === false || p.isPackage) return fail('This product is not available in the marketplace.');
  if (facts.companyStatus !== 'approved') return fail('The company that offers this product is not approved right now.');
  let unitsAvailable: number;
  let unitPrice: number;
  let estimatedTotal: number;
  let rental: CartProposal['rental'] = null;
  if (input.mode === 'buy') {
    if (p.offerType === 'rent' || !p.sale) return fail('This product is not for sale, only for rent.');
    unitsAvailable = p.stock.forSale;
    unitPrice = p.sale.price;
    if (input.quantity > unitsAvailable) return fail(`Only ${unitsAvailable} unit(s) are in stock for sale.`);
    estimatedTotal = Math.round(unitPrice * input.quantity * 1000) / 1000;
  } else {
    if (p.offerType === 'sale' || !p.rental) return fail('This product is not for rent, only for sale.');
    const start = String(input.startDate ?? '');
    const end = String(input.endDate ?? '');
    const dateProblem = rentalDateError(p.rental, start, end);
    if (dateProblem) return fail(dateProblem);
    const periodProblem = periodError(p.availability, start, end); // decision 28: rental window and blocked periods
    if (periodProblem) return fail(periodProblem);
    unitsAvailable = availableQuantity(p.stock.forRent, facts.reservations, start, end, bufferOfProduct(p));
    if (input.quantity > unitsAvailable) return fail(`Only ${unitsAvailable} unit(s) are free for those dates.`);
    unitPrice = p.rental.dailyPrice;
    estimatedTotal = rentalCost(p.rental, rentalDays(start, end), input.quantity, false).total;
    rental = { startDate: start, endDate: end };
  }
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) return fail('This product has no valid price.');
  return { ok: true, proposal: { productId: p.id, name: p.name, companyId: p.companyId, mode: input.mode, quantity: input.quantity, rental, eventId: input.eventId?.trim() || null, unitPrice, estimatedTotal, unitsAvailable } };
}

/** Two proposals describe the same thing for the customer (the price or stock did not change between preview and confirmation). */
export function sameProposal(a: CartProposal, b: CartProposal): boolean {
  return a.productId === b.productId && a.mode === b.mode && a.quantity === b.quantity && a.unitPrice === b.unitPrice && a.estimatedTotal === b.estimatedTotal
    && a.rental?.startDate === b.rental?.startDate && a.rental?.endDate === b.rental?.endDate;
}

export interface CartAddOutcome {
  confirmed: boolean;
  message: string;
  proposal?: CartProposal;
}

/**
 * The only way the assistant touches the cart. propose() reads the real records and checks them. add() runs the checks AGAIN, compares with what
 * the customer was shown, then calls the existing CartService and reads the answer: it is "confirmed" only when the saved cart holds the new line.
 * The customer's confirmation is asked by the agent before add() runs (tool.write = true), never inside this service.
 */
@Injectable({ providedIn: 'root' })
export class AiCartService {
  private readonly products = inject(ProductService);
  private readonly companies = inject(CompanyService);
  private readonly rentals = inject(RentalService);
  private readonly cart = inject(CartService);

  private async facts(input: CartProposalInput): Promise<ProposalFacts> {
    const product = isId(input.productId) ? await this.products.getById(input.productId) : null;
    const [companyStatus, reservations] = await Promise.all([
      product ? this.companies.getStatus(product.companyId) : Promise.resolve(null),
      product && input.mode === 'rent' ? this.rentals.getByProduct(product.id) : Promise.resolve([]),
    ]);
    return { product, companyStatus, reservations };
  }

  async propose(input: CartProposalInput): Promise<ProposalCheck> {
    return checkCartProposal(input, await this.facts(input));
  }

  async add(userId: string, input: CartProposalInput, shown?: CartProposal): Promise<CartAddOutcome> {
    const check = checkCartProposal(input, await this.facts(input));
    if (!check.ok) return { confirmed: false, message: check.reason };
    const p = check.proposal;
    if (shown && !sameProposal(shown, p)) return { confirmed: false, message: 'The price or availability changed since the preview, so nothing was added. Ask for a new preview.', proposal: p };
    const line: CartLine = {
      lineId: `ai-${p.productId}-${p.mode}-${Date.now().toString(36)}`,
      productId: p.productId,
      mode: p.mode,
      quantity: p.quantity,
      rental: p.rental,
      unitPriceAtAdd: p.unitPrice,
      eventId: p.eventId,
      addedAt: new Date().toISOString(),
    };
    let saved: Cart;
    try {
      saved = await this.cart.add(userId, line);
    } catch (e) {
      return { confirmed: false, message: e instanceof Error ? e.message : 'The cart refused the item.', proposal: p };
    }
    if (!saved.items.some((i) => i.lineId === line.lineId)) return { confirmed: false, message: 'The cart did not keep the item, so it was not added.', proposal: p };
    return { confirmed: true, message: `${p.quantity} x ${p.name} added to the cart.`, proposal: p };
  }
}
