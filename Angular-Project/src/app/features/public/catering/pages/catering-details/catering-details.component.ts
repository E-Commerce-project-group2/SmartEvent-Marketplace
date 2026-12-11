import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CompanyService } from '../../../../../core/data/company.service';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord } from '../../../../../core/models/service.model';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import { LanguageService } from '../../../../../core/i18n/language.service';
import { categoryServiceImage, serviceCardImage, serviceGalleryImages } from '../../../services/service-images';

@Component({
  selector: 'app-catering-details',
  standalone: false,
  templateUrl: './catering-details.component.html',
  styleUrls: ['./catering-details.component.css'],
})
export class CateringDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly companies = inject(CompanyService);
  private readonly language = inject(LanguageService);
  catering: ServiceRecord | null = null;
  provider: CompanyRecord | null = null;

  get coverImage(): { url: string; alt: string } | null {
    return this.catering ? serviceCardImage(this.catering, 'food-catering') : null;
  }

  get galleryImages(): { url: string; alt: string }[] {
    return serviceGalleryImages(this.catering, 'food-catering').slice(1);
  }

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      const record = await this.catalog.getById(id);
      this.catering = record?.serviceType === 'catering' ? record : null;
      if (this.catering) {
        const provider = await this.companies.getById(this.catering.companyId);
        this.provider = provider?.status === 'approved' ? provider : null;
      }
    }
  }

  useFallback(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    image.onerror = null;
    image.src = categoryServiceImage({ serviceType: 'catering', categoryId: this.catering?.categoryId ?? '2' }, 'food-catering');
  }

  ratingCountLabel(count: number): string {
    if (this.language.lang() === 'ar') return `${count} ${count === 1 ? 'تقييم' : 'تقييمات'}`;
    return `${count} ${count === 1 ? 'rating' : 'ratings'}`;
  }
}
