import { AfterViewInit, Component, DestroyRef, ElementRef, NgZone, OnInit, inject, signal } from '@angular/core';
import { CompanyService } from '../../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import type { Category } from '../../../../../core/models/category.model';
import type { Product } from '../../../../../core/models/product.model';
import type { ReviewRecord } from '../../../../../core/models/review.model';
import type { ServiceRecord } from '../../../../../core/models/service.model';
import { LanguageService } from '../../../../../core/i18n/language.service';
import { CategoryService } from '../../../../../core/services/category.service';
import { filterProducts } from '../../../../../core/services/product-search';
import { ProductService } from '../../../../../core/services/product.service';
import { ReviewService } from '../../../../../core/services/review.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import { HOME_PROVIDER_CATEGORIES, approvedProviderCategories } from '../../../../../members/nada/home-provider-categories';
import type { HomeProviderCategory } from '../../../../../members/nada/home-provider-categories';
import { homeRequestRanking } from './home-request-ranking';
import type { TableScene } from './table-scene';

type SearchScope = 'all' | 'equipment' | 'companies' | 'venue' | 'service' | 'catering' | 'packages';
type SearchHit = { key: string; name: string; detail: string; route: string[] };

// Share of the scroll distance used by the setup; the rest keeps the finished table on screen.
const TABLE_COMPLETED_AT = .56;

@Component({
  selector: 'app-home',
  standalone: false,
  templateUrl: './home.component.html',
  styleUrls: ['../../../../../members/nada/public-pages.css', './home.component.css', './home-motion.css', './home-journey.css', './home-catalog.css', './home-hero.css', './home-discovery.css', './home-bands.css', './home-offers.css', './table-scene.css'],
})
export class HomeComponent implements OnInit, AfterViewInit {
  readonly language = inject(LanguageService);
  readonly heroFilmPlaying = signal(false);
  private filmPausedByUser = false;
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
  readonly tableFrames = [
    { position: 'left top', title: 'Start with a blank table', detail: 'Midnight linen sets the palette.' },
    { position: 'center top', title: 'Make room for guests', detail: 'Gold chairs frame the table.' },
    { position: 'right top', title: 'Lay the foundation', detail: 'An ivory runner and gold chargers mark each place.' },
    { position: 'left center', title: 'Set each place', detail: 'Ivory dinner plates sit neatly on the chargers.' },
    { position: 'center center', title: 'Add the finishing folds', detail: 'Folded napkins and gold cutlery complete each place setting.' },
    { position: 'right center', title: 'Bring out the glassware', detail: 'Crystal glasses catch the light around the table.' },
    { position: 'left bottom', title: 'Dress the centre', detail: 'Ivory flowers soften the navy and gold palette.' },
    { position: 'center bottom', title: 'Set the candles', detail: 'Tall candleholders add height to the tablescape.' },
    { position: 'right bottom', title: 'Your event is ready to shine', detail: 'From choosing the venue to the final touch on the table, every detail has come together. Let the celebration begin.' },
  ];
  readonly tableRibbons = [-39, -36, -33, -30, -26, -23, -20, -17, -13, -10, -7, -3, 3, 7, 10, 13, 17, 20, 23, 26, 30, 33, 36, 39];
  readonly tableStage = signal(0);
  readonly tableWebgl = signal(false);
  private tableScene?: TableScene;
  readonly venueArrangements = [
    { name: 'Conference', position: 'left', description: 'Theatre seating keeps every guest facing the stage.' },
    { name: 'Formal dinner', position: 'center', description: 'Round tables create space for conversation and table service.' },
    { name: 'Exhibition', position: 'right', description: 'Open aisles let guests move between displays at their own pace.' },
  ];
  readonly venueArrangement = signal(0);
  readonly categories = [
    { name: 'Venues', description: 'Find a space for your gathering.', path: '/venues', images: ['explore-venues-1.webp', 'explore-venues-2.webp'] },
    { name: 'Equipment', description: 'Buy or rent event essentials.', path: '/products', images: ['explore-equipment-1.webp', 'explore-equipment-2.webp'] },
    { name: 'Services', description: 'Book specialists for your event.', path: '/services', images: ['explore-services-1.webp', 'explore-services-2.webp'] },
    { name: 'Catering', description: 'Explore menus and hospitality.', path: '/catering', images: ['explore-catering-1.webp', 'explore-catering-2.webp'] },
  ];
  readonly exploreAlternateImage = signal(false);
  readonly exploreRotationPaused = signal(false);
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

  toggleHeroFilm(video: HTMLVideoElement): void {
    this.filmPausedByUser = !video.paused;
    if (this.filmPausedByUser) {
      video.pause();
    } else {
      video.muted = true;
      void video.play().catch(() => this.heroFilmPlaying.set(false));
    }
  }

