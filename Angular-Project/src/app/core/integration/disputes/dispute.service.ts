import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { OrderService } from '../../../features/customer/cart/order.service';
import { RentalService } from '../../../features/customer/rentals/rental.service';
import { AuthService } from '../../auth/auth.service';
import { BookingService } from '../../services/booking.service';
import { applyDecision, decisionProblem, isDisputeRecord, newDisputeProblem } from './dispute.rules';
import type { DisputeRecord, DisputeSource, DisputeSourceFacts, DisputeStatus, NewDispute } from './dispute.rules';

/**
 * Disputes resource. Its MockAPI URL comes from `environment.disputesUrl`; while it is empty the feature says it is not configured
 * and writes nothing. Client checks (owner, role, status moves) guide honest users only: MockAPI itself does not enforce them.
 */
@Injectable({ providedIn: 'root' })
export class DisputeService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly orders = inject(OrderService);
  private readonly rentals = inject(RentalService);
  private readonly bookings = inject(BookingService);

  get configured(): boolean {
    return /^https:\/\/[a-z0-9]+\.mockapi\.io\//.test(this.url);
  }

  private get url(): string {
    return (environment as { disputesUrl?: string }).disputesUrl ?? '';
  }

  private requireConfigured(): void {
    if (!this.configured) throw new Error('Disputes are not set up yet: the disputes resource URL is missing.');
  }

  private async list(params: Record<string, string>): Promise<DisputeRecord[]> {
    this.requireConfigured();
    try {
      const rows = await firstValueFrom(this.http.get<unknown[]>(this.url, { params }));
      return (Array.isArray(rows) ? rows : []).filter(isDisputeRecord);
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) return []; // MockAPI: no match
      throw e;
    }
  }

  async mine(): Promise<DisputeRecord[]> {
    const user = this.auth.user();
    if (!user || user.role !== 'customer') throw new Error('Sign in as a customer to see your disputes.');
    const rows = await this.list({ customerId: user.id });
    return rows.filter((d) => d.customerId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Supplier (seller or service provider) read: only disputes about their own company's transactions. Read only, no decisions. */
  async forMyCompany(): Promise<DisputeRecord[]> {
    const user = this.auth.user();
    if (!user || !(user.role === 'company' || user.role === 'service_provider') || !user.companyId) throw new Error('Sign in as a company account to see disputes about your company.');
    const rows = await this.list({ companyId: user.companyId });
    return rows.filter((d) => d.companyId === user.companyId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /**
   * REV-10: finalized disputes about one supplier, for the quality score. Only the status and company are returned (no customer,
   * description or resolution text). null when the disputes store is not configured, so the metric is reported as missing.
   */
  async outcomesForCompany(companyId: string): Promise<{ companyId: string; status: string }[] | null> {
    if (!this.configured) return null;
    const rows = await this.list({ companyId: String(companyId) });
    return rows.filter((d) => d.companyId === String(companyId)).map((d) => ({ companyId: d.companyId, status: d.status }));
  }

  async all(): Promise<DisputeRecord[]> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can see all disputes.');
    return (await this.list({})).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** The customer's own transactions that can be disputed, read from their owners' services. */
  async disputable(): Promise<{ type: DisputeSource; id: string; label: string }[]> {
    const user = this.auth.user();
    if (!user || user.role !== 'customer') return [];
    const [orders, rentals, bookings] = await Promise.all([this.orders.getByCustomer(user.id), this.rentals.getByCustomer(user.id), this.bookings.listByCustomer(user.id)]);
    return [
      ...orders.filter((o) => !['cancelled', 'rejected'].includes(o.status)).map((o) => ({ type: 'order' as const, id: o.id, label: `Order ${o.orderNumber}` })),
      ...rentals.filter((r) => !['cancelled', 'rejected'].includes(this.rentalStatus(r))).map((r) => ({ type: 'rental' as const, id: r.id, label: `Rental ${r.rentalNumber}` })),
      ...bookings.filter((b) => b.customerId === user.id && !['cancelled', 'rejected'].includes(b.status)).map((b) => ({ type: 'booking' as const, id: b.id, label: `Booking ${b.bookingNumber || b.id}` })),
    ];
  }

  private rentalStatus(r: unknown): string {
    const s = (r as { status?: unknown }).status;
    return typeof s === 'string' ? s : '';
  }

  private async facts(type: DisputeSource, id: string, customerId: string): Promise<DisputeSourceFacts | null> {
    if (type === 'order') {
      const o = (await this.orders.getByCustomer(customerId)).find((x) => x.id === id);
      return o ? { customerId: o.customerId, companyId: o.companyId, label: `Order ${o.orderNumber}`, status: o.status } : null;
    }
    if (type === 'rental') {
      const r = await this.rentals.getById(id, customerId);
      return r ? { customerId: r.customerId, companyId: r.companyId, label: `Rental ${r.rentalNumber}`, status: this.rentalStatus(r) } : null;
    }
    const b = await this.bookings.getById(id);
    return b ? { customerId: b.customerId, companyId: b.companyId, label: `Booking ${b.id}`, status: b.status } : null;
  }

  async open(input: NewDispute): Promise<DisputeRecord> {
    this.requireConfigured();
    const user = this.auth.user();
    if (!user || user.role !== 'customer') throw new Error('Sign in as a customer to open a dispute.');
    const [source, existing] = await Promise.all([this.facts(input.sourceType, input.sourceId, user.id), this.mine()]);
    const problem = newDisputeProblem(input, user.id, source, existing);
    if (problem) throw new Error(problem);
    const at = new Date().toISOString();
    const body: Omit<DisputeRecord, 'id'> = {
      customerId: user.id, companyId: source!.companyId, sourceType: input.sourceType, sourceId: input.sourceId, sourceLabel: source!.label,
      reason: input.reason, description: input.description.trim(), status: 'open', resolution: '',
      history: [{ status: 'open', at, byRole: 'customer', note: '' }], createdAt: at, updatedAt: at,
    };
    const saved = await firstValueFrom(this.http.post<unknown>(this.url, body));
    if (!isDisputeRecord(saved)) throw new Error('The dispute was not saved correctly. Check your disputes before trying again.');
    return saved;
  }

  /** Administrator decision. Re-reads the dispute first, so a decision on a stale screen is refused. */
  async decide(id: string, to: DisputeStatus, note: string): Promise<DisputeRecord> {
    this.requireConfigured();
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can decide a dispute.');
    const current = await firstValueFrom(this.http.get<unknown>(`${this.url}/${encodeURIComponent(id)}`));
    if (!isDisputeRecord(current)) throw new Error('This dispute could not be read.');
    const problem = decisionProblem(current, to, note);
    if (problem) throw new Error(problem);
    const saved = await firstValueFrom(this.http.put<unknown>(`${this.url}/${encodeURIComponent(id)}`, applyDecision(current, to, note, new Date().toISOString())));
    if (!isDisputeRecord(saved) || saved.status !== to) throw new Error('The decision was not saved. Refresh and try again.');
    return saved;
  }
}
