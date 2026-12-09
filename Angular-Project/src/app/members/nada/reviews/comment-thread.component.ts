import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { Component, Input, OnChanges, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import { ENSEMBLE_COMMENTS } from '../team-integrations';
import type { CommentTarget, ThreadComment } from '../team-integrations';

@Component({
  selector: 'ensemble-comment-thread',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, FormsModule, NgTemplateOutlet],
  templateUrl: './comment-thread.component.html',
  styleUrls: ['../ensemble-page.css', './feedback-panel.css'],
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
  editing: { id: string; body: string } | null = null;
  confirmingId: string | null = null;
  private request = 0;
  private readonly pageSize = 2;
  page = 1;

  get pageCount(): number {
    return Math.max(1, Math.ceil(this.threads.length / this.pageSize));
  }

  get visibleEntries() {
    const start = (this.page - 1) * this.pageSize;
    return this.threads.slice(start, start + this.pageSize);
  }

  goToPage(page: number): void {
    this.page = Math.max(1, Math.min(page, this.pageCount));
  }

  get signedIn(): boolean { return this.auth.isLoggedIn(); }
  get threads(): ThreadComment[] { return this.rows.filter((row) => row.parentId === null); }

  replies(parentId: string): ThreadComment[] { return this.rows.filter((row) => row.parentId === parentId); }

  ngOnChanges(): void {
    this.rows = [];
    this.text = '';
    this.replyingTo = null;
    this.editing = null;
    this.confirmingId = null;
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.comments) return;
    this.page = 1;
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
        if (parentId === null) this.page = this.pageCount;
        this.text = '';
        this.replyingTo = null;
      }
    } catch {
      if (this.target === target) this.error = 'Your comment could not be sent.';
    } finally { this.busy = false; }
  }

  beginEdit(comment: ThreadComment): void {
    this.confirmingId = null;
    this.editing = { id: comment.id, body: comment.body };
  }

  confirmRemove(comment: ThreadComment): void {
    this.editing = null;
    this.confirmingId = comment.id;
  }

  async saveEdit(comment: ThreadComment): Promise<void> {
    const draft = this.editing;
    if (!this.comments || !comment.ownedByViewer || this.busy || draft?.id !== comment.id || !draft.body.trim()) return;
    const target = this.target;
    this.busy = true;
    this.error = '';
    try {
      const updated = await this.comments.edit(target, comment.id, draft.body);
      if (this.target === target) {
        this.rows = this.rows.map(row => row.id === updated.id ? updated : row);
        this.editing = null;
      }
    } catch {
      if (this.target === target) this.error = 'Your edit could not be saved.';
    } finally {
      this.busy = false;
    }
  }

  async remove(comment: ThreadComment): Promise<void> {
    if (!this.comments || !comment.ownedByViewer || this.busy || this.confirmingId !== comment.id) return;
    const target = this.target;
    this.busy = true;
    this.error = '';
    try {
      await this.comments.remove(target, comment.id);
      if (this.target === target) {
        this.rows = this.rows.filter(row => row.id !== comment.id && row.parentId !== comment.id);
        if (this.replyingTo === comment.id) {
          this.replyingTo = null;
          this.text = '';
        }
        this.confirmingId = null;
        this.goToPage(this.page);
      }
    } catch {
      if (this.target === target) this.error = 'Your comment could not be deleted.';
    } finally {
      this.busy = false;
    }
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
