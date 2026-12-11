import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, Injector, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Category } from '../models/category.model';
import { providerCategories } from './provider-categories';
import { ProductService } from './product.service';
import { ServiceCatalogService } from './service-catalog.service';
import { UserService } from '../data/user.service';
import { CompanyService } from '../data/company.service';
import { accountCategoryIds, childCategoryIds, companyCategoryIds, packageCategoryIds, productCategoryIds, serviceCategoryIds, toDependencyCheck } from './category-dependencies';
import type { CategoryDependencyType, CategoryDependencyCheck, CategoryDeleteResult, DependencySourceResult } from './category-dependencies';
export type { CategoryDependencyType, CategoryDependency, CategoryDependencyCheck, CategoryDeleteOutcome, CategoryDeleteResult } from './category-dependencies';

const URL = 'https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/categories';
export type NewCategory = Omit<Category, 'id' | 'createdAt'>;
export type CategoryChanges = Partial<Omit<Category, 'id' | 'createdAt'>>;

@Injectable({ providedIn: 'root' })
export class CategoryService {
  private readonly http = inject(HttpClient);
  private readonly productsApi = inject(ProductService);
  private readonly servicesApi = inject(ServiceCatalogService);
  private readonly usersApi = inject(UserService);
  // CompanyService already injects CategoryService (company.service.ts), so this one is looked up lazily
  // (after both services exist) instead of at construction, the same pattern UserService uses for AuthService.
  private readonly injector = inject(Injector);
  private get companiesApi(): CompanyService {
    return this.injector.get(CompanyService);
  }

  async list(): Promise<Category[]> {
    return (await firstValueFrom(this.http.get<Category[]>(URL))) ?? [];
  }

  async listProducts(): Promise<Category[]> {
    const rows = await this.list();
    return rows.filter((row) => row.kind === 'product' && row.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  /** CAT-03: the categories a service provider can choose at registration: the seven service categories plus Delivery once it exists. */
  async listProviderCategories(): Promise<Category[]> {
    return providerCategories(await this.list());
  }

  async getById(id: string): Promise<Category | null> {
    try {
      return await firstValueFrom(this.http.get<Category>(`${URL}/${encodeURIComponent(id)}`));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }

  async create(category: NewCategory): Promise<Category> {
    return firstValueFrom(this.http.post<Category>(URL, category));
  }

  async update(id: string, changes: CategoryChanges): Promise<Category> {
    return firstValueFrom(this.http.put<Category>(`${URL}/${encodeURIComponent(id)}`, changes));
  }

  /** PROD-07: the admin restores a hidden category. */
  async activate(id: string): Promise<Category> {
    return this.update(id, { isActive: true });
  }

  /** Categories used by existing products stay in MockAPI; the admin hides them instead of deleting them. */
  async deactivate(id: string): Promise<Category> {
    return this.update(id, { isActive: false });
  }

  /**
   * Every resource that can point at this category, read through the existing service of its owner - no new
   * endpoint, field or relationship. Sources (docs/API-CONTRACTS.md and Tareq's docs/MOCKAPI-USERS-COMPANIES.md):
   *  - products.categoryId (ProductService.list(), isPackage: false) -> 'products'
   *  - products.categoryId (ProductService.listPackages(), isPackage: true) -> 'packages'
   *  - services.categoryId (ServiceCatalogService.listAll(); covers service, venue and catering kinds, one resource) -> 'services'
   *  - users.serviceCategoryId and users.preferences.favoriteCategoryIds[] (UserService.list()) -> 'accounts'
   *  - companies.serviceCategoryId and companies.specializationCategoryIds[] (CompanyService.listAll()) -> 'companies'
   *  - categories.parentId (this.list()) -> 'childCategories'
   * Each source is read with Promise.allSettled: one slow or failing source never hides a real dependency behind
   * another, and a reject never reads as "zero found" - it is reported as its own failure instead (see `ok`).
   */
  async checkDependencies(categoryId: string): Promise<CategoryDependencyCheck> {
    const sources: { type: CategoryDependencyType; run: () => Promise<string[]> }[] = [
      { type: 'products', run: async () => productCategoryIds(categoryId, await this.productsApi.list()) },
      { type: 'packages', run: async () => packageCategoryIds(categoryId, await this.productsApi.listPackages()) },
      { type: 'services', run: async () => serviceCategoryIds(categoryId, await this.servicesApi.listAll()) },
      { type: 'accounts', run: async () => accountCategoryIds(categoryId, await this.usersApi.list()) },
      { type: 'companies', run: async () => companyCategoryIds(categoryId, await this.companiesApi.listAll()) },
      { type: 'childCategories', run: async () => childCategoryIds(categoryId, await this.list()) },
    ];
    const settled = await Promise.allSettled(sources.map((s) => s.run()));
    const results: DependencySourceResult[] = settled.map((result, i) => ({ type: sources[i].type, result }));
    return toDependencyCheck(results);
  }

  /**
   * Safe delete: refuses without `confirmed`, re-reads every dependency right before the DELETE request (never
   * trusts a check the caller ran earlier), and refuses on any dependency or on a check it could not complete.
   * Deactivate (above) stays available for a used category; this is only for one with zero dependencies.
   */
  async deleteCategory(categoryId: string, confirmed: boolean): Promise<CategoryDeleteResult> {
    if (!confirmed) return { outcome: 'not-confirmed', dependencies: [], reason: '' };
    const check = await this.checkDependencies(categoryId);
    if (!check.ok) return { outcome: 'check-failed', dependencies: [], reason: check.reason };
    if (check.dependencies.length) return { outcome: 'blocked-by-dependencies', dependencies: check.dependencies, reason: '' };
    try {
      await firstValueFrom(this.http.delete(`${URL}/${encodeURIComponent(categoryId)}`));
      return { outcome: 'deleted', dependencies: [], reason: '' };
    } catch (error) {
      return { outcome: 'delete-failed', dependencies: [], reason: error instanceof Error ? error.message : 'The category could not be deleted. Please try again.' };
    }
  }
}
