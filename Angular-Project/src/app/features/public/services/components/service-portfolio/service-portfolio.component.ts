import { Component, HostListener, Input } from '@angular/core';
import type { ServiceRecord } from '../../../../../core/models/service.model';

type PortfolioItem = NonNullable<ServiceRecord['portfolio']>[number];

/**
 * A service's work portfolio on the public service page: a photo grid and a full-screen viewer.
 * Split out of ServiceDetailsComponent (SERV-03) so each component's styles stay under the 8 kB budget.
 */
@Component({
  selector: 'app-service-portfolio',
  standalone: false,
  templateUrl: './service-portfolio.component.html',
  styleUrls: ['./service-portfolio.component.css'],
})
export class ServicePortfolioComponent {
  @Input() portfolio: PortfolioItem[] = [];
  /** Picture shown when a portfolio image cannot load (the page's own fallback for this service type). */
  @Input() fallbackImage = '';
  activePortfolioItem: PortfolioItem | null = null;
  activePortfolioIndex = 0;

  openPortfolioImage(item: PortfolioItem): void {
    this.activePortfolioIndex = Math.max(0, this.portfolio.findIndex((photo) => photo.id === item.id));
    this.activePortfolioItem = item;
  }

  closePortfolioImage(): void {
    this.activePortfolioItem = null;
  }

  movePortfolioImage(direction: number): void {
    if (this.portfolio.length < 2) return;
    this.activePortfolioIndex = (this.activePortfolioIndex + direction + this.portfolio.length) % this.portfolio.length;
    this.activePortfolioItem = this.portfolio[this.activePortfolioIndex];
  }

  @HostListener('document:keydown.escape')
  closePortfolioImageOnEscape(): void {
    this.closePortfolioImage();
  }

  useFallback(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    if (this.fallbackImage) image.src = this.fallbackImage;
  }
}
