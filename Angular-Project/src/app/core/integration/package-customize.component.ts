import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ProductService } from '../services/product.service';
import type { Product } from '../models/product.model';
import { customizePackage } from './package-customize';
import type { CustomizedPackage } from './package-customize';

/**
 * /products/:id/customize (C14): the customer changes the quantities of an equipment package, or leaves products out, and then
 * buys or rents the customized list through Abdallah's own package component (app-package-details), which receives a copy of the
 * package with the customized items. Stock, dates, cart lines and prices are therefore exactly those of the package page.
 * Declared in MarketplaceModule because app-package-details is declared there.
 */
@Component({
  selector: 'app-package-customize',
  standalone: false,
  template: `
    <div class="page-container">
      <nav class="breadcrumbs text-caption" [attr.aria-label]="'ui.breadcrumb' | t">
        <a routerLink="/products">{{ 'nav.products' | t }}</a><span aria-hidden="true">/</span>
        <a *ngIf="pack" [routerLink]="['/products', pack.id]">{{ pack | localName }}</a><span aria-hidden="true">/</span>
        <span>{{ 'ui.pkgc-title' | t }}</span>
      </nav>
      <p *ngIf="loading" role="status">{{ 'common.loading' | t }}</p>
      <p class="status-block status-pending" *ngIf="error" role="alert">{{ error | tr }}</p>

      <section class="card card-body" *ngIf="pack && !error">
        <h1>{{ 'ui.pkgc-title' | t }}: {{ pack | localName }}</h1>
        <p class="text-muted">{{ 'ui.pkgc-help' | t }}</p>
        <table class="table">
          <thead><tr><th scope="col">{{ 'ui.eqcal-product' | t }}</th><th scope="col">{{ 'ui.pkgc-in-package' | t }}</th><th scope="col">{{ 'ui.pkgc-yours' | t }}</th></tr></thead>
          <tbody>
            <tr *ngFor="let item of original">
              <td>{{ nameOf(item.productId) }}</td>
              <td>{{ item.quantity }}</td>
              <td><input class="form-control" type="number" min="0" step="1" [name]="'q' + item.productId" [(ngModel)]="choices[item.productId]" (change)="apply()" [attr.aria-label]="nameOf(item.productId)" /></td>
            </tr>
          </tbody>
        </table>
        <p class="status-block status-pending" *ngFor="let p of result.problems" role="alert">{{ p | tr }}</p>
        <p *ngIf="result.removed.length || result.changed.length" class="text-muted">
          {{ 'ui.pkgc-changed' | t }} {{ result.changed.length }} · {{ 'ui.pkgc-removed' | t }} {{ result.removed.length }}
          <button type="button" class="btn btn-secondary" (click)="reset()">{{ 'ui.pkgc-reset' | t }}</button>
        </p>
      </section>

      <app-package-details *ngIf="custom" [pack]="custom"></app-package-details>
    </div>
  `,
})
export class PackageCustomizeComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly products = inject(ProductService);

  loading = true;
  error = '';
  pack: Product | null = null;
  names: Record<string, string> = {};
  choices: Record<string, number | null> = {};
  result: CustomizedPackage = { items: [], removed: [], changed: [], problems: [] };
  custom: Product | null = null;

  get original() { return this.pack?.package?.items ?? []; }

  async ngOnInit(): Promise<void> {
    try {
      const id = this.route.snapshot.paramMap.get('id') ?? '';
      const pack = await this.products.getById(id);
      if (!pack || !pack.isPackage || pack.status !== 'published' || !pack.package?.items?.length) {
        this.error = 'This package is unavailable or no longer published.';
        return;
      }
      this.pack = pack;
      const all = await this.products.list();
      for (const p of all) if (p.companyId === pack.companyId) this.names[p.id] = p.name;
      this.reset();
    } catch {
      this.error = 'The package could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  nameOf(productId: string): string {
    return this.names[productId] ?? productId;
  }

  reset(): void {
    this.choices = Object.fromEntries(this.original.map((i) => [i.productId, i.quantity]));
    this.apply();
  }

  /** A new object each time, so app-package-details re-reads stock and cart for the new list (it reloads on input change). */
  apply(): void {
    if (!this.pack) return;
    this.result = customizePackage(this.original, this.choices);
    this.custom = this.result.problems.length ? null : { ...this.pack, package: { items: this.result.items } };
  }
}
