import { AfterViewInit, Component, ElementRef, EventEmitter, Output, ViewChild } from '@angular/core';
import { SharedModule } from '../../../shared/shared.module';
import type { SignatureDrawing } from './drawn-signature';

/**
 * A canvas the signer draws on with a mouse, pen or finger. It emits the PNG picture and how many points were drawn.
 * Only the still picture leaves this component: no speed, pressure or timing (see drawn-signature.ts).
 */
@Component({
  selector: 'app-signature-pad',
  standalone: true,
  imports: [SharedModule],
  template: `
    <div class="signature-pad">
      <canvas #canvas width="400" height="140" role="img" [attr.aria-label]="'ui.sig-pad-label' | t"
        (pointerdown)="start($event)" (pointermove)="move($event)" (pointerup)="end()" (pointerleave)="end()" (pointercancel)="end()"></canvas>
      <button type="button" class="btn btn-secondary btn-sm" (click)="clear()">{{ 'ui.sig-clear' | t }}</button>
    </div>
  `,
  styles: [`
    .signature-pad { display: flex; flex-direction: column; align-items: flex-start; gap: .5rem; }
    canvas { width: 100%; max-width: 400px; aspect-ratio: 400 / 140; border: 1px dashed #888; border-radius: 6px; background: #fff; touch-action: none; cursor: crosshair; }
  `],
})
export class SignaturePadComponent implements AfterViewInit {
  @ViewChild('canvas', { static: true }) private readonly canvasRef!: ElementRef<HTMLCanvasElement>;
  @Output() readonly changed = new EventEmitter<SignatureDrawing>();
  private ctx: CanvasRenderingContext2D | null = null;
  private drawing = false;
  private points = 0;

  ngAfterViewInit(): void {
    this.ctx = this.canvasRef.nativeElement.getContext('2d');
    if (this.ctx) {
      this.ctx.lineWidth = 2.5;
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.strokeStyle = '#111';
    }
  }

  /** Pointer position in canvas pixels (the canvas is scaled by CSS). */
  private at(e: PointerEvent): { x: number; y: number } {
    const canvas = this.canvasRef.nativeElement;
    const box = canvas.getBoundingClientRect();
    return { x: ((e.clientX - box.left) * canvas.width) / box.width, y: ((e.clientY - box.top) * canvas.height) / box.height };
  }

  start(e: PointerEvent): void {
    if (!this.ctx) return;
    e.preventDefault();
    this.canvasRef.nativeElement.setPointerCapture?.(e.pointerId);
    const p = this.at(e);
    this.drawing = true;
    this.ctx.beginPath();
    this.ctx.moveTo(p.x, p.y);
    this.points++;
  }

  move(e: PointerEvent): void {
    if (!this.drawing || !this.ctx) return;
    const p = this.at(e);
    this.ctx.lineTo(p.x, p.y);
    this.ctx.stroke();
    this.points++;
  }

  end(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.changed.emit({ image: this.canvasRef.nativeElement.toDataURL('image/png'), points: this.points });
  }

  clear(): void {
    const canvas = this.canvasRef.nativeElement;
    this.ctx?.clearRect(0, 0, canvas.width, canvas.height);
    this.points = 0;
    this.changed.emit({ image: '', points: 0 });
  }
}
