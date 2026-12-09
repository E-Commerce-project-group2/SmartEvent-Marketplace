/**
 * SP38: design concept exchange on a service booking. The provider shares a concept (text, and optionally the https address of an
 * image it already hosts); the customer approves it or asks for a revision with a note. Every version is kept. Images are never
 * stored inside the record (MockAPI rows are small and public): only an https address.
 */
export type ConceptStatus = 'shared' | 'approved' | 'revision_requested';

export interface ConceptVersion {
  version: number;
  description: string;
  imageUrl: string;
  status: ConceptStatus;
  sharedAt: string;
  sharedBy: string;
  customerNote: string;
  decidedAt: string | null;
}

const MAX_TEXT = 1500;
const MAX_NOTE = 500;
const MAX_VERSIONS = 10;

export function latestConcept(concepts: readonly ConceptVersion[] | null | undefined): ConceptVersion | null {
  return concepts?.length ? concepts[concepts.length - 1]! : null;
}

export function shareConcept(concepts: readonly ConceptVersion[] | null | undefined, bookingStatus: string, description: string, imageUrl: string, by: string, at: string): { problem: string; concepts: ConceptVersion[] } {
  const list = [...(concepts ?? [])];
  const text = description.trim();
  const url = imageUrl.trim();
  if (bookingStatus !== 'confirmed') return { problem: 'Concepts can be shared on accepted bookings only.', concepts: list };
  if (text.length < 10 || text.length > MAX_TEXT) return { problem: `Describe the concept (10 to ${MAX_TEXT} characters).`, concepts: list };
  if (url && !/^https:\/\/[^\s]+$/.test(url)) return { problem: 'The image address must start with https://.', concepts: list };
  const last = latestConcept(list);
  if (last?.status === 'shared') return { problem: 'Wait for the customer to answer the current concept.', concepts: list };
  if (last?.status === 'approved') return { problem: 'The customer already approved a concept.', concepts: list };
  if (list.length >= MAX_VERSIONS) return { problem: `At most ${MAX_VERSIONS} concept versions can be shared.`, concepts: list };
  list.push({ version: (last?.version ?? 0) + 1, description: text, imageUrl: url, status: 'shared', sharedAt: at, sharedBy: by, customerNote: '', decidedAt: null });
  return { problem: '', concepts: list };
}

export function answerConcept(concepts: readonly ConceptVersion[] | null | undefined, decision: 'approve' | 'revise', note: string, at: string): { problem: string; concepts: ConceptVersion[] } {
  const list = [...(concepts ?? [])];
  const last = latestConcept(list);
  if (!last || last.status !== 'shared') return { problem: 'There is no concept waiting for your answer.', concepts: list };
  const text = note.trim();
  if (decision === 'revise' && (text.length < 5 || text.length > MAX_NOTE)) return { problem: `Say what should change (5 to ${MAX_NOTE} characters).`, concepts: list };
  if (text.length > MAX_NOTE) return { problem: `The note can have up to ${MAX_NOTE} characters.`, concepts: list };
  list[list.length - 1] = { ...last, status: decision === 'approve' ? 'approved' : 'revision_requested', customerNote: text, decidedAt: at };
  return { problem: '', concepts: list };
}
