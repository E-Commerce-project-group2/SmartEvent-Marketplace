import { Injectable, inject } from '@angular/core';
import { ApiError, MockApiService } from './mock-api.service';
import { NotificationService } from './notification.service';
import { UserService } from './user.service';
import { isPubliclyVisible, newCompanyDefaults } from './user-company.models';
import type { BusinessType, CompanyRecord, CompanyStatus, ContactInfo, Governorate } from './user-company.models';

export interface NewCompanyInput {
  ownerUserId: string;
  ownerFirebaseUid: string;
  name: string;
  businessTypes: BusinessType[];
  governorate: Governorate;
  contact?: Partial<ContactInfo>;
  description?: string;
}

export interface CompanySearch {
  text?: string;
  businessType?: BusinessType | '';
  governorate?: Governorate | '';
  city?: string;
  sort?: 'rating' | 'name' | 'newest';
}

const RESOURCE = 'companies';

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
export class CompanyService {
  private readonly api = inject(MockApiService);
  private readonly users = inject(UserService);
  private readonly notifications = inject(NotificationService);

  listAll(): Promise<CompanyRecord[]> {
    return this.api.list<CompanyRecord>(RESOURCE);
  }

  /** Public lists show approved companies only (COMP-07). */
  async listPublic(): Promise<CompanyRecord[]> {
    const rows = await this.api.list<CompanyRecord>(RESOURCE, { status: 'approved' });
    return rows.filter(isPubliclyVisible);
  }

  /** COMP-08 / SRCH-03: approved companies filtered by text, business type, governorate and city. */
  async searchPublic(q: CompanySearch = {}): Promise<CompanyRecord[]> {
    const text = (q.text ?? '').trim().toLowerCase();
    const city = (q.city ?? '').trim().toLowerCase();
    let rows = (await this.listPublic()).filter((c) => {
      if (q.businessType && !c.businessTypes.includes(q.businessType)) return false;
      if (q.governorate && c.address.governorate !== q.governorate && !c.serviceAreas.includes(q.governorate)) return false;
      if (city && !`${c.address.city} ${c.address.governorate}`.toLowerCase().includes(city)) return false;
      if (text && !`${c.name} ${c.tagline} ${c.description}`.toLowerCase().includes(text)) return false;
      return true;
    });
    const sort = q.sort ?? 'rating';
    rows = [...rows].sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : sort === 'newest' ? b.createdAt.localeCompare(a.createdAt) : b.rating - a.rating || b.reviewCount - a.reviewCount,
    );
    return rows;
  }

  /** Public page of one company: by slug or id. Non-approved companies are returned too; the page decides who may see them. */
  async findBySlugOrId(key: string): Promise<CompanyRecord | null> {
    return (await this.findBySlug(key)) ?? (await this.getById(key));
  }

  getById(id: string): Promise<CompanyRecord | null> {
    return this.api.get<CompanyRecord>(RESOURCE, id);
  }

  async findBySlug(slug: string): Promise<CompanyRecord | null> {
    const rows = await this.api.list<CompanyRecord>(RESOURCE, { slug });
    return rows.find((c) => c.slug === slug) ?? null;
  }

  async findByOwner(ownerUserId: string): Promise<CompanyRecord | null> {
    const rows = await this.api.list<CompanyRecord>(RESOURCE, { ownerUserId });
    return rows.find((c) => c.ownerUserId === ownerUserId) ?? null;
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base = slugify(name);
    for (let n = 1; n <= 50; n++) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      if (!(await this.findBySlug(candidate))) return candidate;
    }
    return `${base}-${Date.now()}`;
  }

  /** A new company always starts as `pending` with one history entry. */
  async create(input: NewCompanyInput): Promise<CompanyRecord> {
    const name = input.name.trim();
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
      contact: { ...defaults.contact, ...input.contact },
      address: { ...defaults.address, city: input.governorate, governorate: input.governorate },
      serviceAreas: [input.governorate],
      status: 'pending',
      statusHistory: [{ status: 'pending', reason: '', byUserId: null, at: now }],
    };
    return this.api.create<CompanyRecord>(RESOURCE, body);
  }

  update(id: string, patch: Partial<Omit<CompanyRecord, 'id' | 'createdAt'>>): Promise<CompanyRecord> {
    return this.api.update<CompanyRecord>(RESOURCE, id, { ...patch, updatedAt: new Date().toISOString() });
  }

  /** Approve, reject or suspend: always appends a history entry (reject and suspend need a reason). */
  async setStatus(id: string, status: CompanyStatus, reason: string, adminUserId: string): Promise<CompanyRecord> {
    const company = await this.getById(id);
    if (!company) throw new ApiError(404, 'Company not found.');
    const text = reason.trim();
    if ((status === 'rejected' || status === 'suspended') && !text) {
      throw new ApiError(400, 'A reason is required to reject or suspend a company.');
    }
    const at = new Date().toISOString();
    const updated = await this.update(id, {
      status,
      statusReason: status === 'approved' ? '' : text,
      statusHistory: [...company.statusHistory, { status, reason: status === 'approved' ? '' : text, byUserId: adminUserId, at }],
      reviewedBy: adminUserId,
      reviewedAt: at,
    });
    void this.notifications.companyDecision(company.ownerUserId, status, company.name, text); // ACC-06
    if (status === 'approved') {
      // an approved company activates its owner account (pending -> active)
      const owner = await this.users.getById(company.ownerUserId);
      if (owner && owner.status === 'pending') await this.users.update(owner.id, { status: 'active', statusReason: '', statusChangedAt: at, statusChangedBy: adminUserId }); // no second notification: the company one covers it
    }
    return updated;
  }

  approve(id: string, adminUserId: string): Promise<CompanyRecord> {
    return this.setStatus(id, 'approved', '', adminUserId);
  }

  reject(id: string, reason: string, adminUserId: string): Promise<CompanyRecord> {
    return this.setStatus(id, 'rejected', reason, adminUserId);
  }

  suspend(id: string, reason: string, adminUserId: string): Promise<CompanyRecord> {
    return this.setStatus(id, 'suspended', reason, adminUserId);
  }

  remove(id: string): Promise<void> {
    return this.api.remove(RESOURCE, id);
  }
}
