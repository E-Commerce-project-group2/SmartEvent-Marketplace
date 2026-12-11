import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Product } from '../models/product.model';
import { ratingChanges } from './product-rating';
import { archiveChanges, archiveError, restoreChanges, restoreError } from './product-archive';

const URL = 'https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/products';

/**
 * Access to the products resource (read, create, update, delete). The live records carry the price, stock and rating twice: as nested
 * contract fields (sale, rental, stock, rating) and as flat fields (salePrice, dailyRentalPrice, availableQuantity, ...).
 * normalize() makes sure the nested ones are always there, so pages only read the nested ones.
 */
@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly http = inject(HttpClient);

  /**
   * Every product that can be bought or rented. PROD-12: equipment packages are records of the same resource (`isPackage`); they are
   * left out here, so no page that lists, searches, counts or moderates products sees a package by accident. `listPackages()` returns them.
   */
  async list(): Promise<Product[]> {
    return (await this.listEverything()).filter((product) => !product.isPackage);
  }

  /** PROD-12: the equipment packages (all companies, all statuses). Callers filter by status and company. */
  async listPackages(): Promise<Product[]> {
    return (await this.listEverything()).filter((product) => product.isPackage === true);
  }

  async listPackagesByCompany(companyId: string): Promise<Product[]> {
    return (await this.listPackages()).filter((product) => product.companyId === companyId);
  }

  private async listEverything(): Promise<Product[]> {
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

  /**
   * MockAPI replaces a nested object (sale, rental, stock, specs, availability, tracking, ...) whole on PUT: a caller
   * that sends only part of one, such as `{ rental: { dailyPrice: 10 } }`, silently erases every other field already
   * in that object (confirmed against the live endpoint). buildRecord() already sends every nested object in full,
   * but this is the one place every update goes through, so it reads the current record first and fills in any
   * nested object the caller sent only part of, as a safety net against that MockAPI behaviour for every caller,
   * present and future. Top-level fields and arrays (images, tags, stockAdjustments, ...) are sent exactly as given:
   * only an object nested one level down, matching an object already on the record, is completed this way.
   */
  async update(id: string, changes: Record<string, unknown>): Promise<Product> {
    const current = await this.getById(id);
    const safeChanges = current ? fillPartialNestedObjects(changes, current as unknown as Record<string, unknown>) : changes;
    return normalize(await firstValueFrom(this.http.put<Partial<Product>>(`${URL}/${encodeURIComponent(id)}`, safeChanges)));
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${URL}/${encodeURIComponent(id)}`));
  }

  /**
   * Stores a product's rating. ReviewService (Nada) calculates the average and the count from the reviews and hands them over
   * (through `ENSEMBLE_REVIEW_LINKS.updateRating`); this only validates them and writes the approved fields `rating` and `reviewCount`.
   * The product is read first, so a deleted product gives a clear error; MockAPI cannot make the read and the write atomic.
   */
  async updateRating(id: string, average: number, count: number): Promise<Product> {
    const changes = ratingChanges(average, count);
    await this.require(id);
    return this.update(id, { ...changes });
  }

  /** PROD-07: the admin pages suspend or restore a product with this. Suspended products are hidden from the public pages. */
  setStatus(id: string, status: 'suspended' | 'published'): Promise<Product> {
    return this.update(id, { status });
  }

  /**
   * PROD-10: takes a product off the market without deleting it. The product is read again first, so a product the
   * administrator suspended meanwhile is refused. Orders, rentals and stock are not touched.
   */
  async archive(id: string): Promise<Product> {
    const product = await this.require(id);
    const error = archiveError(product);
    if (error) throw new Error(error);
    return this.update(id, archiveChanges(new Date().toISOString()));
  }

  /** PROD-10: an archived product comes back as a draft, so the company reviews it before publishing. */
  async restore(id: string): Promise<Product> {
    const product = await this.require(id);
    const error = restoreError(product);
    if (error) throw new Error(error);
    return this.update(id, restoreChanges());
  }

  private async require(id: string): Promise<Product> {
    const product = await this.getById(id);
    if (!product) throw new Error('This product no longer exists.');
    return product;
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

/** A plain `{ ... }` object, not an array and not null: the shape MockAPI replaces whole on PUT. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * For every key in `changes` whose value is a plain object, and where `current` already has a plain object at that
 * same key, returns the union with `current`'s fields filling in whatever `changes` left out (changes still wins on
 * a field both sides set). Every other key, including arrays, is passed through exactly as the caller sent it.
 */
function fillPartialNestedObjects(changes: Record<string, unknown>, current: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = { ...changes };
  for (const [key, value] of Object.entries(changes)) {
    const existing = current[key];
    if (isPlainObject(value) && isPlainObject(existing)) safe[key] = { ...existing, ...value };
  }
  return safe;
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
