import { OrderShipmentService } from '../../features/customer/cart/order-shipment.service';
import { qualifyingDeliveryShipment } from './delivery-review';
import { APP_INITIALIZER, inject } from '@angular/core';
import { LanguageService } from '../i18n/language.service';
import type { Provider } from '@angular/core';
import { OrderService } from '../../features/customer/cart/order.service';
import { MARWA_COMMENT_THREAD_PROVIDER } from '../../features/customer/events/services/comment-thread-provider';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { RENTAL_AVAILABILITY_PROVIDER } from '../../features/customer/rentals/availability.service';
import { HOME_PROVIDER_CATEGORIES } from '../../members/nada/home-provider-categories';
import { homeProviderCategories } from './home-provider-categories';
import { toCartProduct } from '../../members/abdallah/products/cart-product';
import { ENSEMBLE_CATALOG, ENSEMBLE_REVIEW_LINKS } from '../../members/nada/team-integrations';
import type { ReviewTarget } from '../../members/nada/team-integrations';
import { CompanyService } from '../data/company.service';
import { BookingService } from '../services/booking.service';
import { ProductService } from '../services/product.service';
import { ServiceCatalogService } from '../services/service-catalog.service';

/** Order and rental states that mean the customer really received what they bought or rented. */
export const COMPLETED_ORDER_STATUSES = ['delivered', 'completed'];
export const COMPLETED_RENTAL_STATUSES = ['returned', 'completed'];

type SourceRef = { type: 'rental' | 'order' | 'booking' | 'shipment'; refId: string };

/**
 * ENSEMBLE_REVIEW_LINKS: connects ReviewService to the real transactions and to the services that store ratings.
 * verifyPurchase reads the customer's OWN completed orders, rentals and bookings from the API (never a flag sent by the browser) and
 * returns the record that qualifies, or null (the review is then saved as not verified).
 * updateRating writes the average and count that ReviewService calculated from the published reviews only.
 */
export function reviewLinksFactory() {
  const orders = inject(OrderService);
  const rentals = inject(RentalService);
  const bookings = inject(BookingService);
  const products = inject(ProductService);
  const services = inject(ServiceCatalogService);
  const companies = inject(CompanyService);
  const shipments = inject(OrderShipmentService);

  return {
    async verifyPurchase(userId: string, target: ReviewTarget): Promise<SourceRef | null> {
      const [myOrders, myRentals, myBookings] = await Promise.all([orders.getByCustomer(userId), rentals.getByCustomer(userId), bookings.listByCustomer(userId)]);
      if (target.targetType === 'product') {
        const order = myOrders.find((o) => COMPLETED_ORDER_STATUSES.includes(o.status) && o.items.some((i) => i.productId === target.targetId));
        if (order) return { type: 'order', refId: order.id };
        const rental = myRentals.find((r) => COMPLETED_RENTAL_STATUSES.includes(r.status) && r.productId === target.targetId);
        return rental ? { type: 'rental', refId: rental.id } : null;
      }
      if (target.targetType === 'service') {
        const booking = myBookings.find((b) => b.status === 'completed' && b.serviceId === target.targetId);
        return booking ? { type: 'booking', refId: booking.id } : null;
      }
      const order = myOrders.find((o) => COMPLETED_ORDER_STATUSES.includes(o.status) && o.companyId === target.targetId);
      if (order) return { type: 'order', refId: order.id };
      const rental = myRentals.find((r) => COMPLETED_RENTAL_STATUSES.includes(r.status) && r.companyId === target.targetId);
      if (rental) return { type: 'rental', refId: rental.id };
      const booking = myBookings.find((b) => b.status === 'completed' && b.companyId === target.targetId);
      if (booking) return { type: 'booking', refId: booking.id };
      // REV-09: the company may be a Delivery provider that delivered one of the customer's own orders or rentals
      const shipmentId = qualifyingDeliveryShipment(await shipments.forDeliveryProvider(target.targetId), target.targetId,
        new Set(myOrders.map((o) => String(o.id))), new Set(myRentals.map((r) => String(r.id))));
      return shipmentId ? { type: 'shipment', refId: shipmentId } : null;
    },

    async updateRating(target: ReviewTarget, average: number, count: number): Promise<void> {
      if (target.targetType === 'product') {
        await products.updateRating(target.targetId, average, count);
      } else if (target.targetType === 'service') {
        const saved = await services.update(target.targetId, { rating: { avg: average, count } });
        if (!saved) throw new Error('The service no longer exists, so its rating was not saved.');
      } else {
        await companies.update(target.targetId, { rating: average, reviewCount: count });
      }
    },
  };
}

/** ENSEMBLE_CATALOG: the cart and the wishlist read products and services through the real services. */
export function catalogFactory() {
  const products = inject(ProductService);
  const services = inject(ServiceCatalogService);
  return {
    async product(id: string) {
      return toCartProduct(await products.getById(id));
    },
    async service(id: string) {
      const record = await services.getById(id);
      return record ? { name: record.name, imageUrl: record.images[0]?.url } : null;
    },
  };
}

/** Root providers for every integration token the team modules ask for. Registered once, in AppModule. */
export const APP_INTEGRATION_PROVIDERS: Provider[] = [
  // Translation dictionaries are lazy chunks (see core/i18n/i18n.ts); the first render waits until the current language's are loaded.
  { provide: APP_INITIALIZER, multi: true, useFactory: () => { const language = inject(LanguageService); return () => language.ensureDictionaries(); } },
  MARWA_COMMENT_THREAD_PROVIDER,
  { provide: ENSEMBLE_REVIEW_LINKS, useFactory: reviewLinksFactory },
  { provide: ENSEMBLE_CATALOG, useFactory: catalogFactory },
  // The cart's rental check (cart-catalog.service) uses the full availability rule: rental window and blocked periods (decision 28).
  RENTAL_AVAILABILITY_PROVIDER,
  // Home: the eight real service categories link to the company directory filter (R-03).
  { provide: HOME_PROVIDER_CATEGORIES, useFactory: () => { const companies = inject(CompanyService); return async () => homeProviderCategories(await companies.serviceCategoryOptions()); } },
];
