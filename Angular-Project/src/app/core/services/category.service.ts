import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Category } from '../models/category.model';
import { providerCategories } from './provider-categories';

const URL = 'https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/categories';
export type NewCategory = Omit<Category, 'id' | 'createdAt'>;
export type CategoryChanges = Partial<Omit<Category, 'id' | 'createdAt'>>;

@Injectable({ providedIn: 'root' })
export class CategoryService {
  private readonly http = inject(HttpClient);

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
}
