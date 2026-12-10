import { Component, OnInit, inject } from '@angular/core';
import { NgForm } from '@angular/forms';
import { AuthService } from '../../../../core/auth/auth.service';
import { ApiError } from '../../../../core/data/mock-api.service';
import { AuthorizationService } from '../../../../core/auth/authorization.service';
import { DELIVERY_CATEGORY_SLUG } from '../../../../core/auth/authorization.models';
import { ServiceCatalogService } from '../../../../core/services/service-catalog.service';
import { DanaServiceAiService } from '../../../../members/dana/services/dana-service-ai.service';
import type { PricingAdvice, ServiceAssistantReply, ServicePackageIdeas } from '../../../../members/dana/services/dana-service-ai.service';
import type { ServicePriceEvidence } from '../../../../core/services/service-price-evidence';
import { CategoryService } from '../../../../core/services/category.service';
import type { Category } from '../../../../core/models/category.model';
import { normalizeServiceCategoryDetails, serviceCategoryForm, serviceTypeForCategory, validateServiceCategoryDetails } from '../../../../core/services/service-category-forms';
import type { ServiceCategoryField, ServiceProviderDetail } from '../../../../core/services/service-category-forms';
import { buildServicePortfolio, validateServicePortfolio } from '../../../../core/services/service-portfolio-rules';
import type { ServicePortfolioDraft } from '../../../../core/services/service-portfolio-rules';
import { buildServiceImages } from '../../../../core/services/service-form-rules';
import type { ServiceRecord, ServiceType } from '../../../../core/models/service.model';
import { fitServiceImagePayload, MAX_SERVICE_IMAGES, optimizeServiceImage, serviceImageFileError } from './service-image-upload';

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
  saveError = '';
  saving = false;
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
  imageError = '';
  portfolioImageError = '';
  portfolioImageErrorIndex = -1;
  readonly maxServiceImages = MAX_SERVICE_IMAGES;
  readonly designStyleOptions = [
    'Modern', 'Classic', 'Minimalist', 'Luxury', 'Rustic', 'Boho', 'Romantic', 'Floral',
    'Garden', 'Vintage', 'Industrial', 'Traditional', 'Arabesque', 'Tropical', 'Corporate', 'Kids and fairytale',
  ];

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

  async suggestPackages(item: ServiceRecord): Promise<void> {
    this.aiBusy = true; this.aiNotice = ''; this.packageIdeas = []; this.packageIdeaServiceId = item.id;
    try { this.packageIdeas = (await this.serviceAi.suggestPackages(item)).packages; if (!this.packageIdeas.length) this.aiNotice = 'There is not enough verified offer detail to suggest packages.'; }
    catch { this.aiNotice = 'AI is unavailable. You can still add packages manually.'; }
    finally { this.aiBusy = false; }
  }

  /** Estimated from the service's own verified price and the attendee count entered here - never invented by AI. */
  estimatedPackagePrice(): number | null {
    const service = this.selectedService;
    if (!service || !service.pricing.amount) return null;
    return service.pricing.model === 'per_person' && this.builderAttendeeCount && this.builderAttendeeCount > 0
      ? Math.round(service.pricing.amount * this.builderAttendeeCount * 100) / 100
      : service.pricing.amount;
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
      portfolio: (item.portfolio ?? []).map((sample) => ({ ...sample })),
      providerDetails: Object.fromEntries(Object.entries(item.providerDetails ?? {}).map(([key, value]) => [
        key, Array.isArray(value) && key === 'designStyles' ? [...value] : Array.isArray(value) ? value.join(', ') : value,
      ])),
      blockedDates: item.availability.blockedDates.join(', '), leadTimeDays: item.availability.leadTimeDays,
      openingFrom: item.availability.openingHours?.from ?? '08:00', openingTo: item.availability.openingHours?.to ?? '22:00',
    };
  }

  async save(form: NgForm): Promise<void> {
    this.saveError = '';
    this.notice = '';
    if (this.saving) return;

    if (form.invalid) {
      form.form.markAllAsTouched();
      this.saveError = 'Some required fields are missing or invalid. Complete the fields marked in the form and try again.';
      return;
    }

    const companyId = this.auth.user()?.companyId;
    if (!companyId) { this.saveError = 'Your provider account is not linked to a company profile yet. Contact the administrator to link it.'; return; }
    if (!this.draft.name.trim() || !this.draft.categoryId.trim() || !this.draft.city.trim() || this.draft.amount <= 0) {
      this.saveError = 'Complete the service name, category, city, and a price greater than zero.';
      return;
    }
    const category = this.categories.find((item) => item.id === this.draft.categoryId && item.isActive && item.kind !== 'product');
    if (!category) { this.saveError = this.categoryError || 'Choose an active service category before saving.'; return; }
    const detailsError = validateServiceCategoryDetails(serviceCategoryForm(category.slug), this.draft.providerDetails);
    if (detailsError) { this.saveError = detailsError; return; }
    if (this.draft.serviceType !== 'service' && (this.draft.minCapacity < 1 || this.draft.maxCapacity < this.draft.minCapacity)) {
      this.saveError = 'Enter a valid minimum and maximum guest capacity. The maximum must be at least the minimum.';
      return;
    }
    if (this.draft.serviceType === 'venue' && !this.draft.address.trim()) { this.saveError = 'Enter the venue’s verified address.'; return; }
    if (this.draft.serviceType === 'catering' && this.draft.cateringMenus.some((item) => {
      const hasContent = !!item.name.trim() || !!item.section.trim() || String(item.pricePerPerson).trim() !== '' || !!item.dietary.trim();
      return hasContent && (!item.name.trim() || !item.section.trim() || String(item.pricePerPerson).trim() === '' || !Number.isFinite(Number(item.pricePerPerson)) || Number(item.pricePerPerson) < 0 || !item.dietary.trim());
    })) { this.saveError = 'Complete each menu item with a name, section, valid price, and confirmed dietary/allergen notes (or Unknown).'; return; }
    const portfolioError = validateServicePortfolio(this.draft.portfolio);
    if (portfolioError) { this.saveError = portfolioError; return; }
    const wasEditing = !!this.editingId;
    this.saving = true;
    try {
      const imageUrls = [
        ...this.draft.images.map((image) => image.url),
        ...this.draft.portfolio.map((item) => item.imageUrl),
      ];
      const fittedImageUrls = await fitServiceImagePayload(imageUrls);
      this.draft.images.forEach((image, index) => { image.url = fittedImageUrls[index]; });
      this.draft.portfolio.forEach((item, index) => { item.imageUrl = fittedImageUrls[this.draft.images.length + index]; });
      const record = this.buildRecord();

      if (this.editingId) {
        const status = this.services.find((item) => item.id === this.editingId)?.status ?? 'published';
        const updated = await this.catalog.update(this.editingId, { ...record, status });
        if (!updated) {
          this.saveError = 'This service could not be found on the server, so it was not updated. Refresh the page and try again.';
          return;
        }
      } else {
        await this.catalog.create(record);
      }

      this.showModal = false;
      this.cancelEdit();
      this.notice = wasEditing ? 'Service updated successfully.' : 'Service added successfully.';
      // loadOwnServices never throws: it keeps the previous list on a failed read and reports it here
      if (!(await this.loadOwnServices())) this.notice = 'The service was saved, but the offers list could not refresh. Refresh the page to see it.';
    } catch (error) {
      this.saveError = error instanceof ApiError ? this.saveFailureMessage(error)
        : error instanceof Error ? error.message
          : 'The service could not be saved because of an unexpected error. Your form is still here; try again or contact support.';
    } finally {
      this.saving = false;
    }
  }

  private saveFailureMessage(error: unknown): string {
    if (!(error instanceof ApiError)) return 'The service could not be saved because of an unexpected error. Your form is still here; try again or contact support.';
    if (error.status === 0) return 'The server could not be reached. Check your internet connection and try again.';
    if (error.status === 400 || error.status === 422) return 'The server rejected some service data. Check the service API fields and the values you entered, then try again.';
    if (error.status === 401 || error.status === 403) return 'The server did not authorize this save. Sign in again or ask an administrator to check your provider access.';
    if (error.status === 404) return 'The services API endpoint was not found. Check that the services resource is enabled in MockAPI.';
    if (error.status === 413) return 'The server request size limit was exceeded even after compressing the photos. Try smaller photos, or ask the team to connect image storage so all photos can be kept.';
    if (error.status === 429) return 'The server is receiving too many requests. Wait a moment, then try again.';
    if (error.status >= 500) return 'The service server is temporarily unavailable. Your form is still here; try again in a moment.';
    return `The service could not be saved (server error ${error.status}). Your form is still here; try again or contact support.`;
  }

  async toggleStatus(item: ServiceRecord): Promise<void> {
    const status = item.status === 'published' ? 'suspended' : 'published';
    await this.catalog.update(item.id, { status });
    await this.loadOwnServices();
  }

  removeImage(index: number): void { this.draft.images.splice(index, 1); this.imageError = ''; }

  async selectImageFiles(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.imageError = '';

    for (const file of files) {
      const problem = serviceImageFileError(file, this.draft.images.length);
      if (problem) { this.imageError = problem; return; }
      try {
        this.draft.images.push({ url: await optimizeServiceImage(file), alt: '' });
      } catch (error) {
        this.imageError = error instanceof Error ? error.message : 'The image could not be added.';
        return;
      }
    }
  }

  isUploadedImage(url: string): boolean { return url.startsWith('data:image/'); }

  selectedDesignStyles(): string[] {
    const value = this.draft.providerDetails['designStyles'];
    return Array.isArray(value) ? value.map(String) : typeof value === 'string' ? value.split(/[,\n]/).map((item) => item.trim()).filter(Boolean) : [];
  }

  toggleDesignStyle(style: string, checked: boolean): void {
    const selected = new Set(this.selectedDesignStyles());
    if (checked) selected.add(style);
    else selected.delete(style);
    this.draft.providerDetails['designStyles'] = [...selected];
  }

  async askServiceQuestion(item: ServiceRecord): Promise<void> {
    this.aiBusy = true; this.aiNotice = ''; this.aiReply = null; this.aiReplyServiceId = item.id;
    try { this.aiReply = await this.serviceAi.answerServiceQuestion(item, this.aiQuestion); }
    catch { this.aiNotice = 'AI is unavailable or could not answer. Review the verified offer details and continue manually.'; }
    finally { this.aiBusy = false; }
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

  addMenuItem(): void {
    this.draft.cateringMenus.push({ id: '', name: '', section: '', pricePerPerson: '', dietary: '' });
  }

  removeMenuItem(index: number): void {
    this.draft.cateringMenus.splice(index, 1);
  }

  addPortfolioItem(): void {
    this.portfolioImageError = '';
    if (this.draft.portfolio.length >= MAX_SERVICE_IMAGES) {
      this.portfolioImageErrorIndex = this.draft.portfolio.length - 1;
      this.portfolioImageError = `You can add up to ${MAX_SERVICE_IMAGES} work samples.`;
      return;
    }
    this.draft.portfolio.push({ id: '', title: '', description: '', imageUrl: '', altText: '', kind: 'completed_work', permissionConfirmed: false });
  }

  removePortfolioItem(index: number): void {
    this.draft.portfolio.splice(index, 1);
    this.portfolioImageError = '';
  }

  async selectPortfolioImage(event: Event, item: ServicePortfolioDraft, index: number): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    this.portfolioImageError = '';
    this.portfolioImageErrorIndex = index;
    if (!file) return;
    const problem = serviceImageFileError(file, 0);
    if (problem) { this.portfolioImageError = problem; return; }
    try {
      item.imageUrl = await optimizeServiceImage(file);
    } catch (error) {
      this.portfolioImageError = error instanceof Error ? error.message : 'The image could not be added.';
    }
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
      packages: this.editingId
        ? (this.services.find((item) => item.id === this.editingId)?.packages ?? []).map((item) => ({ ...item, includes: [...item.includes] }))
        : [],
      portfolio: buildServicePortfolio(this.draft.portfolio),
      coverage: { cities: [city], notes: this.draft.coverageNotes.trim() || undefined },
      availability: { leadTimeDays: this.draft.leadTimeDays, blockedDates: this.draft.blockedDates.split(',').map((date) => date.trim()).filter(Boolean), openingHours: { from: this.draft.openingFrom, to: this.draft.openingTo } },
      venue: this.draft.serviceType === 'venue' ? { capacity: { min: this.draft.minCapacity, max: this.draft.maxCapacity }, areaM2: this.draft.areaM2 || undefined, amenities: this.splitList(this.draft.amenities), address: this.draft.address.trim(), city, rules: this.draft.venueRules.split('\n').map((item) => item.trim()).filter(Boolean), eventTypes: this.splitList(this.draft.venueEventTypes), services: this.splitList(this.draft.venueServices), equipment: this.splitList(this.draft.venueEquipment) } : null,
      catering: this.draft.serviceType === 'catering' ? { pricePerPerson: this.draft.amount, minGuests: this.draft.minCapacity, maxGuests: this.draft.maxCapacity, menu: this.draft.cateringMenus.filter((item) => item.name.trim()).map((item) => ({ id: item.id || this.newId('menu'), name: item.name.trim(), section: item.section.trim(), pricePerPerson: Number(item.pricePerPerson) || 0, dietary: this.splitList(item.dietary) })), staffIncluded: this.draft.staffIncluded } : null,
      bookingTerms: [], rating: { avg: 0, count: 0 }, status: 'published',
    };
  }

  /** True when the list was read; false when there is no company or the read failed (the previous list stays on screen). */
  private async loadOwnServices(): Promise<boolean> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId) {
      this.services = [];
      this.notice = 'Your provider account is not linked to a company profile yet.';
      return false;
    }
    try {
      this.services = await this.catalog.listByCompany(companyId);
      return true;
    } catch {
      // A failed read must read as "could not load", never silently as "you have no services" - a prior, successful
      // list is kept on screen instead of being replaced by an empty one from this failed refresh.
      this.notice = 'Could not load your services. Please try again.';
      return false;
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
    return { categoryId: '', serviceType: 'service', name: '', description: '', city: '', address: '', coverageNotes: '', images: [], areaM2: 0, amenities: '', venueRules: '', venueEventTypes: '', venueServices: '', venueEquipment: '', cateringMenus: [], staffIncluded: false, amount: 0, pricingModel: 'fixed', minCapacity: 1, maxCapacity: 100, portfolio: [], providerDetails: {}, blockedDates: '', leadTimeDays: 1, openingFrom: '08:00', openingTo: '22:00' };
  }
}
