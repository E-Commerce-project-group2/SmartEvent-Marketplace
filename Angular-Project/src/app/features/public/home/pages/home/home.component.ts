import { AfterViewInit, Component, DestroyRef, ElementRef, NgZone, OnInit, inject, signal } from '@angular/core';
import { CompanyService } from '../../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import type { Category } from '../../../../../core/models/category.model';
import type { Product } from '../../../../../core/models/product.model';
import type { ReviewRecord } from '../../../../../core/models/review.model';
import type { ServiceRecord } from '../../../../../core/models/service.model';
import { CategoryService } from '../../../../../core/services/category.service';
import { filterProducts } from '../../../../../core/services/product-search';
import { ProductService } from '../../../../../core/services/product.service';
import { ReviewService } from '../../../../../core/services/review.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import { HOME_PROVIDER_CATEGORIES, approvedProviderCategories } from '../../../../../members/nada/home-provider-categories';
import type { HomeProviderCategory } from '../../../../../members/nada/home-provider-categories';
import { homeRequestRanking } from './home-request-ranking';

type SearchScope = 'all' | 'equipment' | 'companies' | 'venue' | 'service' | 'catering' | 'packages';
type SearchHit = { key: string; name: string; detail: string; route: string[] };

@Component({
  selector: 'app-home',
  standalone: false,
  templateUrl: './home.component.html',
  styleUrls: ['../../../../../members/nada/public-pages.css', './home.component.css', './home-motion.css', './home-journey.css', './home-catalog.css', './home-hero.css', './home-bands.css', './home-offers.css'],
})
export class HomeComponent implements OnInit, AfterViewInit {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroy = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  private readonly companies = inject(CompanyService);
  private readonly products = inject(ProductService);
  private readonly categoryService = inject(CategoryService);
  private readonly services = inject(ServiceCatalogService);
  private readonly reviews = inject(ReviewService);
  private readonly publicCompanies = signal<CompanyRecord[]>([]);
  private readonly publicEquipment = signal<Product[]>([]);
  private readonly publicServices = signal<ServiceRecord[]>([]);
  readonly equipmentCategories = signal<Category[]>([]);
  readonly featuredReviews = signal<{ review: ReviewRecord; name: string; route: string[] }[]>([]);
  readonly searchResults = signal<SearchHit[] | null>(null);
  readonly catalogLoading = signal(true);
  readonly catalogPartial = signal(false);
  readonly rankingDate = homeRequestRanking.asOf;
  private readonly loadProviderCategories = inject(HOME_PROVIDER_CATEGORIES, { optional: true });
  readonly providerCategories = signal<HomeProviderCategory[]>([]);
  readonly featured = signal<CompanyRecord[]>([]);
  readonly equipment = signal<Product[]>([]);
  readonly categories = [
    { name: 'Venues', description: 'Find a space for your gathering.', path: '/venues', image: '/ensemble-public/venue.webp' },
    { name: 'Equipment', description: 'Buy or rent event essentials.', path: '/products', image: '/ensemble-public/equipment.webp' },
    { name: 'Services', description: 'Book specialists for your event.', path: '/services', image: '/ensemble-public/production.webp' },
    { name: 'Catering', description: 'Explore menus and hospitality.', path: '/catering', image: '/ensemble-public/catering.webp' },
  ];
  readonly journeyTranscript = [
    'Every event begins with a plan. Start with your date, guest count, and location.',
    'Find a venue with the space and atmosphere your event needs.',
    'Rent chairs for your event dates, or buy equipment you want to keep.',
    'Book an individual service, or bring the details together with a provider package.',
    'Review the delivery fee and refundable deposit. Supplier requests stay pending until approved.',
    'Once confirmed, the room takes shape. Chairs are set, sound is checked, and catering is ready.',
    'From the first detail to the moment the doors open. Ensemble. Where every event comes together.',
  ];
  query = '';
  searchScope: SearchScope = 'all';

  get packages() {
    return this.publicServices().flatMap(service => (service.packages ?? []).filter(pkg =>
      !!pkg.id && !!pkg.name && Number.isFinite(pkg.price) && pkg.price >= 0).map(pkg => ({
        ...pkg, includes: Array.isArray(pkg.includes) ? pkg.includes : [], key: service.id + ':' + pkg.id,
        service, route: this.serviceRoute(service),
      })));
  }

  get weeklyOffers() {
    return this.publicEquipment().filter(product => product.offerType !== 'sale').flatMap(product => {
      const terms = product.rental;
      if (!terms || !terms.weeklyPrice || terms.weeklyPrice >= terms.dailyPrice * 7 ||
          terms.minDays > 7 || terms.maxDays < 7) return [];
      return [{ product, price: terms.weeklyPrice }];
    }).slice(0, 3);
  }

  get mostRequested() {
    const products = new Map(this.publicEquipment().map(product => [product.id, product]));
    return homeRequestRanking.rows.flatMap(row => {
      const product = products.get(row.productId);
      return product ? [{ product, unitsRequested: row.unitsRequested }] : [];
    });
  }

