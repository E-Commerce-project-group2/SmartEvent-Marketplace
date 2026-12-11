import { bufferOfProduct } from '../../../../core/integration/equipment-calendar';
import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyService } from '../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../core/data/user-company.models';
import type { Category } from '../../../../core/models/category.model';
import type { Product } from '../../../../core/models/product.model';
import { CategoryService } from '../../../../core/services/category.service';
import { buildRecord, emptyDraft, MAX_IMAGES, toDraft, validateDraft } from '../../../../core/services/product-record';
import type { CompanyOfferMode, ProductDraft } from '../../../../core/services/product-record';
import { ProductService } from '../../../../core/services/product.service';
import { StockService } from '../../../../core/services/stock.service';
import { cargoGapText, unitCargo } from '../../../../core/services/cargo';
import { AiService } from '../../../../core/ai/services/ai.service';
import { prepareImage } from '../../../../core/ai/utils/media';
import { checkAvailability } from '../../ai/ai-availability';
import { applySuggestion, SuggestionPanel } from '../../ai/ai-suggestions';
import { suggestListing } from '../../ai/seller-assistant';
import { checkStale, staleMessage } from '../stale-update';
import { PackageEditor } from '../package-editor';
import { ActivatedRoute } from '@angular/router';
import { EVENT_TYPES } from '../../../../core/ai/models/domain.models';
import { PACKAGE_HANDOFF_KEY, suggestPackage } from '../../../../features/ai/package-suggest';
import type { PackageSuggestion, ServiceCandidate } from '../../../../features/ai/package-suggest';
import { browserEnhanceIo } from '../../ai/image-canvas';
import { enhanceImage, LIGHTING_CHOICES } from '../../ai/image-enhancer';
import type { Enhanced, Lighting } from '../../ai/image-enhancer';
import { aiErrorMessage } from '../../ai/ai-suggestions';
import { checkCondition, conditionSuggestions, MAX_PHOTOS } from '../../ai/condition-checker';
import type { ConditionReview } from '../../ai/condition-checker';
import type { Suggestion } from '../../ai/ai-suggestions';
import { comparableRows, priceAdvice, priceSuggestions } from '../../ai/price-advice';
import { offerChangeError } from '../../../../core/services/inventory-conflicts';
import { archiveBlockedByRentals, archiveError, archiveImpact, archiveMessage, countTransactions, deleteBlocker, KEPT_STATUS_NOTES, restoreError } from '../../../../core/services/product-archive';
import type { ArchiveImpact, Dependencies } from '../../../../core/services/product-archive';
import { ReviewService } from '../../../../core/services/review.service';
import { OrderService } from '../../../../features/customer/cart/order.service';
import { RentalService } from '../../../../features/customer/rentals/rental.service';
import { CommentService } from '../../../../features/customer/events/services/comment.service';
import { firstValueFrom } from 'rxjs';
import { ToastService } from '../../../../shared/components/toast/toast.service';

/**
 * PROD-06: a company adds and edits its own products (prices, offer type, stock, photos, specifications).
 * PROD-10: it archives products it no longer offers (nothing is deleted; orders and rentals carry on) and restores them as drafts.
 * Only a draft with no orders, rentals, reviews or comments can be deleted for good.
 */
