// Builds the real AI services outside a browser. Only the account, the External API and the DOM are stand-ins.
import '@angular/compiler';
import { HttpClient } from '@angular/common/http';
import { Injector } from '@angular/core';
import { readFile } from 'node:fs/promises';
import { from } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { AuthorizationService } from '../../auth/authorization.service';
import { MockApiService } from '../../data/mock-api.service';
import { AiService } from '../services/ai.service';
import { AiAgentService } from '../services/ai-agent.service';
import { AiCatalogService } from '../services/ai-catalog.service';
import { AiGatewayService } from '../services/ai-gateway.service';
import { AiImageGenerationService } from '../services/ai-image-generation.service';
import { AiMemoryService } from '../services/ai-memory.service';
import { AiRagService } from '../services/ai-rag.service';
import { AiSecurityService } from '../services/ai-security.service';
import { AiVisionService } from '../services/ai-vision.service';

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('/ollama')) return realFetch(`http://127.0.0.1:11434${url.slice(7)}`, init);
  if (url.startsWith('/comfy')) return realFetch(`http://127.0.0.1:8188${url.slice(6)}`, init);
  if (url.startsWith('ai/')) return new Response(await readFile(`public/${url}`));
  return realFetch(input, init);
}) as typeof fetch;

const store = new Map<string, string>();
(globalThis as Record<string, unknown>)['sessionStorage'] = new Proxy(
  { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  { ownKeys: () => [...store.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) },
);

const product = (id: string, name: string, category: string, price: number, companyId = '1', extra: object = {}) => ({
  id, companyId, name, category, description: `${name} for events`, images: [], offerType: 'both', salePrice: price * 12, rentPricePerDay: price,
  rentPricePerWeek: 0, quantity: 100, rentQuantity: 300, deposit: 0, deliveryFee: 5, condition: 'good', rating: 4.5, reviewCount: 6, status: 'active', ...extra,
});

/** Test fixtures only. */
export const FIXTURES: Record<string, object[]> = {
  products: [
    product('p1', 'White folding chair', 'Chairs', 1),
    product('p2', 'Gold chiavari chair', 'Chairs', 2, '2'),
    product('p3', 'Round banquet table 180cm', 'Tables', 6),
    product('p4', 'PA speaker set', 'Sound', 35, '2'),
    product('p5', 'Warm string lights', 'Lighting', 4),
    product('p6', 'Hidden draft item', 'Chairs', 1, '1', { status: 'draft' }),
  ],
  services: [{ id: 's1', companyId: '3', kind: 'venue', name: 'Garden Hall', category: 'venue', price: 600, unit: 'day', capacity: 200, location: 'Amman' }],
  rentals: [{ id: 'r1', userId: 'u2', productId: 'p1', quantity: 250, start: '2027-03-01', end: '2027-03-03', status: 'confirmed', number: 'RNT-OTHER', total: 10 }],
  orders: [{ id: 'o1', userId: 'u1', number: 'ORD-MINE', status: 'pending', total: 25 }],
};

export function harness(role = 'customer', fixtures = FIXTURES) {
  const user = { id: 'u1', role, companyId: role === 'customer' ? null : '1', email: 'test@example.test', status: 'active' };
  const services = [AiService, AiAgentService, AiCatalogService, AiGatewayService, AiImageGenerationService, AiMemoryService, AiRagService, AiSecurityService, AiVisionService];
  const injector = Injector.create({
    providers: [
      ...services.map((s) => ({ provide: s, useClass: s, deps: [] })),
      { provide: AuthService, useValue: { user: () => user } },
      {
        // stand-in for AuthorizationService.aiContext(): the real one is covered in core/auth/tests
        provide: AuthorizationService,
        useValue: { aiContext: async () => (user.status === 'active' ? { userId: user.id, role: user.role, companyId: user.companyId, capabilities: ['ai:use'], serviceCategorySlug: null, accountStatus: 'active', canMutateAccounts: false } : null) },
      },
      {
        provide: HttpClient,
        useValue: {
          get: (url: string, options: { params: Record<string, string | number> }) =>
            from(realFetch(`${url}?${new URLSearchParams(options.params as Record<string, string>)}`).then((r) => r.json())),
        },
      },
      { provide: MockApiService, useValue: { list: async (r: string) => fixtures[r] ?? [] } },
    ],
  });
  return { ai: injector.get(AiService), injector, user };
}

/** Stands in for the browser canvas: passes the original image bytes through unchanged. */
export function stubCanvas(): void {
  type Bitmap = { width: number; height: number; close(): void; bytes: Buffer };
  const g = globalThis as Record<string, unknown>;
  g['createImageBitmap'] = async (file: Blob): Promise<Bitmap> => ({ width: 1024, height: 768, close: () => {}, bytes: Buffer.from(await file.arrayBuffer()) });
  g['document'] = {
    createElement: () => {
      let bytes = Buffer.alloc(0);
      return {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: (b: Bitmap) => (bytes = b.bytes) }),
        toDataURL: () => `data:image/png;base64,${bytes.toString('base64')}`,
        toBlob: (done: (b: Blob) => void) => done(new Blob([bytes], { type: 'image/png' })),
      };
    },
  };
}
