import { Injectable, inject } from '@angular/core';
import type { Product } from '../models/product.model';
import { RentalService } from '../../features/customer/rentals/rental.service';
import { ProductService } from './product.service';
import { applyStockChange, applyStockCount, rentStockError, todayInAmman } from './stock-rules';
import type { StockMode } from './stock-rules';

export type { StockMode } from './stock-rules';
export const LOW_STOCK_LIMIT = 3;

/**
 * INV-02: change and read product stock. Sale stock (stock.forSale) and rental stock (stock.forRent) are separate pools:
 * a change in one never touches the other. The numbers themselves are worked out in stock-rules.ts.
 * Limit of MockAPI: a stock change cannot be atomic. Two people can read the same number and both write. So every
 * change reads the product again right before it writes, refuses to go below zero, and shows the error to the user.
 */
@Injectable({ providedIn: 'root' })
export class StockService {
  private readonly products = inject(ProductService);
  private readonly rentals = inject(RentalService);

  /** Sets both stock numbers (the owner counted the shelves). Rental stock cannot drop below what active rentals need. */
  async set(id: string, forSale: number, forRent: number): Promise<Product> {
    const current = await this.read(id);
    const next = applyStockCount({ ...current.stock, quantity: current.quantity, availableQuantity: current.availableQuantity }, forSale, forRent);
    if (forRent < current.stock.forRent) await this.assertRentStock(id, forRent);
    return this.products.update(id, { stock: { forSale: next.forSale, forRent: next.forRent }, quantity: next.quantity, availableQuantity: next.availableQuantity, isAvailable: next.isAvailable });
  }

  /** Throws when `forRent` units would not cover the active rentals of the product (pending, approved, delivered, overdue). */
  async assertRentStock(id: string, forRent: number): Promise<void> {
    let reservations;
    try {
      reservations = await this.rentals.getByProduct(id);
    } catch {
      throw new Error('The active rentals could not be checked. Please try again.');
    }
    const message = rentStockError(forRent, reservations, id, todayInAmman());
    if (message) throw new Error(message);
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
    const current = await this.read(id); // read again right before writing
    const next = applyStockChange({ ...current.stock, quantity: current.quantity, availableQuantity: current.availableQuantity }, mode, delta);
    return this.products.update(id, { stock: { forSale: next.forSale, forRent: next.forRent }, quantity: next.quantity, availableQuantity: next.availableQuantity, isAvailable: next.isAvailable });
  }

  private async read(id: string): Promise<Product> {
    const product = await this.products.getById(id);
    if (!product) throw new Error('This product no longer exists.');
    return product;
  }
}
