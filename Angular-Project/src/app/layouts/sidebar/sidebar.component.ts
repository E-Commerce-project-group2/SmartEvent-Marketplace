import { Component, computed, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import type { UserRole } from '../../core/auth/auth.models';

interface SidebarLink {
  label: string;
  path: string;
  /** true when only the exact path should be highlighted (the dashboard home). */
  exact?: boolean;
}

/** Links per role. They point to routes that already exist in each dashboard module. */
const LINKS: Partial<Record<UserRole, {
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
      { label: 'Services', path: '/dashboard/service-provider/services' },
      { label: 'Bookings', path: '/dashboard/service-provider/bookings' },
      { label: 'Calendar', path: '/dashboard/service-provider/calendar' },
      { label: 'Deliveries', path: '/dashboard/service-provider/deliveries' },
      { label: 'Delivery contracts', path: '/dashboard/service-provider/delivery-contracts' },
      { label: 'Hire delivery', path: '/dashboard/service-provider/delivery' },
      { label: 'Trips and fleet', path: '/dashboard/service-provider/delivery-trips' },
      { label: 'Reports', path: '/dashboard/service-provider/reports' },
      { label: 'Quote requests', path: '/dashboard/service-provider/quote-requests' },
      { label: 'Disputes', path: '/dashboard/service-provider/disputes' },
    ],
  },
};

@Component({
  selector: 'app-sidebar',
  standalone: false,
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.css'],
})
export class SidebarComponent {
  readonly user = inject(AuthService).user;
  /** The menu for the signed-in role (null for customers and guests: they have no dashboard). */
  readonly menu = computed(() => {
    const u = this.user();
    return u ? (LINKS[u.role] ?? null) : null;
  });
}
