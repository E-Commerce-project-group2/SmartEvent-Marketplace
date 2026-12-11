import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { BookingService } from '../../../core/services/booking.service';
import { BookingAvailabilityService } from '../../../core/services/booking-availability.service';
import { ServiceCatalogService } from '../../../core/services/service-catalog.service';
import { bookingEventLink } from '../../../core/services/booking-event-links';
import { readOptionalEventId } from '../../../features/public/services/services-event-links';
import { cateringMenuSelectionSatisfied } from '../../../core/services/service-form-rules';
import { ServiceCartService } from '../../../core/integration/service-cart.service';
import { QuoteRequestService } from '../../../features/customer/events/services/quote-request.service';
import { bookingDraftFromQuote, quoteCommitment } from '../../../core/integration/quote-fulfillment';
import { EventService } from '../../../features/customer/events/services/event.service';
import type { QuoteRequest, SupplierQuote } from '../../../features/customer/events/models/quote-request.model';
import type { EventModel } from '../../../features/customer/events/models/event.model';
import type { BookingSchedule } from '../../../core/models/booking.model';
import { SharedModule } from '../../../shared/shared.module';
import { AddToEventModule } from '../../../features/customer/events/components/add-to-event/add-to-event.module';
import type { ServiceRecord } from '../../../core/models/service.model';
import { formatTimeForDisplay } from '../utils/time-display';

interface AcceptedQuoteFulfillment {
  serviceId: string;
  packageId: string | null;
  eventType: string;
  schedule: BookingSchedule;
  guests: number;
  location: { address: string; city: string };
  notes?: string;
}

type BookingQuote = SupplierQuote & { fulfillment?: AcceptedQuoteFulfillment };

interface BookingCalendarDay {
  date: string;
  day: number;
  inCurrentMonth: boolean;
  blocked: boolean;
  disabled: boolean;
  selected: boolean;
}

