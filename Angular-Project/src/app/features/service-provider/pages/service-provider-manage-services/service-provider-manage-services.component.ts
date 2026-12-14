import { Component, OnInit, inject } from '@angular/core';
import { NgForm } from '@angular/forms';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthorizationService } from '../../../../core/auth/authorization.service';
import { DELIVERY_CATEGORY_SLUG } from '../../../../core/auth/authorization.models';
import { ApiError } from '../../../../core/data/mock-api.service';
import { ServiceCatalogService } from '../../../../core/services/service-catalog.service';
import { DanaServiceAiService } from '../../../../members/dana/services/dana-service-ai.service';
import type { PricingAdvice, ServiceAssistantReply } from '../../../../members/dana/services/dana-service-ai.service';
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
import { formatTimeForDisplay } from '../../../../members/dana/utils/time-display';

interface ServiceDraft {
  categoryId: string;
  serviceType: ServiceType;
  name: string;
  description: string;
  city: string;
  address: string;
  coverageNotes: string;
  images: { url: string; alt: string }[];
  areaM2: number | null;
  latitude: number | null;
  longitude: number | null;
  locationIsApproximate: boolean;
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
  styleUrls: ['./service-provider-manage-services.component.css', '../../provider-pages-theme.css', '../../provider-headings-theme.css'],
})
export class ServiceProviderManageServicesComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly authz = inject(AuthorizationService);
  private readonly catalog = inject(ServiceCatalogService);

  formatTime(time: string | null | undefined): string { return formatTimeForDisplay(time); }
  private readonly serviceAi = inject(DanaServiceAiService);
  private readonly categoryService = inject(CategoryService);
  services: ServiceRecord[] = [];
  categories: Category[] = [];
  categoryError = '';
  editingId = '';
  formOpen = false;
  notice = '';
  saveError = '';
  saving = false;
  aiQuestion = '';
  aiBusy = false;
  aiNotice = '';
  aiReply: ServiceAssistantReply | null = null;
  aiReplyServiceId = '';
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

  async ngOnInit(): Promise<void> { await Promise.all([this.loadOwnServices(), this.loadCategories()]); }

  get categoryFields(): readonly ServiceCategoryField[] {
    const category = this.categories.find((item) => item.id === this.draft.categoryId);
    return category ? serviceCategoryForm(category.slug).fields : [];
  }

  get selectedCategoryName(): string {
    return this.categories.find((item) => item.id === this.draft.categoryId)?.name ?? 'Category';
  }

  openAddService(): void {
    this.editingId = '';
    this.draft = this.emptyDraft();
    this.saveError = '';
    this.imageError = '';
    this.portfolioImageError = '';
    this.formOpen = true;
  }

  edit(item: ServiceRecord): void {
    this.editingId = item.id;
    this.draft = {
      categoryId: item.categoryId, serviceType: item.serviceType, name: item.name, description: item.description,
      city: item.coverage.cities[0] ?? '', address: item.venue?.address ?? '', coverageNotes: item.coverage.notes ?? '',
      images: item.images.map((image) => ({ url: image.url, alt: image.alt ?? '' })), areaM2: item.venue?.areaM2 ?? 0,
      latitude: item.venue?.lat ?? null, longitude: item.venue?.lng ?? null,
      locationIsApproximate: item.venue?.locationIsApproximate ?? false,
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
    this.saveError = '';
    this.formOpen = true;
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
    if (!Number.isFinite(this.draft.amount) || !Number.isFinite(this.draft.leadTimeDays)
      || !Number.isInteger(this.draft.leadTimeDays) || this.draft.leadTimeDays < 0) {
      this.saveError = 'Enter a valid price and a whole-number booking lead time of zero days or more.';
      return;
    }
    if (this.draft.serviceType !== 'service' && (!Number.isInteger(this.draft.minCapacity)
      || !Number.isInteger(this.draft.maxCapacity) || this.draft.minCapacity < 1 || this.draft.maxCapacity < this.draft.minCapacity)) {
      this.saveError = 'Enter whole-number guest limits. The minimum must be at least 1 and the maximum cannot be lower than the minimum.';
      return;
    }
    if (this.draft.serviceType === 'venue' && this.draft.areaM2 !== null && this.draft.areaM2 !== 0
      && (!Number.isFinite(this.draft.areaM2) || this.draft.areaM2 <= 0)) {
      this.saveError = 'Enter a valid venue area greater than zero, or leave it empty.';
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
    if (this.draft.serviceType === 'venue') {
      const hasLatitude = this.draft.latitude !== null && String(this.draft.latitude).trim() !== '';
      const hasLongitude = this.draft.longitude !== null && String(this.draft.longitude).trim() !== '';
      if (hasLatitude !== hasLongitude) { this.saveError = 'Enter both map coordinates, or leave both empty.'; return; }
      if (hasLatitude && hasLongitude && (!Number.isFinite(this.draft.latitude) || !Number.isFinite(this.draft.longitude)
        || this.draft.latitude! < -90 || this.draft.latitude! > 90 || this.draft.longitude! < -180 || this.draft.longitude! > 180)) {
        this.saveError = 'Map coordinates are invalid. Latitude must be from −90 to 90 and longitude from −180 to 180.';
        return;
      }
    }
    if (!this.validTimeRange(this.draft.openingFrom, this.draft.openingTo)) {
      this.saveError = 'Opening time must be earlier than closing time. Overnight opening hours are not supported.';
      return;
    }
    const blockedDates = this.draft.blockedDates.split(',').map((date) => date.trim()).filter(Boolean);
    if (blockedDates.some((date) => !this.validCalendarDate(date))) {
      this.saveError = 'Enter unavailable dates as real dates in YYYY-MM-DD format, separated by commas.';
      return;
    }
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

      this.cancelEdit();
      this.notice = wasEditing ? 'Service updated successfully.' : 'Service added successfully.';
      try {
        await this.loadOwnServices();
      } catch {
        this.notice = 'The service was saved, but the offers list could not refresh. Refresh the page to see it.';
      }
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

  requestCloseForm(): void {
    if (!this.saving) this.cancelEdit();
  }

  cancelEdit(): void {
    this.formOpen = false;
    this.editingId = '';
    this.draft = this.emptyDraft();
    this.saveError = '';
    this.imageError = '';
    this.portfolioImageError = '';
    this.portfolioImageErrorIndex = -1;
  }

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
      venue: this.draft.serviceType === 'venue' ? { capacity: { min: this.draft.minCapacity, max: this.draft.maxCapacity }, areaM2: this.draft.areaM2 || undefined, amenities: this.splitList(this.draft.amenities), address: this.draft.address.trim(), city, ...(this.draft.latitude !== null && this.draft.longitude !== null ? { lat: this.draft.latitude, lng: this.draft.longitude, locationIsApproximate: this.draft.locationIsApproximate } : {}), rules: this.draft.venueRules.split('\n').map((item) => item.trim()).filter(Boolean), eventTypes: this.splitList(this.draft.venueEventTypes), services: this.splitList(this.draft.venueServices), equipment: this.splitList(this.draft.venueEquipment) } : null,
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
    this.services = await this.catalog.listByCompany(companyId);
  }

  private async loadCategories(): Promise<void> {
    try {
      const ctx = await this.authz.context();
      const isDeliveryProvider = ctx.serviceCategorySlug === DELIVERY_CATEGORY_SLUG;
      this.categories = (await this.categoryService.list())
        .filter((item) => item.isActive && item.kind !== 'product' && (isDeliveryProvider || item.slug !== DELIVERY_CATEGORY_SLUG))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      if (!this.categories.length) this.categoryError = 'No active service categories are available yet.';
    } catch {
      this.categories = [];
      this.categoryError = 'Service categories could not be loaded. Check that the shared category API is available.';
    }
  }

  private splitList(value: string): string[] { return value.split(',').map((item) => item.trim()).filter(Boolean); }

  useDemoVenueLocation(): void {
    const pin = this.cityPin(this.draft.city);
    if (!pin) {
      this.saveError = 'A demo pin is available for Amman, Zarqa, Irbid, Aqaba, Madaba, and Salt. Enter coordinates for another city.';
      return;
    }
    this.draft.latitude = pin.latitude;
    this.draft.longitude = pin.longitude;
    this.draft.locationIsApproximate = true;
  }

  private cityPin(city: string): { latitude: number; longitude: number } | null {
    const points: Record<string, { latitude: number; longitude: number }> = {
      amman: { latitude: 31.9539, longitude: 35.9106 }, 'عمان': { latitude: 31.9539, longitude: 35.9106 },
      zarqa: { latitude: 32.0728, longitude: 36.088 }, 'الزرقاء': { latitude: 32.0728, longitude: 36.088 },
      irbid: { latitude: 32.5556, longitude: 35.85 }, 'إربد': { latitude: 32.5556, longitude: 35.85 }, 'اربد': { latitude: 32.5556, longitude: 35.85 },
      aqaba: { latitude: 29.5321, longitude: 35.0063 }, 'العقبة': { latitude: 29.5321, longitude: 35.0063 },
      madaba: { latitude: 31.7167, longitude: 35.7939 }, 'مادبا': { latitude: 31.7167, longitude: 35.7939 },
      salt: { latitude: 32.0392, longitude: 35.7272 }, 'السلط': { latitude: 32.0392, longitude: 35.7272 },
    };
    const normalizedCity = city.trim().toLowerCase();
    const key = Object.keys(points).find((name) => normalizedCity === name || normalizedCity.includes(name));
    return key ? points[key] : null;
  }

  private validTimeRange(from: string, to: string): boolean {
    const parse = (value: string): number | null => {
      const match = /^(?:[01]\d|2[0-3]):[0-5]\d$/.exec(value);
      return match ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5)) : null;
    };
    const start = parse(from);
    const end = parse(to);
    return start !== null && end !== null && start < end;
  }

  private validCalendarDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  private newId(prefix: string): string { return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`; }

  private emptyDraft(): ServiceDraft {
    return { categoryId: '', serviceType: 'service', name: '', description: '', city: '', address: '', coverageNotes: '', images: [], areaM2: 0, latitude: null, longitude: null, locationIsApproximate: false, amenities: '', venueRules: '', venueEventTypes: '', venueServices: '', venueEquipment: '', cateringMenus: [], staffIncluded: false, amount: 0, pricingModel: 'fixed', minCapacity: 1, maxCapacity: 100, portfolio: [], providerDetails: {}, blockedDates: '', leadTimeDays: 1, openingFrom: '08:00', openingTo: '22:00' };
  }
}