  ngOnInit(): void {
    let active = true;
    this.destroy.onDestroy(() => { active = false; });
    if (this.loadProviderCategories) {
      void this.loadProviderCategories().then(rows => {
        if (active) this.providerCategories.set(approvedProviderCategories(rows));
      }).catch(() => undefined);
    }
    const companies = this.companies.listPublic();
    void companies.then((rows) => {
      if (active) { this.publicCompanies.set(rows); this.featured.set(rows.slice(0, 3)); }
    }).catch(() => undefined);
    const equipment = Promise.all([companies, this.products.list()]).then(([providers, products]) => {
      if (!active) return;
      const approved = new Set(providers.map((provider) => provider.id));
      const visible = products.filter((product) => product.status === 'published' && product.isActive && approved.has(product.companyId));
      this.publicEquipment.set(visible);
      const rent = visible.find((product) => product.offerType !== 'sale' && product.rental);
      const buy = visible.find((product) => product.id !== rent?.id && product.offerType !== 'rent' && product.sale);
      this.equipment.set([rent, buy].filter((product): product is Product => !!product));
    });
    const listings = Promise.all([companies, this.services.listPublished()]).then(([providers, services]) => {
      if (!active) return;
      const approved = new Set(providers.map(provider => provider.id));
      this.publicServices.set(services.filter(service => approved.has(service.companyId)));
    });
    void this.categoryService.listProducts().then(rows => {
      if (active) this.equipmentCategories.set(rows);
    }).catch(() => undefined);
    void Promise.allSettled([companies, equipment, listings]).then(results => {
      if (!active) return;
      this.catalogPartial.set(results.some(result => result.status === 'rejected'));
      this.catalogLoading.set(false);
      void this.loadReviews().then(rows => {
        if (active) this.featuredReviews.set(rows);
      });
    });
  }

  search(): void {
    const query = this.query.trim().toLowerCase();
    const scope = this.searchScope;
    const matches = (...parts: unknown[]) => parts.join(' ').toLowerCase().includes(query);
    const equipment = scope === 'all' || scope === 'equipment'
      ? filterProducts(this.publicEquipment(), { text: query }).slice(0, 6).map(product => ({
        key: 'product:' + product.id, name: product.name, detail: 'Equipment', route: ['/products', product.id],
      })) : [];
    const services = this.publicServices().filter(service => (scope === 'all' || scope === service.serviceType) &&
      matches(service.name, service.description, service.coverage?.cities, service.serviceType)).slice(0, 6).map(service => ({
      key: 'service:' + service.id, name: service.name, detail: service.serviceType, route: this.serviceRoute(service),
    }));
    const companies = scope === 'all' || scope === 'companies' ? this.publicCompanies().filter(company =>
      matches(company.name, company.tagline, company.description, company.address?.city)).slice(0, 6).map(company => ({
      key: 'company:' + company.id, name: company.name, detail: 'Company', route: ['/companies', company.slug || company.id],
    })) : [];
    const packages = scope === 'all' || scope === 'packages' ? this.packages.filter(pkg =>
      matches(pkg.name, pkg.service.name, pkg.includes)).slice(0, 6).map(pkg => ({
      key: 'package:' + pkg.key, name: pkg.name, detail: 'Package · ' + pkg.service.name, route: pkg.route,
    })) : [];
    this.searchResults.set([...equipment, ...services, ...packages, ...companies]);
  }

  private serviceRoute(service: ServiceRecord): string[] {
    const path = service.serviceType === 'venue' ? '/venues' : service.serviceType === 'catering' ? '/catering' : '/services';
    return [path, service.id];
  }

  private async loadReviews() {
    const targets = [
      ...this.publicEquipment().slice(0, 6).map(item => ({ ...item, type: 'product' as const, route: ['/products', item.id] })),
      ...this.publicServices().slice(0, 3).map(item => ({ ...item, type: 'service' as const, route: this.serviceRoute(item) })),
      ...this.featured().map(item => ({ ...item, type: 'company' as const, route: ['/companies', item.slug || item.id] })),
    ];
    const results = await Promise.allSettled(targets.map(async target => (await this.reviews.byTarget(target.type, target.id))
      .filter(review => Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5 && review.body?.trim())
      .map(review => ({ review, name: target.name, route: target.route }))));
    return results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
      .sort((a, b) => (b.review.createdAt ?? '').localeCompare(a.review.createdAt ?? '')).slice(0, 3);
  }

  onProductImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    const fallback = '/ensemble-public/equipment.webp';
    if (image.getAttribute('src') !== fallback) image.src = fallback;
  }

  editorialImage(product: Product): string | null {
    if (product.name === 'Banquet Chair') return '/ensemble-public/chair-editorial.webp';
    if (product.name === 'Conference Table') return '/ensemble-public/table-editorial.webp';
    return null;
  }

  ngAfterViewInit(): void {
    const root = this.host.nativeElement;
    const win = root.ownerDocument.defaultView;
    if (!win || !('IntersectionObserver' in win) || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    this.zone.runOutsideAngular(() => {
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('in-view');
          observer.unobserve(entry.target);
        }
      }, { threshold: 0.12 });
      for (const element of root.querySelectorAll('[data-reveal]')) observer.observe(element);
      root.classList.add('motion-ready');
      this.destroy.onDestroy(() => observer.disconnect());
    });
  }
}
