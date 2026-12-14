import type { AdminReviewSource } from '../../admin-ai-review.component';
import { NotificationService } from '../../../../core/data/notification.service';
import { toggleHidden } from '../../../../core/integration/gallery-moderation';
import { Component, ElementRef, ViewChild, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyService } from '../../../../core/data/company.service';
import { LanguageService } from '../../../../core/i18n/language.service';
import { COMPANY_STATUSES } from '../../../../core/data/user-company.models';
import type { CompanyRecord, CompanyStatus } from '../../../../core/data/user-company.models';
import { describeSupplierQuality } from '../../../../core/integration/supplier-quality';
import type { SupplierQuality } from '../../../../core/integration/supplier-quality';
import { SupplierQualityService } from '../../../../core/integration/supplier-quality.service';
import { AdminRecords } from '../../admin-records';

type CompanyAction = Exclude<CompanyStatus, 'pending'> | 'correction';

interface DecisionPrompt {
  company: CompanyRecord;
  action: CompanyAction;
  title: string;
  reasonRequired: boolean;
  danger: boolean;
}

@Component({
  selector: 'app-admin-manage-companies',
  standalone: false,
  templateUrl: './admin-manage-companies.component.html',
  styleUrls: ['../../admin-page.css', '../../admin-record-details.css', './admin-manage-companies.component.css'],
})
export class AdminManageCompaniesComponent {
  private readonly companies = inject(CompanyService);
  private readonly notifications = inject(NotificationService);
  private readonly auth = inject(AuthService);
  readonly language = inject(LanguageService);
  notificationFailed = false;
  private readonly qualityService = inject(SupplierQualityService);
  readonly quality: Record<string, SupplierQuality | 'loading' | 'error' | undefined> = {};
  readonly describeQuality = describeSupplierQuality;
  readonly records = new AdminRecords<CompanyRecord>();
  companyNotice = '';
  private selectedCompanyId: string | null = null;
  decision: DecisionPrompt | null = null;
  decisionReason = '';
  decisionError = '';
  decisionBusy = false;
  readonly isHidden = (company: CompanyRecord, url: string) => (company.hiddenGallery ?? []).includes(url);
  readonly trackCompany = (_index: number, company: CompanyRecord) => company.id;

  async moderateImage(company: CompanyRecord, url: string): Promise<void> {
    if (this.auth.user()?.role !== 'admin') return;
    const hiddenGallery = toggleHidden(company, url);
    await this.records.save(() => this.companies.update(company.id, { hiddenGallery }));
  }
  readonly statuses = COMPANY_STATUSES;
  readonly statusLabels: Record<CompanyStatus, string> = {
    pending: 'ui.pending',
    approved: 'ui.company-status-active',
    rejected: 'ui.company-status-declined',
    suspended: 'ui.company-status-inactive',
  };
  private readonly route = inject(ActivatedRoute);
  readonly categoryId = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('categoryId') ?? '')), {
    initialValue: this.route.snapshot.queryParamMap.get('categoryId') ?? '',
  });
  status = '';
  query = '';

  @ViewChild('decisionForm') set decisionForm(form: ElementRef<HTMLFormElement> | undefined) {
    if (form) queueMicrotask(() => {
      const element = form.nativeElement;
      if (element.isConnected) (element.querySelector('textarea') ?? element).focus();
    });
  }

  get selectedCompany(): CompanyRecord | undefined {
    return this.records.rows.find((company) => company.id === this.selectedCompanyId);
  }

  openDetails(company: CompanyRecord): void {
    this.companyNotice = '';
    this.notificationFailed = false;
    this.selectedCompanyId = company.id;
  }

  closeDetails(): void {
    if (this.decision) {
      this.closeDecision();
    } else if (!this.records.saving) {
      this.selectedCompanyId = null;
    }
  }

  ngOnInit(): void { void this.load(); }

  load(): Promise<void> {
    return this.records.load(() => this.companies.listAll());
  }

  get reviewSources(): AdminReviewSource[] {
    return this.visible.map((company) => ({
      ref: company.id, label: company.name,
      facts: { status: company.status, businessTypes: company.businessTypes.join(', '), hasLegalName: !!company.legalName,
        hasDescription: !!company.description, hasLocation: !!company.address.city, hasEmail: !!company.contact.email,
        hasPhone: !!company.contact.phone, hasRegistrationNumber: !!company.commercialRegistrationNo, offersDelivery: company.offersDelivery },
    }));
  }

  get visible(): CompanyRecord[] {
    const text = this.query.trim().toLowerCase();
    const categoryId = this.categoryId();
    return this.records.rows.filter((company) =>
      (!categoryId || (company.companyType === 'service_provider' && company.serviceCategoryId === categoryId)) &&
      (!this.status || company.status === this.status) && company.name.toLowerCase().includes(text),
    );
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

  openCompanyDecision(company: CompanyRecord, action: CompanyAction, title: string): void {
    this.decisionReason = '';
    this.decisionError = '';
    this.decision = {
      company, action, title,
      reasonRequired: action !== 'approved' || company.status === 'rejected',
      danger: action === 'rejected' || action === 'suspended',
    };
  }

  closeDecision(): void {
    if (!this.decisionBusy) this.decision = null;
  }

  async submitDecision(): Promise<void> {
    const decision = this.decision;
    const reason = this.decisionReason.trim();
    if (!decision || this.decisionBusy || (decision.reasonRequired && !reason)) return;
    this.decisionBusy = true;
    this.decisionError = '';
    try {
      if (decision.action === 'correction') {
        if (await this.requestCorrection(decision.company, reason)) this.decision = null;
        else this.decisionError = 'The notification could not be sent. Try again.';
      } else if (await this.change(decision.company, decision.action, reason)) {
        this.decision = null;
      } else {
        this.decisionError = this.records.error || 'Could not save the change. Try again.';
      }
    } catch {
      this.decisionError = 'Could not save the change. Try again.';
    } finally {
      this.decisionBusy = false;
    }
  }

  /** DFD AD07: ask the applicant to correct a pending application. The status stays 'pending'; only a notification is sent. */
  private async requestCorrection(company: CompanyRecord, reason: string): Promise<boolean> {
    if (this.auth.user()?.role !== 'admin' || company.status !== 'pending' || !reason || !company.ownerUserId) return false;
    this.companyNotice = '';
    const sent = await this.notifications.notify({
      userId: company.ownerUserId, type: 'account_review', title: 'Correction requested',
      message: `${company.name}: please correct your application. Reason: ${reason}`, link: '/auth/pending',
      relatedRef: { type: 'company', refId: company.id },
    });
    if (sent) this.companyNotice = 'Correction request sent to the applicant.';
    return sent;
  }

  private async change(company: CompanyRecord, status: Exclude<CompanyAction, 'correction'>, reason: string): Promise<boolean> {
    const admin = this.auth.user();
    if (admin?.role !== 'admin' || company.status === status || this.records.saving) return false;
    this.companyNotice = '';
    this.notificationFailed = false;
    const saved = await this.records.save(async () => {
      const { record, notified } = await this.companies.decide(company.id, status, reason, admin.id, company.updatedAt);
      this.notificationFailed = !notified;
      this.companyNotice = `${record.name} · ${this.language.t(this.statusLabels[record.status])}`;
      return record;
    });
    return saved;
  }
}