  ngAfterViewInit(): void {
    const root: HTMLElement = this.host.nativeElement;
    const win = root.ownerDocument.defaultView;
    if (!win || !('IntersectionObserver' in win) || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    this.zone.runOutsideAngular(() => {
      const film = root.querySelector<HTMLVideoElement>('.hero-film');
      if (film) {
        film.muted = true;
        const filmObserver = new IntersectionObserver(([entry]) => {
          if (entry.intersectionRatio < 0.25) {
            film.pause();
          } else if (!this.filmPausedByUser) {
            void film.play().catch(() => undefined);
          }
        }, { threshold: 0.25 });
        filmObserver.observe(film);
        this.destroy.onDestroy(() => {
          filmObserver.disconnect();
          film.pause();
        });
      }
      this.initializeTableStory(root, win);
      this.initializeExploreRotation(root, win);
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('in-view');
          observer.unobserve(entry.target);
        }
      }, { threshold: 0.12 });
      root.querySelectorAll('[data-reveal], [data-card-reveal], [data-gold-light], [data-gold-edge]')
        .forEach(element => observer.observe(element));
      root.classList.add('motion-ready');
      this.destroy.onDestroy(() => observer.disconnect());
    });
  }

  private initializeExploreRotation(root: HTMLElement, win: Window): void {
    const preview = root.querySelector('#explore-gallery');
    if (!preview) return;

    let timer = 0;
    const observer = new IntersectionObserver(([entry]) => {
      win.clearInterval(timer);
      if (!entry.isIntersecting || entry.intersectionRatio < 0.35) return;
      timer = win.setInterval(() => {
        if (this.exploreRotationPaused() || preview.ownerDocument.hidden ||
            win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        this.zone.run(() => this.exploreAlternateImage.update(show => !show));
      }, 3000);
    }, { threshold: 0.35 });
    observer.observe(preview);
    this.destroy.onDestroy(() => {
      observer.disconnect();
      win.clearInterval(timer);
    });
  }

  private initializeTableStory(root: HTMLElement, win: Window): void {
    const story = root.querySelector<HTMLElement>('[data-table-story]');
    if (!story) return;

    const layout = story.querySelector<HTMLElement>('.table-setup-layout');
    if (!layout) return;

    let pendingFrame = 0;
    const update = () => {
      pendingFrame = 0;
      const stickyTop = parseFloat(win.getComputedStyle(layout).top);
      if (!Number.isFinite(stickyTop)) return;
      const travel = Math.max(1, story.offsetHeight - layout.offsetHeight);
      const progress = (stickyTop - story.getBoundingClientRect().top) / travel;
      const lastStage = this.tableFrames.length - 1;
      const next = Math.max(0, Math.min(lastStage, Math.floor(progress * lastStage / TABLE_COMPLETED_AT)));
      if (next !== this.tableStage()) {
        this.zone.run(() => this.tableStage.set(next));
        this.tableScene?.show(next);
      }
    };
    const requestUpdate = () => {
      if (!pendingFrame) pendingFrame = win.requestAnimationFrame(update);
    };

    update();
    win.addEventListener('scroll', requestUpdate, { passive: true });
    win.addEventListener('resize', requestUpdate);
    this.destroy.onDestroy(() => {
      win.removeEventListener('scroll', requestUpdate);
      win.removeEventListener('resize', requestUpdate);
      win.cancelAnimationFrame(pendingFrame);
    });
    this.initializeTableScene(story, win);
  }

  /** Loads three.js only when the table story is close, and keeps the CSS images if it cannot. */
  private initializeTableScene(story: HTMLElement, win: Window): void {
    const host = story.querySelector<HTMLElement>('[data-table-canvas]');
    if (!host || !('ResizeObserver' in win)) return;

    let destroyed = false;
    let visible = false;
    const useImages = () => {
      this.tableScene?.destroy();
      this.tableScene = undefined;
      this.zone.run(() => this.tableWebgl.set(false));
    };
    const load = async () => {
      const { createTableScene } = await import('./table-scene');
      if (destroyed) return;
      const scene = await createTableScene(host, '/ensemble-public/table-setup-nine-stages.png', this.tableStage(), useImages);
      if (destroyed) return scene.destroy();
      this.tableScene = scene;
      scene.setVisible(visible);
      scene.show(this.tableStage());
      this.zone.run(() => this.tableWebgl.set(true));
    };
    const nearby = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      nearby.disconnect();
      void load().catch(() => undefined);
    }, { rootMargin: '600px 0px' });
    const onScreen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      this.tableScene?.setVisible(visible);
    });
    nearby.observe(story);
    onScreen.observe(story);
    this.destroy.onDestroy(() => {
      destroyed = true;
      nearby.disconnect();
      onScreen.disconnect();
      this.tableScene?.destroy();
      this.tableScene = undefined;
    });
  }

  /** Scrolls to a stage, or switches straight to it when the story does not follow the scroll. */
  goToTableStage(stage: number): void {
    const story = this.host.nativeElement.querySelector('[data-table-story]') as HTMLElement;
    const layout = story.querySelector<HTMLElement>('.table-setup-layout')!;
    const win = story.ownerDocument.defaultView!;
    const style = win.getComputedStyle(layout);
    if (style.position !== 'sticky') {
      this.tableStage.set(stage);
      return;
    }
    // Aim at the middle of the stage's scroll range.
    const progress = (stage + .5) * TABLE_COMPLETED_AT / (this.tableFrames.length - 1);
    const travel = story.offsetHeight - layout.offsetHeight;
    const top = win.scrollY + story.getBoundingClientRect().top - parseFloat(style.top) + progress * travel;
    win.scrollTo({ top, behavior: 'smooth' });
  }
}
