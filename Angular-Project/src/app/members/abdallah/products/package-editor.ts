import type { Product } from '../../../core/models/product.model';
import type { ProductService } from '../../../core/services/product.service';
import type { ToastService } from '../../../shared/components/toast/toast.service';
import { checkPackageBuy, packageCargo, packageProblems } from './package-rules';
import { buildPackageRecord, emptyPackageDraft, packageOfferType, packageToDraft, validatePackage } from './package-record';
import { newestFirst } from '../../../core/services/product-record';
import type { PackageDraft } from './package-record';

/** What the company sees while composing a package: every number comes from the engine, nothing is stored. */
export interface PackagePreview {
  valid: boolean;
  salePrice: number | null;
  /** Rental of one package for one day: the sum of the components' daily prices. */
  dailyPrice: number | null;
  /** Whole packages the sale stock can supply (after nothing in the cart). */
  saleAvailable: number;
  /** Whole packages the rental stock can supply, ignoring dates. */
  rentAvailable: number;
  weightKg: number | null;
  manualDelivery: boolean;
}

/**
 * PROD-12: the Packages tab of Manage Products. Plain state and methods, so the page component only holds one field. Writes go
 * through ProductService (the products resource, `isPackage: true`); the company's own products are the only components.
 */
export class PackageEditor {
  list: Product[] = [];
  open = false;
  editing: Product | null = null;
  draft: PackageDraft = emptyPackageDraft();
  errors: Record<string, string> = {};
  saving = false;
  error = '';
  removing: Product | null = null;
  busy = false;

  constructor(
    private readonly api: Pick<ProductService, 'listPackagesByCompany' | 'create' | 'update' | 'remove' | 'getById'>,
    private readonly toast: Pick<ToastService, 'success'>,
    private readonly companyId: () => string,
    /** The company's own products (packages are not among them). */
    private readonly products: () => Product[],
  ) {}

  async load(): Promise<void> {
    // global UX rule: a newly created package is easiest to find right after adding it
    this.list = (await this.api.listPackagesByCompany(this.companyId())).sort(newestFirst);
  }

  /** The products a component can be: the company's published products. */
  get choices(): Product[] {
    return this.products().filter((p) => p.status === 'published' && p.isActive !== false);
  }

  openAdd(): void {
    this.editing = null;
    this.draft = emptyPackageDraft();
    this.errors = {};
    this.error = '';
    this.open = true;
  }

  openEdit(p: Product): void {
    this.editing = p;
    this.draft = packageToDraft(p);
    this.errors = {};
    this.error = '';
    this.open = true;
  }

  close(): void {
    if (!this.saving) this.open = false;
  }

  addLine(): void {
    if (this.draft.items.length < 20) this.draft.items = [...this.draft.items, { productId: '', quantity: 1 }];
  }

  removeLine(index: number): void {
    this.draft.items = this.draft.items.filter((_, i) => i !== index);
  }

  /**
   * AIF-12: fills the form from an AI suggestion. Only the company's own published products are kept, the package opens as a draft, and
   * nothing is saved until the company clicks Save. Prices and stock are still worked out from the products, never from the AI.
   */
  applySuggestion(s: { name: string; description: string; items: { productId: string; quantity: number }[] }): number {
    const allowed = new Set(this.choices.map((p) => p.id));
    const items = s.items.filter((i) => allowed.has(i.productId)).slice(0, 20).map((i) => ({ productId: i.productId, quantity: Math.max(1, Math.floor(i.quantity)) }));
    this.editing = null;
    this.draft = { ...emptyPackageDraft(), name: s.name, description: s.description, status: 'draft', items: items.length ? items : emptyPackageDraft().items };
    this.errors = {};
    this.error = '';
    this.open = true;
    return items.length;
  }

  revalidate(): void {
    if (Object.keys(this.errors).length) this.errors = validatePackage(this.draft, this.products(), this.companyId());
  }

  get preview(): PackagePreview | null {
    const items = this.draft.items.filter((item) => item.productId).map((item) => ({ productId: item.productId, quantity: Number(item.quantity) }));
    const all = this.products();
    if (packageProblems(items, all, this.companyId()).length) return null;
    const offer = packageOfferType(items, all);
    const sale = offer === 'sale' || offer === 'both' ? checkPackageBuy(items, all, this.companyId(), 1, []) : null;
    const parts = items.map((item) => ({ item, product: all.find((p) => p.id === item.productId)! }));
    const rents = offer === 'rent' || offer === 'both';
    const cargo = packageCargo(items, all, 1);
    return {
      valid: true,
      salePrice: sale && !sale.error ? sale.price : null,
      dailyPrice: rents ? Math.round(parts.reduce((sum, { item, product }) => sum + (product.rental?.dailyPrice ?? 0) * item.quantity, 0) * 1000) / 1000 : null,
      saleAvailable: sale ? sale.available : 0,
      rentAvailable: rents ? Math.min(...parts.map(({ item, product }) => Math.floor(Math.max(0, product.stock.forRent) / item.quantity))) : 0,
      weightKg: cargo.totalWeightKg,
      manualDelivery: cargo.needsManualAssessment,
    };
  }

  async save(): Promise<void> {
    const all = this.products();
    this.errors = validatePackage(this.draft, all, this.companyId());
    if (Object.keys(this.errors).length) return;
    this.saving = true;
    this.error = '';
    try {
      if (this.editing) {
        const latest = await this.api.getById(this.editing.id); // read again: never overwrite a newer version
        if (!latest) throw new Error('This package no longer exists. Close this window and reload the list.');
        if (latest.updatedAt !== this.editing.updatedAt) throw new Error('This package was changed after you opened it. Close this window and open it again.');
        await this.api.update(latest.id, buildPackageRecord(this.draft, this.companyId(), all, latest));
      } else {
        await this.api.create(buildPackageRecord(this.draft, this.companyId(), all));
      }
      this.toast.success(this.editing ? 'Package saved' : 'Package added');
      this.open = false;
      await this.load();
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'The package could not be saved. Please try again.';
    } finally {
      this.saving = false;
    }
  }

  /** Publish a draft or take a published package back to draft. */
  async toggle(p: Product): Promise<void> {
    if (this.busy || (p.status !== 'published' && p.status !== 'draft')) return;
    this.busy = true;
    this.error = '';
    try {
      await this.api.update(p.id, { status: p.status === 'published' ? 'draft' : 'published' });
      await this.load();
    } catch {
      this.error = 'The package could not be updated. Please try again.';
    } finally {
      this.busy = false;
    }
  }

  /** A package has no orders or rentals of its own (customers buy its components), so it can be deleted at any time. */
  async confirmRemove(): Promise<void> {
    const p = this.removing;
    this.removing = null;
    if (!p) return;
    this.busy = true;
    this.error = '';
    try {
      await this.api.remove(p.id);
      this.toast.success('Package deleted');
      await this.load();
    } catch {
      this.error = 'The package could not be deleted. Please try again.';
    } finally {
      this.busy = false;
    }
  }

  /** Why a saved package is not available right now (a component was archived, suspended or deleted), or ''. */
  problem(p: Product): string {
    return packageProblems(p.package?.items ?? [], this.products(), p.companyId)[0] ?? '';
  }
}
