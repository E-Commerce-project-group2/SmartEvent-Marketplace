import { HttpClient } from '@angular/common/http';
import { Injectable, Injector, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { isServiceCategoryKind, isServiceCategorySlug } from '../../core/auth/authorization.models';
import type { ServiceCategorySlug } from '../../core/auth/authorization.models';
import { CompanyService } from '../../core/data/company.service';
import { UserService } from '../../core/data/user.service';
import type { ServiceRecord } from '../../core/models/service.model';
import { BookingService } from '../../core/services/booking.service';
import { CategoryService } from '../../core/services/category.service';
import { ServiceCatalogService } from '../../core/services/service-catalog.service';
import { bookingTrackingSteps } from '../../core/services/tracking-steps';
import type { AdminOperationRow } from './admin-operations.component';
import { compareNewest } from './admin-records';

export const ADMIN_BOOKING_STATUSES: readonly string[] = ['pending', 'confirmed', 'completed', 'rejected', 'cancelled'];

@Injectable({ providedIn: 'root' })
export class AdminMarketplaceService {
  private readonly auth = inject(AuthService);
  private readonly catalog = catalogForAdmin();
  private readonly bookings = inject(BookingService);
  private readonly companies = inject(CompanyService);
  private readonly categories = inject(CategoryService);
  private readonly users = inject(UserService);

  async listServices(): Promise<AdminOperationRow[]> {
    this.requireAdmin();
    const [services, companies, categories] = await Promise.all([this.catalog.listAll(), this.companyNames(), this.serviceCategories()]);
    return services.map((record) => toCatalogRow(record, companies.get(record.companyId), categories.get(record.categoryId)))
      .sort((a, b) => compareNewest(a.createdAt, b.createdAt));
  }

  async setServiceStatus(id: string, status: 'suspended' | 'published'): Promise<AdminOperationRow> {
    this.requireAdmin();
    const service = await this.catalog.update(id, { status });
    if (!service) throw new Error('This listing could not be updated. Reload the list and try again.');
    const [companies, categories] = await Promise.all([this.companyNames(), this.serviceCategories()]);
    return toCatalogRow(service, companies.get(service.companyId), categories.get(service.categoryId));
  }

  async listBookings(): Promise<AdminOperationRow[]> {
    this.requireAdmin();
    const [bookings, companies, users] = await Promise.all([
      this.bookings.list(), this.companyNames(), this.users.list().catch(() => []),
    ]);
    const customerNames = new Map(users.map((user) => [user.id, user.name]));
    return bookings.filter(({ status }) => ADMIN_BOOKING_STATUSES.includes(status)).map((booking): AdminOperationRow => ({
      id: booking.id,
      eventId: booking.eventId,
      reference: booking.bookingNumber,
      label: booking.serviceSnapshot?.name || booking.bookingNumber || booking.id,
      kind: booking.serviceType,
      status: booking.status,
      companyId: booking.companyId == null ? undefined : String(booking.companyId),
      bookingSteps: bookingTrackingSteps({
        ...booking,
        statusHistory: Array.isArray(booking.statusHistory) ? booking.statusHistory : [],
        execution: booking.execution && {
          ...booking.execution,
          history: Array.isArray(booking.execution.history) ? booking.execution.history : [],
        },
      }),
      company: companies.get(booking.companyId) ?? booking.companyId,
      customer: customerNames.get(booking.customerId) ?? booking.customerId,
      createdAt: booking.createdAt,
      date: booking.schedule?.date,
      time: [booking.schedule?.startTime, booking.schedule?.endTime].filter(Boolean).join('–'),
      quantity: booking.guests,
      quantityLabel: 'Guests',
      total: booking.pricing?.currency === 'JOD' ? booking.pricing.total : undefined,
      location: [booking.location?.address, booking.location?.city].filter(Boolean).join(', '),
      notes: booking.notes,
    })).sort((a, b) => compareNewest(a.createdAt, b.createdAt));
  }

  private async companyNames(): Promise<Map<string, string>> {
    const companies = await this.companies.listAll().catch(() => []);
    return new Map(companies.map((company) => [company.id, company.name]));
  }

  private async serviceCategories(): Promise<Map<string, ServiceCategorySlug>> {
    const result = new Map<string, ServiceCategorySlug>();
    for (const { id, kind, slug } of await this.categories.list().catch(() => [])) {
      if (isServiceCategoryKind(kind) && isServiceCategorySlug(slug)) result.set(id, slug);
    }
    return result;
  }

  private requireAdmin(): void {
    if (!this.auth.hasRole(['admin'])) throw new Error('Administrator access is required to manage marketplace listings.');
  }
}

function catalogForAdmin(): ServiceCatalogService {
  const parent = inject(Injector);
  const client = inject(HttpClient);
  // MockAPI's browser preflight allows PUT for updates. Scope this to the admin catalog client.
  const catalogClient = new HttpClient({
    handle: (request) => client.request(request.method === 'PATCH' ? request.clone({ method: 'PUT' }) : request),
  });
  return Injector.create({
    parent,
    providers: [ServiceCatalogService, { provide: HttpClient, useValue: catalogClient }],
  }).get(ServiceCatalogService);
}

function toCatalogRow(service: ServiceRecord, companyName?: string, categorySlug?: ServiceCategorySlug): AdminOperationRow {
  return {
    id: service.id,
    createdAt: service.createdAt,
    label: service.name,
    kind: service.serviceType,
    categorySlug,
    status: service.status,
    company: companyName ?? service.companyId,
    location: service.venue?.city || service.coverage?.cities?.join(', '),
    notes: service.description,
    total: service.pricing?.currency === 'JOD' ? service.pricing.amount : undefined,
    amountLabel: service.pricing?.model === 'per_hour' ? 'Price per hour'
      : service.pricing?.model === 'per_person' ? 'Price per person' : 'Price',
  };
}