@Component({
  selector: 'app-dana-booking-request-form',
  standalone: true,
  imports: [SharedModule, AddToEventModule],
  templateUrl: './booking-request-form.component.html',
  styleUrls: ['./booking-request-form.component.css', './booking-menu-selection.component.css'],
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
  acceptedQuote: BookingQuote | null = null;
  quoteError = '';
  quoteRequestId = '';
  private acceptedQuoteId = '';
  selectedEvent: EventModel | null = null;
  eventDetailsLoading = false;
  eventDetailsError = '';
  private eventLoadVersion = 0;
  calendarOpen = false;
  calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  readonly calendarWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  formatTime(time: string | null | undefined): string { return formatTimeForDisplay(time); }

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
    this.quoteRequestId = this.route.snapshot.queryParamMap.get('rfqId')?.trim() ?? '';
    this.acceptedQuoteId = this.route.snapshot.queryParamMap.get('acceptedQuoteId')?.trim() ?? '';
    if (!!this.quoteRequestId !== !!this.acceptedQuoteId) {
      this.quoteError = 'This accepted offer link is incomplete. Return to the event and open the accepted offer again.';
    }
    if (this.quoteRequestId && !this.eventId) {
      this.quoteError = 'This accepted offer is missing its event link. Return to the event and reopen the offer.';
    }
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
      if (this.quoteRequestId && !this.quoteError) await this.prepareAcceptedQuote();
      if (this.eventId) await this.loadSelectedEvent(this.eventId, !this.quoteRequestId);
    }
    this.loading = false;
  }

  get selectedPackage() { return this.service?.packages.find((item) => item.id === this.selectedPackageId); }
  get eventLinked(): boolean { return !!this.eventId; }
  get calendarMonthLabel(): string {
    return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(this.calendarMonth);
  }
  get earliestBookableDate(): string {
    const earliest = new Date();
    earliest.setHours(0, 0, 0, 0);
    earliest.setDate(earliest.getDate() + Math.max(0, this.service?.availability.leadTimeDays ?? 0));
    return this.toLocalDate(earliest);
  }
  get calendarDays(): BookingCalendarDay[] {
    const first = new Date(this.calendarMonth.getFullYear(), this.calendarMonth.getMonth(), 1);
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const isoDate = this.toLocalDate(date);
      const blocked = this.service?.availability.blockedDates.includes(isoDate) ?? false;
      return {
        date: isoDate,
        day: date.getDate(),
        inCurrentMonth: date.getMonth() === this.calendarMonth.getMonth(),
        blocked,
        disabled: blocked || isoDate < this.earliestBookableDate,
        selected: isoDate === this.eventDate,
      };
    });
  }
  get cateringMenu() { return this.service?.catering?.menu ?? []; }
  get durationHours(): number {
    if (!this.startTime || !this.endTime) return 0;
    const start = this.minutesFromTime(this.startTime);
    const end = this.minutesFromTime(this.endTime);
    if (start === null || end === null || start >= end) return 0;
    return (end - start) / 60;
  }
  get currentTime(): string {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
  get sameDayTimeIsFuture(): boolean {
    return this.eventDate !== this.minDate || (this.minutesFromTime(this.startTime) ?? -1) > (this.minutesFromTime(this.currentTime) ?? 0);
  }
  get total(): number {
    if (!this.service) return 0;
    if (this.selectedPackage) return this.service.pricing.model === 'per_person' ? this.selectedPackage.price * Number(this.guests ?? 0) : this.selectedPackage.price;
    if (this.service.pricing.model === 'per_person') return this.service.pricing.amount * Number(this.guests ?? 0);
    if (this.service.pricing.model === 'per_hour') return this.service.pricing.amount * this.durationHours;
    return this.service.pricing.amount;
  }
  get acceptedQuoteTotal(): number {
    return this.acceptedQuote ? quoteCommitment(this.acceptedQuote) : 0;
  }
  get payableTotal(): number { return this.acceptedQuote ? this.acceptedQuoteTotal : this.total; }
  get acceptedQuoteSubtotal(): number {
    return this.roundMoney(this.acceptedQuote?.items.reduce((sum, item) => sum + item.subtotal, 0) ?? 0);
  }
  get acceptedQuoteDeliveryFee(): number {
    return this.roundMoney(this.acceptedQuote?.deliveryFee ?? 0);
  }
  get minGuests(): number { return this.service?.catering?.minGuests ?? this.service?.venue?.capacity.min ?? 1; }
  get maxGuests(): number | null { return this.service?.catering?.maxGuests ?? this.service?.venue?.capacity.max ?? null; }
  get guestCountWithinCapacity(): boolean {
    return this.guests !== null && Number.isInteger(this.guests) && this.guests >= this.minGuests && (!this.maxGuests || this.guests <= this.maxGuests);
  }
  get menuSelectionSatisfied(): boolean {
    return cateringMenuSelectionSatisfied(this.cateringMenu, this.selectedMenuIds);
  }
  toggleMenuItem(itemId: string, checked: boolean): void {
    const selected = new Set(this.selectedMenuIds);
    if (checked) selected.add(itemId); else selected.delete(itemId);
    this.selectedMenuIds = [...selected];
  }
  get detailsRoute(): string {
    return this.service?.serviceType === 'venue' ? '/venues' : this.service?.serviceType === 'catering' ? '/catering' : '/services';
  }
  get canSubmit(): boolean {
    return !!this.service && !this.quoteError && !this.eventDetailsLoading && (!this.eventId || !!this.selectedEvent) && (!this.quoteRequestId || !!this.acceptedQuote) && !!this.eventType.trim() && !!this.eventDate && this.eventDate >= this.minDate && !!this.startTime && !!this.endTime && this.sameDayTimeIsFuture
      && this.durationHours > 0 && this.guestCountWithinCapacity
      && !!this.locationAddress.trim() && !!this.locationCity.trim() && this.menuSelectionSatisfied && this.payableTotal > 0 && !this.submitting;
  }

  async submit(): Promise<void> {
    const user = this.auth.user();
    if (!this.service || !this.canSubmit) return;
    if (!user?.id) { this.error = 'Sign in before sending a booking request.'; return; }
    this.submitting = true;
    this.error = '';
    try {
      // Re-read the accepted offer immediately before booking so a changed/replaced award is rejected.
      if (this.quoteRequestId && !(await this.acceptedQuoteIsStillCurrent(user.id))) {
        this.quoteError = 'This accepted offer changed after you opened it. Refresh the event’s quote page and try again.';
        return;
      }
      if (!this.quoteRequestId && this.eventId && !(await this.eventSelectionIsCurrent(user.id))) return;
      const availability = await this.bookingAvailability.check(this.service, {
        date: this.eventDate,
        startTime: this.startTime,
        endTime: this.endTime,
        guests: Number(this.guests),
      });
      if (!availability.available) {
        const timeUnavailable = /during that time|unavailable on this date|opening hours|lead time/i.test(availability.reason);
        this.error = this.eventId && this.selectedEvent && timeUnavailable
          ? `Your event “${this.selectedEvent.name}” is scheduled for ${this.eventDate}, ${formatTimeForDisplay(this.startTime)}–${formatTimeForDisplay(this.endTime)}, when this provider is unavailable: ${availability.reason} The event time is read-only here. Edit it in My Events → Edit, or choose a provider available at that time. No booking was sent.`
          : availability.reason;
        return;
      }
      // Availability checks can take time. Re-read the linked event at the last
      // point before creation so a date/time edit during that check is rejected.
      if (!this.quoteRequestId && this.eventId && !(await this.eventSelectionIsCurrent(user.id))) return;
      const booking = {
        customerId: user.id, companyId: this.service.companyId, serviceId: this.service.id,
        serviceType: this.service.serviceType, serviceSnapshot: { name: this.service.name }, eventType: this.eventType,
        ...bookingEventLink(this.eventId),
        ...(this.acceptedQuote ? { rfqId: this.quoteRequestId, acceptedQuoteId: this.acceptedQuote.id, acceptedQuoteVersion: this.acceptedQuote.version } : {}),
        schedule: { date: this.eventDate, startTime: this.startTime, endTime: this.endTime }, guests: Number(this.guests),
        package: this.selectedPackage ? { id: this.selectedPackage.id, name: this.selectedPackage.name } : { id: '', name: 'No package' },
        menuSelection: this.service.catering?.menu.filter((item) => this.selectedMenuIds.includes(item.id)).map((item) => ({ menuItemId: item.id, name: item.name, pricePerPerson: item.pricePerPerson })) ?? [],
        location: { address: this.locationAddress.trim(), city: this.locationCity.trim() }, notes: this.notes.trim(),
        pricing: {
          base: this.acceptedQuote ? this.acceptedQuoteSubtotal : this.total,
          extras: this.acceptedQuoteDeliveryFee > 0 ? [{ name: 'Delivery', price: this.acceptedQuoteDeliveryFee }] : [],
          total: this.acceptedQuote ? this.acceptedQuoteTotal : this.total,
          currency: this.acceptedQuote?.currency ?? this.service.pricing.currency,
        },
        status: 'pending', paymentId: null,
      };
      if (this.acceptedQuote && this.service) {
        const quoteBooking = bookingDraftFromQuote({
          id: this.quoteRequestId,
          eventId: this.eventId!,
          customerId: user.id,
          acceptedQuoteId: this.acceptedQuote.id,
        }, this.acceptedQuote, this.service);
        await this.bookings.createFromAcceptedQuote({
          ...quoteBooking,
          package: quoteBooking.package.id ? quoteBooking.package : { id: '', name: 'No package' },
        });
      }
      else await this.bookings.create(booking);
      await this.router.navigateByUrl('/services/my-bookings');
    } catch {
      this.error = 'Could not verify availability or send the request. Check your connection and try again.';
    } finally {
      this.submitting = false;
    }
  }

  async onEventSelectionChanged(eventId: string | null): Promise<void> {
    // Invalidate any in-flight event read when the customer selects another
    // event or No event, so an older response cannot restore stale details.
    this.eventLoadVersion += 1;
    this.eventId = eventId;
    this.selectedEvent = null;
    this.eventDetailsError = '';
    if (!eventId) {
      this.eventDetailsLoading = false;
      this.calendarOpen = false;
      return;
    }
    await this.loadSelectedEvent(eventId, !this.quoteRequestId);
  }

  changeCalendarMonth(amount: number): void {
    this.calendarMonth = new Date(this.calendarMonth.getFullYear(), this.calendarMonth.getMonth() + amount, 1);
  }

  selectCalendarDate(day: BookingCalendarDay): void {
    if (day.disabled || !day.inCurrentMonth) return;
    this.eventDate = day.date;
    this.calendarOpen = false;
  }

  calendarDateLabel(day: BookingCalendarDay): string {
    if (day.blocked) return `${day.date} — unavailable; blocked by the provider`;
    if (day.disabled) return `${day.date} — unavailable; outside the booking window`;
    return `${day.date}${day.selected ? ' — selected' : ''}`;
  }

  private async loadSelectedEvent(eventId: string, copyToBookingFields: boolean): Promise<void> {
    const request = ++this.eventLoadVersion;
    this.eventDetailsLoading = true;
    this.eventDetailsError = '';
    try {
      await this.auth.whenReady();
      const user = this.auth.user();
      if (user?.role !== 'customer') throw new Error('Sign in as the event owner to use this event.');
      const event = await firstValueFrom(this.events.getEvent(eventId));
      if (request !== this.eventLoadVersion) return;
      if (event.id !== eventId || event.userId !== user.id) throw new Error('This event is not available to your account. Choose another event or No event.');
      this.selectedEvent = event;
      if (copyToBookingFields) this.copyEventToForm(event);
    } catch (error) {
      if (request !== this.eventLoadVersion) return;
      this.selectedEvent = null;
      this.eventDetailsError = error instanceof Error ? error.message : 'Could not load the selected event. Try again or choose No event.';
    } finally {
      if (request === this.eventLoadVersion) this.eventDetailsLoading = false;
    }
  }

  private copyEventToForm(event: EventModel): void {
    this.eventType = event.type;
    this.eventDate = event.date;
    this.startTime = event.startTime;
    this.endTime = event.endTime;
    this.guests = event.attendees;
    this.locationAddress = event.venue.address.trim();
    const addressParts = event.venue.address.split(',').map((part) => part.trim()).filter(Boolean);
    this.locationCity = addressParts.length > 1 ? addressParts[addressParts.length - 1] : this.locationCity;
  }

  private async eventSelectionIsCurrent(customerId: string): Promise<boolean> {
    if (!this.eventId) return true;
    try {
      const current = await firstValueFrom(this.events.getEvent(this.eventId));
      const selected = this.selectedEvent;
      if (!selected || current.userId !== customerId || current.id !== this.eventId) {
        this.error = 'Could not verify this event. Choose one of your events or select No event, then try again.';
        return false;
      }
      const sameSchedule = current.date === this.eventDate && current.startTime === this.startTime && current.endTime === this.endTime
        && current.date === selected.date && current.startTime === selected.startTime && current.endTime === selected.endTime;
      const sameDetails = sameSchedule && current.type === this.eventType && current.attendees === Number(this.guests)
        && current.venue.address.trim() === this.locationAddress.trim()
        && current.type === selected.type && current.attendees === selected.attendees
        && current.venue.address === selected.venue.address;
      if (!sameDetails) {
        this.error = 'This event changed after you opened the form. Refresh and review the updated details before sending. To edit it, open My Events → Edit.';
        return false;
      }
      this.selectedEvent = current;
      return true;
    } catch {
      this.error = 'Could not refresh this event before booking. Check your connection and try again; no request was sent.';
      return false;
    }
  }

  private async prepareAcceptedQuote(): Promise<void> {
    const user = this.auth.user();
    if (!user?.id || !this.eventId) return;
    try {
      const [requests, event] = await Promise.all([
        firstValueFrom(this.quoteRequests.list(this.eventId, user.id)),
        firstValueFrom(this.events.getEvent(this.eventId)),
      ]);
      const request = requests.find((item) => item.id === this.quoteRequestId);
      if (!request || request.customerId !== user.id || request.eventId !== this.eventId || event.id !== this.eventId || event.userId !== user.id) {
        this.quoteError = 'This offer is not linked to an event owned by your account. No booking was created.';
        return;
      }
      const quote = request.quotes?.find((item) => item.id === this.acceptedQuoteId) as BookingQuote | undefined;
      if (request.status !== 'awarded' || request.acceptedQuoteId !== this.acceptedQuoteId || !quote || quote.rfqId !== request.id
        || !request.supplierIds.includes(quote.companyId) || !Number.isInteger(quote.version) || quote.version < 1
        || request.quotes.some((other) => other.companyId === quote.companyId && other.version > quote.version)) {
        this.quoteError = 'This quote is no longer the accepted version. Refresh the event’s quote page and open the current accepted offer.';
        return;
      }
      const fulfillment = quote.fulfillment;
      if (this.service?.status !== 'published' || !fulfillment || fulfillment.serviceId !== this.service?.id || quote.companyId !== this.service?.companyId
        || !fulfillment.eventType?.trim() || !fulfillment.schedule?.date || !fulfillment.schedule?.startTime || !fulfillment.schedule?.endTime
        || !Number.isInteger(fulfillment.guests) || fulfillment.guests < 1 || !fulfillment.location?.address?.trim() || !fulfillment.location?.city?.trim()
        || (fulfillment.packageId && !this.service?.packages.some((item) => item.id === fulfillment.packageId))) {
        this.quoteError = 'This accepted offer is missing booking details (service/package, date and time, guests, or event location). Ask the supplier to complete the offer before booking. No booking or payment was created.';
        return;
      }
      if (quote.currency !== 'JOD' || !quote.items?.length || quote.items.some((item) => !request.items.some((requested) => requested.itemId === item.itemId)
        || !Number.isFinite(item.subtotal) || item.subtotal < 0
        || !Number.isFinite(item.unitPrice) || item.unitPrice < 0 || item.offeredQuantity < 1
        || Math.abs(item.subtotal - item.unitPrice * item.offeredQuantity) > 0.001)) {
        this.quoteError = 'The accepted offer has an invalid agreed price. Ask the supplier to correct the quote before booking.';
        return;
      }
      const deliveryFee = quote.deliveryFee ?? 0;
      if (!Number.isFinite(deliveryFee) || deliveryFee < 0 || deliveryFee > 100000) {
        this.quoteError = 'The accepted offer has an invalid delivery fee. Ask the supplier to correct the quote before booking.';
        return;
      }
      const total = this.roundMoney(quote.items.reduce((sum, item) => sum + item.subtotal, 0) + deliveryFee);
      if (!Number.isFinite(total) || total <= 0) {
        this.quoteError = 'The accepted offer has no payable total. Ask the supplier to update the quote.';
        return;
      }
      if (fulfillment.schedule.date < this.minDate || this.minutesFromTime(fulfillment.schedule.startTime) === null
        || this.minutesFromTime(fulfillment.schedule.endTime) === null
        || this.minutesFromTime(fulfillment.schedule.startTime)! >= this.minutesFromTime(fulfillment.schedule.endTime)!) {
        this.quoteError = 'The accepted offer has an invalid or past time slot. Ask the supplier to propose a new slot.';
        return;
      }
      this.acceptedQuote = quote;
      this.eventType = fulfillment.eventType;
      this.eventDate = fulfillment.schedule.date;
      this.startTime = fulfillment.schedule.startTime;
      this.endTime = fulfillment.schedule.endTime;
      this.guests = fulfillment.guests;
      this.locationAddress = fulfillment.location.address;
      this.locationCity = fulfillment.location.city;
      this.notes = fulfillment.notes ?? '';
      this.selectedPackageId = fulfillment.packageId ?? '';
    } catch {
      this.quoteError = 'Could not verify the accepted offer or its event. Check your connection and reopen the offer; no booking was created.';
    }
  }

  private async acceptedQuoteIsStillCurrent(customerId: string): Promise<boolean> {
    if (!this.eventId) return false;
    const requests = await firstValueFrom(this.quoteRequests.list(this.eventId, customerId));
    const request = requests.find((item) => item.id === this.quoteRequestId);
    const latestQuote = request?.quotes.find((quote) => quote.id === this.acceptedQuoteId);
    return !!request && request.customerId === customerId && request.eventId === this.eventId
      && request.status === 'awarded' && request.acceptedQuoteId === this.acceptedQuoteId
      && !!latestQuote && JSON.stringify(latestQuote) === JSON.stringify(this.acceptedQuote)
      && !request.quotes.some((quote) => quote.companyId === latestQuote.companyId && quote.version > latestQuote.version)
      && latestQuote.rfqId === request.id && latestQuote.companyId === this.service?.companyId;
  }

  private toLocalDate(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  private minutesFromTime(value: string): number | null {
    const match = /^(?:[01]\d|2[0-3]):[0-5]\d$/.exec(value);
    return match ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5)) : null;
  }

  private roundMoney(value: number): number { return Math.round(value * 1000) / 1000; }

  private readonly quoteRequests = inject(QuoteRequestService);
  private readonly events = inject(EventService);
}
