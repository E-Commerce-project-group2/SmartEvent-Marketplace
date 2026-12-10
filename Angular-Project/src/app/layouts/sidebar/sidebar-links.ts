// Pure data and rules for sidebar.component.ts - no Angular import, so this is directly unit-testable.
import type { UserRole } from '../../core/auth/auth.models';

export interface SidebarLink {
  label: string;
  path: string;
  /** true when only the exact path should be highlighted (the dashboard home). */
  exact?: boolean;
  /** Shown only once the signed-in service provider's category is confirmed to be Delivery (never while unresolved). */
  deliveryOnly?: boolean;
  /** Hidden once the signed-in service provider's category is confirmed to be Delivery; shown to every other category, and while unresolved. */
  hiddenFromDelivery?: boolean;
}

/**
 * Whether a service-provider sidebar link shows for this signed-in company. isDeliveryProvider is null until the
 * category is confirmed - a deliveryOnly link stays hidden and a hiddenFromDelivery link stays shown until then,
 * the same fail-safe direction categoryGuard/categoryExcludedGuard use for the routes themselves
 * (core/auth/auth.guards.ts).
 */
export function sidebarLinkVisible(link: SidebarLink, isDeliveryProvider: boolean | null): boolean {
  if (link.deliveryOnly) return isDeliveryProvider === true;
  if (link.hiddenFromDelivery) return isDeliveryProvider !== true;
  return true;
}

/** Links per role. They point to routes that already exist in each dashboard module. */
export const LINKS: Partial<Record<UserRole, {
  title: string;
  links: SidebarLink[];
  support?: SidebarLink;
  oversight?: SidebarLink;
  more?: SidebarLink[];
}>> = {
  admin: {
    title: 'Administration',
    links: [
      { label: 'ui.admin-dashboard-home', path: '/dashboard/admin', exact: true },
      { label: 'ui.manage-users', path: '/dashboard/admin/users' },
      { label: 'ui.manage-companies', path: '/dashboard/admin/companies' },
      { label: 'ui.manage-products', path: '/dashboard/admin/products' },
      { label: 'ui.manage-services-and-venues', path: '/dashboard/admin/services-venues' },
      { label: 'ui.manage-categories', path: '/dashboard/admin/categories' },
      { label: 'ui.manage-orders-and-rentals', path: '/dashboard/admin/orders-rentals' },
      { label: 'ui.manage-bookings', path: '/dashboard/admin/bookings' },
      { label: 'dash.reports', path: '/dashboard/admin/reports' },
    ],
    support: { label: 'dash.contactMessages', path: '/dashboard/admin/contact' },
    oversight: { label: 'dash.reviewModeration', path: '/dashboard/admin/reviews' },
    more: [
      { label: 'ui.admin-access-log', path: '/dashboard/admin/access' },
      { label: 'dash.aiStatus', path: '/dashboard/admin/ai-status' },
      { label: 'dash.aiLog', path: '/dashboard/admin/ai-audit' },
    ],
  },
  company: {
    title: 'Company',
    links: [
      { label: 'Company dashboard', path: '/dashboard/company', exact: true },
      { label: 'Products', path: '/dashboard/company/products' },
      { label: 'Rentals', path: '/dashboard/company/rentals' },
      { label: 'Availability calendar', path: '/dashboard/company/calendar' },
      { label: 'Inventory', path: '/dashboard/company/inventory' },
      { label: 'Orders', path: '/dashboard/company/orders' },
      { label: 'Delivery', path: '/dashboard/company/delivery' },
      { label: 'Quote requests', path: '/dashboard/company/quote-requests' },
      { label: 'Disputes', path: '/dashboard/company/disputes' },
      { label: 'Refunds and policy', path: '/dashboard/company/refunds' },
      { label: 'Reports', path: '/dashboard/company/reports' },
      { label: 'Profile', path: '/dashboard/company/profile' },
    ],
  },
  service_provider: {
    title: 'Service provider',
    links: [
      { label: 'Provider dashboard', path: '/dashboard/service-provider', exact: true },
      { label: 'Services', path: '/dashboard/service-provider/services', hiddenFromDelivery: true },
      { label: 'Bookings', path: '/dashboard/service-provider/bookings', hiddenFromDelivery: true },
      { label: 'Calendar', path: '/dashboard/service-provider/calendar', hiddenFromDelivery: true },
      { label: 'Deliveries', path: '/dashboard/service-provider/deliveries', deliveryOnly: true },
      { label: 'Delivery contracts', path: '/dashboard/service-provider/delivery-contracts', deliveryOnly: true },
      { label: 'Hire delivery', path: '/dashboard/service-provider/delivery', hiddenFromDelivery: true },
      { label: 'Trips and fleet', path: '/dashboard/service-provider/delivery-trips', deliveryOnly: true },
      { label: 'Reports', path: '/dashboard/service-provider/reports' },
      { label: 'Quote requests', path: '/dashboard/service-provider/quote-requests', hiddenFromDelivery: true },
      { label: 'Disputes', path: '/dashboard/service-provider/disputes' },
    ],
  },
};
