import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthorizationService } from '../../../../core/auth/authorization.service';
import { DELIVERY_CATEGORY_SLUG } from '../../../../core/auth/authorization.models';
import { ServiceCatalogService } from '../../../../core/services/service-catalog.service';
import { DanaServiceAiService } from '../../../../members/dana/services/dana-service-ai.service';
import type { PricingAdvice, ServiceAssistantReply, ServicePackageIdeas } from '../../../../members/dana/services/dana-service-ai.service';
import type { ServicePriceEvidence } from '../../../../core/services/service-price-evidence';
import { buildServicePackages, validateServicePackageDrafts } from '../../../../core/services/service-package-rules';
import type { ServicePackageDraft } from '../../../../core/services/service-package-rules';
import { CategoryService } from '../../../../core/services/category.service';
import type { Category } from '../../../../core/models/category.model';
import { normalizeServiceCategoryDetails, serviceCategoryForm, serviceTypeForCategory, validateServiceCategoryDetails } from '../../../../core/services/service-category-forms';
import type { ServiceCategoryField, ServiceProviderDetail } from '../../../../core/services/service-category-forms';
import { buildServicePortfolio, validateServicePortfolio } from '../../../../core/services/service-portfolio-rules';
import type { ServicePortfolioDraft } from '../../../../core/services/service-portfolio-rules';
import { buildServiceImages } from '../../../../core/services/service-form-rules';
import type { ServiceRecord, ServiceType } from '../../../../core/models/service.model';

interface ServiceDraft {
  categoryId: string;
  serviceType: ServiceType;
  name: string;
  description: string;
  city: string;
  address: string;
  coverageNotes: string;
  images: { url: string; alt: string }[];
  areaM2: number;
  amenities: string;
  venueRules: string;
  venueEventTypes: string;
  venueServices: string;
  venueEquipment: string;
  cateringMenus: { id: string; name: string; section: string; pricePerPerson: number | string; dietary: string }[];
  staffIncluded: boolean;
  amount: number;
  pricingModel: string;
  minCapacity: number;
  maxCapacity: number;
  packages: ServicePackageDraft[];
  portfolio: ServicePortfolioDraft[];
  providerDetails: Record<string, ServiceProviderDetail>;
  blockedDates: string;
  leadTimeDays: number;
  openingFrom: string;
  openingTo: string;
}

