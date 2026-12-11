import { InjectionToken } from '@angular/core';
import type { ReviewRecord } from '../../core/models/review.model';
import type { CommentReaction } from '../../features/customer/events/models/comment.model';

export interface CartProduct {
  id: string;
  name: string;
  imageUrl?: string;
  salePrice?: number;
  dailyRentalPrice?: number;
  saleStock: number;
  rentalStock: number;
}

export interface SavedListing {
  name: string;
  imageUrl?: string;
}

/** Providers adapt the resource owners' services once those services are merged. */
export const ENSEMBLE_CATALOG = new InjectionToken<{
  product(id: string): Promise<CartProduct | null>;
  service(id: string): Promise<SavedListing | null>;
}>('Ensemble catalog');

export const ENSEMBLE_RENTAL_AVAILABILITY = new InjectionToken<{
  isAvailable(productId: string, startDate: string, endDate: string, quantity: number): Promise<boolean>;
}>('Ensemble rental availability');

export interface ContactDraft {
  name: string;
  email: string;
  subject: string;
  message: string;
}

export const ENSEMBLE_CONTACT = new InjectionToken<{
  send(draft: ContactDraft): Promise<unknown>;
}>('Ensemble contact delivery');

export type ReviewTarget = Pick<ReviewRecord, 'targetType' | 'targetId' | 'companyId'>;

export const ENSEMBLE_REVIEW_LINKS = new InjectionToken<{
  verifyPurchase(userId: string, target: ReviewTarget): Promise<ReviewRecord['sourceRef']>;
  updateRating(target: ReviewTarget, average: number, count: number): Promise<void>;
}>('Ensemble review resource integration');

export interface CommentTarget {
  type: 'product' | 'service';
  id: string;
}

export interface ThreadComment {
  id: string;
  parentId: string | null;
  authorName: string;
  createdAt: string;
  body: string;
  voice?: string;
  reactionCounts: { type: CommentReaction; count: number }[];
  viewerReaction: CommentReaction | null;
  ownedByViewer: boolean;
}

export const ENSEMBLE_COMMENTS = new InjectionToken<{
  list(target: CommentTarget): Promise<ThreadComment[]>;
  post(target: CommentTarget, body: string, parentId: string | null, voice?: string): Promise<ThreadComment>;
  setReaction(target: CommentTarget, id: string, reaction: ThreadComment['viewerReaction']): Promise<ThreadComment>;
  edit(target: CommentTarget, id: string, body: string, removeVoice?: boolean): Promise<ThreadComment>;
  remove(target: CommentTarget, id: string): Promise<void>;
}>('Ensemble comment thread');
