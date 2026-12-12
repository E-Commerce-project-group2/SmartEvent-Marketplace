import { Component, Input } from '@angular/core';

const ICONS: Record<string, string> = {
  home: 'M3 10 12 3l9 7M5 9v12h5v-6h4v6h5V9',
  people: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m14-6a4 4 0 0 1 6 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0m4-4a4 4 0 0 1 0 8',
  company: 'M5 21V5h14v16M2 21h20M9 9h1m4 0h1m-6 4h1m4 0h1m-5 8v-4h4v4',
  box: 'm12 3 9 5v8l-9 5-9-5V8l9-5zM3 8l9 5 9-5m-9 5v8m-4.5-11.5 9-5',
  calendar: 'M7 3v5m10-5v5M4 10h16M4 5h16v16H4zM8 14h3m2 3h3',
  orders: 'M5 5h14v16H5zM9 5V3h6v2m-6 5h6m-6 4h6m-6 4h4',
  money: 'M3 7h18v10H3zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  chart: 'M3 3v18h18M6 16l5-6 4 2 6-7m-5 0h5v5',
  service: 'M12 3v4m0 10v4m9-9h-4M7 12H3m15-6-3 3m-6 6-3 3m12 0-3-3m-6-6L6 6m9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  delivery: 'M2 5h13v12H2zM15 9h4l3 3v5h-7m-8 2a2 2 0 1 1-4 0 2 2 0 0 1 4 0m13 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  notifications: 'M18 8a6 6 0 0 0-12 0c0 7-2 7-2 9h16c0-2-2-2-2-9M10 21h4',
  shield: 'm12 21 6-4 2-5V5l-8-3-8 3v7l2 5zM8 11l3 3 5-5',
  edit: 'm4 16-1 5 5-1L21 7l-4-4ZM14 6l4 4',
  power: 'M12 2v10M6.3 5.6a8 8 0 1 0 11.4 0',
  search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l4 4',
  sliders: 'M4 6h5m4 0h7M9 4v4M4 12h10m4 0h2m-6-2v4M4 18h3m4 0h9m-13-2v4',
  plus: 'M12 5v14M5 12h14',
  eye: 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  restore: 'M4 10a8 8 0 1 1 2 8M4 4v6h6',
  check: 'm5 12 4 4L19 6',
  close: 'm6 6 12 12M6 18 18 6',
  logout: 'M10 4H4v16h6m4-12 4 4-4 4m4-4H9',
  'eye-off': 'm3 3 18 18M10 6a10 10 0 0 1 2 0c6.4 0 10 6 10 6a15 15 0 0 1-4 4M14 18a9 9 0 0 1-2 0c-6.4 0-10-6-10-6a16 16 0 0 1 4-4',
};

const GROUPS: Record<string, string> = {
  admin: 'home', company: 'home', 'service-provider': 'home',
  users: 'people', customers: 'people', profile: 'people', companies: 'company',
  products: 'box', 'published-products': 'box', inventory: 'box', categories: 'box', 'items-currently-rented': 'box',
  bookings: 'calendar', events: 'calendar',
  'orders-rentals': 'orders', 'quote-requests': 'orders', 'active-contracts': 'orders',
  rentals: 'money', sales: 'money', 'rental-revenue': 'chart', refunds: 'money', 'quoted-carrier-fees': 'money',
  services: 'service', 'services-venues': 'service', contact: 'mail', reports: 'chart', 'ai-audit': 'chart',
  reviews: 'shield', access: 'shield', failed: 'shield', 'ai-status': 'service',
  shipments: 'delivery', deliveries: 'delivery', 'delivery-contracts': 'delivery', delivered: 'delivery', 'in-progress': 'delivery',
};

@Component({
  selector: 'app-dashboard-icon',
  standalone: true,
  template: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="path"></path></svg>`,
  styles: [':host { display: inline-flex; flex: none; width: 1.3rem; height: 1.3rem; } svg { width: 100%; height: 100%; }'],
})
export class DashboardIconComponent {
  @Input() name = '';

  get path(): string {
    const key = this.name.split('/').at(-1)?.toLowerCase().replaceAll(' ', '-') ?? '';
    return ICONS[GROUPS[key]] ?? ICONS[key] ?? ICONS['box'];
  }
}
