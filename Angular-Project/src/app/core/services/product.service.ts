import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Product } from '../models/product.model';

const URL = 'https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/products';

/**
 * Read-only access to the products resource. The live records carry the price, stock and rating twice: as nested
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
