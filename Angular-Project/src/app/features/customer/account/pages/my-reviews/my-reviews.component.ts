import { Component, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../../../core/auth/auth.service';
import type { ReviewRecord } from '../../../../../core/models/review.model';
import { ReviewService } from '../../../../../core/services/review.service';

@Component({
  selector: 'app-my-reviews',
  standalone: false,
  templateUrl: './my-reviews.component.html',
  styleUrls: [
    '../../../../../members/nada/ensemble-page.css',
    '../../../../../members/nada/reviews/feedback-panel.css',
    './my-reviews.component.css',
  ],
})
export class MyReviewsComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly reviews = inject(ReviewService);
  records: ReviewRecord[] = [];
  readonly ratingOptions = [1, 2, 3, 4, 5];
  ratingFilter: number | null = null;
  editing: { id: string; rating: number; title: string; body: string } | null = null;
  confirmingId: string | null = null;
  loading = true;
  busy = false;
  error = '';

  get visibleReviews(): ReviewRecord[] {
    return this.ratingFilter === null ? this.records : this.records.filter(review => review.rating === this.ratingFilter);
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const id = this.auth.user()?.id;
      this.records = id ? await this.reviews.byUser(id) : [];
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not load your reviews.';
    } finally { this.loading = false; }
  }

  edit(review: ReviewRecord): void {
    this.error = '';
    this.confirmingId = null;
    this.editing = { id: review.id, rating: review.rating, title: review.title, body: review.body };
  }

  async save(): Promise<void> {
    const id = this.auth.user()?.id;
    const edit = this.editing;
    if (!id || !edit || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const updated = await this.reviews.save(id, edit.id, edit.rating, edit.title, edit.body);
      this.records = this.records.map((review) => review.id === updated.id ? updated : review);
      this.editing = null;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not save the review.';
    } finally { this.busy = false; }
  }

  async remove(review: ReviewRecord): Promise<void> {
    const id = this.auth.user()?.id;
    if (!id || this.busy || this.confirmingId !== review.id) return;
    this.busy = true;
    this.error = '';
    try {
      await this.reviews.remove(id, review.id);
      this.records = this.records.filter((record) => record.id !== review.id);
      this.confirmingId = null;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not remove the review.';
    } finally { this.busy = false; }
  }
}