@Component({
  selector: 'app-service-provider-manage-services',
  standalone: false,
  templateUrl: './service-provider-manage-services.component.html',
  styleUrls: ['./service-provider-manage-services.component.css'],
})
export class ServiceProviderManageServicesComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly authz = inject(AuthorizationService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly serviceAi = inject(DanaServiceAiService);
  private readonly categoryService = inject(CategoryService);
  services: ServiceRecord[] = [];
  categories: Category[] = [];
  categoryError = '';
  editingId = '';
  notice = '';
  aiQuestion = '';
  aiBusy = false;
  aiNotice = '';
  aiReply: ServiceAssistantReply | null = null;
  aiReplyServiceId = '';
  packageIdeas: ServicePackageIdeas['packages'] = [];
  packageIdeaServiceId = '';
  pricingEvidence: ServicePriceEvidence | null = null;
  pricingAdvice: PricingAdvice | null = null;
  pricingServiceId = '';
  draft = this.emptyDraft();

  // ---- Card grid + modal (UI state only; save/validation logic below is unchanged) ----
  showModal = false;
  searchQuery = '';
  categoryFilter = '';
  statusFilter: 'all' | ServiceRecord['status'] = 'all';

  // ---- AI Service Assistant: one panel, linked to whichever service is selected (approved design) ----
  selectedServiceId = '';
  activeAiTab: 'pricing' | 'packages' = 'pricing';
  showMarketDetail = false;
  builderEventType = '';
  builderAttendeeCount: number | null = null;

  get selectedService(): ServiceRecord | undefined { return this.services.find((item) => item.id === this.selectedServiceId); }

  openAiAssistant(item: ServiceRecord): void {
    this.selectedServiceId = item.id;
    this.activeAiTab = 'pricing';
    this.showMarketDetail = false;
    if (this.pricingServiceId !== item.id) void this.reviewPricing(item);
  }

  setAiTab(tab: 'pricing' | 'packages'): void { this.activeAiTab = tab; }
  toggleMarketDetail(): void { this.showMarketDetail = !this.showMarketDetail; }

  /** The real, observed gap between the current price and the comparable median - never a made-up trend. Null
   * when there is not enough comparable evidence to say anything. */
  get suggestedPriceDeltaPercent(): number | null {
    const service = this.selectedService;
    if (!service || !this.pricingEvidence?.median || !service.pricing.amount) return null;
    return Math.round(((this.pricingEvidence.median - service.pricing.amount) / service.pricing.amount) * 100);
  }

  /** Fills the suggested price into the edit form; the provider still reviews and clicks Save changes themselves. */
  applySuggestedPrice(): void {
    const service = this.selectedService;
    if (!service || !this.pricingEvidence?.median) return;
    this.openEditModal(service);
    this.draft.amount = Math.round(this.pricingEvidence.median * 100) / 100;
    this.notice = 'Suggested price filled in - review and save changes to apply it.';
  }

  async generatePackageIdeas(): Promise<void> {
    const service = this.selectedService;
    if (service) await this.suggestPackages(service);
  }

  /** Estimated from the service's own verified price and the attendee count entered here - never invented by AI. */
  estimatedPackagePrice(): number | null {
    const service = this.selectedService;
    if (!service || !service.pricing.amount) return null;
    return service.pricing.model === 'per_person' && this.builderAttendeeCount && this.builderAttendeeCount > 0
      ? Math.round(service.pricing.amount * this.builderAttendeeCount * 100) / 100
      : service.pricing.amount;
  }

  /** Adds a generated package idea to the edit form, with its estimated price - never saved or published on its own. */
  addPackageIdeaToDraft(idea: ServicePackageIdeas['packages'][number]): void {
    const service = this.selectedService;
    if (!service) return;
    if (!this.showModal || this.editingId !== service.id) this.openEditModal(service);
    const estimate = this.estimatedPackagePrice();
    this.draft.packages.push({ id: '', name: idea.name, price: estimate ?? '', includes: idea.includes.join(', ') });
    this.notice = 'Package added as an unsaved draft with an estimated price. Review and save the service yourself.';
    this.packageIdeas = [];
    this.packageIdeaServiceId = '';
  }

  get filteredServices(): ServiceRecord[] {
    const q = this.searchQuery.trim().toLowerCase();
    return this.services.filter((item) =>
      (!q || item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q)) &&
      (!this.categoryFilter || item.categoryId === this.categoryFilter) &&
      (this.statusFilter === 'all' || item.status === this.statusFilter));
  }

  get publishedCount(): number { return this.services.filter((item) => item.status === 'published').length; }
  get suspendedCount(): number { return this.services.filter((item) => item.status === 'suspended').length; }

  categoryNameOf(categoryId: string): string { return this.categories.find((item) => item.id === categoryId)?.name ?? ''; }

  openAddModal(): void { this.cancelEdit(); this.showModal = true; }
  openEditModal(item: ServiceRecord): void { this.edit(item); this.showModal = true; }
  closeModal(): void { this.showModal = false; this.cancelEdit(); }

  async ngOnInit(): Promise<void> { await Promise.all([this.loadOwnServices(), this.loadCategories()]); }

  get categoryFields(): readonly ServiceCategoryField[] {
    const category = this.categories.find((item) => item.id === this.draft.categoryId);
    return category ? serviceCategoryForm(category.slug).fields : [];
  }

  get selectedCategoryName(): string {
    return this.categories.find((item) => item.id === this.draft.categoryId)?.name ?? 'Category';
  }

  edit(item: ServiceRecord): void {
    this.editingId = item.id;
    this.draft = {
      categoryId: item.categoryId, serviceType: item.serviceType, name: item.name, description: item.description,
      city: item.coverage.cities[0] ?? '', address: item.venue?.address ?? '', coverageNotes: item.coverage.notes ?? '',
      images: item.images.map((image) => ({ url: image.url, alt: image.alt ?? '' })), areaM2: item.venue?.areaM2 ?? 0,
      amenities: item.venue?.amenities.join(', ') ?? '', venueRules: item.venue?.rules.join('\n') ?? '',
      venueEventTypes: item.venue?.eventTypes?.join(', ') ?? '', venueServices: item.venue?.services?.join(', ') ?? '', venueEquipment: item.venue?.equipment?.join(', ') ?? '',
      cateringMenus: (item.catering?.menu ?? []).map((menu) => ({ id: menu.id, name: menu.name, section: menu.section, pricePerPerson: menu.pricePerPerson, dietary: menu.dietary.join(', ') })),
      staffIncluded: item.catering?.staffIncluded ?? false, amount: item.pricing.amount,
      pricingModel: item.pricing.model, minCapacity: item.venue?.capacity.min ?? item.catering?.minGuests ?? 1,
      maxCapacity: item.venue?.capacity.max ?? item.catering?.maxGuests ?? 100,
      packages: item.packages.map((itemPackage) => ({ id: itemPackage.id, name: itemPackage.name, price: itemPackage.price, includes: itemPackage.includes.join(', ') })),
      portfolio: (item.portfolio ?? []).map((sample) => ({ ...sample })),
      providerDetails: Object.fromEntries(Object.entries(item.providerDetails ?? {}).map(([key, value]) => [key, Array.isArray(value) ? value.join(', ') : value])),
      blockedDates: item.availability.blockedDates.join(', '), leadTimeDays: item.availability.leadTimeDays,
      openingFrom: item.availability.openingHours?.from ?? '08:00', openingTo: item.availability.openingHours?.to ?? '22:00',
    };
  }

  async save(): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId) { this.notice = 'Your provider account is not linked to a company profile yet.'; return; }
    if (!this.draft.name.trim() || !this.draft.categoryId.trim() || !this.draft.city.trim() || this.draft.amount <= 0) {
      this.notice = 'Enter a service name, category, city, and a price greater than zero before saving.';
      return;
    }
    const category = this.categories.find((item) => item.id === this.draft.categoryId && item.isActive && item.kind !== 'product');
    if (!category) { this.notice = this.categoryError || 'Choose an active service category before saving.'; return; }
    const detailsError = validateServiceCategoryDetails(serviceCategoryForm(category.slug), this.draft.providerDetails);
    if (detailsError) { this.notice = detailsError; return; }
    if (this.draft.serviceType !== 'service' && (this.draft.minCapacity < 1 || this.draft.maxCapacity < this.draft.minCapacity)) {
      this.notice = 'Enter a valid minimum and maximum guest capacity.';
      return;
    }
    if (this.draft.serviceType === 'venue' && !this.draft.address.trim()) { this.notice = 'Enter the venue’s verified address.'; return; }
    if (this.draft.serviceType === 'catering' && this.draft.cateringMenus.some((item) => {
      const hasContent = !!item.name.trim() || !!item.section.trim() || String(item.pricePerPerson).trim() !== '' || !!item.dietary.trim();
      return hasContent && (!item.name.trim() || !item.section.trim() || String(item.pricePerPerson).trim() === '' || !Number.isFinite(Number(item.pricePerPerson)) || Number(item.pricePerPerson) < 0 || !item.dietary.trim());
    })) { this.notice = 'Complete each menu item with a name, section, valid price, and confirmed dietary/allergen notes (or Unknown).'; return; }
    const packageError = validateServicePackageDrafts(this.draft.packages);
    if (packageError) { this.notice = packageError; return; }
    const portfolioError = validateServicePortfolio(this.draft.portfolio);
    if (portfolioError) { this.notice = portfolioError; return; }
    const record = this.buildRecord();
    try {
      if (this.editingId) {
        const status = this.services.find((item) => item.id === this.editingId)?.status ?? 'published';
        await this.catalog.update(this.editingId, { ...record, status });
      }
      else await this.catalog.create(record);
    } catch {
      // A failed save must say so and leave the modal open - closing it or staying silent here would look exactly
      // like the edit was accepted when nothing was written.
      this.notice = 'Could not save this service. Please try again.';
      return;
    }
    await this.loadOwnServices();
    this.notice = this.editingId ? 'Service updated successfully.' : 'Service added successfully.';
    this.showModal = false;
    this.cancelEdit();
  }

  async toggleStatus(item: ServiceRecord): Promise<void> {
    const status = item.status === 'published' ? 'suspended' : 'published';
    await this.catalog.update(item.id, { status });
    await this.loadOwnServices();
  }

  addPackage(): void {
    this.draft.packages.push({ id: '', name: '', price: '', includes: '' });
  }

  addImage(): void { this.draft.images.push({ url: '', alt: '' }); }
  removeImage(index: number): void { this.draft.images.splice(index, 1); }

  async askServiceQuestion(item: ServiceRecord): Promise<void> {
    this.aiBusy = true; this.aiNotice = ''; this.aiReply = null; this.aiReplyServiceId = item.id;
    try { this.aiReply = await this.serviceAi.answerServiceQuestion(item, this.aiQuestion); }
    catch { this.aiNotice = 'AI is unavailable or could not answer. Review the verified offer details and continue manually.'; }
    finally { this.aiBusy = false; }
  }

  async suggestPackages(item: ServiceRecord): Promise<void> {
    this.aiBusy = true; this.aiNotice = ''; this.packageIdeas = []; this.packageIdeaServiceId = item.id;
    try { this.packageIdeas = (await this.serviceAi.suggestPackages(item)).packages; if (!this.packageIdeas.length) this.aiNotice = 'There is not enough verified offer detail to suggest packages.'; }
    catch { this.aiNotice = 'AI is unavailable. You can still add packages manually.'; }
    finally { this.aiBusy = false; }
  }

  applyPackageIdea(idea: ServicePackageIdeas['packages'][number]): void {
    this.draft.packages.push({ id: '', name: idea.name, price: '', includes: idea.includes.join(', ') });
    this.notice = 'Package added as an unsaved draft. Set and review its price, then save the service yourself.';
    this.packageIdeas = []; this.packageIdeaServiceId = '';
  }

  async reviewPricing(item: ServiceRecord): Promise<void> {
    this.aiBusy = true; this.aiNotice = ''; this.pricingEvidence = null; this.pricingAdvice = null; this.pricingServiceId = item.id;
    try {
      const result = await this.serviceAi.advisePrice(item);
      this.pricingEvidence = result.evidence;
      this.pricingAdvice = result.advice;
      if (!result.evidence.count) this.aiNotice = 'No published comparable listings match this category and pricing model yet.';
    } catch { this.aiNotice = 'Could not load comparable listing evidence or AI advice. Continue with your own pricing review.'; }
    finally { this.aiBusy = false; }
  }

  removePackage(index: number): void {
    this.draft.packages.splice(index, 1);
  }

  addMenuItem(): void {
    this.draft.cateringMenus.push({ id: '', name: '', section: '', pricePerPerson: '', dietary: '' });
  }

  removeMenuItem(index: number): void {
    this.draft.cateringMenus.splice(index, 1);
  }

  addPortfolioItem(): void {
    this.draft.portfolio.push({ id: '', title: '', description: '', imageUrl: '', altText: '', kind: 'completed_work', permissionConfirmed: false });
  }

  removePortfolioItem(index: number): void {
    this.draft.portfolio.splice(index, 1);
  }

  categoryChanged(categoryId: string): void {
    this.draft.categoryId = categoryId;
    const category = this.categories.find((item) => item.id === categoryId);
    const serviceType = category ? serviceTypeForCategory(category.kind) : null;
    if (serviceType) this.draft.serviceType = serviceType;
    this.draft.providerDetails = {};
  }

  cancelEdit(): void { this.editingId = ''; this.draft = this.emptyDraft(); }

  typeLabel(type: ServiceType): string { return type === 'venue' ? 'Venue' : type === 'catering' ? 'Catering' : 'Service'; }

  private buildRecord(): Omit<ServiceRecord, 'id' | 'createdAt'> {
    const city = this.draft.city.trim();
    return {
      companyId: this.auth.user()?.companyId ?? '', categoryId: this.draft.categoryId.trim(), serviceType: this.draft.serviceType,
      providerDetails: normalizeServiceCategoryDetails(serviceCategoryForm(this.categories.find((item) => item.id === this.draft.categoryId)?.slug ?? ''), this.draft.providerDetails),
      name: this.draft.name.trim(), description: this.draft.description.trim(), images: buildServiceImages(this.draft.images),
      pricing: { model: this.draft.pricingModel, amount: this.draft.amount, currency: 'JOD' },
      packages: buildServicePackages(this.draft.packages),
      portfolio: buildServicePortfolio(this.draft.portfolio),
      coverage: { cities: [city], notes: this.draft.coverageNotes.trim() || undefined },
      availability: { leadTimeDays: this.draft.leadTimeDays, blockedDates: this.draft.blockedDates.split(',').map((date) => date.trim()).filter(Boolean), openingHours: { from: this.draft.openingFrom, to: this.draft.openingTo } },
      venue: this.draft.serviceType === 'venue' ? { capacity: { min: this.draft.minCapacity, max: this.draft.maxCapacity }, areaM2: this.draft.areaM2 || undefined, amenities: this.splitList(this.draft.amenities), address: this.draft.address.trim(), city, rules: this.draft.venueRules.split('\n').map((item) => item.trim()).filter(Boolean), eventTypes: this.splitList(this.draft.venueEventTypes), services: this.splitList(this.draft.venueServices), equipment: this.splitList(this.draft.venueEquipment) } : null,
      catering: this.draft.serviceType === 'catering' ? { pricePerPerson: this.draft.amount, minGuests: this.draft.minCapacity, maxGuests: this.draft.maxCapacity, menu: this.draft.cateringMenus.filter((item) => item.name.trim()).map((item) => ({ id: item.id || this.newId('menu'), name: item.name.trim(), section: item.section.trim(), pricePerPerson: Number(item.pricePerPerson) || 0, dietary: this.splitList(item.dietary) })), staffIncluded: this.draft.staffIncluded } : null,
      bookingTerms: [], rating: { avg: 0, count: 0 }, status: 'published',
    };
  }

  private async loadOwnServices(): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId) {
      this.services = [];
      this.notice = 'Your provider account is not linked to a company profile yet.';
      return;
    }
    try {
      this.services = await this.catalog.listByCompany(companyId);
    } catch {
      // A failed read must read as "could not load", never silently as "you have no services" - a prior, successful
      // list is kept on screen instead of being replaced by an empty one from this failed refresh.
      this.notice = 'Could not load your services. Please try again.';
    }
  }

  private async loadCategories(): Promise<void> {
    try {
      this.categories = (await this.categoryService.list())
        .filter((item) => item.isActive && item.kind !== 'product')
        .sort((a, b) => a.sortOrder - b.sortOrder);
      if (!this.categories.length) this.categoryError = 'No active service categories are available yet.';
    } catch {
      this.categories = [];
      this.categoryError = 'Service categories could not be loaded. Check that the shared category API is available.';
      return;
    }
    // Excluding Delivery is a separate, best-effort check: if it cannot be confirmed (any failure resolving the
    // account's own category), default to excluding it rather than let that failure empty the whole category list -
    // the category list itself loaded fine above and must not be thrown away because of this unrelated lookup.
    if (!(await this.isOwnCategoryDelivery())) this.categories = this.categories.filter((item) => item.slug !== DELIVERY_CATEGORY_SLUG);
  }

  private async isOwnCategoryDelivery(): Promise<boolean> {
    try {
      return (await this.authz.context()).serviceCategorySlug === DELIVERY_CATEGORY_SLUG;
    } catch {
      return false;
    }
  }

  private splitList(value: string): string[] { return value.split(',').map((item) => item.trim()).filter(Boolean); }

  private newId(prefix: string): string { return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`; }

  private emptyDraft(): ServiceDraft {
    return { categoryId: '', serviceType: 'service', name: '', description: '', city: '', address: '', coverageNotes: '', images: [], areaM2: 0, amenities: '', venueRules: '', venueEventTypes: '', venueServices: '', venueEquipment: '', cateringMenus: [], staffIncluded: false, amount: 0, pricingModel: 'fixed', minCapacity: 1, maxCapacity: 100, packages: [], portfolio: [], providerDetails: {}, blockedDates: '', leadTimeDays: 1, openingFrom: '08:00', openingTo: '22:00' };
  }
}
