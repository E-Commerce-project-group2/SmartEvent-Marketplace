import { Component, OnDestroy, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AiService } from '../../../../core/ai/services/ai.service';
import type { AiCard } from '../../../../core/ai/models/ai.models';
import type { Block } from '../../forms/kit';
import { DICTIONARY, LANGUAGES } from '../../../../core/i18n/i18n';
import type { Lang } from '../../../../core/i18n/i18n';

interface Turn {
  role: 'user' | 'assistant';
  text: string;
  blocks: Block[];
  sources: string[];
  link: string;
  flagged: boolean;
}

const turn = (role: Turn['role'], text: string): Turn => ({ role, text, blocks: [], sources: [], link: '', flagged: false });

/** The one assistant: shopping chat (/ai/chat) and customer support (/ai/support). */
@Component({
  selector: 'app-ai-chat',
  standalone: false,
  templateUrl: './ai-chat.component.html',
  styleUrls: ['../../ai.css', './ai-chat.component.css'],
})
export class AiChatComponent implements OnDestroy {
  private readonly ai = inject(AiService);
  private abort: AbortController | null = null;
  private answerConfirm: ((ok: boolean) => void) | null = null;

  scope: 'assistant' | 'support' = 'assistant';
  draft = '';
  readonly turns = signal<Turn[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly pending = signal(''); // description of an action waiting for confirmation

  /** Independent of the site-wide language (requirement: a per-hint toggle, not a full-page translation). */
  readonly hintLang = signal<Lang>('en');

  get hintText(): string {
    return DICTIONARY['ai.hintExample'][this.hintLang()];
  }

  get hintTargetLabel(): string {
    const target: Lang = this.hintLang() === 'en' ? 'ar' : 'en';
    return LANGUAGES.find((l) => l.code === target)?.label ?? target;
  }

  toggleHintLang(): void {
    this.hintLang.update((l) => (l === 'en' ? 'ar' : 'en'));
  }

  constructor() {
    inject(ActivatedRoute)
      .data.pipe(takeUntilDestroyed())
      .subscribe((data) => {
        this.stop();
        this.scope = data['scope'] === 'support' ? 'support' : 'assistant';
        this.error.set('');
        this.turns.set(this.ai.history(this.scope).map((m) => turn(m.role === 'user' ? 'user' : 'assistant', m.content)));
      });
  }

  async send(): Promise<void> {
    const text = this.draft.trim();
    if (!text || this.busy()) return;
    const abort = (this.abort = new AbortController());
    this.draft = '';
    this.error.set('');
    this.busy.set(true);
    this.turns.update((t) => [...t, turn('user', text)]);
    try {
      const reply = await this.ai.chat(this.scope, text, {
        signal: abort.signal,
        confirm: (tool, args) =>
          new Promise<boolean>((resolve) => {
            this.answerConfirm = resolve;
            this.pending.set(`${tool.replace(/_/g, ' ')}: ${Object.values(args).join(', ').slice(0, 200)}`);
          }),
      });
      const blocks: Block[] = [];
      if (reply.cards.length) blocks.push({ kind: 'cards', title: 'From the catalog', cards: reply.cards });
      if (reply.imageUrl) blocks.push({ kind: 'images', title: 'Conceptual image', items: [{ url: reply.imageUrl, label: 'AI concept' }] });
      this.turns.update((t) => [...t, { role: 'assistant', text: reply.text, blocks, sources: reply.sources, link: reply.navigate, flagged: reply.flagged }]);
    } catch (e) {
      if (!abort.signal.aborted) {
        this.error.set(e instanceof Error ? e.message : 'The assistant could not answer.');
        this.draft = text;
        this.turns.update((t) => t.slice(0, -1));
      }
    } finally {
      if (this.abort === abort) {
        this.busy.set(false);
        this.abort = null;
      }
    }
  }

  confirm(ok: boolean): void {
    this.pending.set('');
    this.answerConfirm?.(ok);
    this.answerConfirm = null;
  }

  enter(event: Event): void {
    if (!(event as KeyboardEvent).shiftKey) {
      event.preventDefault();
      void this.send();
    }
  }

  stop(): void {
    this.confirm(false);
    this.abort?.abort();
    this.abort = null;
    this.busy.set(false);
  }

  clear(): void {
    this.stop();
    this.ai.forget(this.scope);
    this.turns.set([]);
  }

  ngOnDestroy(): void {
    this.stop();
  }
}
