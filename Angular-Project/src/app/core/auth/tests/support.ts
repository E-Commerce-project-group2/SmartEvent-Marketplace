// Shared test helpers: an in-memory stand-in for MockAPI and a way to build the real services around it.
// FRONTEND tests only. MockAPI itself (and Firebase) are not exercised here.
import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { ApiError, MockApiService } from '../../data/mock-api.service';
import { CompanyService } from '../../data/company.service';
import { UserService } from '../../data/user.service';
import { NotificationService } from '../../data/notification.service';
import { CategoryService } from '../../services/category.service';
import { AuthService } from '../auth.service';
import { AuthorizationService } from '../authorization.service';
import { newCompanyDefaults, newUserDefaults } from '../../data/user-company.models';
import type { CompanyRecord, UserRecord } from '../../data/user-company.models';

/** In-memory MockAPI: a substring filter like the real one, no validation, no authorization (just like MockAPI). */
export class FakeApi {
  data: Record<string, any[]> = { users: [], companies: [] };
  failWith: ApiError | null = null;
  /** Fail only the calls this returns an error for, e.g. (r, op) => (r === 'companies' && op === 'create' ? new ApiError(500, 'x') : null). */
  failOn: ((resource: string, op: string) => ApiError | null) | null = null;
  calls: { resource: string; op: string; id?: string }[] = [];
  private seq = 100;
  private check(r: string, op: string, id?: string): void {
    this.calls.push({ resource: r, op, ...(id !== undefined && { id }) });
    if (this.failWith) throw this.failWith;
    const e = this.failOn?.(r, op);
    if (e) throw e;
  }
  async list<T>(r: string, params?: Record<string, string>): Promise<T[]> {
    this.check(r, 'list');
    return (this.data[r] ?? []).filter((row) => !params || Object.entries(params).every(([k, v]) => String(row?.[k] ?? '').includes(String(v)))) as T[];
  }
  async get<T>(r: string, id: string): Promise<T | null> {
    this.check(r, 'get', id);
    return ((this.data[r] ?? []).find((x) => x.id === id) ?? null) as T | null;
  }
  async create<T>(r: string, body: object): Promise<T> {
    this.check(r, 'create');
    const row = { id: String(++this.seq), updatedAt: new Date().toISOString(), ...body };
    (this.data[r] ??= []).push(row);
    return row as T;
  }
  async update<T>(r: string, id: string, body: object): Promise<T> {
    this.check(r, 'update', id);
    const row = this.data[r]!.find((x) => x.id === id);
    if (!row) throw new ApiError(404, 'Not found');
    Object.assign(row, body);
    return row as T;
  }
  async remove(r: string, id: string): Promise<void> {
    this.check(r, 'remove', id);
    this.data[r] = (this.data[r] ?? []).filter((x) => x.id !== id);
  }
}

export const CATEGORIES = [
  { id: '1', kind: 'service', slug: 'venue-space-booking', isActive: true },
  { id: '7', kind: 'service', slug: 'transport-delivery-setup', isActive: true },
  { id: '8', kind: 'service', slug: 'delivery', isActive: true },
  { id: '9', kind: 'service', slug: 'made-up', isActive: true },
  { id: '10', kind: 'service', slug: 'food-catering', isActive: false },
];

export const user = (o: Partial<UserRecord> = {}): UserRecord =>
  ({ ...newUserDefaults(), id: 'u1', createdAt: '', updatedAt: 'v1', firebaseUid: 'fb1', email: 'a@x.test', name: 'A', role: 'customer', status: 'active', ...o }) as UserRecord;
export const company = (o: Partial<CompanyRecord> = {}): CompanyRecord =>
  ({ ...newCompanyDefaults(), id: 'c1', createdAt: '', updatedAt: 'v1', ownerUserId: 'u2', ownerFirebaseUid: 'fb2', name: 'Co', slug: 'co', businessTypes: ['equipment'], status: 'approved', statusHistory: [], ...o }) as CompanyRecord;

/** The shape AuthService.user() has. */
export const sessionOf = (u: UserRecord) => ({
  id: u.id, firebaseUid: u.firebaseUid, email: u.email, name: u.name, phone: u.phone, avatar: u.avatar, role: u.role,
  status: u.status, statusReason: u.statusReason, companyId: u.companyId, emailVerified: u.emailVerified, serviceCategoryId: u.serviceCategoryId ?? null,
});

