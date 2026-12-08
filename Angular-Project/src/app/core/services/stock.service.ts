import { Injectable, inject } from '@angular/core';
import type { Product } from '../models/product.model';
import { ProductService } from './product.service';

export type StockMode = 'sale' | 'rent';
export const LOW_STOCK_LIMIT = 3;

/**
 * INV-02: change and read product stock. Sale stock (stock.forSale) and rental stock (stock.forRent) are separate.
 * Limit of MockAPI: a stock change cannot be atomic. Two people can read the same number and both write. So every
 * change reads the product again right before it writes, refuses to go below zero, and shows the error to the user.
 */
@Injectable({ providedIn: 'root' })
export class StockService {
  private readonly products = inject(ProductService);

  /** Sets both stock numbers (the owner counted the shelves). */
  async set(id: string, forSale: number, forRent: number): Promise<Product> {
    if (![forSale, forRent].every((n) => Number.isInteger(n) && n >= 0)) throw new Error('Stock must be a whole number, 0 or more.');
    const current = await this.read(id);
    const taken = Math.max(0, current.quantity - current.availableQuantity);
    const quantity = forSale + forRent;
    const availableQuantity = Math.max(0, quantity - taken);
    return this.products.update(id, { stock: { forSale, forRent }, quantity, availableQuantity, isAvailable: availableQuantity > 0 });
  }

  /** An approved order takes units from sale stock; a rental request takes them from rental stock. */
  reduce(id: string, mode: StockMode, units: number): Promise<Product> {
    return this.change(id, mode, -units);
  }

  /** A cancelled order or a returned rental gives the units back. */
  restore(id: string, mode: StockMode, units: number): Promise<Product> {
    return this.change(id, mode, units);
  }

  isLow(product: Product): boolean {
    const stock = [product.sale ? product.stock.forSale : null, product.rental ? product.stock.forRent : null].filter((n): n is number => n !== null);
    return stock.some((n) => n <= LOW_STOCK_LIMIT);
  }

  private async change(id: string, mode: StockMode, delta: number): Promise<Product> {
    if (!Number.isInteger(delta) || delta === 0) throw new Error('Enter a whole number of units.');
    const current = await this.read(id); // read again right before writing
    const field = mode === 'sale' ? 'forSale' : 'forRent';
    const next = current.stock[field] + delta;
    if (next < 0) throw new Error('There are not enough units in stock.');
    const stock = { ...current.stock, [field]: next };
    const quantity = current.quantity + delta;
    const availableQuantity = Math.max(0, current.availableQuantity + delta);
    return this.products.update(id, { stock, quantity, availableQuantity, isAvailable: availableQuantity > 0 });
  }

  private async read(id: string): Promise<Product> {
    const product = await this.products.getById(id);
    if (!product) throw new Error('This product no longer exists.');
    return product;
  }
}
