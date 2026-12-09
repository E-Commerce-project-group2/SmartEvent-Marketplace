/**
 * FAQ publication for the assistant. Only entries an administrator has published become knowledge text; drafts and hidden entries
 * never reach the model. Pure: where the entries are stored is an open team decision (ADM-08), so this takes them as input.
 */
export interface FaqEntry {
  id: string;
  question: string;
  answer: string;
  status: 'draft' | 'published' | 'hidden' | 'archived';
  /** Arabic text (Decision 18: the FAQ is bilingual). */
  questionAr?: string;
  answerAr?: string;
  /** Roles allowed to see it; empty or missing = public. */
  audience?: string[];
}

const MAX_QUESTION = 200;
const MAX_ANSWER = 2000;

export function faqProblem(e: FaqEntry): string {
  if (!e.id?.trim()) return 'The entry needs an id.';
  if (!e.question?.trim() || e.question.length > MAX_QUESTION) return `The question is required (up to ${MAX_QUESTION} characters).`;
  if (!e.answer?.trim() || e.answer.length > MAX_ANSWER) return `The answer is required (up to ${MAX_ANSWER} characters).`;
  return '';
}

/** Markdown in the format the knowledge loader chunks by heading. Invalid or unpublished entries are skipped. */
export function faqToKnowledgeMarkdown(entries: readonly FaqEntry[]): string {
  const ok = entries.filter((e) => e.status === 'published' && !faqProblem(e) && !(e.audience?.length));
  if (!ok.length) return '';
  const ar = (e: FaqEntry) => (e.questionAr?.trim() && e.answerAr?.trim() ? `\n## ${e.questionAr.trim().replace(/\s+/g, ' ')}\n\n${e.answerAr.trim()}\n` : '');
  return `# Frequently asked questions\n\n${ok.map((e) => `## ${e.question.trim().replace(/\s+/g, ' ')}\n\n${e.answer.trim()}\n${ar(e)}`).join('\n')}`;
}

/**
 * Decision 18 (approved by Tariq, 2026-12-09): administrator-managed bilingual FAQ with draft → published → archived, a version
 * number, a history of every saved version and timestamps. Stored in the team's MockAPI `faq` collection (environment.faqUrl).
 * MockAPI has no server-side authorization: the administrator check is in this app only.
 */
export type FaqStatus = 'draft' | 'published' | 'archived';

export interface FaqVersion {
  version: number;
  status: FaqStatus;
  questionEn: string;
  answerEn: string;
  questionAr: string;
  answerAr: string;
  at: string;
  byUserId: string;
}

export interface FaqRecord {
  id: string;
  questionEn: string;
  answerEn: string;
  questionAr: string;
  answerAr: string;
  status: FaqStatus;
  version: number;
  order: number;
  versions: FaqVersion[];
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export type FaqText = Pick<FaqRecord, 'questionEn' | 'answerEn' | 'questionAr' | 'answerAr'>;
const MAX_VERSIONS = 20;

export function faqTextProblem(t: FaqText): string {
  for (const [q, a, lang] of [[t.questionEn, t.answerEn, 'English'], [t.questionAr, t.answerAr, 'Arabic']] as const) {
    if (!q?.trim() || q.length > MAX_QUESTION) return `The ${lang} question is required (up to ${MAX_QUESTION} characters).`;
    if (!a?.trim() || a.length > MAX_ANSWER) return `The ${lang} answer is required (up to ${MAX_ANSWER} characters).`;
  }
  return '';
}

const MOVES: Record<FaqStatus, FaqStatus[]> = { draft: ['draft', 'published', 'archived'], published: ['draft', 'published', 'archived'], archived: ['draft'] };

/** A new version: every save adds one, the history keeps the last 20. Archived entries must go back to draft before publishing. */
export function nextFaqVersion(current: FaqRecord | null, text: FaqText, to: FaqStatus, at: string, byUserId: string): { problem: string; record: Omit<FaqRecord, 'id'> | null } {
  const problem = faqTextProblem(text);
  if (problem) return { problem, record: null };
  if (current && !MOVES[current.status].includes(to)) return { problem: 'An archived question must be restored as a draft before it is published.', record: null };
  const version = (current?.version ?? 0) + 1;
  const clean = { questionEn: text.questionEn.trim(), answerEn: text.answerEn.trim(), questionAr: text.questionAr.trim(), answerAr: text.answerAr.trim() };
  const entry: FaqVersion = { version, status: to, ...clean, at, byUserId };
  return {
    problem: '',
    record: {
      ...clean, status: to, version, order: current?.order ?? 0,
      versions: [...(current?.versions ?? []), entry].slice(-MAX_VERSIONS),
      createdAt: current?.createdAt ?? at, updatedAt: at,
      publishedAt: to === 'published' ? at : (current?.publishedAt ?? null),
    },
  };
}

export function isFaqRecord(v: unknown): v is FaqRecord {
  const r = v as FaqRecord;
  return !!r && typeof r.id === 'string' && ['draft', 'published', 'archived'].includes(r.status) && typeof r.questionEn === 'string'
    && typeof r.answerEn === 'string' && typeof r.questionAr === 'string' && typeof r.answerAr === 'string' && Number.isInteger(r.version);
}

/** What the public page and the assistant may read: published, valid entries only, in the administrator's order. */
export function publishedFaq(records: readonly unknown[]): FaqRecord[] {
  return records.filter(isFaqRecord).filter((r) => r.status === 'published' && !faqTextProblem(r)).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
}

export function faqRecordsToEntries(records: readonly FaqRecord[]): FaqEntry[] {
  return records.map((r) => ({ id: r.id, question: r.questionEn, answer: r.answerEn, questionAr: r.questionAr, answerAr: r.answerAr, status: r.status }));
}
