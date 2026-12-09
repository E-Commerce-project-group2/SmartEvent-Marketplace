/** Existing category record shape returned by Abdallah's MockAPI resource. */
export interface Category {
  id: string;
  createdAt: string;
  name: string;
  nameAr: string;
  kind: 'product' | 'service' | 'venue' | 'catering';
  slug: string;
  icon: string;
  parentId: string | null;
  description: string;
  sortOrder: number;
  isActive: boolean;
}
