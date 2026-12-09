import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyService } from '../../../../core/data/company.service';
import { COMPANY_STATUSES } from '../../../../core/data/user-company.models';
import type { CompanyRecord } from '../../../../core/data/user-company.models';
import { AdminRecords } from '../../admin-records';

@Component({
  selector: 'app-admin-manage-companies',
  standalone: false,
  templateUrl: './admin-manage-companies.component.html',
  styleUrls: ['../../admin-page.css'],
})
export class AdminManageCompaniesComponent {
  private readonly companies = inject(CompanyService);
  private readonly auth = inject(AuthService);
  readonly records = new AdminRecords<CompanyRecord>();
  readonly statuses = COMPANY_STATUSES;
  private readonly route = inject(ActivatedRoute);
  readonly categoryId = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('categoryId') ?? '')), {
    initialValue: this.route.snapshot.queryParamMap.get('categoryId') ?? '',
  });
  status = this.categoryId() ? '' : 'pending';
  query = '';
  reasons: Partial<Record<string, string>> = {};

  ngOnInit(): void { void this.load(); }

  load(): Promise<void> {
    return this.records.load(() => this.companies.listAll());
  }

  get visible(): CompanyRecord[] {
    const text = this.query.trim().toLowerCase();
    const categoryId = this.categoryId();
    return this.records.rows.filter((company) =>
      (!categoryId || (company.companyType === 'service_provider' && company.serviceCategoryId === categoryId)) &&
      (!this.status || company.status === this.status) && company.name.toLowerCase().includes(text),
    ).sort((a, b) => a.name.localeCompare(b.name));
  }

  async change(company: CompanyRecord, status: 'approved' | 'rejected' | 'suspended'): Promise<void> {
    const admin = this.auth.user();
    if (admin?.role !== 'admin' || company.status === status) return;
    const reason = this.reasons[company.id]?.trim() ?? '';
    if (await this.records.save(() => this.companies.setStatus(company.id, status, reason, admin.id))) {
      delete this.reasons[company.id];
    }
  }
}
