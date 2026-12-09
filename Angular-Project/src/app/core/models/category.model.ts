/** Existing category record shape returned by Abdallah's MockAPI resource. */
export interface Category {
  id: string;
  createdAt: string;
  name: string;
  nameAr: string;
  /** `delivery` (CAT-03, proposed): the eighth service-provider category. Not in the live data until the team approves it. */
  kind: 'product' | 'service' | 'venue' | 'catering' | 'delivery';
  slug: string;
  icon: string;
  parentId: string | null;
  description: string;
  sortOrder: number;
  isActive: boolean;
}
