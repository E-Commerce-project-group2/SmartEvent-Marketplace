import { Component, DestroyRef, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { AI_CONFIG } from '../../../../../core/ai/config/ai.config';
import { AiService } from '../../../../../core/ai/services/ai.service';
import { AuthService } from '../../../../../core/auth/auth.service';
import type { Block } from '../../../../ai/forms/kit';
import { VISION_FORMS } from '../../../../ai/forms/vision';
import { getEventRole } from '../../event.helpers';
import type { EventModel } from '../../models/event.model';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-event-room-scanner',
  standalone: false,
  templateUrl: './event-room-scanner.component.html',
  styleUrls: ['./event-room-scanner.component.css', '../event-page-theme.css'],
})
export class EventRoomScannerComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly ai = inject(AiService);
  private readonly destroyRef = inject(DestroyRef);
  private request: AbortController | null = null;

  readonly eventId = this.route.snapshot.paramMap.get('id') ?? '';
  event: EventModel | null = null;
  files: File[] = [];
  goal = '';
  redesign = false;
  loading = true;
  status = '';
  error = '';
  blocks: Block[] = [];

  get busy(): boolean {
    return this.request !== null;
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.cancel());
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = '';
    this.events.getEvent(this.eventId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: event => {
        const user = this.auth.user();
        if (event.id === this.eventId && user?.role === 'customer' && getEventRole(event, user.id)) {
          this.event = event;
        } else {
          this.error = 'This event is unavailable to your account.';
        }
        this.loading = false;
      },
      error: () => {
        this.error = 'Could not load the event. Please try again.';
        this.loading = false;
      },
    });
  }

  chooseFiles(input: HTMLInputElement): void {
    this.files = Array.from(input.files ?? []);
    this.error = '';
  }

  async scan(): Promise<void> {
    const event = this.event;
    const user = this.auth.user();
    if (!event || user?.role !== 'customer' || !getEventRole(event, user.id) || this.busy) return;
    this.error = this.fileError();
    if (this.error) return;

    const files = this.files;
    const goal = this.ai.security.clean(this.goal) || 'Prepare it for a ' + event.type.toLowerCase();
    const redesign = this.redesign;
    const request = new AbortController();
    this.request = request;
    this.blocks = [];
    this.status = 'Preparing your room scan…';
    try {
      const blocks = await VISION_FORMS['room-scanner'].run({
        text: key => key === 'goal' ? goal : '',
        num: () => 0,
        bool: key => key === 'redesign' && redesign,
        files: key => key === 'media' ? files : [],
        ids: () => [],
      }, {
        ai: this.ai,
        signal: request.signal,
        status: message => { if (this.request === request) this.status = message; },
      });
      if (!request.signal.aborted) this.blocks = blocks;
    } catch (error) {
      if (!request.signal.aborted) {
        this.error = error instanceof Error ? error.message : 'Could not scan the room. Please try again.';
      }
    } finally {
      if (this.request === request) this.cancel();
    }
  }

  cancel(): void {
    this.request?.abort();
    this.request = null;
    this.status = '';
  }

  private fileError(): string {
    const images = ['image/jpeg', 'image/png', 'image/webp'];
    const videos = ['video/mp4', 'video/webm', 'video/quicktime'];
    if (!this.files.length || this.files.length > 4) return 'Choose up to four photos or one video.';
    if (this.files.some(file => !file.size || (!images.includes(file.type) && !videos.includes(file.type)))) {
      return 'Choose readable JPEG, PNG or WebP photos, or an MP4, WebM or MOV video.';
    }
    if (this.files.some(file => videos.includes(file.type))) {
      if (this.files.length !== 1) return 'Choose a single video without other files.';
      return this.files[0].size > AI_CONFIG.limits.maxVideoBytes ? 'The video must be 80 MB or smaller.' : '';
    }
    return this.files.some(file => file.size > AI_CONFIG.limits.maxUploadBytes)
      ? 'Each photo must be 10 MB or smaller.'
      : '';
  }
}
