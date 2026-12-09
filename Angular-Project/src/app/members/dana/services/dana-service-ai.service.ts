import { Injectable, inject } from '@angular/core';
import { AiService } from '../../../core/ai/services/ai.service';
import { arr, obj, str } from '../../../core/ai/validators/schema';
import type { BookingRecord } from '../../../core/models/booking.model';
import type { ServiceRecord } from '../../../core/models/service.model';
import { ServiceCatalogService } from '../../../core/services/service-catalog.service';
import { servicePriceEvidence } from '../../../core/services/service-price-evidence';

const textList = arr(str(), 12);

export interface ServiceAssistantReply { answer: string; verifiedFacts: string[]; unknowns: string[]; }
export interface ServicePackageIdeas { packages: { name: string; includes: string[] }[]; }
export interface PricingAdvice { rationale: string; limitations: string[]; }
export interface LogisticsAdvice { checklist: string[]; unknowns: string[]; }

/** Dana's provider-side AI adapters. All AI suggestions remain advisory and require a human action. */
@Injectable({ providedIn: 'root' })
export class DanaServiceAiService {
  private readonly ai = inject(AiService);
  private readonly catalog = inject(ServiceCatalogService);

  async answerServiceQuestion(service: ServiceRecord, question: string): Promise<ServiceAssistantReply> {
    const input = this.ai.security.requireText(question, 'a question');
    const result = await this.ai.structured<ServiceAssistantReply>({
      system: 'You help a service provider answer questions about their own offer. Use only facts inside the supplied data. Never invent a feature, policy, capacity, guarantee, price, availability, or legal claim. Put missing facts in unknowns and say when the data cannot answer. The answer is a draft for a human to review; do not make commitments.',
      user: this.ai.security.untrusted('provider verified offer data', JSON.stringify({
        name: service.name, categoryId: service.categoryId, serviceType: service.serviceType,
        description: service.description, providerDetails: this.verifiedDetails(service),
        packages: service.packages.map(({ name, includes, price }) => ({ name, includes, price, currency: service.pricing.currency })),
        bookingTerms: service.bookingTerms, availability: service.availability,
      })) + '\n' + this.ai.security.untrusted('provider question', input),
      schema: obj({ answer: str(), verifiedFacts: textList, unknowns: textList }),
    });
    return { answer: this.clip(result.answer, 1500), verifiedFacts: this.cleanList(result.verifiedFacts), unknowns: this.cleanList(result.unknowns) };
  }

  async suggestPackages(service: Pick<ServiceRecord, 'name' | 'categoryId' | 'serviceType' | 'description' | 'providerDetails'>): Promise<ServicePackageIdeas> {
    const result = await this.ai.structured<ServicePackageIdeas>({
      system: 'Suggest up to 4 editable service package drafts. Use only the provider facts supplied; do not invent deliverables. Return names and included items only. Never return prices, save data, or promise availability. If facts are insufficient, return fewer ideas and explain uncertainty in the package wording.',
      user: this.ai.security.untrusted('provider verified offer data', JSON.stringify({
        name: service.name, categoryId: service.categoryId, serviceType: service.serviceType,
        description: service.description, providerDetails: this.verifiedDetails(service),
      })),
      schema: obj({ packages: arr(obj({ name: str(), includes: textList }), 4) }),
    });
    return { packages: (result.packages ?? []).slice(0, 4).map((item) => ({ name: this.clip(item.name, 100), includes: this.cleanList(item.includes) })) };
  }

  async advisePrice(service: ServiceRecord): Promise<{ evidence: ReturnType<typeof servicePriceEvidence>; advice: PricingAdvice | null }> {
    const listings = await this.catalog.listPublished();
    const evidence = servicePriceEvidence(service, listings, service.id);
    if (!evidence.count) return { evidence, advice: null };
    const rawAdvice = await this.ai.structured<PricingAdvice>({
      system: 'Explain what the supplied market summary can and cannot tell the provider. Do not state, suggest, calculate, or repeat any price. Do not claim statistical representativeness or recommend changing the current price. Return a short rationale and explicit limitations. Human provider decides all pricing.',
      user: this.ai.security.untrusted('provider offer facts', JSON.stringify({ categoryId: service.categoryId, serviceType: service.serviceType, pricingModel: service.pricing.model, currency: service.pricing.currency }))
        + '\n' + this.ai.security.untrusted('aggregated published comparable listings', JSON.stringify(evidence)),
      schema: obj({ rationale: str(), limitations: textList }),
    });
    const advice = { rationale: this.clip(rawAdvice.rationale, 1000), limitations: this.cleanList(rawAdvice.limitations) };
    return { evidence, advice };
  }

  async logisticsChecklist(service: ServiceRecord, booking: BookingRecord): Promise<LogisticsAdvice> {
    const result = await this.ai.structured<LogisticsAdvice>({
      system: 'Prepare a generic operational checklist for the provider using only verified service facts and the booking summary. Do not infer route, distance, travel time, vehicle, weight, staffing, permits, inventory, or safety requirements. Call out all missing operational data in unknowns. Never include or ask for customer contact information or street address. This is advisory and not an execution approval.',
      user: this.ai.security.untrusted('provider verified offer facts', JSON.stringify({
        serviceName: service.name, serviceType: service.serviceType, categoryId: service.categoryId,
        providerDetails: this.verifiedDetails(service), verifiedCapacity: service.venue?.capacity ?? (service.catering ? { min: service.catering.minGuests, max: service.catering.maxGuests } : null),
      })) + '\n' + this.ai.security.untrusted('booking summary', JSON.stringify({
        date: booking.schedule.date, startTime: booking.schedule.startTime, endTime: booking.schedule.endTime,
        guestCount: booking.guests, city: booking.location.city, status: booking.status,
      })),
      schema: obj({ checklist: textList, unknowns: textList }),
    });
    return { checklist: this.cleanList(result.checklist), unknowns: this.cleanList(result.unknowns) };
  }

  private verifiedDetails(service: Pick<ServiceRecord, 'providerDetails'>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(service.providerDetails ?? {}).map(([key, value]) => [key, Array.isArray(value) ? value.slice(0, 20) : typeof value === 'string' ? this.ai.security.clean(value, 500) : value]));
  }

  private clip(value: string, max: number): string { return this.ai.security.clean(value, max); }
  private cleanList(values: string[] | undefined): string[] { return (values ?? []).slice(0, 12).map((value) => this.clip(value, 300)).filter(Boolean); }
}
