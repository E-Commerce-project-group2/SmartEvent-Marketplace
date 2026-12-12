import { newestRequests } from '../../../cart/newest-requests';
import { Component, OnInit } from '@angular/core';
import { AuthService } from '../../../../../core/auth/auth.service';
import { RentalRecord, RentalService } from '../../rental.service';

@Component({
  selector: 'app-my-rentals',
  standalone: false,
  templateUrl: './my-rentals.component.html',
  styleUrls: ['./my-rentals.component.css'],
})
export class MyRentalsComponent implements OnInit {
  rentals: RentalRecord[] = [];
  /** RENT-08: the statuses found in the customer's rentals, for the filter list. */
  statuses: string[] = [];
  selectedStatus = '';
  /** RENT-08: text typed in the search box (rental number or equipment name). */
  searchText = '';
  loading = false;
  errorMessage = '';

  constructor(private auth: AuthService, private rentalService: RentalService) {}

  ngOnInit(): void {
    void this.loadRentals();
  }

  /** The rentals that match the chosen status AND the search text. */
  get visibleRentals(): RentalRecord[] {
    const search = this.searchText.trim().toLowerCase();

    return this.rentals.filter(rental => {
      // 1. the status filter
      if (this.selectedStatus && rental.status !== this.selectedStatus) return false;

      // 2. the search: look in the rental number and in the equipment name
      if (!search) return true;
      const text = (rental.rentalNumber + ' ' + rental.productSnapshot.name).toLowerCase();
      return text.includes(search);
    });
  }

  /** True when the search box or the status filter is in use. */
  get hasFilters(): boolean {
    return this.searchText.trim() !== '' || this.selectedStatus !== '';
  }

  clearFilters(): void {
    this.searchText = '';
    this.selectedStatus = '';
  }

  getReturnStatus(rental: RentalRecord): string {
    if (rental.delivery.actualReturnDate || rental.status === 'returned' || rental.status === 'completed') {
      return 'Returned';
    }

    if (rental.status === 'cancelled' || rental.status === 'rejected') {
      return 'No return required';
    }

    if (rental.status !== 'delivered') {
      return 'Awaiting handover';
    }

    const returnDate = rental.delivery.returnDate;
    if (returnDate) {
      const endOfReturnDay = new Date(returnDate.slice(0, 10) + 'T23:59:59.999');
      if (Date.now() > endOfReturnDay.getTime()) {
        return 'Overdue';
      }
    }

    return 'Awaiting return';
  }

  async loadRentals(): Promise<void> {
    const customerId = this.auth.user()?.id;
    if (!customerId || this.loading) return;

    this.loading = true;
    this.errorMessage = '';

    try {
      this.rentals = newestRequests(await this.rentalService.getByCustomer(customerId));
      this.statuses = [...new Set(this.rentals.map(rental => rental.status))].sort();
    } catch {
      this.errorMessage = 'Could not load your rentals. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
