import { Component, OnDestroy, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AiService } from '../../../../core/ai/services/ai.service';
import { featureById } from '../../../../core/ai/config/features';
import type { AiFeatureDef } from '../../../../core/ai/config/features';
import type { Product } from '../../../../core/ai/models/domain.models';
import { FORMS } from '../../forms';
import type { Block, FeatureForm, Field, Values } from '../../forms/kit';

/** One page for every form-based AI feature, driven by features/ai/forms. */
@Component({
  selector: 'app-ai-feature',
  standalone: false,
  templateUrl: './ai-feature.component.html',
  styleUrls: ['../../ai.css', './ai-feature.component.css'],
})
export class AiFeatureComponent implements OnDestroy {
  private readonly ai = inject(AiService);
  private abort: AbortController | null = null;

  feature: AiFeatureDef | null = null;
  form: FeatureForm | null = null;
  allowed = false;
  model: Record<string, string | number | boolean | null> = {};
  private files: Record<string, File[]> = {};
  private picked: Record<string, string[]> = {};

  readonly products = signal<Product[] | null>(null);
  readonly events = signal<{ id: string; name: string; date: string }[] | null>(null);
  readonly busy = signal(false);
  readonly status = signal('');
  readonly error = signal('');
  readonly blocks = signal<Block[]>([]);

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((params) => this.load(params.get('featureId') ?? ''));
  }

  private load(id: string): void {
    this.cancel();
    this.feature = featureById(id) ?? null;
    this.form = FORMS[id] ?? null;
    this.allowed = !!this.feature && this.ai.features().some((f) => f.id === id);
    this.model = Object.fromEntries((this.form?.fields ?? []).map((f) => [f.key, f.value ?? (f.type === 'checkbox' ? false : '')]));
    this.files = {};
    this.picked = {};
    this.products.set(null);
    this.error.set('');
    this.blocks.set([]);
    this.events.set(null);
    if (this.allowed && this.form?.fields.some((f) => f.type === 'products')) void this.loadProducts();
    if (this.allowed && this.form?.fields.some((f) => f.type === 'event')) void this.loadEvents();
  }

  async loadProducts(): Promise<void> {
    this.products.set(null);
    this.error.set('');
    try {
      this.products.set(await this.ai.catalog.products());
    } catch (e) {
      this.products.set([]);
      this.error.set(this.message(e));
    }
  }

  /** Optional "my event" fields: only customers have events; anyone else simply sees none. */
  async loadEvents(): Promise<void> {
    try {
      this.events.set(await this.ai.myOpenEvents());
    } catch {
      this.events.set([]);
    }
  }

  setFiles(key: string, event: Event): void {
    this.files[key] = Array.from((event.target as HTMLInputElement).files ?? []);
  }

  pick(field: Field, event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.picked[field.key] = Array.from(select.selectedOptions, (o) => o.value).filter(Boolean);
  }

  private values(): Values {
    const text = (k: string) => String(this.model[k] ?? '').trim();
    return {
      text,
      num: (k) => Number(text(k) || 0),
      bool: (k) => this.model[k] === true,
      files: (k) => this.files[k] ?? [],
      ids: (k) => this.picked[k] ?? [],
    };
  }

  private invalid(values: Values): string {
    for (const f of this.form!.fields) {
      if (f.required && (f.type === 'files' ? !values.files(f.key).length : !values.text(f.key))) return `Fill in: ${f.label}.`;
      if (f.type === 'number' && !(values.num(f.key) >= 0)) return `${f.label} cannot be negative.`;
      if (f.type === 'number' && f.required && values.num(f.key) <= 0) return `${f.label} must be more than zero.`;
    }
    return '';
  }

  async run(): Promise<void> {
    if (!this.form || this.busy()) return;
    const values = this.values();
    const problem = this.invalid(values);
    this.error.set(problem);
    if (problem) return;
    const abort = (this.abort = new AbortController());
    this.busy.set(true);
    this.status.set('Working… the first answer can take a minute while the model loads.');
    this.blocks.set([]);
    try {
      const blocks = await this.form.run(values, { ai: this.ai, signal: abort.signal, status: (m) => this.status.set(m) });
      if (!abort.signal.aborted) this.blocks.set(blocks);
    } catch (e) {
      if (!abort.signal.aborted) this.error.set(this.message(e));
    } finally {
      if (this.abort === abort) {
        this.busy.set(false);
        this.abort = null;
      }
    }
  }

  cancel(): void {
    this.abort?.abort();
    this.abort = null;
    this.busy.set(false);
  }

  private message(e: unknown): string {
    return e instanceof Error ? e.message : 'Something went wrong. Please try again.';
  }

  ngOnDestroy(): void {
    this.cancel();
  }
}
