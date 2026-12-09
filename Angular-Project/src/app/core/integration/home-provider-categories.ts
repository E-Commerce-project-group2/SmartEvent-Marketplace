import type { CategoryOption } from '../data/company-directory';
import type { HomeProviderCategory } from '../../members/nada/home-provider-categories';

/**
 * R-03: the Home "explore providers" strip (HOME_PROVIDER_CATEGORIES, Nada's slot) from the REAL service category rows
 * (CompanyService.serviceCategoryOptions, ids and slugs from the shared `categories` resource). Each of the seven core categories
 * opens the existing company directory filter (`/companies?category=<id>`, CompanyService.searchPublic); Delivery opens the existing
 * Delivery directory. If any of the eight rows is missing or inactive, nothing is shown (approvedProviderCategories needs all 8).
 */
export function homeProviderCategories(options: readonly CategoryOption[]): HomeProviderCategory[] {
  if (options.length !== 8 || options.some((o) => !o.id)) return [];
  return options.map((o) => o.slug === 'delivery'
    ? { id: String(o.id), label: o.label, route: '/companies/delivery-partners' }
    : { id: String(o.id), label: o.label, route: '/companies', queryParams: { category: String(o.id) } });
}
