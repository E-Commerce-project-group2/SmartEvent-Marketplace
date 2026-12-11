import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { DeliveryCycleService } from '../../../../core/integration/delivery-cycle.service';
import type { ShippableRow } from '../../../../core/integration/delivery-cycle.service';
import { quoteLeg } from '../../../../core/integration/delivery-cycle';
import type { DeliveryContract } from '../../../../core/integration/delivery-cycle';
import { AuthService } from '../../../../core/auth/auth.service';
import { conditionChange } from '../../../../core/services/condition';
import { deliveredShipment, OrderShipmentService } from '../../../customer/cart/order-shipment.service';
import type { LinkedShipment } from '../../../customer/cart/order-shipment.service';
import { UserService } from '../../../../core/data/user.service';
import { rentalDays } from '../../../customer/rentals/rental-estimate';
import { RentalService } from '../../../customer/rentals/rental.service';
import type { RentalRecord, RentalAction } from '../../../customer/rentals/rental.service';
import { calculateReturnSettlement, returnDateInJordan } from '../../../customer/rentals/rental-return-settlement';

@Component({
  selector: 'app-company-manage-rentals',
  standalone: false,
  templateUrl: './company-manage-rentals.component.html',
  styleUrls: ['./company-manage-rentals.component.css'],
})
export class CompanyManageRentalsComponent implements OnInit {
  rentalsList: RentalRecord[] = [];
  customerNames: Record<string, string> = {};
  selectedRental: RentalRecord | null = null;
  shipments: LinkedShipment[] = [];
  loadingShipments = false;
  shipmentError = '';
  shipmentRow: ShippableRow | null = null;
  carrierOptions: { contract: DeliveryContract; name: string }[] = [];
  selectedContractId = '';
  /** The pickup time you choose for the delivery provider (approved 2026-12-11) - required before requesting; the provider only confirms it, never retypes it. */
  requestedPickupAt = '';
  requestingShipment = false;
  shipmentRequestError = '';
  shipmentMessage = '';
  private shipmentRequest = 0;
  loading = false;
  savingId = '';
  errorMessage = '';
  actionMessage = '';
  conditions = ['Like new', 'Good', 'Fair', 'Damaged'];
  /** INV-06: what the company records when it hands the equipment over. */
  handoverConditions = ['New', 'Like new', 'Good', 'Fair'];
  handoverCondition: Record<string, string> = {};
  returnCondition: Record<string, string> = {};
  returnNotes: Record<string, string> = {};
  damageCharges: Record<string, number | null> = {};

  constructor(
    private auth: AuthService,
    private route: ActivatedRoute,
    private rentals: RentalService,
    private users: UserService,
    private shipmentService: OrderShipmentService,
    private deliveryCycle: DeliveryCycleService,
  ) {}

  ngOnInit(): void {
    void this.loadRentals();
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
      this.rentalsList = await this.rentals.getByCompany(companyId);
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
    this.actionMessage = '';
    this.selectedRental = rental;
    this.selectedContractId = '';
    this.requestedPickupAt = '';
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

  get selectedQuote() {
    const option = this.carrierOptions.find(option => option.contract.id === this.selectedContractId);
    return option ? quoteLeg(option.contract) : null;
  }

  async requestDelivery(): Promise<void> {
    const row = this.shipmentRow;
    if (!row || !this.selectedQuote || !this.requestedPickupAt || this.requestingShipment || this.savingId) return;

    this.requestingShipment = true;
    this.shipmentRequestError = '';
    this.shipmentMessage = '';
    try {
      await this.deliveryCycle.requestShipment(row, null, null, this.selectedContractId, this.requestedPickupAt);
      this.shipmentMessage = 'Shipment requested. The provider was notified.';
      this.selectedContractId = '';
      this.requestedPickupAt = '';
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

  carrierConfirmed(leg: LinkedShipment['legType']): boolean {
    return !!deliveredShipment(this.shipments, leg);
  }

  returnPreview(rental: RentalRecord) {
    const deliveredAt = rental.delivery.method === 'delivery'
      ? deliveredShipment(this.shipments, 'return')?.deliveredAt : null;
    const actual = deliveredAt && Number.isFinite(Date.parse(deliveredAt)) ? new Date(deliveredAt) : new Date();
    return calculateReturnSettlement(rental, returnDateInJordan(actual), this.enteredDamage(rental));
  }

  enteredDamage(rental: RentalRecord): number {
    return this.returnCondition[rental.id] === 'Damaged' ? this.damageCharges[rental.id] ?? 0 : 0;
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
        status === 'delivered' ? this.handoverCondition[rental.id] : this.returnCondition[rental.id], this.returnNotes[rental.id], this.enteredDamage(rental),
      );
      this.rentalsList = this.rentalsList.map(item => item.id === updated.id ? updated : item);
      this.selectedRental = updated;
      await this.loadShipments();
    } catch (error) {
      this.actionMessage = error instanceof Error ? error.message : 'Could not update this rental.';
    } finally {
      this.savingId = '';
    }
  }
}
