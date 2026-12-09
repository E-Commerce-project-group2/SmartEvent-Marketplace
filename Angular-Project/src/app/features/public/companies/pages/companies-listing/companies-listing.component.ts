import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { debounceTime } from 'rxjs';
import { CompanyService } from '../../../../../core/data/company.service';
import { BUSINESS_TYPES, BUSINESS_TYPE_LABELS, GOVERNORATES } from '../../../../../core/data/user-company.models';
import { COMPANY_TYPE_LABELS } from '../../../../../core/data/company-directory';
import type { CategoryOption } from '../../../../../core/data/company-directory';
import type { BusinessType, CompanyRecord, CompanyType, Governorate } from '../../../../../core/data/user-company.models';

/** Companies Listing (COMP-04, page 4) with search by category and city (COMP-08). Approved companies only. */
@Component({
  selector: 'app-companies-listing',
  standalone: false,
  templateUrl: './companies-listing.component.html',
  styleUrls: ['./companies-listing.component.css'],
})
export class CompaniesListingComponent implements OnInit {
  private readonly companies = inject(CompanyService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly types = BUSINESS_TYPES;
  readonly typeLabels = BUSINESS_TYPE_LABELS;
  readonly governorates = GOVERNORATES;
  readonly kindLabels = COMPANY_TYPE_LABELS;
  readonly kinds: CompanyType[] = ['equipment_company', 'service_provider'];
  readonly categories = signal<CategoryOption[]>([]);
  readonly categoryNames = signal<Record<string, string>>({});

  readonly filters = new FormGroup({
    text: new FormControl('', { nonNullable: true }),
    companyType: new FormControl<CompanyType | ''>('', { nonNullable: true }),
    categoryId: new FormControl('', { nonNullable: true }),
    businessType: new FormControl<BusinessType | ''>('', { nonNullable: true }),
    governorate: new FormControl<Governorate | ''>('', { nonNullable: true }),
    city: new FormControl('', { nonNullable: true }),
    sort: new FormControl<'rating' | 'name' | 'newest'>('rating', { nonNullable: true }),
  });
  readonly results = signal<CompanyRecord[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  private requestId = 0;

  ngOnInit(): void {
    // filters live in the URL so a search can be shared and the back button works
    const q = this.route.snapshot.queryParamMap;
    const type = q.get('type') as BusinessType | null;
    const gov = q.get('governorate') as Governorate | null;
    const kind = q.get('kind') as CompanyType | null;
    this.filters.patchValue(
      {
        text: q.get('q') ?? '',
        companyType: kind && this.kinds.includes(kind) ? kind : '',
        categoryId: q.get('category') ?? '',
        businessType: type && BUSINESS_TYPES.includes(type) ? type : '',
        governorate: gov && GOVERNORATES.includes(gov) ? gov : '',
        city: q.get('city') ?? '',
      },
      { emitEvent: false },
    );
    this.filters.valueChanges.pipe(debounceTime(250)).subscribe(() => void this.search());
    void this.loadCategories();
    void this.search();
  }

  /** Real category rows; a category without a row (Delivery before CAT-03) is not offered as a filter. */
  private async loadCategories(): Promise<void> {
    try {
      const options = (await this.companies.serviceCategoryOptions()).filter((o) => o.id !== null);
      this.categories.set(options);
      this.categoryNames.set(Object.fromEntries(options.map((o) => [o.id as string, o.label])));
    } catch {
      /* the category filter just stays empty; the list itself still works */
    }
  }

  async search(): Promise<void> {
    const id = ++this.requestId;
    const v = this.filters.getRawValue();
    void this.router.navigate([], {
      queryParams: { q: v.text || null, kind: v.companyType || null, category: v.categoryId || null, type: v.businessType || null, governorate: v.governorate || null, city: v.city || null },
      replaceUrl: true,
    });
    this.loading.set(true);
    this.error.set('');
    try {
      const rows = await this.companies.searchPublic({
        text: v.text, companyType: v.companyType, categoryId: v.categoryId || undefined, businessType: v.businessType, governorate: v.governorate, city: v.city, sort: v.sort,
      });
      if (id === this.requestId) this.results.set(rows); // ignore answers of older searches
    } catch {
      if (id === this.requestId) this.error.set('Could not load companies. Please try again.');
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }

  clear(): void {
    this.filters.reset({ text: '', companyType: '', categoryId: '', businessType: '', governorate: '', city: '', sort: 'rating' });
  }
}
