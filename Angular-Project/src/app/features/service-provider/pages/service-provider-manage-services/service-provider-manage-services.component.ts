import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { ServiceCatalogService } from '../../../../core/services/service-catalog.service';
import type { ServiceRecord, ServiceType } from '../../../../core/models/service.model';

@Component({
  selector: 'app-service-provider-manage-services',
  standalone: false,
  templateUrl: './service-provider-manage-services.component.html',
  styleUrls: ['./service-provider-manage-services.component.css'],
})
export class ServiceProviderManageServicesComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly catalog = inject(ServiceCatalogService);
  services: ServiceRecord[] = [];
  editingId = '';
  notice = '';
  draft = this.emptyDraft();

  async ngOnInit(): Promise<void> { this.services = await this.catalog.listAll(); }

  edit(item: ServiceRecord): void {
    this.editingId = item.id;
    this.draft = {
      categoryId: item.categoryId, serviceType: item.serviceType, name: item.name, description: item.description,
      city: item.coverage.cities[0] ?? '', address: item.venue?.address ?? '', amount: item.pricing.amount,
      pricingModel: item.pricing.model, minCapacity: item.venue?.capacity.min ?? item.catering?.minGuests ?? 1,
      maxCapacity: item.venue?.capacity.max ?? item.catering?.maxGuests ?? 100,
      packageName: item.packages[0]?.name ?? '', packagePrice: item.packages[0]?.price ?? 0,
      blockedDates: item.availability.blockedDates.join(', '), leadTimeDays: item.availability.leadTimeDays,
      openingFrom: item.availability.openingHours?.from ?? '08:00', openingTo: item.availability.openingHours?.to ?? '22:00',
    };
  }

  async save(): Promise<void> {
    if (!this.draft.name.trim() || !this.draft.categoryId.trim() || !this.draft.city.trim() || this.draft.amount <= 0) return;
    const record = this.buildRecord();
    if (this.editingId) {
      const status = this.services.find((item) => item.id === this.editingId)?.status ?? 'published';
      await this.catalog.update(this.editingId, { ...record, status });
    }
    else await this.catalog.create(record);
    this.services = await this.catalog.listAll();
    this.notice = this.editingId ? 'Service updated successfully.' : 'Service added successfully.';
    this.cancelEdit();
  }

  async toggleStatus(item: ServiceRecord): Promise<void> {
    const status = item.status === 'published' ? 'suspended' : 'published';
    await this.catalog.update(item.id, { status });
    this.services = await this.catalog.listAll();
  }

  cancelEdit(): void { this.editingId = ''; this.draft = this.emptyDraft(); }

  typeLabel(type: ServiceType): string { return type === 'venue' ? 'Venue' : type === 'catering' ? 'Catering' : 'Service'; }

  private buildRecord(): Omit<ServiceRecord, 'id' | 'createdAt'> {
    const city = this.draft.city.trim();
    return {
      companyId: this.auth.user()?.companyId ?? '2', categoryId: this.draft.categoryId.trim(), serviceType: this.draft.serviceType,
      name: this.draft.name.trim(), description: this.draft.description.trim(), images: [],
      pricing: { model: this.draft.pricingModel, amount: this.draft.amount, currency: 'JOD' },
      packages: this.draft.packageName.trim() ? [{ id: `package-${Date.now()}`, name: this.draft.packageName.trim(), price: this.draft.packagePrice || this.draft.amount, includes: [] }] : [],
      coverage: { cities: [city] },
      availability: { leadTimeDays: this.draft.leadTimeDays, blockedDates: this.draft.blockedDates.split(',').map((date) => date.trim()).filter(Boolean), openingHours: { from: this.draft.openingFrom, to: this.draft.openingTo } },
      venue: this.draft.serviceType === 'venue' ? { capacity: { min: this.draft.minCapacity, max: this.draft.maxCapacity }, amenities: [], address: this.draft.address.trim(), city, rules: [] } : null,
      catering: this.draft.serviceType === 'catering' ? { pricePerPerson: this.draft.amount, minGuests: this.draft.minCapacity, maxGuests: this.draft.maxCapacity, menu: [], staffIncluded: false } : null,
      bookingTerms: [], rating: { avg: 0, count: 0 }, status: 'published',
    };
  }

  private emptyDraft(): { categoryId: string; serviceType: ServiceType; name: string; description: string; city: string; address: string; amount: number; pricingModel: string; minCapacity: number; maxCapacity: number; packageName: string; packagePrice: number; blockedDates: string; leadTimeDays: number; openingFrom: string; openingTo: string } {
    return { categoryId: '', serviceType: 'service', name: '', description: '', city: '', address: '', amount: 0, pricingModel: 'fixed', minCapacity: 1, maxCapacity: 100, packageName: '', packagePrice: 0, blockedDates: '', leadTimeDays: 1, openingFrom: '08:00', openingTo: '22:00' };
  }
}
