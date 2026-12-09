import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import { RentalService, canCancelRental } from '../../rental.service';
import type { RentalRecord } from '../../rental.service';

@Component({
  selector: 'app-rental-order-details',
  standalone: false,
  templateUrl: './rental-order-details.component.html',
  styleUrls: ['./rental-order-details.component.css'],
})
export class RentalOrderDetailsComponent implements OnInit {
  rental: RentalRecord | null = null;
  company: CompanyRecord | null = null;
  loading = false;
  errorMessage = '';
  actionError = '';
  confirmCancellation = false;
  cancelling = false;

  constructor(
    private route: ActivatedRoute,
    private auth: AuthService,
    private rentalService: RentalService,
    private companyService: CompanyService,
  ) {}

  ngOnInit(): void {
    void this.loadDetails();
  }

  get cancellationAvailable(): boolean {
    return !!this.rental && canCancelRental(this.rental);
  }

  async cancelRental(): Promise<void> {
    const customerId = this.auth.user()?.id;
    if (!this.rental || !customerId || this.cancelling) return;

    this.confirmCancellation = false;
    this.cancelling = true;
    this.actionError = '';
    try {
      this.rental = await this.rentalService.cancelByCustomer(this.rental.id, customerId);
    } catch (error) {
      this.actionError = error instanceof Error ? error.message : 'Could not cancel this rental. Please try again.';
    } finally {
      this.cancelling = false;
    }
  }

  async loadDetails(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    const customerId = this.auth.user()?.id;
    if (!id || !customerId || this.loading) return;

    this.loading = true;
    this.errorMessage = '';

    try {
      this.rental = await this.rentalService.getById(id, customerId);
      this.company = this.rental
        ? await this.companyService.getById(this.rental.companyId).catch(() => null)
        : null;
    } catch {
      this.errorMessage = 'Could not load this rental. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
