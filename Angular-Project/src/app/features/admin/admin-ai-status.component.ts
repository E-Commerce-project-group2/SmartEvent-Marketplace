import { Component, inject } from '@angular/core';
import { AI_CONFIG } from '../../core/ai/config/ai.config';
import type { Health } from '../../core/ai/models/ai.models';
import { AiService } from '../../core/ai/services/ai.service';
import { SharedModule } from '../../shared/shared.module';

@Component({
  selector: 'app-admin-ai-status',
  standalone: true,
  imports: [SharedModule],
  templateUrl: './admin-ai-status.component.html',
  styleUrls: ['./admin-page.css'],
})
export class AdminAiStatusComponent {
  private readonly ai = inject(AiService);
  readonly models = [
    { key: 'agent', label: 'Text review', name: AI_CONFIG.models.agent[0] },
    { key: 'vision', label: 'Photo review', name: AI_CONFIG.models.vision[0] },
    { key: 'embedding', label: 'Policy search', name: AI_CONFIG.models.embedding[0] },
  ] as const;
  readonly checkpoint = AI_CONFIG.checkpoint;
  health: Health | null = null;
  checkedAt: Date | null = null;
  checking = false;
  error = '';

  ngOnInit(): void { void this.check(); }

  async check(): Promise<void> {
    if (this.checking) return;
    this.checking = true;
    this.error = '';
    try {
      this.health = await this.ai.health();
      this.checkedAt = new Date();
    } catch {
      this.health = null;
      this.checkedAt = null;
      this.error = 'The model status check failed. Try again or continue with manual review.';
    } finally {
      this.checking = false;
    }
  }
}
