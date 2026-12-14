import { downloadAgreementPdf } from '../../../../core/integration/e-signature/agreement-pdf';
import { newestRequests } from '../../../customer/cart/newest-requests';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { AiService } from '../../../../core/ai/services/ai.service';
import { prepareImage } from '../../../../core/ai/utils/media';
import { checkCondition, MAX_PHOTOS } from '../../../../members/abdallah/ai/condition-checker';
import type { ConditionReview } from '../../../../members/abdallah/ai/condition-checker';
import { ActivatedRoute } from '@angular/router';
import { DeliveryCycleService } from '../../../../core/integration/delivery-cycle.service';
import type { ShippableRow } from '../../../../core/integration/delivery-cycle.service';
import { quoteLeg } from '../../../../core/integration/delivery-cycle';
import type { DeliveryContract } from '../../../../core/integration/delivery-cycle';
import { AuthService } from '../../../../core/auth/auth.service';
import { conditionChange } from '../../../../core/services/condition';
import { deliveredShipment, OrderShipmentService } from '../../../customer/cart/order-shipment.service';
import type { LinkedShipment } from '../../../customer/cart/order-shipment.service';
import { EquipmentHandoffService } from '../../../customer/cart/equipment-handoff.service';
import type { HandoffStep } from '../../../../members/dana/delivery/delivery-rules';
import { agreementText, signatureMatches } from '../../../../core/integration/e-signature/rental-agreement';
import { CompanyService } from '../../../../core/data/company.service';
import { UserService } from '../../../../core/data/user.service';
import { rentalDays } from '../../../customer/rentals/rental-estimate';
import { RentalService, rentalApprovalDeadline } from '../../../customer/rentals/rental.service';
import type { RentalRecord, RentalAction } from '../../../customer/rentals/rental.service';
import { calculateReturnSettlement, returnDateInJordan } from '../../../customer/rentals/rental-return-settlement';

@Component({
  selector: 'app-company-manage-rentals',
  standalone: false,
  templateUrl: './company-manage-rentals.component.html',
  styleUrls: ['./company-manage-rentals.component.css'],
})
export class CompanyManageRentalsComponent implements OnInit, OnDestroy {
  readonly approvalDeadline = rentalApprovalDeadline;
  rentalsList: RentalRecord[] = [];
  customerNames: Record<string, string> = {};
  /** RENT-10: the chosen status in the filter ('' = all). */
  selectedStatus = '';
  /** RENT-10: text typed in the search box (rental number, customer or equipment). */
  searchText = '';
  selectedRental: RentalRecord | null = null;
  signedAgreementText = '';
  downloadingAgreement = false;
  agreementError = '';
  shipments: LinkedShipment[] = [];
  loadingShipments = false;
  shipmentError = '';
  shipmentRow: ShippableRow | null = null;
  carrierOptions: { contract: DeliveryContract; name: string; failedBefore: boolean }[] = [];
  selectedContractId = '';
  requestingShipment = false;
  shipmentRequestError = '';
  shipmentMessage = '';
  private shipmentRequest = 0;
  loading = false;
  savingId = '';
  errorMessage = '';
  actionMessage = '';
  conditions = ['Like new', 'Good', 'Fair', 'Damaged'];
  returnCondition: Record<string, string> = {};
  returnNotes: Record<string, string> = {};
  damageCharges: Record<string, number | null> = {};
  readonly maxReturnPhotos = MAX_PHOTOS;
  returnPhotos: File[] = [];
  returnPhotoReview: ConditionReview | null = null;
  returnPhotoError = '';
  private returnPhotoCheck: AbortController | null = null;

  constructor(
    private auth: AuthService,
    private route: ActivatedRoute,
    private rentals: RentalService,
    private users: UserService,
    private shipmentService: OrderShipmentService,
    private deliveryCycle: DeliveryCycleService,
    private companyService: CompanyService,
    private ai: AiService,
    public handoffs: EquipmentHandoffService,
  ) {}

  ngOnInit(): void {
    void this.loadRentals();
  }

