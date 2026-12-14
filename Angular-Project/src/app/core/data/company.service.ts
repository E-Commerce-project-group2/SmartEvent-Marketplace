import { Injectable, inject } from '@angular/core';
import { ApiError, MockApiService } from './mock-api.service';
import { NotificationService } from './notification.service';
import { UserService } from './user.service';
import { CategoryService } from '../services/category.service';
import { DELIVERY_CATEGORY_SLUG } from '../auth/authorization.models';
import type { AppUser } from '../auth/auth.models';
import { NEEDS_CORRECTION_ENABLED, LifecycleError, buildAdminDecision, companyStatusToState } from '../auth/account-lifecycle';
import type { AdminStatusDecision } from '../auth/account-lifecycle';
import { COMPANY_OWNER_EDITABLE_FIELDS, isPubliclyVisible, isValidCompanyRecord, newCompanyDefaults, normalizeCompany } from './user-company.models';
import { RESERVED_COMPANY_SLUGS, categoryOptions, categorySlugOf, companyKind, toSearchHit, validateProfilePatch } from './company-directory';
import type { CategoryOption, CompanySearchHit, CompanySearchProvider, CompanySearchQuery } from './company-directory';
import type { BusinessProfile, BusinessType, CompanyRecord, CompanyStatus, CompanyType, ContactInfo, EquipmentActivity, Governorate } from './user-company.models';

export interface NewCompanyInput {
  ownerUserId: string;
  ownerFirebaseUid: string;
  name: string;
  businessTypes: BusinessType[];
  governorate: Governorate;
  contact?: Partial<ContactInfo>;
  description?: string;
  companyType: CompanyType;
  /** Required for a service provider (exactly one), null for an equipment company. */
  serviceCategoryId?: string | null;
  /** Required for an equipment company (sale, rent or both), null for a service provider. */
  equipmentActivity?: EquipmentActivity | null;
  /** Registration details (Phase 02). All optional; a picture is an https reference, never an upload. */
  city?: string;
  addressLine?: string;
  logo?: string;
  cover?: string;
  serviceAreas?: Governorate[];
  serviceScope?: string;
  specializationCategoryIds?: string[];
  /** Sign-up of a company or provider: licence numbers and a picture of the trade licence (seen by the reviewing admin) and photos (the gallery). */
  commercialRegistrationNo?: string;
  taxNumber?: string;
  licenseDocument?: string;
  gallery?: string[];
  categoryProfile?: Record<string, string | number | string[]>;
}

/** The search contract lives in company-directory.ts (SRCH-03); this name stays for the pages that already use it. */
export type CompanySearch = CompanySearchQuery;

const RESOURCE = 'companies';

/** A response that is not a usable company record is an API failure, never a company. */
function trusted(row: unknown): CompanyRecord {
  if (!isValidCompanyRecord(row)) throw new ApiError(502, 'The server returned an invalid company record.');
  return normalizeCompany(row);
}

const trustedList = (rows: unknown[]): CompanyRecord[] => rows.map(trusted);

/**
 * Contract for the administrative decisions (used by Sara's Manage Companies page). The methods only change data
 * the app can reach; MockAPI cannot check WHO is calling. Real enforcement needs an API that checks the caller
 * (see docs/AUTHORIZATION.md).
 */
export interface CompanyReviewContract {
  /** expectedVersion = the `updatedAt` the administrator saw; a changed record is refused (stale screen). */
  approve(id: string, adminUserId?: string, reason?: string, expectedVersion?: string): Promise<CompanyRecord>;
  reject(id: string, reason: string, adminUserId?: string, expectedVersion?: string): Promise<CompanyRecord>;
  requestCorrection(id: string, reason: string, adminUserId?: string): Promise<CompanyRecord>;
  suspend(id: string, reason: string, adminUserId?: string, expectedVersion?: string): Promise<CompanyRecord>;
  reinstate(id: string, adminUserId?: string, expectedVersion?: string): Promise<CompanyRecord>;
  reopen(id: string, adminUserId?: string, expectedVersion?: string): Promise<CompanyRecord>;
}

/** Lowercase-with-dashes, keeps Arabic letters. */
export function slugify(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'company';
}

