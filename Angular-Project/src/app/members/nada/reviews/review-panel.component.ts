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
  styleUrls: ['../ensemble-page.css'],
})
export class ReviewPanelComponent implements OnChanges {
  @Input({ required: true }) target!: ReviewTarget;
  private readonly reviews = inject(ReviewService);
  private readonly auth = inject(AuthService);
  records: ReviewRecord[] = [];
  loading = true;
  saving = false;
  error = '';
  rating = 5;
  title = '';
  body = '';
  private request = 0;

  get customer(): boolean { return this.auth.hasRole(['customer']); }

  ngOnChanges(): void { void this.load(); }

  async load(): Promise<void> {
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

  async publish(): Promise<void> {
    if (!this.customer || this.saving) return;
    this.saving = true;
    this.error = '';
    const target = this.target;
    try {
      const review = await this.reviews.create(target, this.rating, this.title, this.body);
      if (target.targetType === this.target.targetType && target.targetId === this.target.targetId) {
        this.records = [review, ...this.records];
        this.title = '';
        this.body = '';
        this.rating = 5;
      }
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Your review could not be published.';
    } finally {
      this.saving = false;
    }
  }
}
