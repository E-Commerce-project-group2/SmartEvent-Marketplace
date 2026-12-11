// AIF additions of 2026-12-11: inventory unit notes (23), team messages (26), package suggestions (12), background removal workflow (10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unitPlace, withUnitNote } from '../services/unit-codes';
import { keepUnitNotes } from '../services/product-record';
import { teamThread } from '../../features/customer/events/components/event-team-messages/event-team-messages.rules';
import { suggestPackage } from '../../features/ai/package-suggest';
import { fillWorkflow } from '../ai/services/ai-image-generation.service';
import type { CommentModel } from '../../features/customer/events/models/comment.model';
import type { AiService } from '../ai/services/ai.service';

const tracking = { prefix: 'CH', first: 1, count: 3 };
test('AIF-23 unit place: a rental wins, then the unit note, then the storage place', () => {
  const codes = ['CH-0001', 'CH-0002', 'CH-0003'];
  const first = codes[0]!;
  const t = withUnitNote({ ...tracking, location: 'Warehouse A' }, first, { location: 'Truck 2', condition: 'Scratch' }, '2026-12-11T00:00:00Z');
  assert.equal(unitPlace(t, first, 'R9'), 'With the customer (rental R9)');
  assert.equal(unitPlace(t, first, null), 'Truck 2');
  assert.equal(unitPlace(t, codes[1]!, null), 'Warehouse A');
  assert.equal(unitPlace({ ...tracking }, codes[1]!, null), 'Not recorded');
  assert.deepEqual(t.units?.[first], { location: 'Truck 2', condition: 'Scratch', updatedAt: '2026-12-11T00:00:00Z' });
  assert.equal(withUnitNote(t, first, { location: ' ', condition: '' }).units, undefined, 'blank values remove the note');
  assert.throws(() => withUnitNote(t, 'XX-9999', { location: 'a', condition: '' }), /outside the range/);
  assert.equal(withUnitNote(t, codes[1]!, { location: 'x'.repeat(500), condition: '' }).units?.[codes[1]!]?.location?.length, 120);
});

test('AIF-23 product form: changing the code range keeps the storage place and the notes of codes that still exist', () => {
  const old = withUnitNote(withUnitNote({ ...tracking, location: 'Store' }, 'CH-0001', { location: 'Shelf 1', condition: '' }), 'CH-0003', { location: 'Shelf 3', condition: '' });
  const next = keepUnitNotes({ prefix: 'CH', first: 1, count: 2 }, old);
  assert.equal(next.location, 'Store');
  assert.deepEqual(Object.keys(next.units ?? {}), ['CH-0001']);
  assert.deepEqual(keepUnitNotes({ prefix: 'CH', first: 1, count: 2 }, null), { prefix: 'CH', first: 1, count: 2 });
});

test('AIF-26 team thread: only published messages of this event, oldest first', () => {
  const m = (id: string, targetId: string, createdAt: string, status: 'published' | 'hidden' = 'published', targetType: CommentModel['targetType'] = 'event'): CommentModel => ({
    id, targetType, targetId, userId: 'u', authorName: 'A', authorRole: 'owner', parentId: null, body: id, reactions: { like: [], love: [] }, status, createdAt, editedAt: null,
  });
  const rows = [m('b', 'e1', '2026-12-02'), m('a', 'e1', '2026-12-01'), m('x', 'e2', '2026-12-01'), m('h', 'e1', '2026-12-03', 'hidden'), m('p', 'e1', '2026-12-01', 'published', 'product')];
  assert.deepEqual(teamThread(rows, 'e1').map((r) => r.id), ['a', 'b']);
});

test('AIF-12 package suggestion: only own product ids are kept, duplicates merge, prices are never asked of the model', async () => {
  let asked = '';
  const fake = {
    security: { clean: (t: string) => t, untrusted: (_: string, t: string) => t },
    structured: async (r: { system: string; user: string }) => {
      asked = r.system + r.user;
      return { name: ' Wedding set ', description: 'Chairs and a stage for a garden wedding. Rent for one day.', items: [{ id: 'P1', quantity: 100 }, { id: 'P1', quantity: 20 }, { id: 'P2', quantity: 1 }, { id: 'S7', quantity: 1 }] };
    },
  } as unknown as AiService;
  const s = await suggestPackage(fake, { type: 'wedding', guests: 120, requirements: '' }, [{ id: '1', name: 'Chair', category: 'Chairs' }, { id: '2', name: 'Stage', category: 'Stages' }], [{ id: '7', name: 'DJ', kind: 'service', price: 200, unit: 'event' }]);
  assert.equal(s.name, 'Wedding set');
  assert.deepEqual(s.items, [{ productId: '1', quantity: 120 }, { productId: '2', quantity: 1 }]);
  assert.deepEqual(s.services.map((x) => x.id), ['7']);
  assert.match(asked, /Do not mention prices/);
  await assert.rejects(() => suggestPackage(fake, { type: 'wedding', guests: 10, requirements: '' }, [{ id: '1', name: 'Chair', category: 'Chairs' }]), /at least two/);
});

test('AIF-10 background removal workflow: uses ComfyUI\'s own nodes and fills every placeholder', () => {
  const template = JSON.parse(readFileSync('public/ai/workflows/product-cutout.json', 'utf8'));
  const filled = fillWorkflow(template, { IMAGE: 'in.jpg', PREFIX: 'p', BGMODEL: 'birefnet.safetensors' }) as Record<string, { class_type: string; inputs: Record<string, unknown> }>;
  assert.deepEqual(Object.values(filled).map((n) => n.class_type), ['LoadImage', 'LoadBackgroundRemovalModel', 'RemoveBackground', 'InvertMask', 'JoinImageWithAlpha', 'SaveImage']);
  assert.equal(filled['model']!.inputs['bg_removal_name'], 'birefnet.safetensors');
  assert.doesNotMatch(JSON.stringify(filled), /%[A-Z]+%/);
});
