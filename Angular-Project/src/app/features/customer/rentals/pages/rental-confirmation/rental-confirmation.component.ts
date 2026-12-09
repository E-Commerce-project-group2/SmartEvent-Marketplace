import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import { RentalService } from '../../rental.service';
import type { RentalRecord } from '../../rental.service';

@Component({
  selector: 'app-rental-confirmation',
  standalone: false,
  templateUrl: './rental-confirmation.component.html',
  styleUrls: ['./rental-confirmation.component.css'],
})
export class RentalConfirmationComponent implements OnInit {
  rental: RentalRecord | null = null;
  companyName = '';
  loading = false;
  errorMessage = '';

  constructor(
    private route: ActivatedRoute,
    private auth: AuthService,
    private rentals: RentalService,
    private companies: CompanyService,
  ) {}

  ngOnInit(): void {
    void this.loadConfirmation();
  }

  async loadConfirmation(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    const customerId = this.auth.user()?.id;
    if (!id || !customerId || this.loading) return;

    this.loading = true;
    this.errorMessage = '';

    try {
      this.rental = await this.rentals.getById(id, customerId);
      if (this.rental) {
        const company = await this.companies.getById(this.rental.companyId).catch(() => null);
        this.companyName = company?.name ?? 'Company details unavailable';
      }
    } catch {
      this.errorMessage = 'Could not load the rental confirmation. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
