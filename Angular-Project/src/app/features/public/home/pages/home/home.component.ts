import { AfterViewInit, Component, DestroyRef, ElementRef, NgZone, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CompanyService } from '../../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import type { Product } from '../../../../../core/models/product.model';
import { ProductService } from '../../../../../core/services/product.service';
import { HOME_PROVIDER_CATEGORIES, approvedProviderCategories } from '../../../../../members/nada/home-provider-categories';
import type { HomeProviderCategory } from '../../../../../members/nada/home-provider-categories';

@Component({
  selector: 'app-home',
  standalone: false,
  templateUrl: './home.component.html',
  styleUrls: ['../../../../../members/nada/public-pages.css', './home.component.css', './home-motion.css', './home-journey.css'],
})
export class HomeComponent implements OnInit, AfterViewInit {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroy = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  private readonly router = inject(Router);
  private readonly companies = inject(CompanyService);
  private readonly products = inject(ProductService);
  private readonly loadProviderCategories = inject(HOME_PROVIDER_CATEGORIES, { optional: true });
  readonly providerCategories = signal<HomeProviderCategory[]>([]);
  readonly featured = signal<CompanyRecord[]>([]);
  readonly equipment = signal<Product[]>([]);
  readonly categories = [
    { name: 'Equipment', path: '/products', image: '/ensemble-public/equipment.webp' },
    { name: 'Venues', path: '/venues', image: '/ensemble-public/venue.webp' },
    { name: 'Services', path: '/services', image: '/ensemble-public/production.webp' },
    { name: 'Catering', path: '/catering', image: '/ensemble-public/catering.webp' },
  ];
  readonly journeyTranscript = [
    'Start with your event. Add the date, location, guest count, and what you need.',
    'Explore and compare. Find venues, equipment, and services, then compare offers and availability.',
    'Choose how to get it. Buy equipment, choose dates for a rental, or send a venue or service booking request.',
    'Review your order. Check quantities, rental dates, delivery details, and costs before the mock payment.',
    'Follow the event. Track orders, rental delivery and return, and booking status as providers respond.',
  ];
  query = '';
  searchScope: 'equipment' | 'companies' = 'equipment';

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
      if (active) this.featured.set(rows.slice(0, 3));
    }).catch(() => undefined);
    void Promise.all([companies, this.products.list()]).then(([providers, products]) => {
      if (!active) return;
      const approved = new Set(providers.map((provider) => provider.id));
      const visible = products.filter((product) => product.status === 'published' && product.isActive && approved.has(product.companyId));
      const rent = visible.find((product) => product.offerType !== 'sale' && product.rental);
      const buy = visible.find((product) => product.id !== rent?.id && product.offerType !== 'rent' && product.sale);
      this.equipment.set([rent, buy].filter((product): product is Product => !!product));
    }).catch(() => undefined);
  }

  search(): void {
    const query = this.query.trim();
    const path = this.searchScope === 'companies' ? '/products/search' : '/products';
    void this.router.navigate([path], { queryParams: query ? { q: query } : {} });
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
