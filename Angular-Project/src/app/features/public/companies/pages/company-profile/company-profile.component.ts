import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import { BUSINESS_TYPE_LABELS, isPubliclyVisible } from '../../../../../core/data/user-company.models';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';

const DAYS: Record<string, string> = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };

/** Company Profile (COMP-05, page 5). Only approved companies are public (COMP-07); the owner and admins can preview their own. */
@Component({
  selector: 'app-company-profile',
  standalone: false,
  templateUrl: './company-profile.component.html',
  styleUrls: ['./company-profile.component.css'],
})
export class CompanyProfileComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly companies = inject(CompanyService);
  private readonly auth = inject(AuthService);

  readonly typeLabels = BUSINESS_TYPE_LABELS;
  readonly days = DAYS;
  readonly company = signal<CompanyRecord | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly tab = signal<'about' | 'portfolio' | 'products' | 'reviews'>('about');

  /** Owner or admin: may see a company that is not approved. */
  readonly canPreview = computed(() => {
    const u = this.auth.user();
    const c = this.company();
    return !!u && !!c && (u.role === 'admin' || u.id === c.ownerUserId);
  });
  readonly visible = computed(() => {
    const c = this.company();
    return !!c && (isPubliclyVisible(c) || this.canPreview());
  });
  readonly mapUrl = computed(() => {
    const a = this.company()?.address;
    return a && a.lat !== null && a.lng !== null ? `https://www.google.com/maps?q=${a.lat},${a.lng}` : null;
  });

  async ngOnInit(): Promise<void> {
    await this.auth.whenReady();
    try {
      this.company.set(await this.companies.findBySlugOrId(this.route.snapshot.paramMap.get('id') ?? ''));
    } catch {
      this.error.set('Could not load this company. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }
}
