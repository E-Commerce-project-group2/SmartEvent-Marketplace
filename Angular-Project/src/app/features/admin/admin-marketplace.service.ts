import { HttpClient } from '@angular/common/http';
import { Injectable, Injector, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { CompanyService } from '../../core/data/company.service';
import { UserService } from '../../core/data/user.service';
import type { ServiceRecord } from '../../core/models/service.model';
import { BookingService } from '../../core/services/booking.service';
import { ServiceCatalogService } from '../../core/services/service-catalog.service';
import type { AdminOperationRow } from './admin-operations.component';
import { compareNewest } from './admin-records';

@Injectable({ providedIn: 'root' })
export class AdminMarketplaceService {
  private readonly auth = inject(AuthService);
  private readonly catalog = catalogForAdmin();
  private readonly bookings = inject(BookingService);
  private readonly companies = inject(CompanyService);
  private readonly users = inject(UserService);

  async listServices(): Promise<AdminOperationRow[]> {
    this.requireAdmin();
    const [services, companies] = await Promise.all([this.catalog.listAll(), this.companyNames()]);
    return services.map((record) => toCatalogRow(record, companies.get(record.companyId)))
      .sort((a, b) => compareNewest(a.createdAt, b.createdAt));
  }

  async setServiceStatus(id: string, status: 'suspended' | 'published'): Promise<AdminOperationRow> {
    this.requireAdmin();
    const service = await this.catalog.update(id, { status });
    if (!service) throw new Error('This listing could not be updated. Reload the list and try again.');
    const companies = await this.companyNames();
    return toCatalogRow(service, companies.get(service.companyId));
  }

  async listBookings(): Promise<AdminOperationRow[]> {
    this.requireAdmin();
    const [bookings, companies, users] = await Promise.all([
      this.bookings.list(), this.companyNames(), this.users.list().catch(() => []),
    ]);
    const customerNames = new Map(users.map((user) => [user.id, user.name]));
    return bookings.map((booking): AdminOperationRow => ({
      id: booking.id,
      eventId: booking.eventId,
      reference: booking.bookingNumber,
      label: booking.serviceSnapshot?.name || booking.bookingNumber || booking.id,
      kind: booking.serviceType,
      status: booking.status,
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

function toCatalogRow(service: ServiceRecord, companyName?: string): AdminOperationRow {
  return {
    id: service.id,
    createdAt: service.createdAt,
    label: service.name,
    kind: service.serviceType,
    status: service.status,
    company: companyName ?? service.companyId,
    location: service.venue?.city || service.coverage?.cities?.join(', '),
    notes: service.description,
    total: service.pricing?.currency === 'JOD' ? service.pricing.amount : undefined,
    amountLabel: service.pricing?.model === 'per_hour' ? 'Price per hour'
      : service.pricing?.model === 'per_person' ? 'Price per person' : 'Price',
  };
}
