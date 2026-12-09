import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import { RentalService, canCancelRental } from '../../rental.service';
import type { RentalRecord } from '../../rental.service';
import { availableQuantity, rentalCost, rentalDays } from '../../rental-estimate';
import { returnDateInJordan } from '../../rental-return-settlement';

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
  extensionEnd = '';
  checkingExtension = false;
  extensionMessage = '';
  extensionPrice: number | null = null;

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

  get canPreviewExtension(): boolean {
    const rental = this.rental;
    return !!rental && ['approved', 'delivered'].includes(rental.status) &&
      !rental.delivery.actualReturnDate && rental.period.endDate >= returnDateInJordan();
  }

  changeExtensionDate(value: string): void {
    this.extensionEnd = value;
    this.extensionMessage = '';
    this.extensionPrice = null;
  }

  async previewExtension(): Promise<void> {
    const rental = this.rental;
    if (!rental || !this.canPreviewExtension || this.checkingExtension) return;

    const end = this.extensionEnd;
    this.changeExtensionDate(end);
    const days = rentalDays(rental.period.endDate, end);
    if (!Number.isInteger(days) || days < 1) {
      this.extensionMessage = 'Choose a date after the current rental end date.';
      return;
    }

    this.checkingExtension = true;
    try {
      const product = await this.rentalService.getRentalProduct(rental.productId, false);
      if (!product?.rental || product.companyId !== rental.companyId ||
          product.status !== 'published' || product.offerType === 'sale') {
        this.extensionMessage = 'This equipment is unavailable for an extension.';
        return;
      }

      const totalDays = rentalDays(rental.period.startDate, end);
      if (!Number.isInteger(totalDays) || totalDays > product.rental.maxDays) {
        this.extensionMessage = 'The extended rental exceeds the maximum rental period.';
        return;
      }

      const reservations = await this.rentalService.getByProduct(rental.productId);
      if (this.rental !== rental || !this.canPreviewExtension) return;
      const quantity = availableQuantity(product.stock.forRent, reservations, rental.period.endDate, end);
      if (quantity < rental.quantity) {
        this.extensionMessage = 'The full rental quantity is unavailable for those dates.';
        return;
      }

      this.extensionPrice = rentalCost(product.rental, days, rental.quantity, false).subtotal;
    } catch {
      this.extensionMessage = 'Could not check the extension. Please try again.';
    } finally {
      this.checkingExtension = false;
    }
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
