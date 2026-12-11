import { Injectable, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { CompanyService } from '../data/company.service';
import type { ReviewRecord } from '../models/review.model';
import { firstValueFrom } from 'rxjs';
import { CommentService } from '../../features/customer/events/services/comment.service';
import type { CommentStatus } from '../../features/customer/events/models/comment.model';
import { ENSEMBLE_REVIEW_LINKS } from '../../members/nada/team-integrations';
import type { ReviewTarget } from '../../members/nada/team-integrations';
import { NADA_MOCK_API } from './nada-mock-api';

@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly api = inject(NADA_MOCK_API);
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);
  private readonly comments = inject(CommentService);
  private readonly links = inject(ENSEMBLE_REVIEW_LINKS, { optional: true });
  private readonly failedSyncs = signal<ReviewTarget[]>([]);
  readonly pendingRatingSync = this.failedSyncs.asReadonly();
  private ratingWrites: Promise<void> = Promise.resolve();

  async byUser(userId: string): Promise<ReviewRecord[]> {
    const records = await this.api.list<ReviewRecord>('reviews', { userId });
    return records.filter((record) => record.userId === userId);
  }

  async byTarget(targetType: ReviewRecord['targetType'], targetId: string): Promise<ReviewRecord[]> {
    const records = await this.api.list<ReviewRecord>('reviews', { targetType, targetId });
    return records.filter((record) =>
      record.targetType === targetType && record.targetId === targetId && record.status === 'published',
    );
  }

  reviewerName(review: ReviewRecord): string {
    const viewer = this.auth.user();
    return review.authorName?.trim() ||
      (viewer?.id === review.userId ? this.publicReviewerName(viewer.name) : '');
  }

  private publicReviewerName(name: string | null | undefined): string {
    if (typeof name !== 'string') return '';
    const parts = name.trim().split(/\s+/);
    return parts.length > 1 ? parts[0] + ' ' + parts[parts.length - 1].charAt(0) + '.' : parts[0];
  }

  /** Review signals for supplier reports; delivery is separate from the current review targets. */
  async publishedCompanyFeedback(companyId: string) {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can read supplier feedback reports.');
    if (!companyId.trim()) throw new Error('Select a supplier.');
    const rows = (await this.api.list<ReviewRecord>('reviews', { companyId })).filter((row) =>
      row.companyId === companyId && row.status === 'published' && this.validRating(row.rating));
    return (['product', 'service', 'company'] as const).map(targetType => {
      const reviews = rows.filter(row => row.targetType === targetType);
      const { average, count } = this.ratingSummary(reviews);
      const verified = this.ratingSummary(reviews.filter(review => review.verified === true && !!review.sourceRef?.refId));
      return {
        targetType,
        average: count ? average : null,
        count,
        verifiedAverage: verified.count ? verified.average : null,
        verifiedCount: verified.count,
      };
    });
  }

  async create(target: ReviewTarget, rating: number, title: string, body: string): Promise<ReviewRecord> {
    const user = this.auth.user();
    if (!user || !this.auth.hasRole(['customer'])) throw new Error('Sign in as a customer to write a review.');
    this.validate(rating, title, body);
    const sourceRef = this.links ? await this.links.verifyPurchase(user.id, target) : null;
    const review = await this.api.create<ReviewRecord>('reviews', {
      ...target,
      userId: user.id,
      authorName: this.publicReviewerName(user.name),
      rating,
      title: title.trim(),
      body: body.trim(),
      images: [],
      sourceRef,
      verified: sourceRef !== null,
      reply: null,
      status: 'published',
      createdAt: new Date().toISOString(),
    });
    await this.syncRating(target);
    return review;
  }

  async save(userId: string, id: string, rating: number, title: string, body: string): Promise<ReviewRecord> {
    this.validate(rating, title, body);
    await this.requireOwn(userId, id);
    const review = await this.api.update<ReviewRecord>('reviews', id, { rating, title: title.trim(), body: body.trim() });
    await this.syncRating(review);
    return review;
  }

  async remove(userId: string, id: string): Promise<void> {
    const review = await this.requireOwn(userId, id);
    await this.api.remove('reviews', id);
    await this.syncRating(review);
  }

  async reply(id: string, body: string): Promise<ReviewRecord> {
    const user = this.auth.user();
    const review = await this.api.get<ReviewRecord>('reviews', id);
    if (!user || !review || review.status !== 'published' || !this.auth.hasRole(['company', 'service_provider'])) {
      throw new Error('This review is unavailable.');
    }
    const company = await this.companies.getById(review.companyId);
    if (company?.ownerUserId !== user.id || review.reply) throw new Error('This review cannot be replied to.');
    if (!body.trim() || body.trim().length > 2000) throw new Error('Enter a reply of up to 2000 characters.');
    return this.api.update<ReviewRecord>('reviews', id, {
      reply: { byUserId: user.id, body: body.trim(), at: new Date().toISOString() },
    });
  }

  async setVisibility(id: string, status: ReviewRecord['status']): Promise<ReviewRecord> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can moderate reviews.');
    const review = await this.api.update<ReviewRecord>('reviews', id, { status });
    await this.syncRating(review);
    return review;
  }

  async setCommentVisibility(id: string, status: CommentStatus): Promise<void> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can moderate comments.');
    const comment = await firstValueFrom(this.comments.getComment(id));
    if (comment.status !== status) await firstValueFrom(this.comments.setStatus(comment, status));
  }

  syncRating(target: ReviewTarget): Promise<void> {
    const links = this.links;
    if (!links) return Promise.resolve();
    const key = (item: ReviewTarget) => item.targetType + ':' + item.targetId;
    const task = this.ratingWrites.then(async () => {
      try {
        const reviews = await this.byTarget(target.targetType, target.targetId);
        const { average, count } = this.ratingSummary(reviews.filter(review => this.validRating(review.rating)));
        await links.updateRating(target, average, count);
        this.failedSyncs.update((rows) => rows.filter((row) => key(row) !== key(target)));
      } catch {
        this.failedSyncs.update((rows) => [...rows.filter((row) => key(row) !== key(target)), {
          targetType: target.targetType, targetId: target.targetId, companyId: target.companyId,
        }]);
      }
    });
    this.ratingWrites = task;
    return task;
  }

  private validate(rating: number, title: string, body: string): void {
    if (!this.validRating(rating) || !title.trim() || !body.trim() ||
        title.trim().length > 100 || body.trim().length > 2000) {
      throw new Error('Enter a title, a review and a rating from 1 to 5.');
    }
  }

  private validRating(rating: number): boolean {
    return Number.isInteger(rating) && rating >= 1 && rating <= 5;
  }

  private ratingSummary(reviews: ReviewRecord[]): { average: number; count: number } {
    const count = reviews.length;
    return { count, average: count ? reviews.reduce((total, review) => total + review.rating, 0) / count : 0 };
  }

  private async requireOwn(userId: string, id: string): Promise<ReviewRecord> {
    const review = await this.api.get<ReviewRecord>('reviews', id);
    if (this.auth.user()?.id !== userId || !review || review.userId !== userId) throw new Error('This review is unavailable.');
    return review;
  }
}
