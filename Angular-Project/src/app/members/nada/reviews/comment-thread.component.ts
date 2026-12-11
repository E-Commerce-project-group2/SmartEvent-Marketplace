import { TranslatePipe, TranslateTextPipe } from '../../../core/i18n/i18n.pipes';
import { Component, DestroyRef, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import { ENSEMBLE_COMMENTS } from '../team-integrations';
import type { CommentTarget, ThreadComment } from '../team-integrations';
import { COMMENT_VOICE_MAX_BYTES, COMMENT_VOICE_SECONDS, isCommentVoice } from '../../../features/customer/events/models/comment.model';
import { VoiceCommentPlayerComponent } from './voice-comment-player.component';

const REACTIONS = {
  like: 'Like',
  love: 'Love',
  care: 'Care',
  haha: 'Haha',
  wow: 'Wow',
  sad: 'Sad',
  angry: 'Angry',
};

type CommentSort = 'relevant' | 'newest' | 'all';

@Component({
  selector: 'ensemble-comment-thread',
  standalone: true,
  imports: [TranslatePipe, TranslateTextPipe, FormsModule, NgTemplateOutlet, VoiceCommentPlayerComponent],
  templateUrl: './comment-thread.component.html',
  styleUrls: ['../ensemble-page.css', './feedback-panel.css', './comment-thread.component.css'],
})
export class CommentThreadComponent implements OnChanges {
  @Input({ required: true }) target!: CommentTarget;
  @Output() commentCountChange = new EventEmitter<number>();
  private readonly comments = inject(ENSEMBLE_COMMENTS, { optional: true });
  private readonly auth = inject(AuthService);
  readonly connected = this.comments !== null;
  readonly reactions = REACTIONS;
  readonly reactionOptions = Object.keys(REACTIONS) as (keyof typeof REACTIONS)[];
  openReactionId: string | null = null;
  private reactionPress?: ReturnType<typeof setTimeout>;
  private heldReactionId: string | null = null;
  rows: ThreadComment[] = [];
  loading = false;
  busy = false;
  error = '';
  text = '';
  voice: string | undefined;
  voiceError = '';
  voiceState: 'idle' | 'opening' | 'recording' | 'processing' = 'idle';
  readonly voiceSeconds = COMMENT_VOICE_SECONDS;
  voiceElapsed = 0;
  voiceLevels = Array<number>(24).fill(4);
  private voiceMeter?: ReturnType<typeof setInterval>;
  private voiceAudioContext?: AudioContext;
  private recorder?: MediaRecorder;
  private microphone?: MediaStream;
  private voiceTimer?: ReturnType<typeof setTimeout>;
  private voiceAttempt = 0;
  replyingTo: string | null = null;
  editing: { id: string; body: string; removeVoice: boolean } | null = null;
  confirmingId: string | null = null;
  private request = 0;
  private readonly pageSize = 2;
  private readonly replyBatchSize = 2;
  private readonly replyLimits = new Map<string, number>();
  page = 1;
  commentSort: CommentSort = 'newest';

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.cancelReactionPress();
      this.discardVoice();
    });
  }

  get pageCount(): number {
    return Math.max(1, Math.ceil(this.threads.length / this.pageSize));
  }

  get visibleEntries() {
    const start = (this.page - 1) * this.pageSize;
    return this.sortedThreads.slice(start, start + this.pageSize);
  }

  private get sortedThreads(): ThreadComment[] {
    const comments = this.threads;
    const byDate = (first: ThreadComment, second: ThreadComment) =>
      (Date.parse(second.createdAt) || 0) - (Date.parse(first.createdAt) || 0);
    if (this.commentSort === 'all') return comments.sort((first, second) => byDate(second, first));
    if (this.commentSort === 'newest') return comments.sort(byDate);

    const replyCounts = new Map<string, number>();
    for (const row of this.rows) {
      if (row.parentId !== null) replyCounts.set(row.parentId, (replyCounts.get(row.parentId) ?? 0) + 1);
    }
    const engagement = (comment: ThreadComment) =>
      comment.reactionCounts.reduce((sum, reaction) => sum + reaction.count, 0) + (replyCounts.get(comment.id) ?? 0);
    return comments.sort((first, second) => engagement(second) - engagement(first) || byDate(first, second));
  }

  sortComments(sort: CommentSort): void {
    this.commentSort = sort;
    this.page = 1;
  }

  goToPage(page: number): void {
    this.page = Math.max(1, Math.min(page, this.pageCount));
  }

  get signedIn(): boolean { return this.auth.isLoggedIn(); }
  get threads(): ThreadComment[] { return this.rows.filter((row) => row.parentId === null); }
  get replyAuthor(): string | undefined {
    return this.rows.find(row => row.id === this.replyingTo)?.authorName;
  }

  discardReplyDraft(): void {
    if (this.replyingTo === null) return;
    this.replyingTo = null;
    this.text = '';
  }

  closeComposer(composer: HTMLDetailsElement, toggle: HTMLElement): void {
    composer.open = false;
    this.composerToggled(composer);
    toggle.focus();
  }

  composerToggled(composer: HTMLDetailsElement): void {
    if (composer.open) return;
    this.discardReplyDraft();
    this.discardVoice();
  }

  startReply(comment: ThreadComment, composer: HTMLDetailsElement): void {
    if (this.replyingTo !== comment.id) {
      this.discardReplyDraft();
      this.discardVoice();
    }
    this.replyingTo = comment.id;
    composer.open = true;
    composer.scrollIntoView({ block: 'nearest' });
  }

  get canPost(): boolean {
    return this.voiceState === 'idle' && (!!this.text.trim() || !!this.voice);
  }

  async recordVoice(): Promise<void> {
    if (!this.signedIn || this.busy || this.voiceState !== 'idle' || this.voice) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.voiceError = 'Audio recording is unavailable in this browser.';
      return;
    }
    const attempt = ++this.voiceAttempt;
    this.voiceState = 'opening';
    this.voiceError = '';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (attempt !== this.voiceAttempt) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.microphone = stream;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
        .find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error('Audio recording is unavailable in this browser.');
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 });
      const chunks: Blob[] = [];
      this.recorder = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        if (attempt !== this.voiceAttempt) return;
        this.discardVoice();
        this.voiceError = 'The recording failed. Try again.';
      };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        if (attempt !== this.voiceAttempt) return;
        this.recorder = undefined;
        this.microphone = undefined;
        clearTimeout(this.voiceTimer);
        this.stopVoiceMeter();
        this.previewVoice(new Blob(chunks, { type: mimeType.split(';')[0] }), attempt);
      };
      recorder.start();
      this.voiceState = 'recording';
      this.startVoiceMeter(stream);
      this.voiceTimer = setTimeout(() => this.stopVoice(), this.voiceSeconds * 1000);
    } catch (error) {
      if (attempt !== this.voiceAttempt) return;
      this.discardVoice();
      this.voiceError = error instanceof Error && error.message === 'Audio recording is unavailable in this browser.'
        ? error.message : 'Could not access the microphone. Check your browser permissions.';
    }
  }

  stopVoice(): void {
    if (this.recorder?.state !== 'recording') return;
    this.voiceState = 'processing';
    this.stopVoiceMeter();
    this.recorder.stop();
  }

  discardVoice(): void {
    this.voiceAttempt++;
    clearTimeout(this.voiceTimer);
    this.stopVoiceMeter();
    if (this.recorder?.state === 'recording') this.recorder.stop();
    this.microphone?.getTracks().forEach(track => track.stop());
    this.recorder = undefined;
    this.microphone = undefined;
    this.voice = undefined;
    this.voiceState = 'idle';
    this.voiceError = '';
  }

  get voiceClock(): string {
    return Math.floor(this.voiceElapsed / 60) + ':' + String(this.voiceElapsed % 60).padStart(2, '0');
  }

  private startVoiceMeter(stream: MediaStream): void {
    this.voiceElapsed = 0;
    this.voiceLevels = Array<number>(24).fill(4);
    const startedAt = performance.now();
    let analyser: AnalyserNode | undefined;
    try {
      const context = new AudioContext();
      this.voiceAudioContext = context;
      const input = context.createMediaStreamSource(stream);
      const meter = context.createAnalyser();
      meter.fftSize = 256;
      input.connect(meter);
      analyser = meter;
      void context.resume().catch(() => undefined);
    } catch {
      // Recording and the elapsed counter still work without Web Audio.
    }
    const samples = new Uint8Array(256);
    this.voiceMeter = setInterval(() => {
      this.voiceElapsed = Math.min(this.voiceSeconds, Math.floor((performance.now() - startedAt) / 1000));
      if (!analyser) return;
      analyser.getByteTimeDomainData(samples);
      const sum = samples.reduce((total, sample) => total + ((sample - 128) / 128) ** 2, 0);
      const level = Math.min(28, 4 + Math.sqrt(sum / samples.length) * 85);
      this.voiceLevels = [...this.voiceLevels.slice(1), level];
    }, 100);
  }

  private stopVoiceMeter(): void {
    clearInterval(this.voiceMeter);
    const context = this.voiceAudioContext;
    this.voiceAudioContext = undefined;
    if (context && context.state !== 'closed') void context.close().catch(() => undefined);
  }

  private previewVoice(blob: Blob, attempt: number): void {
    if (!blob.size || blob.size > COMMENT_VOICE_MAX_BYTES) {
      this.voiceState = 'idle';
      this.voiceError = 'This recording is empty or too large. Try a shorter one.';
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      if (attempt !== this.voiceAttempt) return;
      this.voiceState = 'idle';
      if (isCommentVoice(reader.result)) this.voice = reader.result;
      else this.voiceError = 'Could not prepare the recording. Try again.';
    };
    reader.readAsDataURL(blob);
  }

  replies(parentId: string): ThreadComment[] { return this.rows.filter((row) => row.parentId === parentId); }

  shownReplyCount(parentId: string): number {
    return this.replyLimits.get(parentId) ?? 0;
  }

  toggleMoreReplies(parentId: string, total: number): void {
    const shown = this.shownReplyCount(parentId);
    if (shown >= total) {
      this.replyLimits.delete(parentId);
    } else {
      this.replyLimits.set(parentId, Math.min(shown + this.replyBatchSize, total));
    }
  }

  ngOnChanges(): void {
    this.discardVoice();
    this.rows = [];
    this.replyLimits.clear();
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
      if (request === this.request) {
        this.rows = rows;
        this.commentCountChange.emit(this.threads.length);
      }
    } catch {
      if (request === this.request) this.error = 'Comments could not be loaded.';
    } finally {
      if (request === this.request) this.loading = false;
    }
  }

  async post(composer: HTMLDetailsElement, toggle: HTMLElement): Promise<void> {
    const body = this.text.trim();
    if (!this.comments || !this.signedIn || !this.canPost || body.length > 2000 || this.loading || this.busy) return;
    const target = this.target;
    const parentId = this.replyingTo;
    this.busy = true;
    this.error = '';
    try {
      const comment = await this.comments.post(target, body, parentId, this.voice);
      if (this.target === target) {
        this.rows = [...this.rows, comment];
        if (parentId === null) {
          const index = this.sortedThreads.findIndex(row => row.id === comment.id);
          this.goToPage(Math.floor(index / this.pageSize) + 1);
          this.commentCountChange.emit(this.threads.length);
        }
        this.text = '';
        this.discardVoice();
        this.replyingTo = null;
        if (composer.open) {
          composer.open = false;
          toggle.focus();
        }
      }
    } catch {
      if (this.target === target) this.error = 'Your comment could not be sent.';
    } finally { this.busy = false; }
  }

  beginEdit(comment: ThreadComment): void {
    this.confirmingId = null;
    this.editing = { id: comment.id, body: comment.body, removeVoice: false };
  }

  confirmRemove(comment: ThreadComment): void {
    this.editing = null;
    this.confirmingId = comment.id;
  }

  async saveEdit(comment: ThreadComment): Promise<void> {
    const draft = this.editing;
    if (!this.comments || !comment.ownedByViewer || this.busy || draft?.id !== comment.id ||
        (!draft.body.trim() && (!comment.voice || draft.removeVoice))) return;
    const target = this.target;
    this.busy = true;
    this.error = '';
    try {
      const updated = await this.comments.edit(target, comment.id, draft.body, draft.removeVoice);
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
        if (comment.parentId === null) this.commentCountChange.emit(this.threads.length);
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

  startReactionPress(event: PointerEvent, id: string): void {
    if (event.pointerType !== 'touch') return;
    this.cancelReactionPress();
    this.heldReactionId = null;
    this.reactionPress = setTimeout(() => {
      this.openReactionId = id;
      this.heldReactionId = id;
    }, 450);
  }

  cancelReactionPress(): void {
    clearTimeout(this.reactionPress);
  }

  reactionFor(comment: ThreadComment) {
    return comment.viewerReaction ?? 'like';
  }

  reactionLabel(reaction: NonNullable<ThreadComment['viewerReaction']>): string {
    return this.reactions[reaction];
  }

  tapReaction(comment: ThreadComment): void {
    if (this.heldReactionId === comment.id) {
      this.heldReactionId = null;
      return;
    }
    void this.react(comment, comment.viewerReaction ?? 'like');
  }

  async react(comment: ThreadComment, reaction: NonNullable<ThreadComment['viewerReaction']>): Promise<void> {
    if (!this.comments || !this.signedIn || this.loading || this.busy) return;
    this.openReactionId = null;
    this.heldReactionId = null;
    const target = this.target;
    this.busy = true;
    this.error = '';
    try {
      const updated = await this.comments.setReaction(target, comment.id, comment.viewerReaction === reaction ? null : reaction);
      if (this.target === target) this.rows = this.rows.map((row) => row.id === updated.id ? updated : row);
    } catch {
      if (this.target === target) this.error = 'Your reaction could not be saved.';
    } finally { this.busy = false; }
  }
}
