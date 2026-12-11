import { Component, inject } from '@angular/core';
import { slugify } from '../../../../core/data/company.service';
import type { Category } from '../../../../core/models/category.model';
import { CategoryService } from '../../../../core/services/category.service';
import type { CategoryDependencyCheck, CategoryDependencyType, NewCategory } from '../../../../core/services/category.service';
import { AdminRecords } from '../../admin-records';
import type { AdminReviewSource } from '../../admin-ai-review.component';

const emptyCategory = (): NewCategory => ({
  name: '', nameAr: '', kind: 'product', slug: '', icon: '', parentId: null,
  description: '', sortOrder: 0, isActive: true,
});

@Component({
  selector: 'app-admin-manage-categories',
  standalone: false,
  templateUrl: './admin-manage-categories.component.html',
  styleUrls: ['../../admin-page.css', './admin-manage-categories.component.css'],
})
export class AdminManageCategoriesComponent {
  private readonly categories = inject(CategoryService);
  readonly records = new AdminRecords<Category>();
  readonly kinds: Category['kind'][] = ['product', 'service', 'venue', 'catering'];
  readonly dependencyLabels: Record<CategoryDependencyType, string> = {
    products: 'ui.category-dependency-products',
    packages: 'ui.packages',
    services: 'ui.services-venues-and-catering',
    accounts: 'ui.category-dependency-accounts',
    companies: 'ui.category-dependency-companies',
    childCategories: 'ui.category-dependency-children',
  };
  draft = emptyCategory();
  editId: string | null = null;
  editing = false;
  query = '';
  status: 'all' | 'active' | 'inactive' = 'all';
  validation = '';
  deleteTarget: Category | null = null;
  deleteCheck: CategoryDependencyCheck | null = null;
  deleteBusy = false;
  deleteError = '';
  deletedName = '';

  get categorySources(): AdminReviewSource[] {
    return this.visible.slice(0, 24).map(({ id, name, nameAr, slug, kind, isActive }) => ({
      ref: id, facts: { name, nameAr, slug, kind, isActive },
    }));
  }

  ngOnInit(): void { void this.load(); }

  load(): Promise<void> {
    return this.records.load(() => this.categories.list());
  }

  get visible(): Category[] {
    const query = this.query.trim().toLowerCase();
    return this.records.rows.filter((category) =>
      (this.status === 'all' || (category.isActive ? 'active' : 'inactive') === this.status)
      && `${category.name} ${category.nameAr}`.toLowerCase().includes(query),
    ).sort((a, b) => a.sortOrder - b.sortOrder);
  }

  edit(category?: Category): void {
    this.editId = category?.id ?? null;
    if (category) {
      const { id, createdAt, ...fields } = category;
      this.draft = fields;
    } else {
      this.draft = emptyCategory();
    }
    this.validation = '';
    this.editing = true;
  }

  async save(): Promise<void> {
    const id = this.editId;
    const name = this.draft.name.trim();
    const slug = this.draft.slug.trim() || slugify(name);
    if (!name || !Number.isInteger(this.draft.sortOrder) || this.draft.sortOrder < 0 || !this.kinds.includes(this.draft.kind)) {
      this.validation = 'Enter a name, category type and a whole, nonnegative sort order.';
      return;
    }
    if (this.records.rows.some((category) => category.id !== id && category.kind === this.draft.kind && category.slug === slug)) {
      this.validation = 'This category type already has a category with the same slug.';
      return;
    }
    this.validation = '';
    const draft = { ...this.draft, name, slug, nameAr: this.draft.nameAr.trim(), description: this.draft.description.trim() };
    if (await this.records.save(() => id ? this.categories.update(id, draft) : this.categories.create(draft))) {
      this.editing = false;
    }
  }

  toggle(category: Category): Promise<boolean> {
    return this.records.save(() => category.isActive ? this.categories.deactivate(category.id) : this.categories.activate(category.id));
  }

  async openDelete(category: Category): Promise<void> {
    if (this.records.loading || this.records.saving || this.deleteBusy) return;
    this.deleteTarget = category;
    this.deletedName = '';
    await this.checkDelete();
  }

  async checkDelete(): Promise<void> {
    const category = this.deleteTarget;
    if (!category || this.deleteBusy) return;
    this.deleteCheck = null;
    this.deleteError = '';
    this.deleteBusy = true;
    try {
      this.deleteCheck = await this.categories.checkDependencies(category.id);
    } catch {
      this.deleteError = 'ui.category-delete-check-failed';
    } finally {
      this.deleteBusy = false;
    }
  }

  closeDelete(): void {
    if (!this.deleteBusy && !this.records.saving) this.deleteTarget = null;
  }

  async confirmDelete(): Promise<void> {
    const category = this.deleteTarget;
    if (!category || this.deleteBusy || this.records.saving || !this.deleteCheck?.ok
      || this.deleteCheck.dependencies.length) return;
    this.deleteBusy = true;
    this.deleteError = '';
    try {
      const result = await this.categories.deleteCategory(category.id, true);
      switch (result.outcome) {
        case 'deleted':
          this.records.rows = this.records.rows.filter((item) => item.id !== category.id);
          if (this.editId === category.id) this.editing = false;
          this.deletedName = category.name;
          this.deleteTarget = null;
          break;
        case 'blocked-by-dependencies':
          this.deleteCheck = { ok: true, dependencies: result.dependencies, reason: '' };
          break;
        case 'check-failed':
          this.deleteCheck = { ok: false, dependencies: [], reason: result.reason };
          break;
        default:
          this.deleteError = 'ui.category-delete-failed';
      }
    } catch {
      this.deleteError = 'ui.category-delete-failed';
    } finally {
      this.deleteBusy = false;
    }
  }

  async deactivateInstead(): Promise<void> {
    const category = this.deleteTarget;
    if (!category?.isActive || this.deleteBusy || !this.deleteCheck?.dependencies.length) return;
    if (await this.toggle(category)) this.closeDelete();
    else this.deleteError = 'ui.category-deactivate-failed';
  }
}
