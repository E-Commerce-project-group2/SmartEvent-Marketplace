import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ServiceCatalogService } from '../../../../../core/services/service-catalog.service';
import type { ServiceRecord } from '../../../../../core/models/service.model';

@Component({
  selector: 'app-catering-details',
  standalone: false,
  templateUrl: './catering-details.component.html',
  styleUrls: ['./catering-details.component.css'],
})
export class CateringDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly catalog = inject(ServiceCatalogService);
  catering: ServiceRecord | null = null;

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      const record = await this.catalog.getById(id);
      this.catering = record?.serviceType === 'catering' ? record : null;
    }
  }
}
