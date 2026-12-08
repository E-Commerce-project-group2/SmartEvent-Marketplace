import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CompanyService } from '../../../../../core/data/company.service';
import { BUSINESS_TYPES, BUSINESS_TYPE_LABELS, GOVERNORATES } from '../../../../../core/data/user-company.models';
import type { BusinessType, CompanyRecord, Governorate } from '../../../../../core/data/user-company.models';

/**
 * Advanced Search. SRCH-03 adds the "Companies" results (approved companies, by category and city);
 * product, service and venue results are added by the catalog owners in their own sections.
 */
@Component({
  selector: 'app-advanced-search',
  standalone: false,
  templateUrl: './advanced-search.component.html',
  styleUrls: ['./advanced-search.component.css'],
})
export class AdvancedSearchComponent implements OnInit {
  private readonly companies = inject(CompanyService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly types = BUSINESS_TYPES;
  readonly typeLabels = BUSINESS_TYPE_LABELS;
  readonly governorates = GOVERNORATES;

  readonly form = new FormGroup({
    text: new FormControl('', { nonNullable: true }),
    businessType: new FormControl<BusinessType | ''>('', { nonNullable: true }),
    governorate: new FormControl<Governorate | ''>('', { nonNullable: true }),
    city: new FormControl('', { nonNullable: true }),
  });
  readonly results = signal<CompanyRecord[]>([]);
  readonly searched = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const type = q.get('type') as BusinessType | null;
    const gov = q.get('governorate') as Governorate | null;
    this.form.patchValue({
      text: q.get('q') ?? '',
      businessType: type && BUSINESS_TYPES.includes(type) ? type : '',
      governorate: gov && GOVERNORATES.includes(gov) ? gov : '',
      city: q.get('city') ?? '',
    });
    if (q.keys.length) void this.search();
  }

  async search(): Promise<void> {
    const v = this.form.getRawValue();
    void this.router.navigate([], {
      queryParams: { q: v.text || null, type: v.businessType || null, governorate: v.governorate || null, city: v.city || null },
      replaceUrl: true,
    });
    this.loading.set(true);
    this.error.set('');
    try {
      this.results.set(await this.companies.searchPublic(v));
      this.searched.set(true);
    } catch {
      this.error.set('Search failed. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  reset(): void {
    this.form.reset();
    this.results.set([]);
    this.searched.set(false);
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }
}