@Component({
  selector: 'app-manage-products',
  standalone: false,
  templateUrl: './manage-products.component.html',
  styleUrls: ['./manage-products.component.css'],
})
export class ManageProductsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);
  private readonly productsApi = inject(ProductService);
  private readonly categoriesApi = inject(CategoryService);
  private readonly stock = inject(StockService);
  private readonly ai = inject(AiService);
  private readonly ordersApi = inject(OrderService);
  private readonly rentalsApi = inject(RentalService);
  private readonly reviewsApi = inject(ReviewService);
  private readonly commentsApi = inject(CommentService);
  private readonly toast = inject(ToastService);

  readonly maxImages = MAX_IMAGES;
  readonly conditions = [
    { value: 'new', label: 'New' },
    { value: 'like_new', label: 'Like new' },
    { value: 'good', label: 'Good' },
    { value: 'fair', label: 'Fair' },
  ];

  companyId = '';
  company: CompanyRecord | null = null;
  products: Product[] = [];
  categories: Category[] = [];
  loading = true;
  error = '';

  query = '';
  statusFilter = '';

  /** The product being edited, or null while adding a new one. */
  editing: Product | null = null;
  formOpen = false;
  draft: ProductDraft = emptyDraft();
  errors: Record<string, string> = {};
  saving = false;
  saveError = '';
  /** O13: the newer saved copy, when the product changed after the form was opened. "Load the latest version" opens it. */
  staleLatest: Product | null = null;

  deleting: Product | null = null;
  /** PROD-12: the Packages tab. */
  view: 'products' | 'packages' = 'products';
  readonly packages = new PackageEditor(this.productsApi, this.toast, () => this.companyId, () => this.products);
  /** AIF-12: "Suggest with AI" inside the package form. */
  readonly eventTypes = EVENT_TYPES;
  pkAi = { type: 'wedding', guests: 100, requirements: '', busy: false, error: '', note: '', services: [] as ServiceCandidate[] };
  private readonly route = inject(ActivatedRoute);
  /** AI-PROD-04: price advice for the form. It only suggests; the seller clicks Use to put a price in the form. */
  readonly pricePanel = new SuggestionPanel();
  /** AI-PROD-01: listing suggestions from a photo or facts. The photo stays in the browser. */
  readonly sellerPanel = new SuggestionPanel();
  sellerPhoto: File | null = null;
  sellerNotes = '';
  /** AI-PROD-03: visible damage from photos. The seller confirms each finding; only confirmed ones reach the note. */
  readonly conditionPanel = new SuggestionPanel();
  conditionPhotos: File[] = [];
  conditionReview: ConditionReview | null = null;
  readonly confirmedFindings = new Set<number>();
  conditionReviewed = false;
  /** AI-PROD-02: a brighter, larger, sharper copy of a photo, offered as a download only (photos on a product are links; IMG-01 is open). */
  readonly lightingChoices = LIGHTING_CHOICES;
  readonly enhancer: { busy: boolean; status: string; error: string; light: Lighting; file: File | null; result: Enhanced | null } = { busy: false, status: '', error: '', light: 'brighter', file: null, result: null };
  private enhanceAbort: AbortController | null = null;
  archiving: { product: Product; message: string } | null = null;
  restoring: Product | null = null;
  /** True while the orders, rentals and reviews of a product are being read. */
  checking = false;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    this.companyId = this.auth.user()?.companyId ?? '';
    try {
      if (!this.companyId) return;
      const [products, categories, company] = await Promise.all([
        this.productsApi.listByCompany(this.companyId), this.categoriesApi.listProducts(), this.companies.getById(this.companyId),
      ]);
      this.products = products;
      this.categories = categories;
      this.company = company;
      this.packages.error = '';
      await this.packages.load().catch(() => { this.packages.list = []; this.packages.error = 'Your packages could not be loaded. Reload the page to try again.'; });
      this.openAiHandoff();
    } catch {
      this.error = 'Your products could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  /** Only an approved company may sell. (Client-side check; MockAPI cannot enforce it.) */
  get approved(): boolean {
    return this.company?.status === 'approved';
  }

  /**
   * The company's fixed offer type (sale only or rental only), read from `companies.equipmentActivity`.
   * `undefined` when the company has no fixed mode yet (an older row, or still the legacy `'both'`): the offer-type
   * choice stays open for that company until the team's `companies` contract drops `'both'` (docs/OFFER-TYPE-MIGRATION.md).
   */
  get companyMode(): CompanyOfferMode | undefined {
    const activity = this.company?.equipmentActivity;
    return activity === 'sale' || activity === 'rent' ? activity : undefined;
  }

  get visible(): Product[] {
    const text = this.query.trim().toLowerCase();
    // archived products stay out of the default list; the Archived filter shows them
    return this.products.filter((p) => (this.statusFilter ? p.status === this.statusFilter : p.status !== 'archived') &&
      (!text || `${p.name} ${p.nameAr}`.toLowerCase().includes(text)));
  }

  get archivedCount(): number {
    return this.products.filter((p) => p.status === 'archived').length;
  }

  /** Why the Visibility choice is locked for this product, or '' when the company can choose. */
  get visibilityNote(): string {
    return this.editing ? KEPT_STATUS_NOTES[this.editing.status] ?? '' : '';
  }

  /** PROD-11: tells the company what delivery needs. Nothing is required: a product without it is assessed manually. */
  get cargoNote(): string {
    const cargo = unitCargo({ specs: { brand: '', material: '', color: '', dimensions: { width: this.draft.width || 0, depth: this.draft.depth || 0, height: this.draft.height || 0, unit: 'cm' }, weight: this.draft.weightKg != null ? { value: this.draft.weightKg, unit: 'kg' } : null } });
    return cargo.needsManualAssessment ? `Optional, but delivery needs the weight and all three sizes of one unit. ${cargoGapText(cargo.missing)}. Without them the delivery is assessed manually.` : '';
  }

  /** True when weight or a size is missing, so delivery would assess this product manually. */
  cargoIncomplete(p: Product): boolean {
    return unitCargo(p).needsManualAssessment;
  }

  /** PROD-12: the number of units in a package. */
  unitsIn(p: Product): number {
    return (p.package?.items ?? []).reduce((sum, item) => sum + item.quantity, 0);
  }

  categoryName(id: string): string {
    return this.categories.find((c) => c.id === id)?.name ?? 'Unknown category';
  }

  /** AIF-12: a suggestion made on the /ai page opens here, in the package form, for the same company only. */
  private openAiHandoff(): void {
    if (this.route.snapshot.queryParamMap.get('aiPackage') !== '1') return;
    let saved: { companyId: string; suggestion: PackageSuggestion } | null = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(PACKAGE_HANDOFF_KEY) ?? 'null');
      sessionStorage.removeItem(PACKAGE_HANDOFF_KEY);
    } catch {
      saved = null;
    }
    if (!saved || saved.companyId !== this.companyId) return;
    this.view = 'packages';
    this.showSuggestion(saved.suggestion);
  }

  async suggestPackageWithAi(): Promise<void> {
    if (this.pkAi.busy) return;
    this.pkAi.busy = true;
    this.pkAi.error = '';
    try {
      const own = this.packages.choices.map((p) => ({ id: p.id, name: p.name, category: this.categories.find((c) => c.id === p.categoryId)?.name ?? 'Other' }));
      const services = (await this.ai.catalog.listings().catch(() => []))
        .filter((l) => l.companyId === this.companyId && l.kind !== 'package')
        .map((l) => ({ id: l.id, name: l.name, kind: l.kind, price: l.price, unit: l.unit }));
      this.showSuggestion(await suggestPackage(this.ai, { type: this.pkAi.type, guests: Number(this.pkAi.guests), requirements: this.pkAi.requirements }, own, services));
    } catch (e) {
      this.pkAi.error = aiErrorMessage(e);
    } finally {
      this.pkAi.busy = false;
    }
  }

  private showSuggestion(s: PackageSuggestion): void {
    const kept = this.packages.applySuggestion(s);
    this.pkAi.services = s.services;
    this.pkAi.note = kept < s.items.length ? 'Some suggested products are not published any more and were left out.' : '';
  }

  offerLabel(p: Product): string {
    return p.offerType === 'both' ? 'Sale + rental' : p.offerType === 'sale' ? 'For sale' : 'For rent';
  }

  statusClass(p: Product): string {
    return p.status === 'published' ? 'status-confirmed' : p.status === 'suspended' ? 'status-error' : p.status === 'draft' ? 'status-info' : 'status-pending';
  }

  isLow(p: Product): boolean {
    return this.stock.isLow(p);
  }

  // ---------- add and edit ----------
  openAdd(): void {
    this.resetAi();
    this.editing = null;
    this.draft = emptyDraft();
    // the company's fixed mode (sale only or rental only) decides the offer type; there is no free choice once it has one
    if (this.companyMode) this.draft.offerType = this.companyMode;
    this.errors = {};
    this.saveError = '';
    this.staleLatest = null;
    this.formOpen = true;
  }

  openEdit(p: Product): void {
    if (p.companyId !== this.companyId || p.status === 'archived') return; // an archived product is restored first
    this.resetAi();
    this.editing = p;
    this.draft = toDraft(p);
    this.errors = {};
    this.saveError = '';
    this.staleLatest = null;
    this.formOpen = true;
  }

  closeForm(): void {
    if (this.saving) return;
    this.resetAi();
    this.formOpen = false;
  }

  /** O13: the seller chose the newer saved version: the form shows it and the unsaved edits are dropped. */
  loadLatest(): void {
    const latest = this.staleLatest;
    if (!latest) return;
    this.resetAi();
    this.editing = latest;
    this.draft = toDraft(latest);
    this.errors = {};
    this.saveError = '';
    this.staleLatest = null;
  }

  /** O19: a stock number that is already set is changed in Inventory (with a reason), not in this form. */
  stockLocked(pool: 'sale' | 'rent'): boolean {
    return !!this.editing && !!(pool === 'sale' ? this.editing.sale : this.editing.rental);
  }

  addBlocked(): void {
    if (this.draft.blocked.length < 10) this.draft.blocked = [...this.draft.blocked, { from: '', to: '', reason: '' }];
  }

  removeBlocked(index: number): void {
    this.draft.blocked = this.draft.blocked.filter((_, i) => i !== index);
  }

  private resetAi(): void {
    this.pricePanel.clear();
    this.sellerPanel.clear();
    this.sellerPanel.unavailable = '';
    this.sellerPhoto = null;
    this.sellerNotes = '';
    this.conditionPanel.clear();
    this.conditionPanel.unavailable = '';
    this.conditionPhotos = [];
    this.conditionReview = null;
    this.confirmedFindings.clear();
    this.conditionReviewed = false;
    this.clearEnhanced();
    this.enhancer.file = null;
    this.enhancer.error = '';
  }

  onEnhanceFile(event: Event): void {
    this.enhancer.file = (event.target as HTMLInputElement).files?.[0] ?? null;
  }

  /** AI-PROD-02: brightness in the browser, then scale and sharpen through the shared engine (ComfyUI). The result is shown and can be downloaded; nothing is saved. */
  async enhancePhoto(): Promise<void> {
    const file = this.enhancer.file;
    if (!file) { this.enhancer.error = 'Choose a photo first.'; return; }
    this.clearEnhanced();
    this.enhanceAbort?.abort();
    const abort = new AbortController();
    this.enhanceAbort = abort;
    this.enhancer.busy = true;
    this.enhancer.error = '';
    try {
      const result = await enhanceImage(this.ai, file, this.enhancer.light, browserEnhanceIo, abort.signal, (message) => { this.enhancer.status = message; });
      if (abort.signal.aborted) { this.revoke(result); return; }
      this.enhancer.result = result;
    } catch (error) {
      if (!abort.signal.aborted) this.enhancer.error = aiErrorMessage(error);
    } finally {
      if (this.enhanceAbort === abort) { this.enhancer.busy = false; this.enhancer.status = ''; this.enhanceAbort = null; }
    }
  }

  /** Frees the temporary picture links. */
  private clearEnhanced(): void {
    this.enhanceAbort?.abort();
    this.enhanceAbort = null;
    this.enhancer.busy = false;
    if (this.enhancer.result) this.revoke(this.enhancer.result);
    this.enhancer.result = null;
  }

  private revoke(result: Enhanced): void {
    for (const url of new Set([result.originalUrl, result.enhancedUrl])) URL.revokeObjectURL(url);
  }

  onConditionPhotos(event: Event): void {
    this.conditionPhotos = Array.from((event.target as HTMLInputElement).files ?? []).slice(0, MAX_PHOTOS);
  }

  /** AI-PROD-03: the vision model reports visible damage. Nothing is suggested for the form until the seller has gone through the findings. */
  async runConditionCheck(): Promise<void> {
    const files = this.conditionPhotos;
    const status = await checkAvailability(this.ai, 'vision');
    this.conditionPanel.unavailable = status.ok ? '' : status.reason;
    if (!status.ok) { this.conditionPanel.clear(); this.conditionReview = null; return; }
    this.conditionReview = null;
    this.confirmedFindings.clear();
    this.conditionReviewed = false;
    await this.conditionPanel.run(async (signal, setStatus) => {
      setStatus('Looking at the photos… the first answer can take a minute while the model loads.');
      const prepared = await Promise.all(files.map((file) => prepareImage(file)));
      const review = await checkCondition(this.ai, prepared.map((p) => p.base64), this.draft.name, signal);
      this.conditionReview = review;
      return conditionSuggestions(this.draft, review, this.confirmedFindings, false);
    });
  }

  toggleFinding(index: number): void {
    if (this.confirmedFindings.has(index)) this.confirmedFindings.delete(index);
    else this.confirmedFindings.add(index);
    this.conditionReviewed = false; // the seller confirms again before anything is offered
    this.refreshCondition();
  }

  confirmFindings(): void {
    this.conditionReviewed = true;
    this.refreshCondition();
  }

  private refreshCondition(): void {
    if (!this.conditionReview) return;
    const out = conditionSuggestions(this.draft, this.conditionReview, this.confirmedFindings, this.conditionReviewed);
    this.conditionPanel.items = out.items;
    this.conditionPanel.facts = out.facts;
    this.conditionPanel.applied.clear();
    this.conditionPanel.refused.clear();
  }

  onSellerPhoto(event: Event): void {
    this.sellerPhoto = (event.target as HTMLInputElement).files?.[0] ?? null;
  }

  /** AI-PROD-01: asks the shared AI engine for a listing draft. Nothing changes in the form until the seller clicks Use. */
  async getListingSuggestions(): Promise<void> {
    const photo = this.sellerPhoto;
    const status = await checkAvailability(this.ai, photo ? 'vision' : 'agent');
    this.sellerPanel.unavailable = status.ok ? '' : status.reason;
    if (!status.ok) { this.sellerPanel.clear(); return; }
    await this.sellerPanel.run(async (signal, setStatus) => {
      setStatus('Asking AI… the first answer can take a minute while the model loads.');
      const prepared = photo ? await prepareImage(photo) : null;
      return suggestListing(this.ai, { photoBase64: prepared?.base64, notes: this.sellerNotes }, this.draft, this.categories, signal);
    });
  }

  /** AI-PROD-04: price advice from the real catalog and this product's rentals. Calculated, not generated. */
  async getPriceAdvice(): Promise<void> {
    const draft = this.draft;
    if (!draft.categoryId) {
      this.pricePanel.clear();
      this.pricePanel.error = 'Choose a category first, so the advice compares similar listings.';
      return;
    }
    await this.pricePanel.run(async (_signal, status) => {
      status('Reading similar listings…');
      const [catalog, rentals] = await Promise.all([this.productsApi.list(), this.editing ? this.rentalsApi.getByProduct(this.editing.id) : Promise.resolve([])]);
      const advice = priceAdvice({
        productId: this.editing?.id ?? null, categoryId: draft.categoryId, offerType: draft.offerType, currentDaily: draft.dailyPrice,
        stockForRent: draft.stockForRent, catalog, rentals,
      });
      return { items: priceSuggestions(draft, advice), facts: advice.facts, rows: comparableRows(advice) };
    });
  }

  /** The seller clicks Use: the suggestion goes into a copy of the form only if it passes the product rules. */
  useSuggestion(panel: SuggestionPanel, suggestion: Suggestion): void {
    const result = applySuggestion(this.draft, suggestion, this.categories.map((category) => category.id));
    if (result.error) {
      panel.refused.set(suggestion.id, result.error);
      return;
    }
    this.draft = result.draft;
    panel.refused.delete(suggestion.id);
    panel.applied.add(suggestion.id);
    this.revalidate();
  }

  /** The photo links, edited by the shared image field (app-image-url-field). */
  setImages(links: { url: string; alt: string }[]): void {
    this.draft.images = links.slice(0, MAX_IMAGES);
    this.revalidate();
  }

  /** After a failed save, keep the messages in step with what the user types. */
  revalidate(): void {
    if (Object.keys(this.errors).length) this.errors = validateDraft(this.draft, this.companyMode, this.categories.map((category) => category.id));
  }
  get errorCount(): number { return Object.keys(this.errors).length; }

  async save(): Promise<void> {
    this.errors = validateDraft(this.draft, this.companyMode, this.categories.map((category) => category.id));
    if (Object.keys(this.errors).length) return;
    this.saving = true;
    this.saveError = '';
    this.staleLatest = null;
    try {
      const activeCategories = await this.categoriesApi.listProducts();
      this.categories = activeCategories;
      this.errors = validateDraft(this.draft, this.companyMode, activeCategories.map((category) => category.id));
      if (Object.keys(this.errors).length) return;
      // O13: read the product again; never overwrite a newer version silently. The newest copy is the base of the saved record, so
      // what the form does not edit (ratings, units already taken) is kept as it is now, not as it was when the form opened.
      let base: Product | undefined;
      if (this.editing) {
        const latest = await this.productsApi.getById(this.editing.id);
        const stale = checkStale(this.editing, latest);
        if (stale.kind !== 'fresh') {
          this.staleLatest = stale.kind === 'changed' ? latest : null;
          this.saveError = staleMessage(stale);
          return;
        }
        base = latest as Product;
      }
      const record = buildRecord(this.draft, this.companyId, base, { userId: this.auth.user()?.id ?? 'system' });
      if (base && (base.sale && !record['sale'] || base.rental && !record['rental'])) {
        // INV-04: the product stops being for sale or for rent, so customers' promises must be settled first
        let blocked: string | null;
        try {
          const [orders, rentals] = await Promise.all([this.ordersApi.getByCompany(this.companyId), this.rentalsApi.getByCompany(this.companyId)]);
          blocked = offerChangeError(base, { sale: !!record['sale'], rent: !!record['rental'] }, orders, rentals);
        } catch {
          blocked = 'The open orders and rentals could not be checked, so the offer type cannot change now. Please try again.';
        }
        if (blocked) { this.saveError = blocked; return; }
      }
      const forRent = (record['stock'] as { forRent: number }).forRent;
      if (base && forRent < base.stock.forRent) {
        try {
          await this.stock.assertRentStock(base.id, forRent, bufferOfProduct(base)); // active rentals still need these units
        } catch (error) {
          this.saveError = error instanceof Error ? error.message : 'The rental stock could not be checked. Please try again.';
          return;
        }
      }
      if (base) await this.productsApi.update(base.id, record);
      else await this.productsApi.create(record);
      this.toast.success(this.editing ? 'Product saved' : 'Product added');
      this.formOpen = false;
      this.products = await this.productsApi.listByCompany(this.companyId);
    } catch (error) {
      // a specific message (a business rule, or a network failure) is more useful than a blanket one, same as archive()/restore() below
      this.saveError = error instanceof Error ? error.message : 'The product could not be saved. Please try again.';
    } finally {
      this.saving = false;
    }
  }

  // ---------- archive and restore (PROD-10) ----------
  async askArchive(p: Product): Promise<void> {
    if (p.companyId !== this.companyId || this.checking) return;
    const blocked = archiveError(p);
    if (blocked) { this.toast.error(blocked); return; }
    this.checking = true;
    let impact: ArchiveImpact | null = null;
    try {
      const [orders, rentals] = await Promise.all([this.ordersApi.getByCompany(this.companyId), this.rentalsApi.getByCompany(this.companyId)]);
      impact = archiveImpact(p.id, orders, rentals);
    } catch {
      impact = null; // archiveBlockedByRentals refuses: a waiting rental request cannot be ruled out
    } finally {
      this.checking = false;
    }
    const waiting = archiveBlockedByRentals(impact);
    if (waiting) { this.toast.error(waiting); return; }
    // PROD-12: a package that contains this product stops being available when it is archived
    const broken = this.packages.list.filter((pk) => pk.status !== 'archived' && (pk.package?.items ?? []).some((item) => item.productId === p.id)).map((pk) => pk.name);
    const note = broken.length ? ` ${broken.length === 1 ? 'The package' : 'These packages'} “${broken.join('”, “')}” include${broken.length === 1 ? 's' : ''} this product and will not be available until you change ${broken.length === 1 ? 'it' : 'them'}.` : '';
    this.archiving = { product: p, message: archiveMessage(p.name, impact) + note };
  }

  async confirmArchive(): Promise<void> {
    const p = this.archiving?.product;
    this.archiving = null;
    if (!p) return;
    try {
      await this.productsApi.archive(p.id);
      this.toast.success('Product archived');
      this.products = await this.productsApi.listByCompany(this.companyId);
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'The product could not be archived. Please try again.');
    }
  }

  askRestore(p: Product): void {
    if (p.companyId !== this.companyId) return;
    const blocked = restoreError(p);
    if (blocked) this.toast.error(blocked);
    else this.restoring = p;
  }

  async confirmRestore(): Promise<void> {
    const p = this.restoring;
    this.restoring = null;
    if (!p) return;
    try {
      await this.productsApi.restore(p.id);
      this.toast.success('Product restored as a draft');
      this.products = await this.productsApi.listByCompany(this.companyId);
      this.statusFilter = 'draft';
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'The product could not be restored. Please try again.');
    }
  }

  // ---------- delete (drafts without history only) ----------
  async askDelete(p: Product): Promise<void> {
    if (p.companyId !== this.companyId || this.checking) return;
    const early = deleteBlocker(p, { orders: 0, rentals: 0, reviews: 0, comments: 0 });
    if (early) { this.toast.error(early); return; }
    this.checking = true;
    try {
      const blocked = deleteBlocker(p, await this.dependenciesOf(p));
      if (blocked) this.toast.error(blocked);
      else this.deleting = p;
    } finally {
      this.checking = false;
    }
  }

  async confirmDelete(): Promise<void> {
    const p = this.deleting;
    this.deleting = null;
    if (!p) return;
    try {
      // read again right before deleting: a product that was published or ordered meanwhile is archived instead
      const current = await this.productsApi.getById(p.id);
      const blocked = current ? deleteBlocker(current, await this.dependenciesOf(current)) : null;
      if (blocked) { this.toast.error(blocked); return; }
      await this.productsApi.remove(p.id);
      this.products = this.products.filter((x) => x.id !== p.id);
      this.toast.success('Draft deleted');
    } catch {
      this.toast.error('The product could not be deleted. Please try again.');
    }
  }

  /** Counts of everything that points to the product. A source that cannot be read gives null, which blocks the delete. */
  private async dependenciesOf(p: Product): Promise<Dependencies> {
    const read = async <T>(job: Promise<T>): Promise<T | null> => { try { return await job; } catch { return null; } };
    const [orders, rentals, reviews, comments] = await Promise.all([
      read(this.ordersApi.getByCompany(this.companyId)),
      read(this.rentalsApi.getByCompany(this.companyId)),
      read(this.reviewsApi.byTarget('product', p.id)),
      read(firstValueFrom(this.commentsApi.getComments('product', p.id))),
    ]);
    return {
      orders: orders ? countTransactions(p.id, orders, []).orders : null,
      rentals: rentals ? countTransactions(p.id, [], rentals).rentals : null,
      reviews: reviews ? reviews.length : null,
      comments: comments ? comments.length : null,
    };
  }
}
