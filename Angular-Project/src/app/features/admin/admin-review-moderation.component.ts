import type { AdminReviewSource } from './admin-ai-review.component';
import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { UserService } from '../../core/data/user.service';
import type { ReviewRecord } from '../../core/models/review.model';
import { ReviewService } from '../../core/services/review.service';
import { ENSEMBLE_REVIEW_LINKS } from '../../members/nada/team-integrations';
import { SharedModule } from '../../shared/shared.module';
import { AdminAiReviewComponent } from './admin-ai-review.component';
import { AdminRecords } from './admin-records';

@Component({
  selector: 'app-admin-review-moderation',
  standalone: true,
  imports: [SharedModule, AdminAiReviewComponent],
  templateUrl: './admin-review-moderation.component.html',
  styleUrls: ['./admin-page.css'],
})
export class AdminReviewModerationComponent {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly reviews = inject(ReviewService);
  readonly ratingSyncConnected = !!inject(ENSEMBLE_REVIEW_LINKS, { optional: true });
  readonly pendingRatingSync = this.reviews.pendingRatingSync;
  readonly records = new AdminRecords<ReviewRecord>();
  query = '';
  status = '';
  targetType = '';
  feedback = '';

  ngOnInit(): void { void this.load(); }

  get reviewSources(): AdminReviewSource[] {
    return this.visible.map((review) => ({
      ref: review.id, facts: { targetType: review.targetType, rating: review.rating, status: review.status },
    }));
  }

  get visible(): ReviewRecord[] {
    const query = this.query.trim().toLowerCase();
    return this.records.rows.filter((review) =>
      (!this.status || review.status === this.status) &&
      (!this.targetType || review.targetType === this.targetType) &&
      [review.id, review.targetId, review.title, review.body].some((field) => field?.toLowerCase().includes(query)),
    );
  }

  load(): Promise<void> {
    this.feedback = '';
    return this.records.load(async () => {
      if (!this.auth.hasRole(['admin'])) throw new Error('Administrator access is required.');
      // The owner exposes customer-scoped reads. A platform review feed would also cover removed customer accounts.
      const customers = (await this.users.list()).filter(({ role }) => role === 'customer');
      return (await Promise.all(customers.map(({ id }) => this.reviews.byUser(id)))).flat();
    });
  }

  async changeVisibility(review: ReviewRecord, status: ReviewRecord['status']): Promise<void> {
    if (!this.auth.hasRole(['admin']) || this.records.loading || this.records.saving || review.status === status) return;
    this.feedback = '';
    if (await this.records.save(() => this.reviews.setVisibility(review.id, status))) {
      this.feedback = status === 'hidden' ? 'Review hidden.' : 'Review published.';
    }
  }
}
