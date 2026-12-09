import { visibleGallery } from '../../../../../core/integration/gallery-moderation';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import { COMPANY_TYPE_LABELS, activityLabel, categoryLabel, categoryProfileRows, companyKind } from '../../../../../core/data/company-directory';
import { ProductService } from '../../../../../core/services/product.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import { ReviewService } from '../../../../../core/services/review.service';
import type { Product } from '../../../../../core/models/product.model';
import type { ServiceRecord } from '../../../../../core/models/service.model';
import type { ReviewRecord } from '../../../../../core/models/review.model';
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
  private readonly productService = inject(ProductService);
  private readonly serviceCatalog = inject(ServiceCatalogService);
  private readonly reviewService = inject(ReviewService);

  readonly typeLabels = BUSINESS_TYPE_LABELS;
  readonly days = DAYS;
  readonly kindLabels = COMPANY_TYPE_LABELS;
  readonly kind = computed(() => (this.company() ? companyKind(this.company()!) : null));
  readonly activity = computed(() => activityLabel(this.company()?.equipmentActivity));
  /** Real category name and the answers given at registration for it (COMP-09). */
  readonly categoryName = signal('');
  readonly isDeliveryProvider = signal(false);
  readonly profileRows = signal<{ label: string; value: string }[]>([]);
  /** Catalog data comes from the owners' services; each part says honestly when it could not be loaded. */
  readonly products = signal<Product[]>([]);
  readonly services = signal<ServiceRecord[]>([]);
  readonly reviews = signal<ReviewRecord[]>([]);
  readonly catalogError = signal(false);
  readonly reviewsError = signal(false);
  readonly company = signal<CompanyRecord | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly visibleGallery = visibleGallery;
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
      const c = await this.companies.findBySlugOrId(this.route.snapshot.paramMap.get('id') ?? '');
      this.company.set(c);
      if (c && this.visible()) void this.loadDetails(c);
    } catch {
      this.error.set('Could not load this company. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  /** Category, products or services and reviews are read from the existing services; nothing is made up when they are missing. */
  private async loadDetails(c: CompanyRecord): Promise<void> {
    const slug = await this.companies.categorySlugOf(c).catch(() => null);
    this.categoryName.set(categoryLabel(slug));
    this.isDeliveryProvider.set(slug === 'delivery' && isPubliclyVisible(c));
    this.profileRows.set(categoryProfileRows(slug, c.categoryProfile));
    const published = companyKind(c) === 'equipment_company'
      ? this.productService.listByCompany(c.id).then((rows) => this.products.set(rows.filter((p) => p.status === 'published')))
      : this.serviceCatalog.listByCompany(c.id).then((rows) => this.services.set(rows.filter((s) => s.status === 'published')));
    await published.catch(() => this.catalogError.set(true));
    if (this.isDeliveryProvider()) return;
    await this.reviewService.byTarget('company', c.id).then((r) => this.reviews.set(r)).catch(() => this.reviewsError.set(true));
  }

  serviceLink(s: ServiceRecord): string[] {
    return [s.serviceType === 'venue' ? '/venues' : s.serviceType === 'catering' ? '/catering' : '/services', s.id];
  }
}
