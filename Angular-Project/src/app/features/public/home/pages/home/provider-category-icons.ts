/**
 * Decorative icon per service-provider category, keyed by the category's English label (CATEGORY_LABELS,
 * core/auth/registration.models.ts - stable regardless of the active language, since `tr` only changes the
 * rendered text, never the underlying HomeProviderCategory.label the adapter builds from CATEGORY_LABELS).
 * Same convention as members/abdallah/products/listing/category-icons.ts: no icon library, a small fixed set
 * of inline SVG paths plus one fallback for any category label this project does not already know.
 */
export const DEFAULT_PROVIDER_CATEGORY_ICON = 'package';

export const PROVIDER_CATEGORY_ICON_PATHS: Record<string, string> = {
  building: 'M3 10L12 4L21 10M5 10V19H19V10M9 19V13H15V19',
  cloche: 'M4 18H20M6 18C6 13 9 10 12 10C15 10 18 13 18 18M11 6H13V9H11Z',
  'calendar-check': 'M4 5H20V20H4V5ZM4 9H20M8 3V6M16 3V6M8.5 14L11 16.5L15.5 11.5',
  lotus: 'M12 14C12 14 7 12 7 8C7 5 9 3 12 6C15 3 17 5 17 8C17 12 12 14 12 14ZM12 14V20',
  camera: 'M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zm8 3.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  speaker: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm4 3.5a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1zM12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 2.3a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z',
  truck: 'M3 7H14V16H3V7ZM14 10H18L21 13V16H14V10ZM7 19A2 2 0 1 0 7 15A2 2 0 0 0 7 19ZM17 19A2 2 0 1 0 17 15A2 2 0 0 0 17 19Z',
  package: 'M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5m0 0 9-5m-9 5v8',
};

/** English label (the exact CATEGORY_LABELS value the adapter already passes through) -> icon key above. */
const LABEL_ICON: Record<string, string> = {
  'Venue & Space Booking': 'building',
  'Food & Catering': 'cloche',
  'Event Planning & Organization': 'calendar-check',
  'Decoration & Design': 'lotus',
  'Photography & Media': 'camera',
  'Sound, Lighting & Technical Setup': 'speaker',
  'Transportation & Setup': 'truck',
  Delivery: 'package',
};

export function providerCategoryIconPath(label: string): string {
  const key = LABEL_ICON[label] ?? DEFAULT_PROVIDER_CATEGORY_ICON;
  return PROVIDER_CATEGORY_ICON_PATHS[key] ?? PROVIDER_CATEGORY_ICON_PATHS[DEFAULT_PROVIDER_CATEGORY_ICON];
}
