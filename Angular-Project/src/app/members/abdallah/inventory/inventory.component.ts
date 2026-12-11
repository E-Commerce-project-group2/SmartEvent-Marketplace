import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import type { Product } from '../../../core/models/product.model';
import { ProductService } from '../../../core/services/product.service';
import { StockService } from '../../../core/services/stock.service';
import { buildProductStats, topRequested } from '../../../core/services/product-stats';
import type { ProductStat } from '../../../core/services/product-stats';
import { todayInAmman, unitsRentedOut, unitsReserved, unitsSold, unitsWaiting } from '../../../core/services/stock-rules';
import { conditionLabel, conditionSuggestion, normalizeCondition } from '../../../core/services/condition';
import type { ConditionSuggestion } from '../../../core/services/condition';
import { inventoryConflicts, saleCountWarning } from '../../../core/services/inventory-conflicts';
import type { InventoryConflict } from '../../../core/services/inventory-conflicts';
import { OrderService } from '../../../features/customer/cart/order.service';
import type { OrderRecord } from '../../../features/customer/cart/order.service';
import { RentalService } from '../../../features/customer/rentals/rental.service';
import type { RentalRecord } from '../../../features/customer/rentals/rental.service';
import { describeAdjustment, MAX_REASON, newRequestId, reasonError } from '../../../core/services/stock-adjustments';
import type { StockAdjustment } from '../../../core/models/product.model';
import { qrPath, qrSvg } from '../../../core/services/qr-code';
import { labelsHtml, lookupUnit, MAX_NOTE, qrText, unitCodes, unitPlace, withUnitNote } from '../../../core/services/unit-codes';
import { unitHistory } from '../../../core/integration/unit-history';
import type { UnitMovement } from '../../../core/integration/unit-history';
import type { LookupResult } from '../../../core/services/unit-codes';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { trustedOrders, trustedRentals } from '../../../core/services/record-identity';
import type { IdentityFlag } from '../../../core/services/record-identity';

/**
 * INV-01: a company sees the stock of its products and corrects it. Sale stock and rental stock are separate pools.
 * Sold, rented and reserved counts are calculated from the company's orders and rentals (Yaqeen's resources), never stored:
 * - Sold: units on confirmed, shipped, delivered and completed orders (they have left sale stock).
 * - Rented: units with customers now (delivered or overdue rentals).
 * - Reserved: units promised for a later hand-over (approved rentals and requests waiting for an answer).
 * - Waiting: units on orders the company has not confirmed yet. They are still in sale stock.
 */
