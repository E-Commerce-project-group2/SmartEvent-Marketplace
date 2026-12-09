import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faqProblem, faqRecordsToEntries, faqToKnowledgeMarkdown, nextFaqVersion, publishedFaq } from './faq-knowledge';
import type { FaqEntry } from './faq-knowledge';

const e = (o: Partial<FaqEntry> = {}): FaqEntry => ({ id: '1', question: 'How do I rent?', answer: 'Pick dates.', status: 'published', ...o });

test('only published public entries become knowledge', () => {
  const md = faqToKnowledgeMarkdown([e(), e({ id: '2', question: 'Draft?', status: 'draft' }), e({ id: '3', question: 'Hidden?', status: 'hidden' }), e({ id: '4', question: 'Admin only?', audience: ['admin'] })]);
  assert.match(md, /## How do I rent\?/);
  assert.doesNotMatch(md, /Draft|Hidden|Admin only/);
});

test('invalid entries are rejected and nothing published gives an empty text', () => {
  assert.match(faqProblem(e({ question: ' ' })), /question/);
  assert.match(faqProblem(e({ answer: 'x'.repeat(2001) })), /answer/);
  assert.equal(faqToKnowledgeMarkdown([e({ answer: '' })]), '');
  assert.equal(faqToKnowledgeMarkdown([]), '');
});

const text = { questionEn: 'Can I return early?', answerEn: 'Yes, the supplier policy applies.', questionAr: 'هل يمكنني الإرجاع مبكراً؟', answerAr: 'نعم، تطبق سياسة المورد.' };

test('D18-1: every save is a new version with history and timestamps; publishing sets publishedAt', () => {
  const draft = nextFaqVersion(null, text, 'draft', '2026-12-09T10:00:00Z', 'admin1');
  assert.equal(draft.problem, '');
  assert.equal(draft.record!.version, 1);
  assert.equal(draft.record!.publishedAt, null);
  const current = { id: 'f1', ...draft.record! };
  const pub = nextFaqVersion(current, { ...text, answerEn: 'Yes. The policy accepted at checkout applies.' }, 'published', '2026-12-09T11:00:00Z', 'admin1');
  assert.equal(pub.record!.version, 2);
  assert.equal(pub.record!.publishedAt, '2026-12-09T11:00:00Z');
  assert.deepEqual(pub.record!.versions.map((v) => [v.version, v.status]), [[1, 'draft'], [2, 'published']]);
  assert.equal(pub.record!.createdAt, '2026-12-09T10:00:00Z');
});

test('D18-2: both languages are required; archived entries go back to draft before publishing', () => {
  assert.match(nextFaqVersion(null, { ...text, answerAr: ' ' }, 'draft', 'x', 'a').problem, /Arabic answer/);
  const archived = { id: 'f1', ...nextFaqVersion(null, text, 'archived', 'x', 'a').record! };
  assert.match(nextFaqVersion(archived, text, 'published', 'y', 'a').problem, /restored as a draft/);
  assert.equal(nextFaqVersion(archived, text, 'draft', 'y', 'a').problem, '');
});

test('D18-3: the public page and the assistant get published entries only, in both languages', () => {
  const mk = (id: string, status: string, order = 0) => ({ id, ...text, questionEn: `Q ${id}?`, status, version: 1, order, versions: [], createdAt: id, updatedAt: id, publishedAt: null });
  const rows = publishedFaq([mk('b', 'published', 2), mk('a', 'published', 1), mk('c', 'draft'), mk('d', 'archived'), { junk: true }]);
  assert.deepEqual(rows.map((r) => r.id), ['a', 'b']);
  const md = faqToKnowledgeMarkdown(faqRecordsToEntries(rows));
  assert.match(md, /## Q a\?/);
  assert.match(md, /هل يمكنني الإرجاع مبكراً؟/);
  assert.doesNotMatch(md, /Q c|Q d/);
});