  /** RENT-10: the statuses a rental can have now, in the order they happen. */
  readonly statuses: string[] = ['pending', 'approved', 'delivered', 'returned', 'rejected', 'cancelled'];

  /** The rentals that match the chosen status AND the search text. */
  get visibleRentals(): RentalRecord[] {
    const search = this.searchText.trim().toLowerCase();

    return this.rentalsList.filter(rental => {
      // 1. the status filter
      if (this.selectedStatus && rental.status !== this.selectedStatus) return false;

      // 2. the search: look in the rental number, the customer name and the equipment name
      if (!search) return true;
      const customerName = this.customerNames[rental.customerId] || '';
      const text = (rental.rentalNumber + ' ' + customerName + ' ' + rental.productSnapshot.name).toLowerCase();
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

  async loadRentals(): Promise<void> {
    const companyId = this.auth.user()?.companyId;
    if (!companyId) {
      this.errorMessage = 'Your account is not linked to a company.';
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    try {
      this.rentalsList = newestRequests(await this.rentals.getByCompany(companyId));
      const customerIds = [...new Set(this.rentalsList.map(rental => rental.customerId))];
      this.customerNames = {};
      await Promise.all(customerIds.map(async id => {
        const customer = await this.users.getById(id).catch(() => null);
        if (customer?.name) this.customerNames[id] = customer.name;
      }));
    } catch {
      this.errorMessage = 'Could not load rental requests. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  openDetails(rental: RentalRecord): void {
    this.resetReturnPhotoCheck();
    this.actionMessage = '';
    this.selectedRental = rental;
    this.signedAgreementText = '';
    this.agreementError = '';
    this.selectedContractId = '';
    this.shipmentRequestError = '';
    this.shipmentMessage = '';
    void this.loadShipments();
  }

  async loadShipments(): Promise<void> {
    const rental = this.selectedRental;
    const request = ++this.shipmentRequest;
    this.shipments = [];
    this.shipmentRow = null;
    this.carrierOptions = [];
    this.shipmentRequestError = '';
    this.shipmentError = '';
    this.loadingShipments = false;
    if (!rental || rental.delivery.method !== 'delivery') return;

    this.loadingShipments = true;
    try {
      const shipments = await this.shipmentService.getLinked('rental', rental.id, rental.companyId);
      if (request !== this.shipmentRequest) return;
      this.shipments = shipments;
      const outbound = rental.status === 'approved' && rental.payment?.status === 'paid';
      const returning = rental.status === 'delivered' || rental.status === 'overdue';
      if (!outbound && !returning) return;
      const leg = returning ? 'return' : 'delivery';
      if (shipments.some(shipment => shipment.legType === leg && !['failed', 'cancelled'].includes(shipment.status))) return;

      try {
        const rows = await this.deliveryCycle.shippable();
        const row = rows.find(entry => entry.source.type === 'rental' && entry.source.id === rental.id && entry.legType === leg);
        if (request !== this.shipmentRequest || !row) return;
        this.shipmentRow = row;
        if (row.problem) return;
        const [contracts, providers] = await Promise.all([this.deliveryCycle.contracts(), this.deliveryCycle.providers()]);
        if (request !== this.shipmentRequest) return;
        this.carrierOptions = contracts.filter(contract => contract.status === 'active' &&
          contract.supplierCompanyId === rental.companyId && contract.serviceAreas.includes(row.governorate))
          .map(contract => ({
            contract,
            name: providers.find(provider => provider.id === contract.deliveryProviderCompanyId)?.name ??
              '#' + contract.deliveryProviderCompanyId,
            // this delivery company already failed a shipment of this rental (shown next to its name)
            failedBefore: shipments.some(shipment => shipment.status === 'failed' &&
              String(shipment.deliveryProviderCompanyId) === String(contract.deliveryProviderCompanyId)),
          }));
      } catch {
        if (request === this.shipmentRequest) this.shipmentRequestError = 'Could not load carrier options. Refresh shipments to try again.';
      }
    } catch {
      if (request === this.shipmentRequest) this.shipmentError = 'Could not load shipments.';
    } finally {
      if (request === this.shipmentRequest) this.loadingShipments = false;
    }
  }

  async viewSignedAgreement(rental: RentalRecord): Promise<void> {
    const signature = rental.agreement;
    if (!signature) return;
    this.agreementError = '';
    try {
      let text = signature.signedText;
      if (!text) {
        const company = await this.companyService.getById(rental.companyId);
        text = agreementText(rental, company?.name ?? 'the supplier');
      }
      if (!(await signatureMatches(signature, text))) throw new Error('Invalid agreement');
      if (this.selectedRental?.id === rental.id) this.signedAgreementText = text;
    } catch {
      if (this.selectedRental?.id === rental.id) this.agreementError = 'The original signed agreement could not be verified.';
    }
  }

  async downloadAgreement(rental: RentalRecord): Promise<void> {
    if (!rental.agreement || !this.signedAgreementText || this.downloadingAgreement) return;
    this.downloadingAgreement = true;
    this.agreementError = '';
    try {
      await downloadAgreementPdf('Rental-agreement-' + rental.rentalNumber, this.signedAgreementText, [rental.agreement]);
    } catch {
      this.agreementError = 'Could not download the rental agreement PDF.';
    } finally {
      this.downloadingAgreement = false;
    }
  }

  get selectedQuote() {
    const option = this.carrierOptions.find(option => option.contract.id === this.selectedContractId);
    return option ? quoteLeg(option.contract) : null;
  }

  async refreshShipments(): Promise<void> {
    const rental = this.selectedRental;
    if (!rental) return;
    try {
      const fresh = await this.rentals.getById(rental.id, rental.customerId);
      if (this.selectedRental?.id !== rental.id) return;
      if (fresh?.companyId === rental.companyId) {
        this.selectedRental = fresh;
        this.rentalsList = this.rentalsList.map(item => item.id === fresh.id ? fresh : item);
      }
      await this.loadShipments();
    } catch {
      if (this.selectedRental?.id === rental.id) this.shipmentError = 'Could not refresh the linked shipments.';
    }
  }

  async confirmHandoff(shipment: LinkedShipment, step: HandoffStep): Promise<void> {
    if (!this.selectedRental || this.savingId || this.requestingShipment || this.loadingShipments) return;
    this.savingId = this.selectedRental.id;
    this.actionMessage = '';
    try {
      await this.handoffs.confirm(shipment, step);
      await this.refreshShipments();
    } catch (error) {
      this.actionMessage = error instanceof Error ? error.message : 'Could not confirm the handoff.';
    } finally {
      this.savingId = '';
    }
  }

  async requestDelivery(): Promise<void> {
    const row = this.shipmentRow;
    if (!row || !this.selectedQuote || this.requestingShipment || this.savingId) return;

    this.requestingShipment = true;
    this.shipmentRequestError = '';
    this.shipmentMessage = '';
    try {
      await this.deliveryCycle.requestShipment(row, null, null, this.selectedContractId);
      this.shipmentMessage = 'Shipment requested. The provider was notified.';
      this.selectedContractId = '';
      await this.loadShipments();
    } catch (error) {
      this.shipmentRequestError = error instanceof Error ? error.message : 'Could not request this shipment.';
    } finally {
      this.requestingShipment = false;
    }
  }

  closeDetails(): void {
    if (this.savingId || this.requestingShipment) return;
    this.shipmentRequest++;
    this.resetReturnPhotoCheck();
    this.selectedRental = null;
  }

  statusClass(status: string): string {
    if (status === 'pending') return 'status-pending';
    if (status === 'rejected' || status === 'cancelled' || status === 'overdue') return 'status-error';
    if (status === 'approved' || status === 'returned' || status === 'completed') return 'status-confirmed';
    return 'status-info';
  }

  days(rental: RentalRecord): number {
    return rentalDays(rental.period.startDate, rental.period.endDate);
  }

  shipmentInProgress(leg: LinkedShipment['legType']): boolean {
    return !this.carrierConfirmed(leg) && this.shipments.some(shipment =>
      shipment.legType === leg && !['failed', 'cancelled'].includes(shipment.status));
  }

  carrierConfirmed(leg: LinkedShipment['legType']): boolean {
    return !!deliveredShipment(this.shipments, leg);
  }

  get checkingReturnPhotos(): boolean {
    return this.returnPhotoCheck !== null;
  }

  selectReturnPhotos(input: HTMLInputElement): void {
    this.returnPhotos = Array.from(input.files ?? []);
    this.returnPhotoReview = null;
    this.returnPhotoError = '';
    if (this.returnPhotos.length > MAX_PHOTOS) {
      input.value = '';
      this.returnPhotos = [];
      this.returnPhotoError = 'Choose up to four photos.';
    }
  }

  async checkReturnPhotos(rental: RentalRecord): Promise<void> {
    if (!this.returnPhotos.length || this.checkingReturnPhotos || this.savingId) return;

    const request = new AbortController();
    this.returnPhotoCheck = request;
    this.returnPhotoReview = null;
    this.returnPhotoError = '';
    try {
      const photos = await Promise.all(this.returnPhotos.map(file => prepareImage(file)));
      if (request.signal.aborted) return;
      const review = await checkCondition(this.ai, photos.map(photo => photo.base64), rental.productSnapshot.name, request.signal);
      if (!request.signal.aborted) this.returnPhotoReview = review;
    } catch (error) {
      if (!request.signal.aborted) {
        this.returnPhotoError = error instanceof Error ? error.message : 'Could not check the photos. Try again.';
      }
    } finally {
      if (this.returnPhotoCheck === request) this.returnPhotoCheck = null;
    }
  }

  ngOnDestroy(): void {
    this.resetReturnPhotoCheck();
  }

  private resetReturnPhotoCheck(): void {
    this.returnPhotoCheck?.abort();
    this.returnPhotoCheck = null;
    this.returnPhotos = [];
    this.returnPhotoReview = null;
    this.returnPhotoError = '';
  }

  returnPreview(rental: RentalRecord, damageCharge = this.enteredDamage(rental)) {
    const deliveredAt = rental.delivery.method === 'delivery'
      ? deliveredShipment(this.shipments, 'return')?.deliveredAt : null;
    const actual = deliveredAt && Number.isFinite(Date.parse(deliveredAt)) ? new Date(deliveredAt) : new Date();
    return calculateReturnSettlement(rental, returnDateInJordan(actual), damageCharge);
  }

  damageLimit(rental: RentalRecord): number | null {
    return (rental.pricing?.deposit ?? 0) > 0 ? this.returnPreview(rental, 0).depositRefund : null;
  }

  canEnterDamage(rental: RentalRecord): boolean {
    return this.returnCondition[rental.id] === 'Damaged' && this.damageLimit(rental) !== 0;
  }

  enteredDamage(rental: RentalRecord): number {
    return this.canEnterDamage(rental) ? this.damageCharges[rental.id] ?? 0 : 0;
  }

  /** True when the condition chosen on return is worse than the one recorded at hand-over (a hint for the damage charge). */
  worseThanHandover(rental: RentalRecord): boolean {
    return conditionChange(rental.returnCheck?.conditionBefore, this.returnCondition[rental.id]) === 'worse';
  }

  async update(rental: RentalRecord, status: RentalAction): Promise<void> {
    const actor = this.auth.user();
    if (!actor?.companyId || actor.role !== 'company' || this.savingId) return;

    this.savingId = rental.id;
    this.actionMessage = '';
    try {
      const updated = await this.rentals.updateCompanyStatus(
        rental.id, actor.companyId, actor.id, status, this.route.snapshot.queryParamMap.get('demo') === '1',
        status === 'returned' ? this.returnCondition[rental.id] : undefined, this.returnNotes[rental.id], this.enteredDamage(rental),
      );
      this.rentalsList = this.rentalsList.map(item => item.id === updated.id ? updated : item);
      this.selectedRental = updated;
      if (status === 'returned') this.resetReturnPhotoCheck();
      await this.loadShipments();
    } catch (error) {
      this.actionMessage = error instanceof Error ? error.message : 'Could not update this rental.';
    } finally {
      this.savingId = '';
    }
  }
}
