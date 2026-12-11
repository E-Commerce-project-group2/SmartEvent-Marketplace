import { Component, Input, OnChanges } from '@angular/core';
import { TranslateTextPipe } from '../../../core/i18n/i18n.pipes';

@Component({
  selector: 'ensemble-voice-player',
  standalone: true,
  imports: [TranslateTextPipe],
  template: `
    <div class="voice-player" role="group" [attr.aria-label]="label | tr">
      <audio #audio hidden preload="metadata" [src]="src"
        (loadedmetadata)="sync(audio)" (durationchange)="sync(audio)" (timeupdate)="sync(audio)"
        (play)="sync(audio)" (pause)="sync(audio)" (ended)="sync(audio)" (error)="failed = true"></audio>
      <button type="button" class="play-toggle" [disabled]="failed"
        [attr.aria-label]="(playing ? 'Pause recording' : 'Play recording') | tr" (click)="toggle(audio)">
        <span aria-hidden="true">{{ playing ? '❚❚' : '▶' }}</span>
      </button>
      <div class="voice-player-body">
        <span class="voice-player-label">{{ label | tr }}</span>
        @if (failed) {
          <span class="voice-player-time" role="status">{{ 'Unable to play this recording.' | tr }}</span>
        } @else {
          @if (duration > 0) {
            <input #position type="range" min="0" [max]="duration" step="0.1" [value]="elapsed"
              [style.--voice-progress]="(elapsed / duration * 100) + '%'"
              [attr.aria-label]="'Recording position' | tr" (input)="seek(audio, position.value)">
          }
          <span class="voice-player-time" dir="ltr">
            {{ formatTime(elapsed) }} @if (duration > 0) { / {{ formatTime(duration) }} }
          </span>
        }
      </div>
    </div>
  `,
  styles: [`
    :host{display:block;inline-size:min(100%,23rem);min-inline-size:0}
    .voice-player{
      display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:12px;
      padding:9px 13px;border:1px solid #c6a366;border-radius:14px;background:#111d35;color:#f7f4ed;
    }
    .play-toggle{
      display:grid;place-items:center;inline-size:44px;block-size:44px;padding:0;
      border:0;border-radius:50%;background:#d6b77e;color:#111d35;font:inherit;cursor:pointer;
    }
    .play-toggle:not(:disabled):hover{background:#f2d39b}
    .play-toggle:disabled{opacity:.6;cursor:default}
    .voice-player-body{display:grid;gap:3px;min-inline-size:0}
    .voice-player-label{font-size:.8rem;font-weight:700}
    .voice-player-time{font-size:.75rem;color:#eedab8;font-variant-numeric:tabular-nums}
    input[type="range"]{
      direction:ltr;appearance:none;inline-size:100%;block-size:18px;margin:0;padding:0;
      background:transparent;cursor:pointer;
    }
    input[type="range"]::-webkit-slider-runnable-track{
      height:3px;border-radius:6px;background:linear-gradient(to right,#d6b77e var(--voice-progress,0%),#526079 var(--voice-progress,0%));
    }
    input[type="range"]::-webkit-slider-thumb{
      appearance:none;width:12px;height:12px;margin-top:-4.5px;border-radius:50%;background:#f2d39b;
    }
    input[type="range"]::-moz-range-track{height:3px;border-radius:6px;background:#526079}
    input[type="range"]::-moz-range-progress{height:3px;border-radius:6px;background:#d6b77e}
    input[type="range"]::-moz-range-thumb{width:12px;height:12px;border:0;border-radius:50%;background:#f2d39b}
    :is(button,input):focus-visible{outline:2px solid #f2d39b;outline-offset:3px}
  `],
})
export class VoiceCommentPlayerComponent implements OnChanges {
  @Input({ required: true }) src = '';
  @Input() label = 'Voice comment';
  elapsed = 0;
  duration = 0;
  playing = false;
  failed = false;

  ngOnChanges(): void {
    this.elapsed = 0;
    this.duration = 0;
    this.playing = false;
    this.failed = false;
  }

  async toggle(audio: HTMLAudioElement): Promise<void> {
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      await audio.play();
    } catch {
      this.failed = true;
    }
  }

  sync(audio: HTMLAudioElement): void {
    this.elapsed = audio.currentTime;
    this.duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    this.playing = !audio.paused && !audio.ended;
  }

  seek(audio: HTMLAudioElement, position: string): void {
    audio.currentTime = Number(position);
    this.sync(audio);
  }

  formatTime(seconds: number): string {
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
  }
}
