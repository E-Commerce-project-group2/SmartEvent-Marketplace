import { drawnSignatureProblem, type SignatureDrawing } from '../../../../../core/integration/e-signature/drawn-signature';
import { earlyReturnText } from '../../../../../core/integration/rental-lifecycle';
import { bufferOfProduct } from '../../../../../core/integration/equipment-calendar';
import { agreementText, buildSignature, signatureMatches, signatureProblem } from '../../../../../core/integration/e-signature/rental-agreement';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import type { CompanyRecord } from '../../../../../core/data/user-company.models';
import { RentalService, canCancelRental, earlyReturnWindow, rentalApprovalDeadline } from '../../rental.service';
import type { RentalRecord } from '../../rental.service';
import { availableQuantity, rentalCost, rentalDays } from '../../rental-estimate';
import { returnDateInJordan } from '../../rental-return-settlement';
import { EquipmentHandoffService } from '../../../cart/equipment-handoff.service';
import type { DeliveryShipment, HandoffStep } from '../../../../../members/dana/delivery/delivery-rules';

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
  agreementOpen = false;
  agreementTextShown = '';
  drawing: SignatureDrawing = { image: '', points: 0 };
  signConsent = false;
  signing = false;
  earlyPickup = '';
  earlyReturnError = '';
  requestingEarlyReturn = false;
  signError = '';
  signatureValid: boolean | null = null;
  deliveryShipments: DeliveryShipment[] = [];
  loadingDeliveryShipments = false;
  confirmingHandoff = false;
  handoffError = '';

  constructor(
    private route: ActivatedRoute,
    private auth: AuthService,
    private rentalService: RentalService,
    private companyService: CompanyService,
    public handoffs: EquipmentHandoffService,
  ) {}

  ngOnInit(): void {
    void this.loadDetails();
  }

  /** Builds the exact text to sign; when already signed, checks the stored digest against it. */
  async openAgreement(): Promise<void> {
    const rental = this.rental;
    if (!rental) return;
    const signature = rental.agreement;
    const supplier = signature?.supplierName ?? this.company?.name ?? 'the supplier';
    const customer = signature?.supplierName ? signature.signedName : !signature ? this.auth.user()?.name?.trim().replace(/\s+/g, ' ') : undefined;
    const currentText = agreementText(rental, supplier, customer, signature?.version);
    this.agreementTextShown = signature?.signedText ?? currentText;
    this.agreementOpen = true;
    this.signatureValid = rental.agreement ? await signatureMatches(rental.agreement, currentText) : null;
  }

  async signAgreement(): Promise<void> {
    const rental = this.rental;
    const user = this.auth.user();
    if (!rental || !user || this.signing) return;
    if (!this.company?.name) {
      this.signError = 'The supplier name is unavailable. Refresh before signing.';
      return;
    }
    this.signError = drawnSignatureProblem(this.drawing.image, this.drawing.points, this.signConsent) ||
      signatureProblem(user.name ?? '', user.name ?? '', this.signConsent, rental.agreement, rental.status);
    if (this.signError) return;
    this.signing = true;
    try {
      const customerName = user.name!.trim().replace(/\s+/g, ' ');
      const text = agreementText(rental, this.company.name, customerName);
      if (text !== this.agreementTextShown) throw new Error('Review the current agreement before signing.');
      const signature = await buildSignature(text, customerName, user.id, new Date().toISOString(), this.company.name, this.drawing.image);
      this.rental = await this.rentalService.signAgreement(rental.id, user.id, signature);
      this.signatureValid = true;
    } catch (e) {
      this.signError = e instanceof Error ? e.message : 'The agreement could not be signed.';
    } finally {
      this.signing = false;
    }
  }

  get earlyPickupWindow(): { min: string; max: string } | null {
    return this.rental ? earlyReturnWindow(this.rental) : null;
  }

  async requestEarlyReturn(): Promise<void> {
    if (!this.rental || this.requestingEarlyReturn) return;
    this.requestingEarlyReturn = true;
    this.earlyReturnError = '';
    try {
      this.rental = await this.rentalService.requestEarlyReturn(this.rental.id, this.earlyPickup);
    } catch (error) {
      this.earlyReturnError = error instanceof Error ? error.message : 'Could not request early return.';
    } finally {
      this.requestingEarlyReturn = false;
    }
  }

  // ---- O32: change the dates of the rental (customer confirms the exact difference) ----
  changeStart = '';
  changeEnd = '';
  changeBusy = false;
  changeError = '';
  changeDone = '';
  changeQuote: { difference: number; newSubtotal: number } | null = null;

  get canChangeDates(): boolean {
    const r = this.rental;
    return !!r?.payment && ['pending', 'approved', 'delivered'].includes(r.status) && !r.delivery.actualReturnDate;
  }

  get earlyReturnPolicyText(): string {
    return earlyReturnText(this.rental?.pricing?.terms?.earlyReturnPolicy);
  }

  openDateChange(): void {
    if (!this.rental) return;
    this.changeStart = this.rental.period.startDate;
    this.changeEnd = this.rental.period.endDate;
    this.changeQuote = null;
    this.changeError = '';
  }

  async quoteDateChange(): Promise<void> {
    const r = this.rental;
    const customerId = this.auth.user()?.id;
    if (!r || !customerId || this.changeBusy) return;
    this.changeBusy = true;
    this.changeQuote = null;
    this.changeError = '';
    this.changeDone = '';
    try {
      const { check } = await this.rentalService.previewDateChange(r.id, customerId, this.changeStart, this.changeEnd);
      if (check.problem) this.changeError = check.problem;
      else this.changeQuote = { difference: check.difference, newSubtotal: check.newSubtotal };
    } catch (e) {
      this.changeError = e instanceof Error ? e.message : 'Could not check the new dates. Please try again.';
    } finally {
      this.changeBusy = false;
    }
  }

  async confirmDateChange(): Promise<void> {
    const r = this.rental;
    const customerId = this.auth.user()?.id;
    if (!r || !customerId || !this.changeQuote || this.changeBusy) return;
    this.changeBusy = true;
    try {
      this.rental = await this.rentalService.changeDatesByCustomer(r.id, customerId, this.changeStart, this.changeEnd, this.changeQuote.difference);
      this.changeQuote = null;
      this.changeDone = 'The rental dates were changed.';
    } catch (e) {
      this.changeError = e instanceof Error ? e.message : 'The dates could not be changed. Please try again.';
    } finally {
      this.changeBusy = false;
    }
  }

  get approvalDeadline(): number | null {
    return this.rental ? rentalApprovalDeadline(this.rental) : null;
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
      const quantity = availableQuantity(product.stock.forRent, reservations.filter((r) => !rental.id || r.id !== rental.id), rental.period.endDate, end, bufferOfProduct(product));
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

  async loadDeliveryShipments(): Promise<void> {
    const record = this.rental;
    if (!record || this.loadingDeliveryShipments) return;
    this.loadingDeliveryShipments = true;
    this.handoffError = '';
    try {
      this.deliveryShipments = await this.handoffs.listForCustomer('rental', record);
    } catch {
      this.handoffError = 'Could not load the linked shipments. Try refreshing.';
    } finally {
      this.loadingDeliveryShipments = false;
    }
  }

  async confirmHandoff(shipment: DeliveryShipment, step: HandoffStep): Promise<void> {
    if (this.confirmingHandoff || this.loadingDeliveryShipments) return;
    this.confirmingHandoff = true;
    this.handoffError = '';
    try {
      await this.handoffs.confirm(shipment, step);
      await this.loadDetails();
    } catch (error) {
      this.handoffError = error instanceof Error ? error.message : 'Could not confirm the handoff.';
    } finally {
      this.confirmingHandoff = false;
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
      await this.loadDeliveryShipments();
    } catch {
      this.errorMessage = 'Could not load this rental. Please try again.';
    } finally {
      this.loading = false;
    }
  }
}
