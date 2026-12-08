import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { debounceTime } from 'rxjs';
import { CompanyService } from '../../../../../core/data/company.service';
import { BUSINESS_TYPES, BUSINESS_TYPE_LABELS, GOVERNORATES } from '../../../../../core/data/user-company.models';
import type { BusinessType, CompanyRecord, Governorate } from '../../../../../core/data/user-company.models';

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

  readonly filters = new FormGroup({
    text: new FormControl('', { nonNullable: true }),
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
    this.filters.patchValue(
      {
        text: q.get('q') ?? '',
        businessType: type && BUSINESS_TYPES.includes(type) ? type : '',
        governorate: gov && GOVERNORATES.includes(gov) ? gov : '',
        city: q.get('city') ?? '',
      },
      { emitEvent: false },
    );
    this.filters.valueChanges.pipe(debounceTime(250)).subscribe(() => void this.search());
    void this.search();
  }

  async search(): Promise<void> {
    const id = ++this.requestId;
    const v = this.filters.getRawValue();
    void this.router.navigate([], {
      queryParams: { q: v.text || null, type: v.businessType || null, governorate: v.governorate || null, city: v.city || null },
      replaceUrl: true,
    });
    this.loading.set(true);
    this.error.set('');
    try {
      const rows = await this.companies.searchPublic({
        text: v.text, businessType: v.businessType, governorate: v.governorate, city: v.city, sort: v.sort,
      });
      if (id === this.requestId) this.results.set(rows); // ignore answers of older searches
    } catch {
      if (id === this.requestId) this.error.set('Could not load companies. Please try again.');
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }

  clear(): void {
    this.filters.reset({ text: '', businessType: '', governorate: '', city: '', sort: 'rating' });
  }
}
