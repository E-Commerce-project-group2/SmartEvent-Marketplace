import type { Cart, CartLine } from '../../../core/models/cart.model';
import { isValidEventDate } from '../../../features/customer/events/event.helpers';

type EquipmentLine = Pick<CartLine, 'lineId' | 'productId' | 'quantity' | 'eventId'> & (
  { mode: 'buy' } | { mode: 'rent'; rental: NonNullable<CartLine['rental']> }
);

export interface CheckoutServiceLine {
  lineId: string;
  mode: 'service';
  serviceId: string;
  packageId?: string | null;
  guestCount: number;
  schedule: { startsAt: string; endsAt: string };
  eventId: string | null;
}

export interface UnifiedCheckoutRequest {
  cartId: string;
  deliveryAddressId: string;
  lines: (EquipmentLine | CheckoutServiceLine)[];
}

export type DeliveryQuote = {
  deliveryRef: string;
  legType: 'delivery' | 'return';
  lineIds: string[];
} & (
  { quoteStatus: 'quoted'; fee: number; feePayer: 'customer' | 'supplier' } |
  { quoteStatus: 'pending'; fee: null; feePayer: null }
);

export interface UnifiedDeliveryReply {
  checkoutId: string;
  currency: 'JOD';
  deliveries: DeliveryQuote[];
}

// CartLine still represents equipment. Dana's service lines are supplied separately once their source is agreed.
export function buildUnifiedCheckoutRequest(
  cart: Pick<Cart, 'id' | 'items'>,
  deliveryAddressId: string,
  services: readonly CheckoutServiceLine[] = [],
): UnifiedCheckoutRequest {
  const equipment = cart.items.map((item): EquipmentLine => {
    const { lineId, productId, quantity, eventId, mode, rental } = item;
    if (!productId.trim() || !Number.isSafeInteger(quantity) || quantity < 1) {
      throw new Error('Review the equipment and quantity in your cart.');
    }
    if (mode === 'buy') return { lineId, productId, mode, quantity, eventId: eventId ?? null };
    if (mode !== 'rent' || !rental || !isValidEventDate(rental.startDate) || !isValidEventDate(rental.endDate) ||
        rental.startDate >= rental.endDate) {
      throw new Error('Review the rental dates in your cart.');
    }
    return { lineId, productId, mode, quantity, rental: { ...rental }, eventId: eventId ?? null };
  });

  const serviceLines = services.map((line): CheckoutServiceLine => {
    const { lineId, serviceId, packageId, guestCount, schedule, eventId } = line;
    const start = Date.parse(schedule?.startsAt);
    const end = Date.parse(schedule?.endsAt);
    if (!serviceId.trim() || !Number.isSafeInteger(guestCount) || guestCount < 1 || !(end > start)) {
      throw new Error('Review the service, date and guest count.');
    }
    return { lineId, mode: 'service', serviceId, packageId, guestCount, schedule: { ...schedule }, eventId: eventId ?? null };
  });

  const lines = [...equipment, ...serviceLines];
  const ids = lines.map(line => line.lineId);
  if (!cart.id.trim() || !deliveryAddressId.trim() || !lines.length ||
      ids.some(id => !id.trim()) || new Set(ids).size !== ids.length) {
    throw new Error('Review the cart lines and delivery address before continuing.');
  }
  return { cartId: cart.id, deliveryAddressId, lines };
}

export function summarizeUnifiedDeliveries(reply: UnifiedDeliveryReply, requestedLineIds: readonly string[]) {
  if (!reply.checkoutId.trim() || reply.currency !== 'JOD') throw new Error('Invalid checkout delivery quote.');
  const requested = new Set(requestedLineIds);
  const byRef = new Map<string, DeliveryQuote>();
  for (const delivery of reply.deliveries) {
    const validFee = delivery.quoteStatus === 'quoted' && Number.isFinite(delivery.fee) && delivery.fee >= 0 &&
      (delivery.feePayer === 'customer' || delivery.feePayer === 'supplier');
    const pending = delivery.quoteStatus === 'pending' && delivery.fee === null && delivery.feePayer === null;
    if (!delivery.deliveryRef.trim() || !['delivery', 'return'].includes(delivery.legType) ||
        !delivery.lineIds.length || delivery.lineIds.some(id => !requested.has(id)) || (!validFee && !pending)) {
      throw new Error('Invalid checkout delivery quote.');
    }
    const previous = byRef.get(delivery.deliveryRef);
    if (previous && (previous.legType !== delivery.legType || previous.feePayer !== delivery.feePayer ||
        previous.fee !== delivery.fee || previous.quoteStatus !== delivery.quoteStatus)) {
      throw new Error('Conflicting quotes for the same delivery.');
    }
    byRef.set(delivery.deliveryRef, {
      ...delivery,
      lineIds: [...new Set([...(previous?.lineIds ?? []), ...delivery.lineIds])],
    });
  }
  const deliveries = [...byRef.values()];
  const knownFils = deliveries.reduce((sum, delivery) => delivery.quoteStatus === 'quoted' && delivery.feePayer === 'customer'
    ? sum + Math.round(delivery.fee * 1000) : sum, 0);
  const quotedCustomerFees = knownFils / 1000;
  return {
    checkoutId: reply.checkoutId,
    currency: reply.currency,
    deliveries,
    quotedCustomerFees,
    finalCustomerFees: deliveries.some(delivery => delivery.quoteStatus === 'pending') ? null : quotedCustomerFees,
  };
}
