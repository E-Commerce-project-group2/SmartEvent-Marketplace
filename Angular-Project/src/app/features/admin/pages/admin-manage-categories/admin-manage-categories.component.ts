import { Component, inject } from '@angular/core';
import { slugify } from '../../../../core/data/company.service';
import type { Category } from '../../../../core/models/category.model';
import { CategoryService } from '../../../../core/services/category.service';
import type { NewCategory } from '../../../../core/services/category.service';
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
  styleUrls: ['../../admin-page.css'],
})
export class AdminManageCategoriesComponent {
  private readonly categories = inject(CategoryService);
  readonly records = new AdminRecords<Category>();
  readonly kinds: Category['kind'][] = ['product', 'service', 'venue', 'catering'];
  draft = emptyCategory();
  editId: string | null = null;
  editing = false;
  query = '';
  validation = '';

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
      `${category.name} ${category.nameAr}`.toLowerCase().includes(query),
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
}
