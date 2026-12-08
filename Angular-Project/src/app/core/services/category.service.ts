import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Category } from '../models/category.model';

const URL = 'https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/categories';

@Injectable({ providedIn: 'root' })
export class CategoryService {
  private readonly http = inject(HttpClient);

  async listProducts(): Promise<Category[]> {
    const rows = await firstValueFrom(this.http.get<Category[]>(URL)) as Category[];
    return rows.filter((row) => row.kind === 'product' && row.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }
}
