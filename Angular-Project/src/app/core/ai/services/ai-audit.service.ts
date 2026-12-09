import { ListReadError, listBody, listFromError } from '../../data/api-read';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../auth/auth.service';
import type { UserRole } from '../../auth/auth.models';
import { environment } from '../../../../environments/environment';
import { AI_CONFIG } from '../config/ai.config';

/**
 * Operational audit of AI tool use. It stores ONLY: request id (random), when, which role, capability, which tool, allowed or denied,
 * a fixed reason code, the duration and the model id. Never the conversation, the prompt, the tool arguments, ids of people, tokens or documents.
 *
 * Honest limit: every record is kept in THIS browser (a ring of the last 200). When environment.aiAuditUrl names a MockAPI collection,
 * each record is also POSTed there and listSharedForAdmin() reads it back. Neither is tamper-proof: MockAPI accepts writes from any
 * client and has no server-side rule restricting reads, so this is operational telemetry, not a secure audit trail.
 */
export type AiAuditResult = 'allowed' | 'denied' | 'failed' | 'cancelled';
export type AiAuditReason =
  | 'ok' | 'unknown-or-not-permitted' | 'unavailable' | 'invalid-arguments' | 'business-rule' | 'not-confirmed' | 'tool-error' | 'account-changed' | 'unconfirmed-write' | 'duplicate-write';

export interface AiAuditRecord {
  id: string;
  /** One id per assistant answer: every tool call of that answer shares it. Random, carries no user data. */
  requestId: string;
  at: string;
  actorRole: UserRole;
  capability: 'ai:use';
  tool: string;
  result: AiAuditResult;
  reason: AiAuditReason;
  durationMs: number | null;
  /** The approved model that chose the tool (AI_CONFIG.models.agent). */
  model: string;
}

export interface AiAuditSink {
  append(record: AiAuditRecord): void | Promise<void>;
}

export interface AiAuditView {
  /** listForAdmin() always reads this browser's copy; the shared copy comes from listSharedForAdmin(). */
  scope: 'this-browser' | 'platform';
  tamperProof: false;
  records: AiAuditRecord[];
}

const KEY = 'se.ai.audit.v1';
const MAX = 200;

@Injectable({ providedIn: 'root' })
export class AiAuditService {
  private readonly auth = inject(AuthService);
  /** Optional shared store (none is approved yet). A failing sink never breaks the AI call. */
  sink: AiAuditSink | null = sharedSink();
  private counter = 0;

  /**
   * Administrator read of the shared store when environment.aiAuditUrl is configured (newest first). It is still NOT tamper-proof:
   * MockAPI accepts writes from any client. Without the URL it throws, so the page shows the local telemetry and says so.
   */
  async listSharedForAdmin(): Promise<AiAuditRecord[]> {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can read the AI audit records.');
    const url = auditUrl();
    if (!url) throw new Error('No shared audit store is configured (environment.aiAuditUrl).');
    // R-05: a 404 on this unfiltered read means the configured `aiAudit` collection is missing; it is an error, not "no records".
    let response: Response;
    try {
      response = await fetch(url);
    } catch {
      throw new ListReadError('network', 0);
    }
    if (!response.ok) listFromError(response.status, false);
    const rows = listBody<AiAuditRecord>(await response.json().catch(() => null));
    return rows.filter((r) => r && typeof r.tool === 'string' && typeof r.at === 'string').sort((a, b) => b.at.localeCompare(a.at));
  }

  record(entry: { role: UserRole; tool: string; result: AiAuditResult; reason: AiAuditReason; durationMs?: number | null; requestId?: string }): void {
    const record: AiAuditRecord = {
      id: `${Date.now().toString(36)}-${(this.counter++).toString(36)}`,
      requestId: (entry.requestId ?? 'none').slice(0, 64),
      at: new Date().toISOString(),
      actorRole: entry.role,
      capability: 'ai:use',
      tool: entry.tool.slice(0, 64),
      result: entry.result,
      reason: entry.reason,
      durationMs: entry.durationMs === undefined || entry.durationMs === null ? null : Math.max(0, Math.round(entry.durationMs)),
      model: AI_CONFIG.models.agent[0] ?? 'unknown',
    };
    try {
      const rows = this.read();
      rows.push(record);
      globalThis.localStorage?.setItem(KEY, JSON.stringify(rows.slice(-MAX)));
    } catch {
      // storage full or blocked: auditing must never stop the assistant
    }
    try {
      void Promise.resolve(this.sink?.append(record)).catch(() => undefined);
    } catch {
      // same rule for the shared sink
    }
  }

  /** Administrator only. Newest first. */
  listForAdmin(): AiAuditView {
    if (!this.auth.hasRole(['admin'])) throw new Error('Only an administrator can read the AI audit records.');
    return { scope: 'this-browser', tamperProof: false, records: this.read().reverse() };
  }

  private read(): AiAuditRecord[] {
    try {
      const data: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]');
      return Array.isArray(data) ? (data as AiAuditRecord[]).filter((r) => r && typeof r.id === 'string' && typeof r.tool === 'string') : [];
    } catch {
      return [];
    }
  }
}

const auditUrl = (): string => ((environment as { aiAuditUrl?: string }).aiAuditUrl ?? '').trim();

/** POSTs each record (only the safe fields above) to the configured shared resource; none is configured until the team creates it. */
function sharedSink(): AiAuditSink | null {
  const url = auditUrl();
  if (!/^https:\/\/[a-z0-9]+\.mockapi\.io\//.test(url)) return null;
  return {
    async append(record) {
      const { id: _localId, ...safe } = record;
      await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...safe, localId: _localId }) });
    },
  };
}

