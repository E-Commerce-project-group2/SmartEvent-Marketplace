export type ServiceType = 'service' | 'venue' | 'catering';

export interface ServiceRecord {
  id: string;
  companyId: string;
  categoryId: string;
  serviceType: ServiceType;
  /** Optional category-specific facts entered and verified by the service provider. */
  providerDetails?: Record<string, string | number | boolean | string[]>;
  name: string;
  description: string;
  images: { url: string; alt?: string }[];
  pricing: { model: 'per_hour' | 'per_person' | 'fixed' | string; amount: number; currency: string; minOrder?: number };
  packages: { id: string; name: string; price: number; includes: string[] }[];
  /** Per-service work samples; company-wide portfolio remains in the company owner's model. */
  portfolio?: { id: string; title: string; description: string; imageUrl: string; altText: string; kind: 'completed_work' | 'concept'; permissionConfirmed: boolean }[];
  coverage: { cities: string[]; notes?: string };
  availability: { leadTimeDays: number; blockedDates: string[]; openingHours?: { from: string; to: string } };
  venue?: { capacity: { min: number; max: number }; areaM2?: number; amenities: string[]; address: string; city: string; lat?: number; lng?: number; locationIsApproximate?: boolean; rules: string[]; eventTypes?: string[]; services?: string[]; equipment?: string[] } | null;
  catering?: { pricePerPerson: number; minGuests: number; maxGuests: number; menu: { id: string; name: string; section: string; pricePerPerson: number; dietary: string[] }[]; staffIncluded: boolean } | null;
  bookingTerms: string[];
  rating: { avg: number; count: number };
  status: 'published' | 'suspended' | string;
  createdAt: string;
}
