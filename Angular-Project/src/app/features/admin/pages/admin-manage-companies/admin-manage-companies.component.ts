import { NotificationService } from '../../../../core/data/notification.service';
import { toggleHidden } from '../../../../core/integration/gallery-moderation';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyService } from '../../../../core/data/company.service';
import { LanguageService } from '../../../../core/i18n/language.service';
import { COMPANY_STATUSES } from '../../../../core/data/user-company.models';
import type { CompanyRecord } from '../../../../core/data/user-company.models';
import { describeSupplierQuality } from '../../../../core/integration/supplier-quality';
import type { SupplierQuality } from '../../../../core/integration/supplier-quality';
import { SupplierQualityService } from '../../../../core/integration/supplier-quality.service';
import { AdminRecords } from '../../admin-records';

@Component({
  selector: 'app-admin-manage-companies',
  standalone: false,
  templateUrl: './admin-manage-companies.component.html',
  styleUrls: ['../../admin-page.css', './admin-manage-companies.component.css'],
})
export class AdminManageCompaniesComponent {
  private readonly companies = inject(CompanyService);
  private readonly notifications = inject(NotificationService);
  correctionSent: Record<string, string> = {};
  private readonly auth = inject(AuthService);
  readonly language = inject(LanguageService);
  notificationFailed = false;
  private readonly qualityService = inject(SupplierQualityService);
  readonly quality: Record<string, SupplierQuality | 'loading' | 'error' | undefined> = {};
  readonly describeQuality = describeSupplierQuality;
  readonly records = new AdminRecords<CompanyRecord>();
  readonly isHidden = (company: CompanyRecord, url: string) => (company.hiddenGallery ?? []).includes(url);

  async moderateImage(company: CompanyRecord, url: string): Promise<void> {
    if (this.auth.user()?.role !== 'admin') return;
    const hiddenGallery = toggleHidden(company, url);
    await this.records.save(() => this.companies.update(company.id, { hiddenGallery }));
  }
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

  /** Loaded on request (one company at a time) so the list does not read every supplier's transactions. */
  async showQuality(company: CompanyRecord): Promise<void> {
    this.quality[company.id] = 'loading';
    try {
      this.quality[company.id] = await this.qualityService.forCompany(company.id);
    } catch {
      this.quality[company.id] = 'error';
    }
  }

  qualityOf(company: CompanyRecord): SupplierQuality | null {
    const q = this.quality[company.id];
    return q && q !== 'loading' && q !== 'error' ? q : null;
  }

  /** DFD AD07: ask the applicant to correct a pending application. The status stays 'pending'; only a notification is sent. */
  async requestCorrection(company: CompanyRecord): Promise<void> {
    const reason = this.reasons[company.id]?.trim() ?? '';
    if (this.auth.user()?.role !== 'admin' || company.status !== 'pending' || !reason || !company.ownerUserId) return;
    const sent = await this.notifications.notify({
      userId: company.ownerUserId, type: 'account_review', title: 'Correction requested',
      message: `${company.name}: please correct your application. Reason: ${reason}`, link: '/auth/pending',
    });
    this.correctionSent[company.id] = sent ? 'Correction request sent to the applicant.' : 'The notification could not be sent. Try again.';
    if (sent) delete this.reasons[company.id];
  }

  async change(company: CompanyRecord, status: 'approved' | 'rejected' | 'suspended'): Promise<void> {
    const admin = this.auth.user();
    if (admin?.role !== 'admin' || company.status === status || this.records.saving) return;
    const reason = this.reasons[company.id]?.trim() ?? '';
    this.notificationFailed = false;
    if (await this.records.save(async () => {
      const { record, notified } = await this.companies.decide(company.id, status, reason, admin.id, company.updatedAt);
      this.notificationFailed = !notified;
      return record;
    })) {
      delete this.reasons[company.id];
    }
  }
}
