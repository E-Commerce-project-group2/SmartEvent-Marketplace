import type { Review } from '../data/models';

export interface ReviewRecord extends Omit<Review, 'comment'> {
  targetType: 'product' | 'service' | 'company';
  companyId: string;
  title: string;
  body: string;
  images: string[];
  verified: boolean;
  sourceRef: { type: 'rental' | 'order' | 'booking'; refId: string } | null;
  reply: { byUserId: string; body: string; at: string } | null;
  status: 'published' | 'hidden';
  createdAt: string;
}
