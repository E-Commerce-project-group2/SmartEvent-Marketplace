import { Component, inject } from '@angular/core';
import { LanguageService } from '../../../../core/i18n/language.service';
import { ReportService } from '../../../../core/services/report.service';
import type { DashboardReport } from '../../../../core/services/report.service';

@Component({
  selector: 'app-admin-home',
  standalone: false,
  templateUrl: './admin-home.component.html',
  styleUrls: ['../../../../members/sara/reports/dashboard-overview.css', '../../admin-page.css'],
})
export class AdminHomeComponent {
  private readonly reports = inject(ReportService);
  private readonly language = inject(LanguageService);
  private readonly dateFormat = {
    en: new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }),
    ar: new Intl.DateTimeFormat('ar-JO', { dateStyle: 'medium', timeStyle: 'short' }),
  };
  report: DashboardReport | null = null;
  asOf = '';
  loading = true;
  error = '';

  get statisticsTitle(): string {
    return this.language.lang() === 'ar' ? 'إحصائيات' : 'Statistics';
  }

  get reportLoadedAt(): string {
    return this.asOf ? this.dateFormat[this.language.lang()].format(new Date(this.asOf)) : '';
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    try {
      this.error = '';
      this.report = await this.reports.platform();
      this.asOf = new Date().toISOString();
    } catch {
      this.error = 'The records could not be loaded. Try again later.';
    } finally {
      this.loading = false;
    }
  }
}
