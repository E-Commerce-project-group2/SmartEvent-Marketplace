import { catalogIllustration } from '../../../../../members/abdallah/products/catalog-photo';
import { CATEGORY_ICON_PATHS, DEFAULT_CATEGORY_ICON } from '../../../../../members/abdallah/products/listing/category-icons';
import { AfterViewInit, Component, DestroyRef, ElementRef, NgZone, OnInit, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import type { SafeResourceUrl } from '@angular/platform-browser';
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
import { ENSEMBLE_COMMENTS } from '../../../../../members/nada/team-integrations';
import { homeRequestRanking } from './home-request-ranking';
import { providerCategoryIconPath } from './provider-category-icons';

type SearchScope = 'all' | 'equipment' | 'companies' | 'venue' | 'service' | 'catering' | 'packages';
type SearchHit = { key: string; name: string; detail: string; route: string[] };

@Component({
  selector: 'app-home',
  standalone: false,
  templateUrl: './home.component.html',
  styleUrls: ['../../../../../members/nada/public-pages.css', './home.component.css', './home-motion.css', './home-journey.css', './home-catalog.css', './home-hero.css', './home-discovery.css', './home-bands.css', './home-offers.css', './home-categories.css'],
})
export class HomeComponent implements OnInit, AfterViewInit {
  readonly chapterIndex = signal(0);
  readonly chapters = [
    {
      start: 0,
      ar: ["Ensemble · القاعات", "مناسبتك تبدأ من المكان", "يجمع Ensemble القاعات والتجهيزات وخدمات الحفل في سوق واحد. ابدئي من القاعة، فهي التي ترسم شكل اليوم من لحظة الاستقبال إلى آخر رقصة.", "تصفّحي القاعات وافتحي تفاصيل الأماكن التي لفتتك. فكّري أين سيجلس ضيوفك، وأين ستتركين مساحة للبوفيه والتصوير."],
      en: ["Ensemble · Venues", "Start with the space", "Ensemble brings venues, equipment and event services into one marketplace. Begin with the room that will hold everything from the welcome drinks to the last dance.", "Explore the venue listings with your guest list in mind. Where will everyone sit, and where will you leave room for the buffet and photographer?"],
    },
    {
      start: 12,
      ar: ["Ensemble · التجهيزات", "من القاعة إلى مقعد كل ضيف", "بعد اختيار المكان، افتحي قسم المنتجات لتجهيز القاعة قطعةً قطعة. ستجدين فيه أثاث المناسبات ومعدّاتها، مع خيارات للشراء أو الإيجار.", "إذا كنتِ تجهّزين لعشاء واحد، ابدئي بالكراسي المعروضة للإيجار وحدّدي الكمية والتواريخ. أمّا القطع التي تحتاجينها لمناسبات متكررة، فتصفّحي خيارات شرائها."],
      en: ["Ensemble · Equipment", "Give every guest a seat", "Once you have a room in mind, use the product catalogue to furnish it piece by piece. Browse event furniture and equipment available to buy or rent.", "For a single dinner, start with rental chairs and choose your quantity and dates. For pieces you will use at future events, explore the purchase options."],
    },
    {
      start: 32,
      ar: ["Ensemble · التنسيق", "التفاصيل التي تجمع المشهد", "في دليل الخدمات تتعرّفين على مقدّمي خدمات المناسبات وما يعرضه كلّ منهم. ابدئي بتفصيل تحبّينه، مثل ضوء دافئ فوق المائدة، ثم ابحثي عمّن يساعدك في تنفيذه.", "افتحي صفحة الخدمة واقرئي وصفها قبل الحجز. ويمكنك الرجوع إلى قسم التجهيزات لاختيار قطع الديكور التي ستضيفينها بنفسك."],
      en: ["Ensemble · Styling", "Bring the room together", "The services directory introduces the people who can help style your event. Start with a detail you love, such as warm light over the dinner tables, and explore who can bring it to life.", "Read the service description before booking. For decorative pieces you want to arrange yourself, return to the equipment catalogue."],
    },
    {
      start: 50,
      ar: ["Ensemble · التصوير", "اختاري من يروي حكاية الحفل", "يساعدك دليل الخدمات على التعرّف إلى مقدّمي التصوير. افتحي العرض واقرئي ما يشمله، ثم زوري صفحة الشركة لتتعرّفي إلى الفريق وراء العدسة.", "اختاري التغطية بحسب اللحظات التي تهمّك. صور القاعة قبل وصول الضيوف لها توقيت مختلف عن تصوير دخول العروسين أو سهرة كاملة."],
      en: ["Ensemble · Photography", "Choose who tells the story", "Use the services directory to explore photography providers. Open a listing to see what it includes, then visit the company page to learn about the team behind the lens.", "Think about the coverage you need. A portrait in the empty venue calls for a different schedule from the entrance or a full evening of dancing."],
    },
    {
      start: 65,
      ar: ["Ensemble · الضيافة", "من قائمة الطعام إلى مائدة الحفل", "لقسم الضيافة مساحة خاصة في Ensemble تستكشفين فيها عروض الطعام ومقدّميها. ابدئي بشكل الاستقبال الذي تتخيّلينه، من لقيمات خفيفة إلى عشاء يجتمع حوله الجميع.", "افتحي تفاصيل العرض وانظري كيف يناسب وقت الحفل وعدد المدعوّين. بعدها ارجعي إلى التجهيزات لتختاري الطاولات التي تناسب طريقة التقديم."],
      en: ["Ensemble · Catering", "Plan what reaches the table", "Ensemble has a dedicated catering section where you can explore food services and their providers. Start with the reception you have in mind, from small bites to a shared dinner.", "Read each offering with your guest count and timing in mind. Then revisit the equipment catalogue for tables that suit the way you plan to serve."],
    },
    {
      start: 80,
      ar: ["Ensemble · تخطيط المناسبة", "اجمعي اختياراتك في خطة", "بعد جولة القاعة والأثاث والتصوير والضيافة، افتحي مخطّط المناسبات وابدئي مناسبة جديدة. رتّبي احتياجات الحفل ليكون واضحًا ما اخترتِه وما زلتِ تبحثين عنه.", "إذا بقي تفصيل صغير، استخدمي بحث السوق للوصول إلى منتج أو خدمة أو شركة بالاسم. هكذا يمكنك العودة إلى ما تحتاجينه في أي مرحلة من التحضير."],
      en: ["Ensemble · Event planning", "Turn your choices into a plan", "After exploring the venue, furniture, photography and catering, open the event planner and start an event. Organise what the day calls for and what you still need to find.", "When a detail is missing, use marketplace search to find a product, service or company by name and pick up where you left off."],
    },
  ];
  readonly language = inject(LanguageService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroy = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  private readonly companies = inject(CompanyService);
  private readonly products = inject(ProductService);
  private readonly categoryService = inject(CategoryService);
  private readonly services = inject(ServiceCatalogService);
  private readonly reviews = inject(ReviewService);
  private readonly comments = inject(ENSEMBLE_COMMENTS, { optional: true });
  private readonly publicCompanies = signal<CompanyRecord[]>([]);
  private readonly publicEquipment = signal<Product[]>([]);
  private readonly publicServices = signal<ServiceRecord[]>([]);
  readonly equipmentCategories = signal<Category[]>([]);
  readonly featuredReviews = signal<{ review: ReviewRecord; name: string; route: string[] }[]>([]);
  readonly searchResults = signal<SearchHit[] | null>(null);
  readonly catalogLoading = signal(true);
  readonly catalogPartial = signal(false);
  readonly rankingDate = homeRequestRanking.asOf;
  /** Hero perf: the 3D wedding-hall iframe is only created once the hero is actually near the viewport, so
   * Angular's own critical-path render isn't competing with its ~19MB fetch from the very first tick. Stays
   * false forever for prefers-reduced-motion or Save-Data users; the CSS poster background (home-hero.css)
   * is always there underneath, so nothing visible is missing in either case. */
  readonly heroSceneReady = signal(false);
  /** A fixed, hardcoded, same-origin path - never user input - so trusting it here is safe. */
  readonly heroSceneUrl: SafeResourceUrl = inject(DomSanitizer)
    .bypassSecurityTrustResourceUrl('/ensemble-public/wedding-hall/index.html?marketplace');
  /** Top-level comment count per product id (PROD-04 comment threads), keyed for the Popular Equipment cards. Absent while still loading. */
  readonly popularCommentCounts = signal<Record<string, number>>({});
  private readonly loadProviderCategories = inject(HOME_PROVIDER_CATEGORIES, { optional: true });
  readonly providerCategories = signal<HomeProviderCategory[]>([]);
  readonly featured = signal<CompanyRecord[]>([]);
  readonly equipment = signal<Product[]>([]);
  private equipmentTrack: HTMLElement | null = null;
  private equipmentStepWidth = 0;
  readonly equipmentPage = signal(0);
  readonly equipmentPageCount = signal(1);
  readonly equipmentPageIndexes = computed(() => Array.from({ length: this.equipmentPageCount() }, (_, i) => i));
  readonly tableFrames = [
    { position: 'left top', title: 'Plan the event', titleAr: 'خططي للمناسبة', detail: 'Start with the occasion, date, guest count, and budget. These basics shape the decisions that follow and help you set clear priorities.', detailAr: 'ابدئي بتحديد نوع المناسبة وموعدها وعدد الضيوف والميزانية. هاي المعلومات بتساعدك ترتبي أولوياتك وتبني عليها باقي القرارات.' },
    { position: 'center top', title: 'Choose a venue', titleAr: 'اختاري القاعة', detail: 'Compare venues by location, capacity, availability, and amenities. Pick a space that fits your guests and the kind of celebration you have in mind.', detailAr: 'قارني القاعات حسب الموقع والسعة والتوفر والمرافق. اختاري مكانًا مناسبًا لعدد ضيوفك ولشكل الاحتفال اللي بتخططي له.' },
    { position: 'right top', title: 'Plan the catering', titleAr: 'رتبي الضيافة والطعام', detail: 'Choose a menu and service style that suit the event and your guests. Share the guest count and any dietary needs so the caterer can prepare the right offer.', detailAr: 'اختاري قائمة الطعام وطريقة التقديم المناسبة للمناسبة والضيوف. شاركي عدد الضيوف وأي احتياجات غذائية عشان يجهز مزود الطعام العرض المناسب.' },
    { position: 'left center', title: 'Book event services', titleAr: 'احجزي خدمات المناسبة', detail: 'Add the specialists your event needs, such as photography, planning, or sound and lighting. Review each service and send booking requests with your event details.', detailAr: 'ضيفي الخدمات اللي بتحتاجها مناسبتك، مثل التصوير أو التخطيط أو الصوت والإضاءة. راجعي كل خدمة وابعتي طلب الحجز مع تفاصيل المناسبة.' },
    { position: 'center center', title: 'Select equipment', titleAr: 'اختاري المعدات', detail: 'Find the furniture and equipment that complete the setup. Check quantities, rental or purchase terms, and how each item fits your venue layout.', detailAr: 'اختاري الأثاث والمعدات اللي بتكمل التجهيز. تأكدي من الكميات وشروط الشراء أو الإيجار وكيف رح تناسب ترتيب القاعة.' },
    { position: 'right center', title: 'Coordinate delivery', titleAr: 'نسقي التوصيل', detail: 'Arrange delivery to the event location and confirm the timing with the provider. For reusable rented equipment, plan the return collection after the event too.', detailAr: 'رتبي توصيل المعدات لموقع المناسبة وأكدي الموعد مع المزود. وإذا كانت المعدات مستأجرة وقابلة للإرجاع، خططي كمان لموعد استلامها بعد المناسبة.' },
    { position: 'left bottom', title: 'Bring the design together', titleAr: 'نسقي شكل المناسبة', detail: 'Choose a style, colours, and table arrangement that work with the venue. Share the concept with your providers so the details feel consistent on the day.', detailAr: 'اختاري الستايل والألوان وترتيب الطاولات بما يناسب القاعة. شاركي الفكرة مع المزودين عشان تطلع التفاصيل متناسقة بيوم المناسبة.' },
    { position: 'center bottom', title: 'Confirm the details', titleAr: 'أكدي التفاصيل', detail: 'Review dates, times, addresses, guest counts, and accepted offers with every provider. Confirm the bookings and keep delivery and setup timings in sync.', detailAr: 'راجعي المواعيد والأوقات والعناوين وعدد الضيوف والعروض المقبولة مع كل مزود. أكدي الحجوزات وخلي مواعيد التوصيل والتجهيز متناسقة.' },
    { position: 'right bottom', title: 'Your event is ready to shine', titleAr: 'مناسبتك جاهزة للاحتفال', detail: 'The cycle brings every choice into one plan: venue, catering, services, equipment, delivery, and setup. With the providers aligned and the details confirmed, you can focus on welcoming your guests and enjoying the celebration.', detailAr: 'بتجمع دورة التخطيط كل اختياراتك بخطة وحدة: القاعة والطعام والخدمات والمعدات والتوصيل والتجهيز. بعد ما تنسقي مع المزودين وتأكدي التفاصيل، بتقدري تستقبلي ضيوفك وتستمتعي بالمناسبة.' },
  ];
  readonly tableRibbons = [-39, -36, -33, -30, -26, -23, -20, -17, -13, -10, -7, -3, 3, 7, 10, 13, 17, 20, 23, 26, 30, 33, 36, 39];
  readonly tableStage = signal(0);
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
      this.equipment.set(visible.slice(0, 10));
      this.scheduleEquipmentCarouselMeasure();
      void this.loadPopularCommentCounts();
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

  /** PROD-04 comment threads for the Popular Equipment cards: top-level comment count only (replies excluded),
   * the same convention the product page's own comment-count badge uses (CommentThreadComponent.threads). */
  private async loadPopularCommentCounts(): Promise<void> {
    const api = this.comments;
    if (!api) return;
    const ids = this.mostRequested.map(row => row.product.id);
    const entries = await Promise.all(ids.map(async (id): Promise<[string, number]> => {
      try {
        const rows = await api.list({ type: 'product', id });
        return [id, rows.filter(row => row.parentId === null).length];
      } catch {
        return [id, 0];
      }
    }));
    this.popularCommentCounts.set(Object.fromEntries(entries));
  }

  popularCommentCount(productId: string): number {
    return this.popularCommentCounts()[productId] ?? 0;
  }

  onProductImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    const fallback = '/ensemble-public/equipment.webp';
    if (image.getAttribute('src') !== fallback) image.src = fallback;
  }

  editorialImage(product: Product): string | null {
    const illustration = catalogIllustration(product);
    if (illustration) return illustration;
    if (product.name === 'Banquet Chair') return '/ensemble-public/chair-editorial.webp';
    if (product.name === 'Conference Table') return '/ensemble-public/table-editorial.webp';
    return null;
  }

  providerCategoryIcon(label: string): string {
    return providerCategoryIconPath(label);
  }

  equipmentCategoryIcon(icon: string): string {
    return CATEGORY_ICON_PATHS[icon] ?? CATEGORY_ICON_PATHS[DEFAULT_CATEGORY_ICON];
  }

  scrollEquipment(direction: 1 | -1): void {
    const track = this.equipmentTrack;
    const win = track?.ownerDocument.defaultView;
    if (!track || !win) return;
    const rtl = this.language.dir() === 'rtl';
    const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollBy({ left: this.equipmentStepWidth * direction * (rtl ? -1 : 1), behavior: reduced ? 'auto' : 'smooth' });
  }

  goToEquipmentPage(page: number): void {
    const track = this.equipmentTrack;
    const win = track?.ownerDocument.defaultView;
    if (!track || !win) return;
    const rtl = this.language.dir() === 'rtl';
    const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({ left: (rtl ? -1 : 1) * page * this.equipmentStepWidth, behavior: reduced ? 'auto' : 'smooth' });
  }

  /** One "page" is however many cards actually fit the track's width at once (2 on desktop, 1 on mobile, per the CSS
   * grid-auto-columns). Derived from the cards' own layout instead of scrollWidth/clientWidth so a trailing card
   * that is narrower than a full page (no gap after it) never loses its own dot or disables the arrow one step early. */
  private measureEquipmentCarousel(): void {
    const track = this.equipmentTrack;
    if (!track) return;
    const cards = Array.from(track.querySelectorAll<HTMLElement>('.equipment-card'));
    if (!cards.length) {
      this.equipmentPageCount.set(1);
      this.equipmentPage.set(0);
      return;
    }
    const step = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : cards[0].offsetWidth;
    const cardsPerPage = Math.max(1, Math.round((track.clientWidth || step) / (step || 1)));
    const stepWidth = step * cardsPerPage || track.clientWidth || 1;
    const pageCount = Math.max(1, Math.ceil(cards.length / cardsPerPage));
    const page = Math.min(pageCount - 1, Math.round(Math.abs(track.scrollLeft) / stepWidth));
    this.equipmentStepWidth = stepWidth;
    this.equipmentPageCount.set(pageCount);
    this.equipmentPage.set(page);
  }

  /** Defers creating the wedding-hall iframe (and its ~19MB of 3D assets) until the hero is actually near the
   * viewport, so it never competes with the page's own critical-path render. Never fires for prefers-reduced-motion
   * or Save-Data users - the CSS poster background already covers the hero visually in that case, exactly as it
   * does for everyone else while the iframe itself is still loading. Runs regardless of the shared reduced-motion
   * gate later in ngAfterViewInit, since this decision has nothing to do with the *other* scroll animations. */
  private initializeHero(root: HTMLElement, win: Window): void {
    const stage = root.querySelector<HTMLElement>('.cinema-stage');
    if (!stage) return;
    const saveData = (win.navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (win.matchMedia('(prefers-reduced-motion: reduce)').matches || saveData) return;
    if (!('IntersectionObserver' in win)) {
      this.heroSceneReady.set(true);
      return;
    }
    this.zone.runOutsideAngular(() => {
      const observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        this.zone.run(() => this.heroSceneReady.set(true));
      }, { rootMargin: '200px' });
      observer.observe(stage);
      this.destroy.onDestroy(() => observer.disconnect());
    });
  }

  /** Re-measures once the equipment carousel's real products have rendered (ngOnInit resolves after ngAfterViewInit has wired up the track). */
  private scheduleEquipmentCarouselMeasure(): void {
    const win = this.host.nativeElement.ownerDocument.defaultView;
    if (!win) return;
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => this.zone.run(() => this.measureEquipmentCarousel())));
  }

  private initializeEquipmentCarousel(root: HTMLElement, win: Window): void {
    const track = root.querySelector<HTMLElement>('.equipment-track');
    if (!track) return;
    this.equipmentTrack = track;
    this.measureEquipmentCarousel();
    this.zone.runOutsideAngular(() => {
      let pending = 0;
      const requestUpdate = () => {
        if (!pending) pending = win.requestAnimationFrame(() => {
          pending = 0;
          this.zone.run(() => this.measureEquipmentCarousel());
        });
      };
      track.addEventListener('scroll', requestUpdate, { passive: true });
      win.addEventListener('resize', requestUpdate);
      this.destroy.onDestroy(() => {
        track.removeEventListener('scroll', requestUpdate);
        win.removeEventListener('resize', requestUpdate);
        win.cancelAnimationFrame(pending);
      });
    });
  }

  ngAfterViewInit(): void {
    const root: HTMLElement = this.host.nativeElement;
    const win = root.ownerDocument.defaultView;
    const cinema = root.querySelector<HTMLElement>('.cinema-home');
    if (win && cinema) {
      const syncChapter = () => {
        const bounds = cinema.getBoundingClientRect();
        const progress = -100 * bounds.top / Math.max(1, bounds.height - win.innerHeight);
        let index = 0;
        while (index + 1 < this.chapters.length && progress >= this.chapters[index + 1].start) index++;
        this.chapterIndex.set(index);
      };
      this.zone.runOutsideAngular(() => {
        syncChapter();
        win.addEventListener('scroll', syncChapter, { passive: true });
        win.addEventListener('resize', syncChapter);
      });
      this.destroy.onDestroy(() => {
        win.removeEventListener('scroll', syncChapter);
        win.removeEventListener('resize', syncChapter);
      });
    }
    if (win) this.initializeHero(root, win);
    if (win) this.initializeEquipmentCarousel(root, win);
    if (!win || !('IntersectionObserver' in win) || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    this.zone.runOutsideAngular(() => {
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
      // Give the finished table more scroll room while keeping the setup pace.
      const completedAt = .56;
      const next = Math.max(0, Math.min(lastStage, Math.floor(progress * lastStage / completedAt)));
      if (next !== this.tableStage()) this.zone.run(() => this.tableStage.set(next));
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
  }
}
