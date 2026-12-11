import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../../../core/auth/auth.service';
import { TranslateTextPipe } from '../../../../../core/i18n/i18n.pipes';
import { getEventRole } from '../../event.helpers';
import type { CommentModel } from '../../models/comment.model';
import type { EventModel } from '../../models/event.model';
import { CommentService } from '../../services/comment.service';

import { MAX_MESSAGE, teamThread } from './event-team-messages.rules';

/**
 * AIF-26 internal communication: the event's team (owner, editors and viewers) write short messages to each other. Stored in the
 * existing `comments` resource with targetType 'event'. Only team members see this panel; like every MockAPI rule here it is a
 * browser check, not server-side security, so messages must not hold secrets or payment details.
 */
@Component({
  selector: 'app-event-team-messages',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateTextPipe],
  template: `
    <section class="team-messages" *ngIf="member">
      <h3>{{ 'Team messages' | tr }}</h3>
      <p class="hint">{{ 'Only the people in this event team see these messages. Do not share passwords or card details here.' | tr }}</p>
      <p *ngIf="loading">{{ 'Loading messages…' | tr }}</p>
      <p *ngIf="!loading && !messages.length" class="hint">{{ 'No messages yet.' | tr }}</p>
      <ol class="thread" *ngIf="messages.length">
        <li *ngFor="let m of messages" [class.mine]="m.userId === userId">
          <strong dir="auto">{{ m.authorName }}</strong> <small>{{ m.authorRole | tr }} · {{ m.createdAt | date: 'short' }}</small>
          <p dir="auto">{{ m.body }}</p>
          <button type="button" class="link" *ngIf="m.userId === userId" (click)="remove(m)" [disabled]="busy">{{ 'Delete' | tr }}</button>
        </li>
      </ol>
      <form (ngSubmit)="send()" novalidate>
        <label for="team-msg">{{ 'Write to your team' | tr }}</label>
        <textarea id="team-msg" name="teamMsg" rows="2" dir="auto" [maxlength]="max" [(ngModel)]="draft"></textarea>
        <button type="submit" class="btn btn-primary" [disabled]="busy || !draft.trim()">{{ (busy ? 'Sending…' : 'Send') | tr }}</button>
        <button type="button" class="btn btn-secondary" (click)="load()" [disabled]="loading">{{ 'Refresh' | tr }}</button>
      </form>
      <p class="form-error" role="alert" *ngIf="error">{{ error | tr }}</p>
    </section>
  `,
  styles: [
    `
      :host { display: block; }
      .team-messages { display: grid; gap: var(--space-2); }
      h3 { margin: 0; font-size: 16px; }
      .hint { font-size: 12px; color: var(--text-muted); margin: 0; }
      .thread { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); max-height: 360px; overflow-y: auto; }
      .thread li { border: 1px solid var(--border-color); border-radius: var(--radius-control); padding: var(--space-2) var(--space-3); background: var(--surface); }
      .thread li.mine { border-color: var(--primary); }
      .thread p { margin: var(--space-1) 0 0; white-space: pre-wrap; }
      small { color: var(--text-muted); }
      form { display: grid; gap: var(--space-2); }
      textarea { font: inherit; padding: var(--space-2); border: 1px solid var(--input-border); border-radius: var(--radius-control); }
      .link { background: none; border: 0; color: var(--primary); cursor: pointer; padding: 0; font-size: 12px; }
    `,
  ],
})
export class EventTeamMessagesComponent implements OnChanges {
  @Input({ required: true }) event!: EventModel;

  private readonly comments = inject(CommentService);
  private readonly auth = inject(AuthService);

  readonly max = MAX_MESSAGE;
  messages: CommentModel[] = [];
  draft = '';
  loading = false;
  busy = false;
  error = '';

  get userId(): string {
    return this.auth.user()?.id ?? '';
  }

  get member(): boolean {
    return !!this.event && !!this.userId && getEventRole(this.event, this.userId) !== null;
  }

  ngOnChanges(): void {
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.member) return;
    this.loading = true;
    this.error = '';
    try {
      this.messages = teamThread(await firstValueFrom(this.comments.getComments('event', this.event.id)), this.event.id);
    } catch {
      this.error = 'Messages could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  async send(): Promise<void> {
    const body = this.draft.trim().slice(0, MAX_MESSAGE);
    const user = this.auth.user();
    if (!body || !user || !this.member || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(this.comments.createComment({
        targetType: 'event', targetId: this.event.id, userId: user.id, authorName: user.name || 'Team member',
        authorRole: getEventRole(this.event, user.id) ?? 'viewer', parentId: null, body,
        reactions: { like: [], love: [] }, status: 'published', createdAt: new Date().toISOString(), editedAt: null,
      }));
      this.draft = '';
      await this.load();
    } catch {
      this.error = 'The message was not sent. Please try again.';
    } finally {
      this.busy = false;
    }
  }

  /** Authors delete their own messages only. */
  async remove(m: CommentModel): Promise<void> {
    if (m.userId !== this.userId || this.busy) return;
    this.busy = true;
    try {
      await firstValueFrom(this.comments.deleteComment(m.id));
      await this.load();
    } catch {
      this.error = 'The message could not be deleted. Please try again.';
    } finally {
      this.busy = false;
    }
  }
}
