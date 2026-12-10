import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { debounceTime } from 'rxjs';
import { CompanyService } from '../../../../../core/data/company.service';
import { GOVERNORATES } from '../../../../../core/data/user-company.models';
import type { CompanyRecord, Governorate } from '../../../../../core/data/user-company.models';

/**
 * Delivery Partner Directory (COMP-10): approved Service Providers of the independent Delivery category only.
 * It shows companies and their coverage; there are no delivery contracts, fleets or shipments here. The Delivery
 * category (CAT-03, Abdallah) is live, so this lists the approved providers in it; `available` still turns false,
 * and the page says so, if the category can ever not be resolved again.
 */
@Component({
  selector: 'app-delivery-partners',
  standalone: false,
  templateUrl: './delivery-partners.component.html',
  styleUrls: ['./delivery-partners.component.css'],
})
export class DeliveryPartnersComponent implements OnInit {
  private readonly companies = inject(CompanyService);

  readonly governorates = GOVERNORATES;
  readonly filters = new FormGroup({
    text: new FormControl('', { nonNullable: true }),
    governorate: new FormControl<Governorate | ''>('', { nonNullable: true }),
    city: new FormControl('', { nonNullable: true }),
  });
  readonly results = signal<CompanyRecord[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  /** false while the Delivery category row does not exist (CAT-03). */
  readonly available = signal(true);
  private requestId = 0;

  ngOnInit(): void {
    this.filters.valueChanges.pipe(debounceTime(250)).subscribe(() => void this.load());
    void this.load();
  }

  async load(): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    try {
      const categoryId = await this.companies.deliveryCategoryId();
      const rows = categoryId ? await this.companies.listDeliveryProviders(this.filters.getRawValue()) : [];
      if (id !== this.requestId) return;
      this.available.set(categoryId !== null);
      this.results.set(rows);
    } catch {
      if (id === this.requestId) this.error.set('Could not load delivery partners. Please try again.');
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }

  clear(): void {
    this.filters.reset({ text: '', governorate: '', city: '' });
  }
}
