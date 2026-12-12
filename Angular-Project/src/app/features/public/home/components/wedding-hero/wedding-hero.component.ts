import { AfterViewInit, Component, DestroyRef, ElementRef, NgZone, ViewChild, inject } from '@angular/core';
import { LanguageService } from '../../../../../core/i18n/language.service';

/**
 * The 3D "empty hall to wedding" film at the top of the home page. It is a ready-made page in
 * public/ensemble-wedding, shown in a frame. The frame never scrolls by itself: scrolling the home
 * page drives it, so the visitor has one scroll bar and continues straight into the next section.
 */
@Component({
  selector: 'app-wedding-hero',
  standalone: false,
  templateUrl: './wedding-hero.component.html',
  styleUrl: './wedding-hero.component.css',
})
export class WeddingHeroComponent implements AfterViewInit {
  @ViewChild('frame') private frame?: ElementRef<HTMLIFrameElement>;
  readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);
  private readonly destroy = inject(DestroyRef);

  /** A still picture for visitors who ask for less motion or have no WebGL 2. */
  readonly still = window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    !document.createElement('canvas').getContext('webgl2');

  private onScreen = true;

  get title(): string {
    return this.language.lang() === 'ar'
      ? 'Ensemble — من صالة فارغة إلى حفل زفاف'
      : 'Ensemble — From an empty hall to a wedding';
  }

  ngAfterViewInit(): void {
    const frame = this.frame?.nativeElement;
    if (!frame) return;
    const section = this.host.nativeElement.querySelector<HTMLElement>('.wedding-hero')!;
    const stage = section.querySelector<HTMLElement>('.wedding-stage')!;

    this.zone.runOutsideAngular(() => {
      let pending = 0;
      let resize: ResizeObserver | undefined;
      const stickyTop = () => parseFloat(getComputedStyle(stage).top) || 0;
      const travel = () => Math.max(1, section.offsetHeight - stage.offsetHeight);
      const sync = () => {
        pending = 0;
        const win = frame.contentWindow;
        const page = frame.contentDocument?.scrollingElement;
        if (!win || !page) return;
        const progress = Math.max(0, Math.min(1, (stickyTop() - section.getBoundingClientRect().top) / travel()));
        win.scrollTo(0, progress * (page.scrollHeight - page.clientHeight));
      };
      const requestSync = () => { pending ||= requestAnimationFrame(sync); };
      const pause = () => (frame.contentWindow as Window & { ensemblePause?: (paused: boolean) => void } | null)
        ?.ensemblePause?.(!this.onScreen);
      const onLoad = () => {
        const body = frame.contentDocument?.body;
        if (!body) return;
        resize?.disconnect();
        // The film gets its scroll length only after its models load.
        resize = new ResizeObserver(requestSync);
        resize.observe(body);
        pause();
        requestSync();
      };
      const onMessage = (event: MessageEvent) => {
        const index: unknown = event.data?.ensembleStage;
        if (event.source !== frame.contentWindow || event.origin !== location.origin || typeof index !== 'number') return;
        const starts = Array.from(frame.contentDocument!.querySelectorAll<HTMLElement>('#progress-ticks li'))
          .map(tick => parseFloat(tick.style.left) / 100);
        // Land in the middle of the chosen stage; the last one ends at the finished hall.
        const progress = index <= 0 ? 0 : index >= starts.length - 1 ? 1 : (starts[index] + starts[index + 1]) / 2;
        window.scrollTo({
          top: window.scrollY + section.getBoundingClientRect().top - stickyTop() + progress * travel(),
          behavior: 'smooth',
        });
      };
      const visibility = new IntersectionObserver(([entry]) => {
        this.onScreen = entry.isIntersecting;
        pause();
      });

      frame.addEventListener('load', onLoad);
      window.addEventListener('message', onMessage);
      window.addEventListener('scroll', requestSync, { passive: true });
      window.addEventListener('resize', requestSync);
      visibility.observe(section);
      // Touch devices get the lightest quality; others a medium one that stays easy on laptops.
      frame.src = '/ensemble-wedding/index.html?tier=' + (window.matchMedia('(pointer: coarse)').matches ? 'low' : 'medium');

      this.destroy.onDestroy(() => {
        frame.removeEventListener('load', onLoad);
        window.removeEventListener('message', onMessage);
        window.removeEventListener('scroll', requestSync);
        window.removeEventListener('resize', requestSync);
        cancelAnimationFrame(pending);
        visibility.disconnect();
        resize?.disconnect();
      });
    });
  }
}
