import { Component, inject } from '@angular/core';
import { DELIVERY_CATEGORY_SLUG } from '../../core/auth/authorization.models';
import { CompanyService } from '../../core/data/company.service';
import type { CategoryOption } from '../../core/data/company-directory';
import type { CompanyRecord } from '../../core/data/user-company.models';
import { BookingService } from '../../core/services/booking.service';
import { SharedModule } from '../../shared/shared.module';
import { compareNewest } from './admin-records';

interface ProviderGroup extends CategoryOption {
  providers: CompanyRecord[];
  approved: number;
  pending: number;
  bookingCount: number | null;
}

@Component({
  selector: 'app-admin-provider-categories',
  standalone: true,
  imports: [SharedModule],
  templateUrl: './admin-provider-categories.component.html',
  styleUrls: ['./admin-page.css', './admin-provider-categories.component.css'],
})
export class AdminProviderCategoriesComponent {
  private readonly companies = inject(CompanyService);
  private readonly bookings = inject(BookingService);
  groups: ProviderGroup[] = [];
  unassigned: CompanyRecord[] = [];
  selected: ProviderGroup | null = null;
  showUnassigned = false;
  loading = false;
  error = '';
  bookingsUnavailable = false;
  readonly delivery = DELIVERY_CATEGORY_SLUG;

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.error = '';
    this.bookingsUnavailable = false;
    try {
      const [categories, companies, bookings] = await Promise.all([
        this.companies.serviceCategoryOptions(),
        this.companies.listAll(),
        this.bookings.list().catch(() => null),
      ]);
      const providers = companies.filter(({ companyType }) => companyType === 'service_provider')
        .sort((a, b) => compareNewest(a.createdAt, b.createdAt));
      const activeCategoryIds = new Set(categories.map(({ id }) => id));
      this.unassigned = providers.filter(({ serviceCategoryId }) => !serviceCategoryId || !activeCategoryIds.has(serviceCategoryId));
      this.bookingsUnavailable = bookings === null;
      const counts = new Map<string, number>();
      for (const booking of bookings ?? []) counts.set(booking.companyId, (counts.get(booking.companyId) ?? 0) + 1);

      this.groups = categories.map((category) => {
        const members = category.id ? providers.filter(({ serviceCategoryId }) => serviceCategoryId === category.id) : [];
        return {
          ...category,
          providers: members,
          approved: members.filter(({ status }) => status === 'approved').length,
          pending: members.filter(({ status }) => status === 'pending').length,
          bookingCount: bookings && category.id && category.slug !== this.delivery
            ? members.reduce((sum, member) => sum + (counts.get(member.id) ?? 0), 0)
            : null,
        };
      });
      this.selected = this.groups.find(({ slug }) => slug === this.selected?.slug) ??
        this.groups.find(({ id }) => id !== null) ?? this.groups[0] ?? null;
    } catch {
      this.groups = [];
      this.unassigned = [];
      this.selected = null;
      this.error = 'Provider categories or company accounts could not be loaded. Try again.';
    } finally {
      this.loading = false;
    }
  }

  select(group: ProviderGroup): void {
    this.selected = group;
    this.showUnassigned = false;
  }
}
