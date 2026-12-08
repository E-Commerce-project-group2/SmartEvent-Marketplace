import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Product } from '../models/product.model';

const URL = 'https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/products';

/**
 * Access to the products resource (read, create, update, delete). The live records carry the price, stock and rating twice: as nested
 * contract fields (sale, rental, stock, rating) and as flat fields (salePrice, dailyRentalPrice, availableQuantity, ...).
 * normalize() makes sure the nested ones are always there, so pages only read the nested ones.
 */
@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly http = inject(HttpClient);

  async list(): Promise<Product[]> {
    const rows = (await firstValueFrom(this.http.get<Partial<Product>[]>(URL))) ?? [];
    return rows.map((row) => normalize(row));
  }

  /** The products of one company, including drafts and suspended ones (for its Manage Products page). */
  async listByCompany(companyId: string): Promise<Product[]> {
    return (await this.list()).filter((product) => product.companyId === companyId);
  }

  async create(record: Record<string, unknown>): Promise<Product> {
    return normalize(await firstValueFrom(this.http.post<Partial<Product>>(URL, record)));
  }

  /** MockAPI replaces nested objects whole on PUT, so send the full record from buildRecord(). */
  async update(id: string, changes: Record<string, unknown>): Promise<Product> {
    return normalize(await firstValueFrom(this.http.put<Partial<Product>>(`${URL}/${encodeURIComponent(id)}`, changes)));
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${URL}/${encodeURIComponent(id)}`));
  }

  /** PROD-07: the admin pages suspend or restore a product with this. Suspended products are hidden from the public pages. */
  setStatus(id: string, status: 'suspended' | 'published'): Promise<Product> {
    return this.update(id, { status });
  }

  async getById(id: string): Promise<Product | null> {
    try {
      const row = await firstValueFrom(this.http.get<Partial<Product>>(`${URL}/${encodeURIComponent(id)}`));
      return normalize(row);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }
}

function normalize(raw: Partial<Product>): Product {
  const sale = raw.sale ?? (raw.salePrice != null ? { price: raw.salePrice, currency: 'JOD' as const } : null);
  const rental =
    raw.rental ??
    (raw.dailyRentalPrice != null
      ? {
          dailyPrice: raw.dailyRentalPrice,
          weeklyPrice: raw.weeklyRentalPrice ?? null,
          minDays: 1,
          maxDays: 30,
          deposit: 0,
          deliveryFee: 0,
          lateFeePerDay: 0,
          earlyReturnPolicy: 'no_refund' as const,
          terms: raw.rentalTerms ? [raw.rentalTerms] : [],
        }
      : null);
  return {
    ...(raw as Product),
    images: raw.images ?? [],
    sale,
    rental,
    stock: raw.stock ?? { forSale: 0, forRent: 0 },
    tags: raw.tags ?? [],
    rating: raw.rating ?? { avg: 0, count: raw.reviewCount ?? 0 },
    location: raw.location ?? { city: '' },
    quantity: raw.quantity ?? 0,
    availableQuantity: raw.availableQuantity ?? 0,
    isAvailable: raw.isAvailable ?? false,
    isActive: raw.isActive ?? true,
    nameAr: raw.nameAr ?? '',
    descriptionAr: raw.descriptionAr ?? '',
  };
}