/** Data layer for the MockAPI `companies` resource (COMP-01, COMP-02). The Manage Companies page only calls this. */
@Injectable({ providedIn: 'root' })
export class CompanyService implements CompanyReviewContract {
  private readonly api = inject(MockApiService);
  private readonly users = inject(UserService);
  private readonly notifications = inject(NotificationService);
  private readonly categories = inject(CategoryService);

  async listAll(): Promise<CompanyRecord[]> {
    return trustedList(await this.api.list<CompanyRecord>(RESOURCE));
  }

  /** Public lists show approved companies only (COMP-07). */
  async listPublic(): Promise<CompanyRecord[]> {
    const rows = trustedList(await this.api.list<CompanyRecord>(RESOURCE, { status: 'approved' }));
    return rows.filter(isPubliclyVisible);
  }

  /** COMP-08 / SRCH-03: approved companies filtered by text, business type, governorate and city. */
  async searchPublic(q: CompanySearch = {}): Promise<CompanyRecord[]> {
    const text = (q.text ?? '').trim().toLowerCase();
    const city = (q.city ?? '').trim().toLowerCase();
    let rows = (await this.listPublic()).filter((c) => {
      if (q.companyType && companyKind(c) !== q.companyType) return false;
      if (q.activity && c.equipmentActivity !== q.activity && c.equipmentActivity !== 'both') return false;
      if (q.businessType && !c.businessTypes.includes(q.businessType)) return false;
      if (q.governorate && c.address.governorate !== q.governorate && !c.serviceAreas.includes(q.governorate)) return false;
      if (q.categoryId && c.serviceCategoryId !== q.categoryId) return false;
      if (city && !`${c.address.city} ${c.address.governorate}`.toLowerCase().includes(city)) return false;
      if (text && !`${c.name} ${c.tagline} ${c.description}`.toLowerCase().includes(text)) return false;
      return true;
    });
    const sort = q.sort ?? 'rating';
    rows = [...rows].sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : sort === 'newest' ? (b.createdAt ?? '').localeCompare(a.createdAt ?? '') : sort === 'popularity' ? b.reviewCount - a.reviewCount || b.rating - a.rating : b.rating - a.rating || b.reviewCount - a.reviewCount,
    );
    return rows;
  }

  /**
   * SRCH-03: the company search as a provider for the advanced search page. It returns plain hits (no record internals) and
   * is read-only. SearchService (Abdallah) can inject CompanyService and call `searchProvider.search(query)`; nothing of
   * his is changed here.
   */
  readonly searchProvider: CompanySearchProvider = {
    id: 'companies',
    search: async (query: CompanySearchQuery = {}): Promise<CompanySearchHit[]> => (await this.searchPublic(query)).map(toSearchHit),
  };

  /** The eight approved service categories with their real ids (id is null while the shared resource has no row, e.g. Delivery before CAT-03). */
  async serviceCategoryOptions(): Promise<CategoryOption[]> {
    return categoryOptions(await this.categories.list());
  }

  /** The agreed slug of a company's service category, from the real category row (null for equipment companies or a missing row). */
  async categorySlugOf(company: Pick<CompanyRecord, 'serviceCategoryId'>): Promise<ReturnType<typeof categorySlugOf>> {
    return categorySlugOf(company, await this.categories.list());
  }

  /** Public page of one company: by slug or id. Non-approved companies are returned too; the page decides who may see them. */
  async findBySlugOrId(key: string): Promise<CompanyRecord | null> {
    return (await this.findBySlug(key)) ?? (await this.getById(key));
  }

  async getById(id: string): Promise<CompanyRecord | null> {
    const row = await this.api.get<CompanyRecord>(RESOURCE, id);
    return row === null ? null : trusted(row);
  }

  /** The company of the signed-in user, found through the profile the API returned (never through a URL or storage value). */
  async getForUser(user: Pick<AppUser, 'id' | 'role' | 'companyId'>): Promise<CompanyRecord | null> {
    if (user.role !== 'company' && user.role !== 'service_provider') return null;
    const company = user.companyId ? await this.getById(user.companyId) : await this.findByOwner(user.id);
    return company && company.ownerUserId === user.id ? company : null;
  }

  /** Approval status of one company, read fresh from the API. */
  async getStatus(id: string): Promise<CompanyStatus | null> {
    return (await this.getById(id))?.status ?? null;
  }

  /** categories.id of the Delivery category (agreed slug `delivery`, created by CAT-03), or null while it does not exist. */
  async deliveryCategoryId(): Promise<string | null> {
    const rows = await this.categories.list();
    return rows.find((c) => c.kind === 'service' && c.isActive && c.slug === DELIVERY_CATEGORY_SLUG)?.id ?? null;
  }

  /**
   * COMP-10: approved Service Providers in the independent Delivery category, by the REAL category id. Empty while the
   * Delivery row (CAT-03, Abdallah) does not exist; Transportation & Setup is never used instead. Accepts the same location
   * filters as the search.
   */
  async listDeliveryProviders(q: Omit<CompanySearchQuery, 'categoryId' | 'companyType'> = {}): Promise<CompanyRecord[]> {
    const id = await this.deliveryCategoryId();
    return id ? this.searchPublic({ ...q, categoryId: id, companyType: 'service_provider' }) : [];
  }

  async findBySlug(slug: string): Promise<CompanyRecord | null> {
    const rows = await this.api.list<CompanyRecord>(RESOURCE, { slug });
    const row = rows.find((c) => (c as Partial<CompanyRecord>)?.slug === slug);
    return row ? trusted(row) : null;
  }

  async findByOwner(ownerUserId: string): Promise<CompanyRecord | null> {
    const rows = await this.api.list<CompanyRecord>(RESOURCE, { ownerUserId });
    const row = rows.find((c) => (c as Partial<CompanyRecord>)?.ownerUserId === ownerUserId);
    return row ? trusted(row) : null;
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base = RESERVED_COMPANY_SLUGS.includes(slugify(name)) ? `${slugify(name)}-company` : slugify(name);
    for (let n = 1; n <= 50; n++) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      if (!(await this.findBySlug(candidate))) return candidate;
    }
    return `${base}-${Date.now()}`;
  }

  /** A new company always starts as `pending` with one history entry. */
  async create(input: NewCompanyInput): Promise<CompanyRecord> {
    const name = input.name.trim();
    const isProvider = input.companyType === 'service_provider';
    if (isProvider && !input.serviceCategoryId) throw new ApiError(400, 'A service provider needs exactly one service category.');
    if (!isProvider && input.serviceCategoryId) throw new ApiError(400, 'Only a service provider can have a service category.');
    if (!isProvider && !input.equipmentActivity) throw new ApiError(400, 'An equipment company must offer sale, rental or both.');
    const now = new Date().toISOString();
    const defaults = newCompanyDefaults();
    const body: Omit<CompanyRecord, 'id'> = {
      ...defaults,
      createdAt: now,
      updatedAt: now,
      ownerUserId: input.ownerUserId,
      ownerFirebaseUid: input.ownerFirebaseUid,
      name,
      slug: await this.uniqueSlug(name),
      legalName: name,
      description: input.description?.trim() ?? '',
      businessTypes: input.businessTypes,
      companyType: input.companyType,
      serviceCategoryId: isProvider ? input.serviceCategoryId ?? null : null,
      equipmentActivity: isProvider ? null : input.equipmentActivity ?? null,
      contact: { ...defaults.contact, ...input.contact },
      address: { ...defaults.address, line1: input.addressLine?.trim() ?? '', city: input.city?.trim() || input.governorate, governorate: input.governorate },
      serviceAreas: input.serviceAreas?.length ? input.serviceAreas : [input.governorate],
      logo: input.logo?.trim() ?? '',
      cover: input.cover?.trim() ?? '',
      ...(isProvider && { serviceScope: input.serviceScope?.trim() ?? '', categoryProfile: input.categoryProfile ?? {} }),
      ...(!isProvider && { specializationCategoryIds: input.specializationCategoryIds ?? [] }),
      commercialRegistrationNo: input.commercialRegistrationNo?.trim() ?? '',
      taxNumber: input.taxNumber?.trim() ?? '',
      ...(input.licenseDocument ? { licenseDocument: input.licenseDocument } : {}),
      gallery: input.gallery ?? [],
      status: 'pending',
      statusHistory: [{ status: 'pending', reason: '', byUserId: null, at: now }],
    };
    return trusted(await this.api.create<CompanyRecord>(RESOURCE, body));
  }

  /**
   * Owner edit of the business profile. The caller is the signed-in account (an actor passed in is only checked against
   * it). Their record is re-read from the API and must own this company. Approved owners may edit their profile; pending
   * owners may edit a pending application after an admin requests corrections. Only BusinessProfile fields can change
   * (never status, owner, category, rating or featured).
   */
  async updateOwnProfile(id: string, patch: Partial<BusinessProfile>, actor?: Pick<AppUser, 'id'>): Promise<CompanyRecord> {
    const me = this.users.requireSession(actor?.id);
    const user = await this.users.getById(me.id);
    if (!user || user.firebaseUid !== me.firebaseUid || (user.role !== 'company' && user.role !== 'service_provider')) {
      throw new ApiError(403, 'Only a company or service provider can edit a company profile.');
    }
    if (user.companyId !== id) throw new ApiError(403, 'You can only edit your own company.');
    const allowed: readonly string[] = COMPANY_OWNER_EDITABLE_FIELDS;
    const forbidden = Object.keys(patch).filter((k) => !allowed.includes(k));
    if (forbidden.length) throw new ApiError(403, `These fields cannot be edited here: ${forbidden.join(', ')}.`);
    const current = await this.getById(id);
    if (!current) throw new ApiError(404, 'Company not found.');
    if (current.ownerUserId !== user.id) throw new ApiError(403, 'You can only edit your own company.');
    const canEditPendingApplication = user.status === 'pending' && current.status === 'pending';
    if (!(user.status === 'active' && current.status === 'approved') && !canEditPendingApplication) {
      throw new ApiError(403, `A ${current.status} company cannot be edited.`);
    }
    const slug = categorySlugOf(current, await this.categories.list());
    const problems = validateProfilePatch(patch, current, slug);
    if (problems.length) throw new ApiError(400, problems.join(' '));
    return this.update(id, patch);
  }

  /** Internal write (registration, status flow). Owners edit a profile with updateOwnProfile(). */
  async update(id: string, patch: Partial<Omit<CompanyRecord, 'id' | 'createdAt'>>): Promise<CompanyRecord> {
    return trusted(await this.api.update<CompanyRecord>(RESOURCE, id, { ...patch, updatedAt: new Date().toISOString() }));
  }

  /** Approve, reject, suspend, reopen or reinstate. See decide(). */
  async setStatus(id: string, status: CompanyStatus, reason: string, adminUserId?: string, expectedVersion?: string): Promise<CompanyRecord> {
    return (await this.decide(id, status, reason, adminUserId, expectedVersion)).record;
  }

  /**
   * Admin decision on a company. The administrator is the signed-in account (adminUserId is only checked against it)
   * and is re-read from the API. The move must be allowed by the lifecycle; reject, suspend and overturning a
   * rejection need a reason; expectedVersion (the updatedAt the admin saw) refuses a stale screen. The owner account
   * follows: approved -> active, rejected -> rejected, reopened -> pending. A suspended company does NOT suspend the
   * person; the effective status (AuthorizationService) is the most restrictive of the two.
   *
   * The history entry stored in MockAPI is NOT a tamper-proof audit trail: whoever can write to the API can edit it.
   */
  async decide(
    id: string,
    status: CompanyStatus,
    reason: string,
    adminUserId?: string,
    expectedVersion?: string,
  ): Promise<{ record: CompanyRecord; decision: AdminStatusDecision; notified: boolean }> {
    const admin = await this.users.requireAdmin(adminUserId);
    const company = await this.getById(id);
    if (!company) throw new ApiError(404, 'Company not found.');
    let decision: AdminStatusDecision;
    try {
      decision = buildAdminDecision({
        subject: 'company', subjectId: id, actorUserId: admin.id,
        previousStatus: companyStatusToState(company.status), newStatus: companyStatusToState(status),
        reason, recordVersion: company.updatedAt, expectedVersion,
      });
    } catch (e) {
      if (e instanceof LifecycleError) throw new ApiError(e.status, e.message);
      throw e;
    }
    const at = decision.decidedAt;
    const text = status === 'rejected' || status === 'suspended' || (company.status === 'rejected' && status === 'approved') ? decision.reason : '';
    const record = await this.update(id, {
      status,
      statusReason: status === 'approved' || status === 'pending' ? '' : text,
      statusHistory: [...(company.statusHistory ?? []), { status, reason: text, byUserId: admin.id, at }],
      reviewedBy: admin.id,
      reviewedAt: at,
    });
    // ACC-06: the owner is told after the decision is stored. A failed notification is reported (`notified: false`), never hidden,
    // and never undoes the decision. A reinstatement (suspended -> approved) gets its own message instead of "approved".
    const notified = await this.tellOwner(company, company.status, status, decision.reason);
    await this.syncOwner(company.ownerUserId, status, text, admin.id, at);
    return { record, decision, notified };
  }

  private async tellOwner(company: CompanyRecord, previous: CompanyStatus, status: CompanyStatus, reason: string): Promise<boolean> {
    try {
      if (previous === 'suspended' && status === 'approved') {
        return await this.notifications.notifyUser(
          company.ownerUserId, 'company_reactivated', 'Company reinstated', `${company.name} was reinstated and is visible to customers again.`,
          '/auth/pending', { type: 'company', refId: company.id },
        );
      }
      return await this.notifications.companyDecision(company.ownerUserId, status, company.name, reason);
    } catch {
      return false;
    }
  }

  /** Keeps the owner account in step with the company decision (never touches a suspended person or an admin). */
  private async syncOwner(ownerId: string, status: CompanyStatus, reason: string, adminId: string, at: string): Promise<void> {
    const owner = await this.users.getById(ownerId);
    if (!owner || owner.role === 'admin') return;
    const stamp = { statusChangedAt: at, statusChangedBy: adminId };
    if (status === 'approved' && (owner.status === 'pending' || owner.status === 'rejected')) {
      await this.users.update(owner.id, { status: 'active', statusReason: '', ...stamp }); // the company notification covers it
    } else if (status === 'rejected' && owner.status === 'pending') {
      await this.users.update(owner.id, { status: 'rejected', statusReason: reason, ...stamp });
    } else if (status === 'pending' && owner.status === 'rejected') {
      await this.users.update(owner.id, { status: 'pending', statusReason: '', ...stamp });
    }
  }

  /** needs_correction is prepared but not approved by the team (account-lifecycle.ts), so this refuses. */
  requestCorrection(_id: string, _reason: string, _adminUserId?: string): Promise<CompanyRecord> {
    if (!NEEDS_CORRECTION_ENABLED) {
      return Promise.reject(new ApiError(501, 'Correction requests are not enabled: the team has not approved a "needs correction" status.'));
    }
    return Promise.reject(new ApiError(501, 'Correction requests are not implemented yet.'));
  }

  /** Suspended -> approved again. Any other starting state is refused. */
  async reinstate(id: string, adminUserId?: string, expectedVersion?: string): Promise<CompanyRecord> {
    const company = await this.getById(id);
    if (!company) throw new ApiError(404, 'Company not found.');
    if (company.status !== 'suspended') throw new ApiError(400, 'Only a suspended company can be reinstated.');
    return this.setStatus(id, 'approved', '', adminUserId, expectedVersion);
  }

  /** Rejected -> pending: the administrator opens the review again. */
  async reopen(id: string, adminUserId?: string, expectedVersion?: string): Promise<CompanyRecord> {
    const company = await this.getById(id);
    if (!company) throw new ApiError(404, 'Company not found.');
    if (company.status !== 'rejected') throw new ApiError(400, 'Only a rejected company can be reopened for review.');
    return this.setStatus(id, 'pending', '', adminUserId, expectedVersion);
  }

  approve(id: string, adminUserId?: string, reason = '', expectedVersion?: string): Promise<CompanyRecord> {
    return this.setStatus(id, 'approved', reason, adminUserId, expectedVersion);
  }

  reject(id: string, reason: string, adminUserId?: string, expectedVersion?: string): Promise<CompanyRecord> {
    return this.setStatus(id, 'rejected', reason, adminUserId, expectedVersion);
  }

  suspend(id: string, reason: string, adminUserId?: string, expectedVersion?: string): Promise<CompanyRecord> {
    return this.setStatus(id, 'suspended', reason, adminUserId, expectedVersion);
  }

  remove(id: string): Promise<void> {
    return this.api.remove(RESOURCE, id);
  }
}
