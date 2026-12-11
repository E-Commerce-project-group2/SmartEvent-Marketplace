import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { Component, Input, OnChanges, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import type { ReviewRecord } from '../../../core/models/review.model';
import { ReviewService } from '../../../core/services/review.service';
import type { ReviewTarget } from '../team-integrations';

@Component({
  selector: 'ensemble-review-panel',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, DatePipe, FormsModule],
  templateUrl: './review-panel.component.html',
  styleUrls: ['../ensemble-page.css', './feedback-panel.css'],
})
export class ReviewPanelComponent implements OnChanges {
  @Input({ required: true }) target!: ReviewTarget;
  private readonly reviews = inject(ReviewService);
  private readonly auth = inject(AuthService);
  records: ReviewRecord[] = [];
  loading = true;
  saving = false;
  error = '';
  readonly ratingOptions = [1, 2, 3, 4, 5];
  rating: number | null = null;
  title = '';
  body = '';
  editing: { id: string; rating: number; title: string; body: string } | null = null;
  confirmingId: string | null = null;
  private request = 0;
  private readonly pageSize = 2;
  page = 1;
  ratingFilter: number | null = null;

  get matchingReviews(): ReviewRecord[] {
    return this.ratingFilter === null ? this.records : this.records.filter(review => review.rating === this.ratingFilter);
  }

  get pageCount(): number {
    return Math.max(1, Math.ceil(this.matchingReviews.length / this.pageSize));
  }

  get visibleEntries() {
    const start = (this.page - 1) * this.pageSize;
    return this.matchingReviews.slice(start, start + this.pageSize);
  }

  filterReviews(rating: number | null): void {
    this.ratingFilter = rating;
    this.page = 1;
  }

  goToPage(page: number): void {
    this.page = Math.max(1, Math.min(page, this.pageCount));
  }

  get customer(): boolean { return this.auth.hasRole(['customer']); }

  owns(review: ReviewRecord): boolean {
    return this.customer && this.auth.user()?.id === review.userId;
  }

  reviewerName(review: ReviewRecord): string {
    return this.reviews.reviewerName(review);
  }

  ngOnChanges(): void {
    this.editing = null;
    this.confirmingId = null;
    void this.load();
  }

  beginEdit(review: ReviewRecord): void {
    this.confirmingId = null;
    this.error = '';
    this.editing = { id: review.id, rating: review.rating, title: review.title, body: review.body };
  }

  confirmRemove(review: ReviewRecord): void {
    this.editing = null;
    this.error = '';
    this.confirmingId = review.id;
  }

  async saveEdit(review: ReviewRecord): Promise<void> {
    const userId = this.auth.user()?.id;
    const draft = this.editing;
    if (!userId || !this.owns(review) || this.saving || draft?.id !== review.id) return;
    const request = this.request;
    this.saving = true;
    this.error = '';
    try {
      const saved = await this.reviews.save(userId, draft.id, draft.rating, draft.title, draft.body);
      if (request === this.request) {
        this.records = this.records.map(record => record.id === saved.id ? saved : record);
        this.editing = null;
        this.goToPage(this.page);
      }
    } catch (error) {
      if (request === this.request) this.error = error instanceof Error ? error.message : 'Your edit could not be saved.';
    } finally {
      this.saving = false;
    }
  }

  async remove(review: ReviewRecord): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId || !this.owns(review) || this.saving || this.confirmingId !== review.id) return;
    const request = this.request;
    this.saving = true;
    this.error = '';
    try {
      await this.reviews.remove(userId, review.id);
      if (request === this.request) {
        this.records = this.records.filter(record => record.id !== review.id);
        this.confirmingId = null;
        this.goToPage(this.page);
      }
    } catch (error) {
      if (request === this.request) this.error = error instanceof Error ? error.message : 'Your review could not be deleted.';
    } finally {
      this.saving = false;
    }
  }

  async load(): Promise<void> {
    this.page = 1;
    const request = ++this.request;
    this.loading = true;
    this.error = '';
    this.records = [];
    try {
      const records = await this.reviews.byTarget(this.target.targetType, this.target.targetId);
      if (request === this.request) this.records = records;
    } catch {
      if (request === this.request) this.error = 'Reviews could not be loaded.';
    } finally {
      if (request === this.request) this.loading = false;
    }
  }

  async publish(composer: HTMLDetailsElement, toggle: HTMLElement): Promise<void> {
    const rating = this.rating;
    if (!this.customer || this.saving || rating === null) return;
    this.saving = true;
    this.error = '';
    const target = this.target;
    try {
      const review = await this.reviews.create(target, rating, this.title, this.body);
      if (target.targetType === this.target.targetType && target.targetId === this.target.targetId) {
        this.records = [review, ...this.records];
        this.filterReviews(null);
        this.title = '';
        this.body = '';
        this.rating = null;
        if (composer.open) {
          composer.open = false;
          toggle.focus();
        }
      }
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Your review could not be published.';
    } finally {
      this.saving = false;
    }
  }
}
