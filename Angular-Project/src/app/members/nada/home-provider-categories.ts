import { InjectionToken } from '@angular/core';

export interface HomeProviderCategory {
  id: string;
  label: string;
  route: string;
  queryParams?: Record<string, string>;
}

/** Storefront adapter for the provider category owners' catalog. */
export const HOME_PROVIDER_CATEGORIES = new InjectionToken<() => Promise<HomeProviderCategory[]>>('Home provider categories');

export function approvedProviderCategories(rows: HomeProviderCategory[]): HomeProviderCategory[] {
  const valid = rows.every(row => row.id.trim() && row.label.trim() && /^\/(?!\/)[\w/-]+$/.test(row.route));
  return valid && rows.length === 8 && new Set(rows.map(row => row.id.trim())).size === 8 ? rows : [];
}
