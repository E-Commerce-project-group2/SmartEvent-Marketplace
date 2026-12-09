import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import type { Cart } from '../models/cart.model';
import { BookingAvailabilityService } from '../services/booking-availability.service';
import { BookingService } from '../services/booking.service';
import { CartService } from '../services/cart.service';
import { ServiceCatalogService } from '../services/service-catalog.service';
import { alreadyRequested, serviceLineProblem, toBookingRequest, toServiceLine } from './service-cart';
import type { CartServiceLine, ServiceLineInput } from './service-cart';

const jordanToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(new Date());

export interface ServiceRequestResult {
  lineId: string;
  serviceName: string;
  ok: boolean;
  message: string;
}

/** Adds service lines to the cart and turns them into booking requests. Every step re-reads the service, company and calendar. */
@Injectable({ providedIn: 'root' })
export class ServiceCartService {
  private readonly auth = inject(AuthService);
  private readonly cart = inject(CartService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly companies = inject(CompanyService);
  private readonly availability = inject(BookingAvailabilityService);
  private readonly bookings = inject(BookingService);

  private customerId(): string {
    const user = this.auth.user();
    if (!user || user.role !== 'customer') throw new Error('Sign in as a customer to use the cart.');
    return user.id;
  }

  async add(input: ServiceLineInput): Promise<Cart> {
    const userId = this.customerId();
    const service = await this.catalog.getById(input.serviceId);
    const status = service ? await this.companies.getStatus(service.companyId) : null;
    const problem = serviceLineProblem(input, service, status, jordanToday());
    if (problem) throw new Error(problem);
    const free = await this.availability.check(service!, { date: input.schedule.date, startTime: input.schedule.startTime, endTime: input.schedule.endTime, guests: input.guests });
    if (!free.available) throw new Error(free.reason);
    const line = toServiceLine(input, service!, `svc-${service!.id}-${Date.now().toString(36)}`, new Date().toISOString());
    const saved = await this.cart.addService(userId, line);
    if (!this.cart.serviceLines(saved).some((l) => l.lineId === line.lineId)) throw new Error('The cart did not keep the service. Try again.');
    return saved;
  }

  /**
   * Sends one booking request per line (decision 10: request only, no payment). A line leaves the cart only after its booking was created.
   * A line whose request already exists is not sent twice. Lines are independent: one failure does not undo the others (MockAPI has no
   * transactions), and the result lists each line honestly.
   */
  /** Sends every service line of the cart. checkoutId links the requests to an equipment checkout paid at the same time. */
  async requestAll(checkoutId: string | null = null): Promise<ServiceRequestResult[]> {
    const userId = this.customerId();
    const cart = await this.cart.get(userId);
    const lines = this.cart.serviceLines(cart);
    const results: ServiceRequestResult[] = [];
    for (const line of lines) results.push(await this.requestOne(userId, line, checkoutId));
    return results;
  }

  private async requestOne(userId: string, line: CartServiceLine, checkoutId: string | null): Promise<ServiceRequestResult> {
    const base = { lineId: line.lineId, serviceName: line.serviceId };
    try {
      const service = await this.catalog.getById(line.serviceId);
      const status = service ? await this.companies.getStatus(service.companyId) : null;
      const problem = serviceLineProblem(line, service, status, jordanToday());
      if (problem) return { ...base, ok: false, message: problem };
      const name = service!.name;
      const existing = await this.bookings.listByCustomer(userId);
      if (alreadyRequested(line, userId, existing)) {
        await this.cart.removeService(userId, line.lineId);
        return { lineId: line.lineId, serviceName: name, ok: true, message: 'Already requested earlier; removed from the cart.' };
      }
      const free = await this.availability.check(service!, { date: line.schedule.date, startTime: line.schedule.startTime, endTime: line.schedule.endTime, guests: line.guests });
      if (!free.available) return { lineId: line.lineId, serviceName: name, ok: false, message: free.reason };
      const created = await this.bookings.create(toBookingRequest(line, service!, userId, checkoutId));
      if (!created?.id) return { lineId: line.lineId, serviceName: name, ok: false, message: 'The booking request was not saved.' };
      await this.cart.removeService(userId, line.lineId);
      return { lineId: line.lineId, serviceName: name, ok: true, message: `Request ${created.bookingNumber || created.id} sent. The provider will confirm the price and date.` };
    } catch (e) {
      return { ...base, ok: false, message: e instanceof Error ? e.message : 'The request could not be sent.' };
    }
  }
}
