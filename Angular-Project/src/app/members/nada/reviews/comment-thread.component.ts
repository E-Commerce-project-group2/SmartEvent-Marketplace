import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { Component, Input, OnChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import { ENSEMBLE_COMMENTS } from '../team-integrations';
import type { CommentTarget, ThreadComment } from '../team-integrations';

@Component({
  selector: 'ensemble-comment-thread',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, FormsModule],
  templateUrl: './comment-thread.component.html',
  styleUrls: ['../ensemble-page.css'],
})
export class CommentThreadComponent implements OnChanges {
  @Input({ required: true }) target!: CommentTarget;
  private readonly comments = inject(ENSEMBLE_COMMENTS, { optional: true });
  private readonly auth = inject(AuthService);
  readonly connected = this.comments !== null;
  rows: ThreadComment[] = [];
  loading = false;
  busy = false;
  error = '';
  text = '';
  replyingTo: string | null = null;
  private request = 0;

  get signedIn(): boolean { return this.auth.isLoggedIn(); }
  get threads(): ThreadComment[] { return this.rows.filter((row) => row.parentId === null); }

  replies(parentId: string): ThreadComment[] { return this.rows.filter((row) => row.parentId === parentId); }

  ngOnChanges(): void {
    this.rows = [];
    this.text = '';
    this.replyingTo = null;
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.comments) return;
    const request = ++this.request;
    this.loading = true;
    this.error = '';
    try {
      const rows = await this.comments.list(this.target);
      if (request === this.request) this.rows = rows;
    } catch {
      if (request === this.request) this.error = 'Comments could not be loaded.';
    } finally {
      if (request === this.request) this.loading = false;
    }
  }

  async post(): Promise<void> {
    const body = this.text.trim();
    if (!this.comments || !this.signedIn || !body || body.length > 2000 || this.loading || this.busy) return;
    const target = this.target;
    const parentId = this.replyingTo;
    this.busy = true;
    this.error = '';
    try {
      const comment = await this.comments.post(target, body, parentId);
      if (this.target === target) {
        this.rows = [...this.rows, comment];
        this.text = '';
        this.replyingTo = null;
      }
    } catch {
      if (this.target === target) this.error = 'Your comment could not be sent.';
    } finally { this.busy = false; }
  }

  async like(comment: ThreadComment): Promise<void> {
    if (!this.comments || !this.signedIn || this.loading || this.busy) return;
    const target = this.target;
    this.busy = true;
    this.error = '';
    try {
      const updated = await this.comments.setLiked(comment.id, !comment.liked);
      if (this.target === target) this.rows = this.rows.map((row) => row.id === updated.id ? updated : row);
    } catch {
      if (this.target === target) this.error = 'Your reaction could not be saved.';
    } finally { this.busy = false; }
  }
}
