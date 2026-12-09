import { Injectable, inject } from '@angular/core';
import { OrderService } from '../../features/customer/cart/order.service';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { DeliveryApiService } from '../../members/dana/delivery/delivery-api.service';
import { AuthService } from '../auth/auth.service';
import { BookingService } from '../services/booking.service';
import { ReviewService } from '../services/review.service';
import { DisputeService } from './disputes/dispute.service';
import { computeSupplierQuality, countFinishedTransactions, disputesAgainst, measureCompletions } from './supplier-quality';
import type { SupplierQuality } from './supplier-quality';

/**
 * REV-10: reads the real evidence for one supplier and hands it to the pure scoring function (approved weights).
 * Evidence: published verified reviews (ReviewService.publishedCompanyFeedback), the supplier's own orders, rentals and bookings,
 * its delivered shipments when it is a Delivery provider, and finalized disputes (DisputeService; missing while not configured).
 * Nothing is invented: a source that cannot be read fails the whole call.
 */
@Injectable({ providedIn: 'root' })
export class SupplierQualityService {
  private readonly auth = inject(AuthService);
  private readonly reviews = inject(ReviewService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);
  private readonly bookings = inject(BookingService);
  private readonly deliveries = inject(DeliveryApiService);
  private readonly disputes = inject(DisputeService);
  private readonly cache = new Map<string, { at: number; value: Promise<SupplierQuality> }>();

  /** Administrator: the full result with every metric and what is missing. */
  async forCompany(companyId: string): Promise<SupplierQuality> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can read supplier quality.');
    return this.compute(companyId);
  }

  /**
   * Public profiles and the AI comparison: the score and grade only when every metric has evidence, otherwise null
   * (the page then shows "Insufficient data" and nothing else). Cached for 5 minutes per supplier in this browser.
   */
  async publicScore(companyId: string): Promise<{ score: number; grade: string } | null> {
    const hit = this.cache.get(companyId);
    const fresh = hit && Date.now() - hit.at < 300_000 ? hit.value : null;
    const value = fresh ?? this.compute(companyId);
    if (!fresh) this.cache.set(companyId, { at: Date.now(), value });
    const q = await value.catch(() => null);
    return q && q.status === 'scored' ? { score: q.score, grade: q.grade } : null;
  }

  private async compute(companyId: string): Promise<SupplierQuality> {
    const [feedback, orders, rentals, bookings, shipments, disputes] = await Promise.all([
      this.reviews.publishedCompanyFeedback(companyId),
      this.orders.getByCompany(companyId),
      this.rentals.getByCompany(companyId),
      this.bookings.listByCompany(companyId),
      this.deliveries.listForProvider(companyId),
      this.disputes.outcomesForCompany(companyId),
    ]);
    const verifiedCount = feedback.reduce((sum, g) => sum + g.verifiedCount, 0);
    const verifiedSum = feedback.reduce((sum, g) => sum + (g.verifiedAverage ?? 0) * g.verifiedCount, 0);
    const finished = countFinishedTransactions({ orders, rentals, bookings });
    const timing = measureCompletions({ orders, rentals, shipments });
    return computeSupplierQuality({
      verifiedReviewAverage: verifiedCount ? verifiedSum / verifiedCount : null,
      verifiedReviewCount: verifiedCount,
      completedTransactions: finished.completed,
      supplierCancelledTransactions: finished.supplierCancelled,
      customerCancelledTransactions: finished.customerCancelled,
      completionsMeasured: timing.measured,
      completionsOnTime: timing.onTime,
      disputesResolvedAgainst: disputes === null ? null : disputesAgainst(disputes, companyId),
    });
  }
}
