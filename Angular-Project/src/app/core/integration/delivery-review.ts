import { listProviderDeliveries } from '../../members/dana/delivery/delivery-rules';

/**
 * REV-09: a customer may review a Delivery provider (a company) only after one of the provider's shipments for the customer's OWN
 * order or rental was delivered. Shipments are validated by Dana's rules (malformed or legacy rows never qualify).
 */
export function qualifyingDeliveryShipment(rows: readonly unknown[], providerCompanyId: string, myOrderIds: ReadonlySet<string>, myRentalIds: ReadonlySet<string>): string | null {
  const hit = listProviderDeliveries(rows, providerCompanyId).find((s) => s.status === 'delivered' && (
    (s.orderId != null && s.rentalId == null && myOrderIds.has(String(s.orderId))) ||
    (s.rentalId != null && s.orderId == null && myRentalIds.has(String(s.rentalId)))));
  return hit ? String(hit.id) : null;
}
