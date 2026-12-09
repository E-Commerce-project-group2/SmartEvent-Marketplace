import { Component, Input, OnChanges, inject } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { SupplierQualityService } from './supplier-quality.service';

/**
 * REV-10 public display on company and service provider profiles. Shows the score and grade only when every approved metric has
 * evidence; otherwise "Insufficient data". The underlying records are never shown here.
 */
@Component({
  selector: 'app-supplier-score',
  standalone: true,
  imports: [SharedModule],
  template: `
    <p class="text-muted" *ngIf="state === 'loading'" role="status">{{ 'ui.quality-loading' | t }}</p>
    <p *ngIf="state === 'done'">
      <strong>{{ 'ui.quality-label' | t }}</strong>
      <ng-container *ngIf="score; else none"> {{ score.score }} / 100 · {{ ('ui.quality-grade-' + score.grade) | t }}</ng-container>
      <ng-template #none> {{ 'ui.quality-insufficient' | t }}</ng-template>
    </p>
  `,
})
export class SupplierScoreComponent implements OnChanges {
  private readonly quality = inject(SupplierQualityService);
  @Input({ required: true }) companyId!: string;
  state: 'loading' | 'done' = 'loading';
  score: { score: number; grade: string } | null = null;

  async ngOnChanges(): Promise<void> {
    this.state = 'loading';
    this.score = await this.quality.publicScore(this.companyId).catch(() => null);
    this.state = 'done';
  }
}
