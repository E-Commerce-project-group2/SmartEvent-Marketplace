import type { Review } from '../data/models';

export interface ReviewRecord extends Omit<Review, 'comment'> {
  targetType: 'product' | 'service' | 'company';
  companyId: string;
  authorName?: string;
  title: string;
  body: string;
  images: string[];
  verified: boolean;
  /** 'shipment' = REV-09, a delivered shipment of the reviewed Delivery provider for the customer's own order or rental. */
  sourceRef: { type: 'rental' | 'order' | 'booking' | 'shipment'; refId: string } | null;
  reply: { byUserId: string; body: string; at: string } | null;
  status: 'published' | 'hidden';
  createdAt: string;
}
