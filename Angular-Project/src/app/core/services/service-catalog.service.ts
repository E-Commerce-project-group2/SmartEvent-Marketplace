import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ServiceRecord, ServiceType } from '../models/service.model';

const SERVICES_URL = 'https://6b18444a024dcaf4a4c13288.mockapi.io/api/v1/services';

@Injectable({ providedIn: 'root' })
export class ServiceCatalogService {
  private readonly http = inject(HttpClient);

  async listAll(): Promise<ServiceRecord[]> {
    return (await firstValueFrom(this.http.get<ServiceRecord[]>(SERVICES_URL))) ?? [];
  }

  async listPublished(type?: ServiceType): Promise<ServiceRecord[]> {
    return (await this.listAll()).filter((record) => record.status === 'published' && (!type || record.serviceType === type));
  }

  async listByCompany(companyId: string): Promise<ServiceRecord[]> {
    return (await this.listAll()).filter((record) => record.companyId === companyId);
  }

  async getById(id: string): Promise<ServiceRecord | null> {
    try {
      const record = await firstValueFrom(this.http.get<ServiceRecord>(`${SERVICES_URL}/${encodeURIComponent(id)}`));
      return record.status === 'published' ? record : null;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }

  async create(record: Omit<ServiceRecord, 'id' | 'createdAt'>): Promise<ServiceRecord> {
    return firstValueFrom(this.http.post<ServiceRecord>(SERVICES_URL, record));
  }

  async update(id: string, changes: Partial<ServiceRecord>): Promise<ServiceRecord | null> {
    try {
      return await firstValueFrom(this.http.patch<ServiceRecord>(`${SERVICES_URL}/${encodeURIComponent(id)}`, changes));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }
}
