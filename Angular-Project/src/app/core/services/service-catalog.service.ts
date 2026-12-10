import { Injectable, inject } from '@angular/core';
import type { ServiceRecord, ServiceType } from '../models/service.model';
import { ApiError } from '../data/mock-api.service';
import { DANA_MOCK_API } from '../../members/dana/dana-mock-api';

const SERVICES_RESOURCE = 'api/v1/services';

@Injectable({ providedIn: 'root' })
export class ServiceCatalogService {
  private readonly api = inject(DANA_MOCK_API);

  async listAll(): Promise<ServiceRecord[]> {
    return this.api.list<ServiceRecord>(SERVICES_RESOURCE);
  }

  async listPublished(type?: ServiceType): Promise<ServiceRecord[]> {
    return (await this.listAll()).filter((record) => record.status === 'published' && (!type || record.serviceType === type));
  }

  async listByCompany(companyId: string): Promise<ServiceRecord[]> {
    return (await this.listAll()).filter((record) => record.companyId === companyId);
  }

  async getById(id: string): Promise<ServiceRecord | null> {
    try {
      const record = await this.api.get<ServiceRecord>(SERVICES_RESOURCE, id);
      return record?.status === 'published' ? record : null;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }

  async create(record: Omit<ServiceRecord, 'id' | 'createdAt'>): Promise<ServiceRecord> {
    return this.api.create<ServiceRecord>(SERVICES_RESOURCE, record);
  }

  async update(id: string, changes: Partial<ServiceRecord>): Promise<ServiceRecord | null> {
    try {
      const current = await this.api.get<ServiceRecord>(SERVICES_RESOURCE, id);
      return current ? await this.api.update<ServiceRecord>(SERVICES_RESOURCE, id, { ...current, ...changes }) : null;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }
}
