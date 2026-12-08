import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AiService } from '../../../../core/ai/services/ai.service';
import type { Health } from '../../../../core/ai/models/ai.models';

@Component({
  selector: 'app-ai-hub',
  standalone: false,
  templateUrl: './ai-hub.component.html',
  styleUrls: ['../../ai.css', './ai-hub.component.css'],
})
export class AiHubComponent implements OnInit {
  private readonly ai = inject(AiService);
  readonly health = signal<Health | null>(null);
  readonly checking = signal(false);
  readonly groups = computed(() => {
    const features = this.ai.features();
    return ['Help', 'Plan', 'Shop', 'See', 'Sell'].map((name) => ({ name, features: features.filter((f) => f.group === name) })).filter((g) => g.features.length);
  });
  readonly services = computed(() => {
    const h = this.health();
    if (!h) return [];
    return [
      { name: 'Assistant model (qwen3.5:9b)', ok: !!h.models.agent },
      { name: 'Vision model (qwen3-vl:4b-instruct)', ok: !!h.models.vision },
      { name: 'Search model (bge-m3)', ok: !!h.models.embedding },
      { name: 'ComfyUI', ok: h.comfy },
      { name: 'Image checkpoint (SDXL)', ok: h.checkpoint },
    ];
  });

  ngOnInit(): void {
    void this.check();
  }

  async check(): Promise<void> {
    this.checking.set(true);
    this.health.set(await this.ai.health());
    this.checking.set(false);
  }
}
