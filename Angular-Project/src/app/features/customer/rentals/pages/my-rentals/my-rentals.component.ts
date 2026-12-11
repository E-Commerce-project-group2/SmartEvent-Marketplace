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
  loading = false;
  errorMessage = '';

  constructor(private auth: AuthService, private rentalService: RentalService) {}

  ngOnInit(): void {
    void this.loadRentals();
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
    } catch {
      this.errorMessage = 'Could not load your rentals. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
