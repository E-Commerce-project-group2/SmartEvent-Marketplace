import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { BookingService } from '../../../core/services/booking.service';
import { BookingAvailabilityService } from '../../../core/services/booking-availability.service';
import { ServiceCatalogService } from '../../../core/services/service-catalog.service';
import { bookingEventLink } from '../../../core/services/booking-event-links';
import { readOptionalEventId } from '../../../features/public/services/services-event-links';
import { cateringMenuSelectionSatisfied } from '../../../core/services/service-form-rules';
import { ServiceCartService } from '../../../core/integration/service-cart.service';
import { SharedModule } from '../../../shared/shared.module';
import { AddToEventModule } from '../../../features/customer/events/components/add-to-event/add-to-event.module';
import type { ServiceRecord } from '../../../core/models/service.model';

@Component({
  selector: 'app-dana-booking-request-form',
  standalone: true,
  imports: [SharedModule, AddToEventModule],
  templateUrl: './booking-request-form.component.html',
  styleUrls: ['./booking-request-form.component.css'],
})
export class BookingRequestFormComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly bookings = inject(BookingService);
  private readonly bookingAvailability = inject(BookingAvailabilityService);
  service: ServiceRecord | null = null;
  loading = true;
  submitting = false;
  error = '';
  eventType = '';
  eventDate = '';
  startTime = '';
  endTime = '';
  guests = 1;
  locationAddress = '';
  locationCity = '';
  notes = '';
  eventId: string | null = null;
  selectedPackageId = '';
  selectedMenuIds: string[] = [];
  readonly minDate = this.toLocalDate(new Date());
  private readonly serviceCart = inject(ServiceCartService);
  cartMessage = '';

  /** CART-07: keep this request in the cart and send it later with other services (still request only, no payment). */
  async addToCart(): Promise<void> {
    const user = this.auth.user();
    if (!this.service || !this.canSubmit) return;
    if (!user?.id) { this.error = 'Sign in before adding a service to the cart.'; return; }
    this.submitting = true;
    this.error = '';
    this.cartMessage = '';
    try {
      await this.serviceCart.add({
        serviceId: this.service.id, packageId: this.selectedPackageId || null, menuItemIds: [...this.selectedMenuIds],
        eventType: this.eventType, schedule: { date: this.eventDate, startTime: this.startTime, endTime: this.endTime },
        guests: Number(this.guests), location: { address: this.locationAddress, city: this.locationCity }, notes: this.notes, eventId: this.eventId,
      });
      this.cartMessage = 'Added to your cart.';
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'The service could not be added to the cart.';
    } finally {
      this.submitting = false;
    }
  }
  async ngOnInit(): Promise<void> {
    this.eventId = readOptionalEventId(this.route.snapshot.queryParamMap.get('eventId'));
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) { this.error = 'Could not identify the requested service.'; this.loading = false; return; }
    try {
      this.service = await this.catalog.getById(id);
    } catch {
      // A network or server failure is not "unavailable": say so and stop the loading state.
      this.service = null;
      this.error = 'The service could not be loaded. Please try again.';
      this.loading = false;
      return;
    }
    if (!this.service) this.error = 'Service unavailable per booking.';
    else {
      this.guests = this.service.catering?.minGuests ?? this.service.venue?.capacity.min ?? 1;
      this.locationAddress = this.service.venue?.address ?? '';
      this.locationCity = this.service.venue?.city ?? this.service.coverage.cities[0] ?? '';
    }
    this.loading = false;
  }

  get selectedPackage() { return this.service?.packages.find((item) => item.id === this.selectedPackageId); }
  get cateringMenu() { return this.service?.catering?.menu ?? []; }
  get durationHours(): number {
    if (!this.startTime || !this.endTime) return 0;
    const [sh, sm] = this.startTime.split(':').map(Number);
    const [eh, em] = this.endTime.split(':').map(Number);
    return Math.max(0, (eh * 60 + em - sh * 60 - sm) / 60);
  }
  get total(): number {
    if (!this.service) return 0;
    if (this.selectedPackage) return this.service.pricing.model === 'per_person' ? this.selectedPackage.price * this.guests : this.selectedPackage.price;
    if (this.service.pricing.model === 'per_person') return this.service.pricing.amount * this.guests;
    if (this.service.pricing.model === 'per_hour') return this.service.pricing.amount * this.durationHours;
    return this.service.pricing.amount;
  }
  get minGuests(): number { return this.service?.catering?.minGuests ?? this.service?.venue?.capacity.min ?? 1; }
  get maxGuests(): number | null { return this.service?.catering?.maxGuests ?? this.service?.venue?.capacity.max ?? null; }
  get guestCountWithinCapacity(): boolean {
    return Number.isInteger(Number(this.guests)) && this.guests >= this.minGuests && (!this.maxGuests || this.guests <= this.maxGuests);
  }
  get menuSelectionSatisfied(): boolean {
    return cateringMenuSelectionSatisfied(this.cateringMenu, this.selectedMenuIds);
  }
  get detailsRoute(): string {
    return this.service?.serviceType === 'venue' ? '/venues' : this.service?.serviceType === 'catering' ? '/catering' : '/services';
  }
  get canSubmit(): boolean {
    return !!this.service && !!this.eventType.trim() && !!this.eventDate && this.eventDate >= this.minDate && !!this.startTime && !!this.endTime
      && this.durationHours > 0 && this.guestCountWithinCapacity
      && !!this.locationAddress.trim() && !!this.locationCity.trim() && this.menuSelectionSatisfied && this.total > 0 && !this.submitting;
  }

  async submit(): Promise<void> {
    const user = this.auth.user();
    if (!this.service || !this.canSubmit) return;
    if (!user?.id) { this.error = 'Sign in before sending a booking request.'; return; }
    this.submitting = true;
    this.error = '';
    try {
      const availability = await this.bookingAvailability.check(this.service, {
        date: this.eventDate,
        startTime: this.startTime,
        endTime: this.endTime,
        guests: this.guests,
      });
      if (!availability.available) {
        this.error = availability.reason;
        return;
      }
      await this.bookings.create({
        customerId: user.id, companyId: this.service.companyId, serviceId: this.service.id,
        serviceType: this.service.serviceType, serviceSnapshot: { name: this.service.name }, eventType: this.eventType,
        ...bookingEventLink(this.eventId),
        schedule: { date: this.eventDate, startTime: this.startTime, endTime: this.endTime }, guests: this.guests,
        package: this.selectedPackage ? { id: this.selectedPackage.id, name: this.selectedPackage.name } : { id: '', name: 'No package' },
        menuSelection: this.service.catering?.menu.filter((item) => this.selectedMenuIds.includes(item.id)).map((item) => ({ menuItemId: item.id, name: item.name, pricePerPerson: item.pricePerPerson })) ?? [],
        location: { address: this.locationAddress.trim(), city: this.locationCity.trim() }, notes: this.notes.trim(),
        pricing: { base: this.total, extras: [], total: this.total, currency: this.service.pricing.currency },
        status: 'pending', paymentId: null,
      });
      await this.router.navigateByUrl('/services/my-bookings');
    } catch {
      this.error = 'Could not verify availability or send the request. Check your connection and try again.';
    } finally {
      this.submitting = false;
    }
  }

  private toLocalDate(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
}
