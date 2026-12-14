import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { BookingService } from '../../../../core/services/booking.service';
import { ServiceCatalogService } from '../../../../core/services/service-catalog.service';
import type { BookingRecord } from '../../../../core/models/booking.model';
import type { ServiceRecord } from '../../../../core/models/service.model';
import { canUpdateCalendarService, scopeCalendarBookings, scopeCalendarServices } from './calendar-scope';
import { formatTimeForDisplay } from '../../../../members/dana/utils/time-display';

interface CalendarDay { date: string; number: number; reserved: boolean; blocked: boolean }

@Component({
  selector: 'app-service-provider-availability-calendar',
  standalone: false,
  templateUrl: './service-provider-availability-calendar.component.html',
  styleUrls: ['./service-provider-availability-calendar.component.css', '../../provider-pages-theme.css', '../../provider-headings-theme.css'],
})

export class ServiceProviderAvailabilityCalendarComponent implements OnInit {
  @ViewChild('dayPanel') private dayPanel?: ElementRef<HTMLElement>;
  private readonly auth = inject(AuthService);
  private readonly catalog = inject(ServiceCatalogService);
  private readonly bookingService = inject(BookingService);
  services: ServiceRecord[] = [];
  bookings: BookingRecord[] = [];
  selectedServiceId = '';
  month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  selectedDate = '';
  notice = '';
  isLoading = true;
  serviceLoadError = false;
  bookingLoadError = false;
  serviceSearch = '';
  selectedBookingId = '';

  async ngOnInit(): Promise<void> {
    const companyId = this.auth.user()?.companyId ?? '';
    if (!companyId) {
      this.serviceLoadError = true;
      this.isLoading = false;
      return;
    }
    const [serviceResult, bookingResult] = await Promise.allSettled([
      this.catalog.listPublished(),
      this.bookingService.list(),
    ]);
    if (serviceResult.status === 'fulfilled') {
      this.services = scopeCalendarServices(serviceResult.value, companyId);
      this.selectedServiceId = this.services[0]?.id ?? '';
    } else {
      this.serviceLoadError = true;
    }
    if (bookingResult.status === 'fulfilled') {
      this.bookings = scopeCalendarBookings(bookingResult.value, companyId, this.services);
    } else {
      this.bookingLoadError = true;
    }
    this.isLoading = false;
  }

  get selectedService(): ServiceRecord | undefined { return this.services.find((item) => item.id === this.selectedServiceId); }
  get monthLabel(): string { return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(this.month); }
  get days(): (CalendarDay | null)[] {
    const count = new Date(this.month.getFullYear(), this.month.getMonth() + 1, 0).getDate();
    const offset = this.month.getDay();
    return [
      ...Array.from({ length: offset }, () => null),
      ...Array.from({ length: count }, (_, index) => {
        const date = new Date(this.month.getFullYear(), this.month.getMonth(), index + 1);
        const key = this.dateKey(date);
        const service = this.selectedService;
        return {
          date: key,
          number: index + 1,
          blocked: !!service?.availability.blockedDates.includes(key),
          reserved: this.bookings.some((booking) => booking.serviceId === this.selectedServiceId && booking.schedule.date === key && ['pending', 'confirmed'].includes(booking.status)),
        };
      }),
    ];
  }

  get selectedDay(): CalendarDay | undefined {
    return this.days.find((day) => day?.date === this.selectedDate) ?? undefined;
  }

  get filteredServices(): ServiceRecord[] {
    const q = this.serviceSearch.trim().toLowerCase();
    return q ? this.services.filter((item) => item.name.toLowerCase().includes(q)) : this.services;
  }

  get selectedDayBookings(): BookingRecord[] {
    if (!this.selectedDate) return [];
    return this.bookings.filter((booking) => booking.serviceId === this.selectedServiceId && booking.schedule.date === this.selectedDate);
  }

  get selectedBooking(): BookingRecord | undefined { return this.bookings.find((item) => item.id === this.selectedBookingId); }

  formatTime(time: string | null | undefined): string { return formatTimeForDisplay(time); }

  openBooking(booking: BookingRecord): void { this.selectedBookingId = booking.id; }
  closeBooking(): void { this.selectedBookingId = ''; }

  selectDay(date: string): void {
    this.selectedDate = date;
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches) {
      window.setTimeout(() => this.dayPanel?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
    }
  }

  moveMonth(offset: number): void { this.month = new Date(this.month.getFullYear(), this.month.getMonth() + offset, 1); }

  goToToday(): void {
    const now = new Date();
    this.month = new Date(now.getFullYear(), now.getMonth(), 1);
    this.selectedDate = this.dateKey(now);
  }

  async toggleBlocked(): Promise<void> {
    const service = this.selectedService;
    const companyId = this.auth.user()?.companyId ?? '';
    if (!service || this.bookingLoadError || !canUpdateCalendarService(service, companyId) || !this.selectedDate) return;
    const dates = new Set(service.availability.blockedDates);
    if (dates.has(this.selectedDate)) dates.delete(this.selectedDate); else dates.add(this.selectedDate);
    try {
      const updated = await this.catalog.update(service.id, { availability: { ...service.availability, blockedDates: [...dates].sort() } });
      if (!updated || !canUpdateCalendarService(updated, companyId)) {
        this.notice = 'Could not update this date. Please try again.';
        return;
      }
      this.services = this.services.map((item) => item.id === updated.id ? updated : item);
      this.notice = dates.has(this.selectedDate) ? 'Date blocked in the availability calendar.' : 'Date is available in the calendar.';
    } catch {
      this.notice = 'Could not update this date. Please try again.';
    }
  }

  private dateKey(date: Date): string { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
}