export function build(authUser: unknown = null) {
  const api = new FakeApi();
  let categories = CATEGORIES;
  let session: unknown = authUser;
  const notices: { kind: string; args: unknown[] }[] = [];
  const noticeFailure = { on: false };
  const injector = Injector.create({
    providers: [
      { provide: MockApiService, useValue: api },
      {
        provide: NotificationService,
        useValue: {
          accountDecision: async (...args: unknown[]) => { if (noticeFailure.on) throw new Error('notifications down'); notices.push({ kind: 'account', args }); return true; },
          companyDecision: async (...args: unknown[]) => { if (noticeFailure.on) throw new Error('notifications down'); notices.push({ kind: 'company', args }); return true; },
          notifyUser: async (...args: unknown[]) => { if (noticeFailure.on) return false; notices.push({ kind: 'user', args }); return true; },
        },
      },
      { provide: CategoryService, useValue: { list: async () => categories } },
      { provide: UserService, useClass: UserService, deps: [] },
      { provide: CompanyService, useClass: CompanyService, deps: [] },
      { provide: AuthService, useValue: { whenReady: async () => {}, user: () => session } },
      { provide: AuthorizationService, useClass: AuthorizationService, deps: [] },
    ],
  });
  const get = <T>(t: new (...a: any[]) => T): T => runInInjectionContext(injector, () => injector.get(t));
  return {
    api,
    notices,
    users: get(UserService),
    companies: get(CompanyService),
    authz: get(AuthorizationService),
    /** Make the notification service fail (down) from now on. */
    failNotices: (on = true) => void (noticeFailure.on = on),
    setCategories: (c: typeof CATEGORIES) => (categories = c),
    /** Switch who is signed in (the session), e.g. to try an action as another account. */
    signInAs: (u: unknown) => void (session = u),
  };
}

// ---------- Phase 02: registration builders ----------
import { CATEGORY_FIELDS } from '../registration.models';
import type { RegisterInput } from '../registration.models';
import type { ServiceCategorySlug } from '../authorization.models';

/** All eight agreed categories (fake test ids) plus product categories for equipment specialisations. */
export const FULL_CATALOG = [
  { id: 'c1', kind: 'venue', slug: 'venue-space-booking', isActive: true },
  { id: 'c2', kind: 'catering', slug: 'food-catering', isActive: true },
  { id: 'c3', kind: 'service', slug: 'event-planning', isActive: true },
  { id: 'c4', kind: 'service', slug: 'decoration-design', isActive: true },
  { id: 'c5', kind: 'service', slug: 'photography-media', isActive: true },
  { id: 'c6', kind: 'service', slug: 'sound-lighting-technical', isActive: true },
  { id: 'c7', kind: 'service', slug: 'transport-delivery-setup', isActive: true },
  { id: 'c8', kind: 'service', slug: 'delivery', isActive: true },
  { id: 'p1', kind: 'product', slug: 'chairs', name: 'Chairs', isActive: true },
  { id: 'p2', kind: 'product', slug: 'sound-equipment', name: 'Sound equipment', isActive: true },
  { id: 'p3', kind: 'product', slug: 'retired', name: 'Retired', isActive: false },
];
/** The live API today: the Delivery row (CAT-03) does not exist yet. */
export const WITHOUT_DELIVERY = FULL_CATALOG.filter((c) => c.slug !== 'delivery');

/** Valid answers for every REQUIRED question of a category, taken from the question list itself. */
export function validAnswers(slug: ServiceCategorySlug): Record<string, string | number | string[]> {
  const out: Record<string, string | number | string[]> = {};
  for (const f of CATEGORY_FIELDS[slug]) {
    if (!f.required) continue;
    out[f.key] = f.kind === 'multi' ? [f.options![0]!] : f.kind === 'select' ? f.options![0]! : f.kind === 'number' ? f.min ?? 1 : 'Sample answer text';
  }
  return out;
}

export const BIZ = {
  name: 'Royal Chairs', email: 'biz@x.test', phone: '+96261234567', governorate: 'Amman' as const, city: 'Amman',
  address: '12 Rainbow Street', description: 'We rent premium chairs and tables for events.', logo: 'https://img.example/logo.png', cover: '',
  // Every business sends its trade licence and at least two photos (sign-up change requested by Tariq).
  commercialRegistrationNo: 'CR-200451', licenseDocument: 'https://img.example/licence.png', gallery: ['https://img.example/a.png', 'https://img.example/b.png'],
};
export const customerInput = (o: Partial<RegisterInput> = {}): RegisterInput =>
  ({ accountType: 'customer', name: 'Cara Doe', email: 'cara@x.test', phone: '+962790000000', password: 'Passw0rd!', ...o }) as RegisterInput;
export const companyInput = (activity: 'sale' | 'rent' | 'both' = 'rent', extra: Record<string, unknown> = {}): RegisterInput =>
  ({ ...customerInput({ email: 'seller@x.test' }), accountType: 'company', company: { ...BIZ, equipmentActivity: activity, specializationCategoryIds: ['p1'], commercialRegistrationNo: 'CR-200451', ...extra } }) as RegisterInput;
export const providerInput = (slug: ServiceCategorySlug, catalog: { id: string; slug: string; kind: string; isActive: boolean }[] = FULL_CATALOG, extra: Record<string, unknown> = {}): RegisterInput => {
  const row = catalog.find((c) => c.slug === slug && ['service', 'venue', 'catering'].includes(c.kind) && c.isActive);
  return {
    ...customerInput({ email: 'provider@x.test' }), accountType: 'service_provider',
    company: { ...BIZ, serviceCategoryId: row?.id ?? 'missing', serviceScope: 'Weddings and conferences in Amman', coveredLocations: ['Amman', 'Zarqa'], categoryAnswers: validAnswers(slug), ...extra },
  } as RegisterInput;
};