@Component({
  selector: 'app-inventory',
  standalone: false,
  templateUrl: './inventory.component.html',
  styleUrls: ['./inventory.component.css'],
})
export class InventoryComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly productsApi = inject(ProductService);
  private readonly stock = inject(StockService);
  private readonly ordersApi = inject(OrderService);
  private readonly rentalsApi = inject(RentalService);
  private readonly toast = inject(ToastService);

  companyId = '';
  products: Product[] = [];
  orders: OrderRecord[] = [];
  rentals: RentalRecord[] = [];
  /** False when the orders or rentals could not be read; the counts then show a dash instead of a wrong number. */
  countsReady = false;
  loading = true;
  error = '';

  query = '';
  filter = '';

  /** The product whose stock is being corrected. */
  editing: Product | null = null;
  forSale: number | null = 0;
  forRent: number | null = 0;
  stockError = '';
  saving = false;
  /** O19: why the stock changes, and the id of this dialog's adjustment (a retry of the same dialog is applied once). */
  reason = '';
  readonly maxReason = MAX_REASON;
  private requestId = '';
  /** O19: the product whose stock history is open. */
  historyOf: Product | null = null;
  /** INV-06: the product whose condition is being updated after a worse return. */
  conditionBusy = '';
  conditionError = '';
  /** INV-07: orders or rentals whose productId was reused by a different, later product. Never silently resolved either way. */
  identityFlags: IdentityFlag[] = [];

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    this.companyId = this.auth.user()?.companyId ?? '';
    try {
      if (this.companyId) {
        this.products = await this.productsApi.listByCompany(this.companyId);
        await this.loadCounts();
      }
    } catch {
      this.error = 'Your inventory could not be loaded. Please try again.';
    } finally {
      this.loading = false;
    }
  }

  private async loadCounts(): Promise<void> {
    try {
      const [orders, rentals] = await Promise.all([this.ordersApi.getByCompany(this.companyId), this.rentalsApi.getByCompany(this.companyId)]);
      // INV-07: drop only high-confidence stale lines (a reused productId); keep and flag anything the timing cannot rule out,
      // so a legitimate rename is never silently excluded. Every count and conflict below reads these cleaned arrays.
      const orderIdentity = trustedOrders(orders, this.products);
      const rentalIdentity = trustedRentals(rentals, this.products);
      this.orders = orderIdentity.orders;
      this.rentals = rentalIdentity.rentals;
      this.identityFlags = [...orderIdentity.flags, ...rentalIdentity.flags];
      this.countsReady = true;
    } catch {
      this.orders = [];
      this.rentals = [];
      this.identityFlags = [];
      this.countsReady = false;
    }
  }

  /** PROD-09: the company's most requested products, from the same orders and rentals as the counts above. */
  get topProducts(): ProductStat[] {
    return this.countsReady ? topRequested(buildProductStats(this.products, this.orders, this.rentals), 5) : [];
  }

  sold(p: Product): number { return unitsSold(this.orders, p.id); }
  waiting(p: Product): number { return unitsWaiting(this.orders, p.id); }
  rentedOut(p: Product): number { return unitsRentedOut(this.rentals, p.id); }
  reserved(p: Product): number { return unitsReserved(this.rentals, p.id, todayInAmman()); }
  /**
   * INV-04: where the sale pool or the rental pool can no longer cover what customers were promised from it.
   * Needs the orders and rentals, so it is empty while they could not be read.
   */
  conflictsOf(p: Product): InventoryConflict[] {
    return this.countsReady ? inventoryConflicts(p, this.orders, this.rentals, todayInAmman()) : [];
  }

  /**
   * INV-06: the latest return (last 30 days) that left the equipment worse than the listing says. Read from the rentals already
   * loaded; empty while they could not be read.
   */
  conditionOf(p: Product): ConditionSuggestion | null {
    return this.countsReady ? conditionSuggestion(p, this.rentals, todayInAmman()) : null;
  }

  /** INV-07: this product's own ambiguous order/rental matches, for a human to look at. Never auto-resolved. */
  identityFlagsOf(p: Product): IdentityFlag[] {
    return this.identityFlags.filter((flag) => flag.confidence === 'ambiguous' && flag.productId === p.id);
  }

  label = conditionLabel;

  /** The company confirms: the listing's condition becomes the proposed grade. Nothing else on the product changes. */
  async updateCondition(p: Product): Promise<void> {
    const suggestion = this.conditionOf(p);
    if (!suggestion || p.companyId !== this.companyId || this.conditionBusy) return;
    this.conditionBusy = p.id;
    this.conditionError = '';
    try {
      const latest = await this.productsApi.getById(p.id); // read again: the listing may have changed meanwhile
      if (!latest || latest.companyId !== this.companyId) throw new Error('This product is no longer available.');
      if (normalizeCondition(latest.condition) !== suggestion.current) {
        this.products = await this.productsApi.listByCompany(this.companyId);
        throw new Error('The condition of this product changed meanwhile. Check the list and try again.');
      }
      await this.productsApi.update(p.id, { condition: suggestion.proposed });
      this.toast.success(`Condition set to ${conditionLabel(suggestion.proposed)}`);
      this.products = await this.productsApi.listByCompany(this.companyId);
    } catch (error) {
      this.conditionError = error instanceof Error ? error.message : 'The condition could not be updated. Please try again.';
    } finally {
      this.conditionBusy = '';
    }
  }

  get conflictCount(): number {
    return this.listed.filter((p) => this.conflictsOf(p).length > 0).length;
  }

  /** Shown while correcting the stock: fewer sale units than the orders waiting for the company. */
  get saleNote(): string {
    const p = this.editing;
    return p?.sale && this.countsReady && this.forSale !== null && Number.isInteger(Number(this.forSale)) ? saleCountWarning(Number(this.forSale), this.waiting(p)) : '';
  }

  /** PROD-10: archived products are off the market, so they are not part of the stock list (Manage products restores them). */
  get listed(): Product[] {
    return this.products.filter((p) => p.status !== 'archived');
  }

  get archivedCount(): number {
    return this.products.length - this.listed.length;
  }

  get visible(): Product[] {
    const text = this.query.trim().toLowerCase();
    return this.listed.filter((p) => {
      if (text && !`${p.name} ${p.nameAr}`.toLowerCase().includes(text)) return false;
      if (this.filter === 'out') return !this.hasStock(p);
      if (this.filter === 'low') return this.hasStock(p) && this.stock.isLow(p);
      if (this.filter === 'conflict') return this.conflictsOf(p).length > 0;
      return true;
    }).sort((a, b) => Number(this.conflictsOf(b).some((item) => item.code === 'sale-over-waiting' || item.level === 'error')) - Number(this.conflictsOf(a).some((item) => item.code === 'sale-over-waiting' || item.level === 'error')));
  }

  get totalUnits(): number {
    return this.listed.reduce((sum, p) => sum + p.stock.forSale + p.stock.forRent, 0);
  }

  get outCount(): number {
    return this.listed.filter((p) => !this.hasStock(p)).length;
  }

  get lowCount(): number {
    return this.listed.filter((p) => this.hasStock(p) && this.stock.isLow(p)).length;
  }

  hasStock(p: Product): boolean {
    return p.stock.forSale + p.stock.forRent > 0;
  }

  isLow(p: Product): boolean {
    return this.stock.isLow(p);
  }

  openEdit(p: Product): void {
    if (p.companyId !== this.companyId) return;
    this.editing = p;
    this.forSale = p.stock.forSale;
    this.forRent = p.stock.forRent;
    this.reason = '';
    this.requestId = newRequestId(this.auth.user()?.id ?? '');
    this.stockError = '';
  }

  /** O19: the last changes of the stock, newest first. */
  history(p: Product): StockAdjustment[] {
    return [...(p.stockAdjustments ?? [])].reverse();
  }

  describe = describeAdjustment;

  // ---- INV-05: unit codes, QR labels and lookup ----
  /** The product whose labels are open. */
  labelsOf: Product | null = null;
  lookupText = '';
  lookup: LookupResult | null = null;
  scanning = false;
  scanError = '';
  private stream: MediaStream | null = null;
  private scanTimer: ReturnType<typeof setInterval> | null = null;
  readonly canScan = typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

  get tracked(): Product[] { return this.listed.filter((p) => !!p.tracking); }
  codesOf(p: Product): string[] { return unitCodes(p.tracking); }
  qrOf(p: Product, code: string): { size: number; d: string } | null { return qrPath(qrText(p, code)); }
  openLabels(p: Product): void { this.labelsOf = p; }
  closeLabels(): void { this.labelsOf = null; }

  /** Opens a print page with every label of the product; the browser's print dialog does the rest. */
  printLabels(p: Product): void {
    const page = window.open('', '_blank');
    if (!page) { this.stockError = ''; this.toast.error('The print window was blocked. Allow pop-ups for this site and try again.'); return; }
    page.document.write(labelsHtml(p, (text) => qrSvg(text, 140)));
    page.document.close();
    page.focus();
    page.print();
  }

  findCode(): void {
    this.lookup = this.lookupText.trim() ? lookupUnit(this.lookupText, this.companyId, this.products, this.rentals) : null;
    const r = this.lookup;
    this.unitMoves = r?.kind === 'unit' ? unitHistory(r.code, r.productId, this.rentals as never) : [];
    const tracking = r?.kind === 'unit' ? this.products.find((p) => p.id === r.productId)?.tracking : null;
    const note = r?.kind === 'unit' ? tracking?.units?.[r.code] : undefined;
    this.unitNote = { location: note?.location ?? '', condition: note?.condition ?? '', storage: tracking?.location ?? '' };
    this.unitNoteError = '';
  }

  // ---- AIF-23: where a unit is and its condition ----
  readonly maxNote = MAX_NOTE;
  unitNote = { location: '', condition: '', storage: '' };
  unitNoteError = '';
  unitNoteBusy = false;

  /** Where the unit found by the lookup is now (rental, its own place, or the product's storage place). */
  placeOfLookup(): string {
    const r = this.lookup;
    if (r?.kind !== 'unit') return '';
    return unitPlace(this.products.find((p) => p.id === r.productId)?.tracking, r.code, r.activeRentalId);
  }

  async saveUnitNote(): Promise<void> {
    const r = this.lookup;
    if (r?.kind !== 'unit' || this.unitNoteBusy) return;
    this.unitNoteBusy = true;
    this.unitNoteError = '';
    try {
      const latest = await this.productsApi.getById(r.productId); // read again so a newer change is never overwritten
      if (!latest || latest.companyId !== this.companyId || !latest.tracking) throw new Error('This product is no longer available.');
      const storage = this.unitNote.storage.trim().slice(0, MAX_NOTE);
      const base = { ...latest.tracking };
      if (storage) base.location = storage;
      else delete base.location;
      await this.productsApi.update(latest.id, { tracking: withUnitNote(base, r.code, this.unitNote) });
      this.toast.success(`Saved for ${r.code}`);
      this.products = await this.productsApi.listByCompany(this.companyId);
      this.findCode();
    } catch (error) {
      this.unitNoteError = error instanceof Error ? error.message : 'The unit could not be updated. Please try again.';
    } finally {
      this.unitNoteBusy = false;
    }
  }

  /** INV-05: rentals that recorded this unit, oldest first (only rentals that stored unit codes). */
  unitMoves: UnitMovement[] = [];

  lookupMessage(): string {
    const r = this.lookup;
    if (!r) return '';
    switch (r.kind) {
      case 'invalid': return 'This is not a Smart Event unit code. A code looks like SE-1-12-CH-0007.';
      case 'other-company': return 'This code belongs to another company.';
      case 'unknown-product': return 'This product is not in your inventory (it may have been deleted).';
      case 'not-a-unit': return `${r.productName}: this code is outside the range you currently label.`;
      default: return `${r.code} is unit ${r.number} of ${r.of} of ${r.productName}. ${r.activeRentalId ? `It is out on rental ${r.activeRentalId}.` : 'No active rental has recorded this code.'}`;
    }
  }

  /** Camera scan where the browser has BarcodeDetector; typing the code always works. */
  async startScan(video: HTMLVideoElement): Promise<void> {
    this.scanError = '';
    try {
      const Detector = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      const detector = new Detector({ formats: ['qr_code'] });
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = this.stream;
      await video.play();
      this.scanning = true;
      this.scanTimer = setInterval(async () => {
        try {
          const found = await detector.detect(video);
          if (found.length) { this.lookupText = found[0].rawValue; this.findCode(); this.stopScan(video); }
        } catch { /* a frame that cannot be read is skipped */ }
      }, 400);
    } catch {
      this.scanError = 'The camera could not be started. Type the code instead.';
      this.stopScan(video);
    }
  }

  stopScan(video?: HTMLVideoElement): void {
    if (this.scanTimer) clearInterval(this.scanTimer);
    this.scanTimer = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    if (video) video.srcObject = null;
    this.scanning = false;
  }

  ngOnDestroy(): void { this.stopScan(); }

  openHistory(p: Product): void { this.historyOf = p; }
  closeHistory(): void { this.historyOf = null; }

  sourceLabel(line: StockAdjustment): string {
    return line.source === 'order' ? 'Order' : line.source === 'rental' ? 'Rental' : line.source === 'form' ? 'Product form' : 'Count';
  }

  closeEdit(): void {
    if (!this.saving) this.editing = null;
  }

  async saveStock(): Promise<void> {
    const p = this.editing;
    if (!p) return;
    const sale = p.sale ? Number(this.forSale) : 0;
    const rent = p.rental ? Number(this.forRent) : 0;
    if (![sale, rent].every((n) => Number.isInteger(n) && n >= 0)) {
      this.stockError = 'Enter a whole number of units, 0 or more.';
      return;
    }
    if (sale === p.stock.forSale && rent === p.stock.forRent) {
      this.stockError = 'The numbers are the same as before. Change a number to save.';
      return;
    }
    const reasonProblem = reasonError(this.reason);
    if (reasonProblem) {
      this.stockError = reasonProblem;
      return;
    }
    this.saving = true;
    this.stockError = '';
    try {
      // reads the product again right before writing; refuses rental stock below active rentals; records the reason; ignores a request id that was already applied
      await this.stock.set(p.id, sale, rent, { byUserId: this.auth.user()?.id ?? '', reason: this.reason, requestId: this.requestId, expectedStock: { ...p.stock } });
      this.toast.success('Stock updated');
      this.editing = null;
      this.products = await this.productsApi.listByCompany(this.companyId);
      await this.loadCounts();
    } catch (error) {
      this.stockError = error instanceof Error ? error.message : 'The stock could not be updated. Please try again.';
    } finally {
      this.saving = false;
    }
  }
}
