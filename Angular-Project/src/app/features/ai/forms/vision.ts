// 01 designer, 02 room scanner, 09 seller, 10 enhancer, 11 condition, 15 visual search, 18 documents.
import { EVENT_TYPES, PRODUCT_CATEGORIES } from '../../../core/ai/models/domain.models';
import type { Product } from '../../../core/ai/models/domain.models';
import { median, money, planLayout } from '../../../core/ai/utils/maths';
import { pdfText, prepareImage, videoFrames } from '../../../core/ai/utils/media';
import type { PreparedImage } from '../../../core/ai/utils/media';
import { IMAGE_PROMPT } from '../../../core/ai/prompts/prompts';
import { arr, int, obj, oneOf, str } from '../../../core/ai/validators/schema';
import { cards, list, NO_CATALOG, table, text } from './kit';
import type { Block, FeatureForm, Io } from './kit';

const IMAGES = 'image/jpeg,image/png,image/webp';

async function pictures(files: File[], max = 4): Promise<PreparedImage[]> {
  if (!files.length) throw new Error('Choose a file first.');
  return Promise.all(files.slice(0, max).map((f) => prepareImage(f)));
}

/** An image step that fails must not lose the analysis already produced. */
async function visual(io: Io, make: () => Promise<Block>): Promise<Block> {
  try {
    return await make();
  } catch (e) {
    if (io.signal.aborted) throw e;
    return list('Image not generated', [e instanceof Error ? e.message : 'Image generation failed.'], 'warn');
  }
}

async function redesign(io: Io, source: Blob, wish: string): Promise<Block> {
  const { prompt } = await io.ai.structured<{ prompt: string }>({ system: IMAGE_PROMPT, user: wish, schema: obj({ prompt: str() }), signal: io.signal });
  const result = await io.ai.generate({ workflow: 'venue-redesign', image: source, prompt, signal: io.signal, onStatus: io.status });
  return {
    kind: 'images',
    title: 'Before and after (concept only, not a promise of how the room will look)',
    items: [{ url: URL.createObjectURL(source), label: 'Your photo' }, { url: result.url, label: `AI concept · seed ${result.seed}` }],
  };
}

const designer: FeatureForm = {
  button: 'Design my event',
  fields: [
    { key: 'type', label: 'Event type', type: 'select', options: EVENT_TYPES, value: 'wedding' },
    { key: 'guests', label: 'Guests', type: 'number', required: true },
    { key: 'theme', label: 'Theme or colours', type: 'text', required: true },
    { key: 'budget', label: 'Budget (JOD)', type: 'number', required: true },
    { key: 'width', label: 'Room width (m)', type: 'number' },
    { key: 'length', label: 'Room length (m)', type: 'number' },
    { key: 'photo', label: 'Venue photo (optional)', type: 'files', accept: IMAGES },
    { key: 'requirements', label: 'Requirements', type: 'textarea' },
    { key: 'offer', label: 'Rent or buy the equipment', type: 'select', options: ['rent', 'buy', 'cheapest'], value: 'rent' },
    { key: 'image', label: 'Generate a conceptual image', type: 'checkbox', value: true },
  ],
  async run(v, io) {
    const { ai, signal } = io;
    const photo = v.files('photo')[0] ? (await pictures(v.files('photo'), 1))[0]! : null;
    let venue = '';
    if (photo) {
      io.status('Looking at your venue…');
      venue = (await ai.vision<{ description: string }>('Describe this venue: space type, walls, floor, windows, existing furniture and lighting.', [photo.base64], obj({ description: str() }), signal)).description;
    }
    io.status('Writing the concept…');
    const design = await ai.structured<{ concept: string; furniture: string; lighting: string; decoration: string; layout: string; equipment: { category: string; quantity: number }[] }>({
      system: 'Design an event concept. Equipment quantities must suit the guest count. Do not mention prices.',
      user: `${v.text('type')} for ${v.num('guests')} guests. Theme: ${ai.security.requireText(v.text('theme'), 'a theme')}. Requirements: ${ai.security.clean(v.text('requirements')) || 'none'}.${venue ? ` Venue: ${venue}` : ''}`,
      schema: obj({ concept: str(), furniture: str(), lighting: str(), decoration: str(), layout: str(), equipment: arr(obj({ category: oneOf(PRODUCT_CATEGORIES), quantity: int(1, 20_000) }), 9) }),
      signal,
    });

    const products = await ai.catalog.products();
    const picked: Product[] = [];
    let total = 0;
    const want = v.text('offer') || 'rent';
    const rows = design.equipment.map((need) => {
      const rent = products
        .filter((p) => p.category === need.category && p.offerType !== 'sale' && p.rentPricePerDay > 0 && p.rentQuantity >= need.quantity)
        .sort((a, b) => a.rentPricePerDay - b.rentPricePerDay)[0];
      const buy = products
        .filter((p) => p.category === need.category && p.offerType !== 'rent' && p.salePrice > 0 && p.quantity >= need.quantity)
        .sort((a, b) => a.salePrice - b.salePrice)[0];
      const rentLine = rent ? money(rent.rentPricePerDay * need.quantity + rent.deliveryFee) : null;
      const buyLine = buy ? money(buy.salePrice * need.quantity + buy.deliveryFee) : null;
      const useRent = want === 'rent' ? rentLine !== null : want === 'buy' ? buyLine === null && rentLine !== null : rentLine !== null && (buyLine === null || rentLine <= buyLine);
      const best = useRent ? rent : buyLine !== null ? buy : undefined;
      const line = useRent ? rentLine! : buyLine ?? 0;
      if (best) picked.push(best);
      total = money(total + line);
      return [need.category, need.quantity, best?.name ?? 'none listed', best ? (useRent ? 'rent' : 'buy') : '-', rentLine ?? '-', buyLine ?? '-', best ? line : '-'];
    });

    const blocks: Block[] = [
      { kind: 'draft', title: 'Concept (edit, then copy or download)', text: `${design.concept}\n\nFurniture: ${design.furniture}\nLighting: ${design.lighting}\nDecoration: ${design.decoration}\nLayout: ${design.layout}` },
      table('Equipment list (rent = one day, delivery included)', ['Category', 'Qty', 'Real listing', 'Chosen', 'Rent JOD', 'Buy JOD', 'Line JOD'], rows),
    ];
    if (total > v.num('budget')) blocks.push(list('Over budget', [`Listed equipment is ${total} JOD, above your ${v.num('budget')} JOD. Reduce quantities or simplify.`], 'warn'));
    blocks.push(products.length ? cards('Matching products', picked) : text('Products', NO_CATALOG));
    if (v.num('width') && v.num('length')) {
      const has = (c: string) => design.equipment.some((e) => e.category === c);
      const layout = planLayout({ widthM: v.num('width'), lengthM: v.num('length'), guests: v.num('guests'), style: v.text('type') === 'conference' ? 'theatre' : 'banquet', stage: true, screen: has('Screens'), lighting: true, sound: true });
      blocks.push({ kind: 'layout', title: `Seating sketch: ${layout.seats} seats`, width: v.num('width'), length: v.num('length'), shapes: layout.shapes }, list('Layout notes', layout.warnings, 'warn'));
    }
    if (v.bool('image')) {
      const wish = `${v.text('type')} setup, theme ${v.text('theme')}. ${design.decoration} ${design.lighting}`;
      blocks.push(
        await visual(io, async () => {
          if (photo) return redesign(io, photo.blob, wish);
          const result = await ai.picture(wish, { signal, onStatus: io.status });
          return { kind: 'images', title: 'Conceptual image (not a photo of real products)', items: [{ url: result.url, label: `AI concept · seed ${result.seed}` }] };
        }),
      );
    }
    return blocks;
  },
};

const scanner: FeatureForm = {
  button: 'Scan room',
  note: 'Photos cannot give reliable measurements or capacity; none are estimated.',
  fields: [
    { key: 'media', label: 'Venue photos (up to 4) or a short video', type: 'files', accept: `${IMAGES},video/mp4,video/webm,video/quicktime`, multiple: true, required: true },
    { key: 'type', label: 'Event type', type: 'select', options: EVENT_TYPES, value: 'wedding' },
    { key: 'guests', label: 'Guests', type: 'number' },
    { key: 'goal', label: 'What would you like it to become?', type: 'text' },
    { key: 'redesign', label: 'Generate a before/after concept', type: 'checkbox' },
  ],
  async run(v, io) {
    const files = v.files('media');
    io.status('Reading the files…');
    const frames = files[0]?.type.startsWith('video/') ? await videoFrames(files[0]) : await pictures(files);
    io.status('Analysing the room…');
    const room = await io.ai.vision<{ summary: string; furniture: string[]; lighting: string; stage: string; decor: string; suggestions: string[]; categories: string[] }>(
      `Analyse the room in these images for a ${v.text('type')}${v.num('guests') ? ` with ${v.num('guests')} guests` : ''}. Goal: ${io.ai.security.clean(v.text('goal')) || 'prepare it for an event'}. Suggest where furniture, stage, screen, lighting and decor should go. Never estimate dimensions or capacity.`,
      frames.map((f) => f.base64),
      obj({ summary: str(), furniture: arr(str(), 10), lighting: str(), stage: str(), decor: str(), suggestions: arr(str(), 8), categories: arr(oneOf(PRODUCT_CATEGORIES), 6) }),
      io.signal,
    );
    const products = await io.ai.catalog.products();
    const blocks: Block[] = [
      text('What is in the room', `${room.summary}\nLighting: ${room.lighting}\nStage: ${room.stage}\nDecoration: ${room.decor}`),
      list('Furniture seen', room.furniture),
      list('Suggestions', room.suggestions),
      products.length ? cards('Inventory that could help', products.filter((p) => room.categories.includes(p.category)).slice(0, 8)) : text('Products', NO_CATALOG),
    ];
    if (v.bool('redesign')) blocks.push(await visual(io, () => redesign(io, frames[0]!.blob, `${v.text('type')} setup. ${v.text('goal') || 'elegant event setup'}. ${room.suggestions.join(', ')}`)));
    return blocks;
  },
};

const seller: FeatureForm = {
  button: 'Draft listing',
  note: 'Check every line. Publishing from this page is not available yet.',
  fields: [
    { key: 'photo', label: 'Product photo', type: 'files', accept: IMAGES, required: true },
    { key: 'notes', label: 'Facts you know (size, material, brand)', type: 'textarea' },
  ],
  async run(v, io) {
    const [photo] = await pictures(v.files('photo'), 1);
    const draft = await io.ai.vision<{ name: string; description: string; category: string; keywords: string[]; visible: string[]; unknown: string[] }>(
      `Draft a listing for this product. "visible" holds only features seen in the photo; "unknown" lists what the seller must supply. Seller notes: ${io.ai.security.clean(v.text('notes')) || 'none'}`,
      [photo!.base64],
      obj({ name: str(), description: str(), category: oneOf(PRODUCT_CATEGORIES), keywords: arr(str(), 10), visible: arr(str(), 8), unknown: arr(str(), 8) }),
      io.signal,
    );
    const peers = (await io.ai.catalog.products()).filter((p) => p.category === draft.category);
    const rent = median(peers.map((p) => p.rentPricePerDay).filter((n) => n > 0));
    const sale = median(peers.map((p) => p.salePrice).filter((n) => n > 0));
    return [
      { kind: 'draft', title: 'Listing draft', text: `Name: ${draft.name}\nCategory: ${draft.category}\nKeywords: ${draft.keywords.join(', ')}\n\n${draft.description}\n\nSeen in the photo: ${draft.visible.join('; ')}` },
      list('Please fill in yourself', draft.unknown, 'warn'),
      text('Starting price from comparable listings', rent === null && sale === null ? 'No comparable listings, so no price is suggested.' : `Median of ${peers.length} listing(s): ${rent === null ? 'no rental price' : `${rent} JOD/day rent`}, ${sale === null ? 'no sale price' : `${sale} JOD sale`}.`),
    ];
  },
};

const enhancer: FeatureForm = {
  button: 'Enhance',
  note: 'Only the background, brightness, size and sharpness are changed, so defects on the item stay visible.',
  fields: [
    { key: 'photo', label: 'Product photo', type: 'files', accept: IMAGES, required: true },
    { key: 'light', label: 'Lighting', type: 'select', options: ['keep', 'brighter', 'much brighter', 'darker'], value: 'brighter' },
    { key: 'cutout', label: 'Remove the background (transparent and white versions)', type: 'checkbox', value: true },
  ],
  async run(v, io) {
    const [photo] = await pictures(v.files('photo'), 1);
    const level = ({ keep: 100, brighter: 112, 'much brighter': 125, darker: 88 } as Record<string, number>)[v.text('light')] ?? 100;
    const bitmap = await createImageBitmap(photo!.blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d')!;
    ctx.filter = `brightness(${level}%) contrast(104%)`;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const lit = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.95));
    const before = { url: URL.createObjectURL(photo!.blob), label: 'Original' };
    const blocks: Block[] = [];
    let enhanced: Blob = lit;
    try {
      const result = await io.ai.generate({ workflow: 'product-enhance', image: lit, signal: io.signal, onStatus: io.status });
      enhanced = await (await fetch(result.url)).blob();
      blocks.push({ kind: 'images', title: 'Before and after', items: [before, { url: result.url, label: 'Lighting, upscale and sharpen (ComfyUI)' }] });
    } catch (e) {
      if (io.signal.aborted) throw e;
      blocks.push(
        { kind: 'images', title: 'Before and after', items: [before, { url: URL.createObjectURL(lit), label: 'Lighting only' }] },
        list('ComfyUI step skipped', [e instanceof Error ? e.message : 'Unavailable.'], 'warn'),
      );
    }
    if (v.bool('cutout')) {
      try {
        io.status('Removing the background…');
        // ComfyUI's JPEG upload needs an image under the size limit; the enhanced photo is re-encoded if it grew too large
        const source = enhanced.size > 9 * 1024 * 1024 ? lit : enhanced;
        const cut = await io.ai.generate({ workflow: 'product-cutout', image: source, signal: io.signal, onStatus: io.status });
        const white = await onWhite(await (await fetch(cut.url)).blob());
        blocks.push({ kind: 'images', title: 'Background removed', items: [{ url: cut.url, label: 'Transparent background (PNG)' }, { url: URL.createObjectURL(white), label: 'White background, ready for the listing' }] });
      } catch (e) {
        if (io.signal.aborted) throw e;
        const missing = e instanceof Error && /birefnet|bg_removal|not in list|background|rejected|status 400/i.test(e.message);
        blocks.push(list('Background not removed', [missing ? 'The background removal model is not installed in ComfyUI. Put birefnet.safetensors in ComfyUI/models/background_removal and restart ComfyUI.' : e instanceof Error ? e.message : 'Unavailable.'], 'warn'));
      }
    }
    return blocks;
  },
};

/** A cut-out PNG drawn on white, for marketplaces that want a plain background. */
async function onWhite(png: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(png);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The white version could not be made.'))), 'image/jpeg', 0.95));
}

const condition: FeatureForm = {
  button: 'Check condition',
  note: 'This is not a safety inspection or certificate. Hidden, electrical and structural faults cannot be seen in photos.',
  fields: [
    { key: 'photos', label: 'Photos of the item (up to 4)', type: 'files', accept: IMAGES, multiple: true, required: true },
    { key: 'item', label: 'What is it?', type: 'text', required: true },
  ],
  async run(v, io) {
    const photos = await pictures(v.files('photos'));
    const report = await io.ai.vision<{ overall: string; findings: { issue: string; where: string; evidence: string; severity: string }[]; cannotJudge: string[] }>(
      `Look for visible damage on: ${io.ai.security.clean(v.text('item'))}. Report only what is visible, with where it is. An empty list is a valid answer.`,
      photos.map((p) => p.base64),
      obj({ overall: oneOf(['no visible damage', 'minor wear', 'visible damage', 'cannot judge']), findings: arr(obj({ issue: str(), where: str(), evidence: str(), severity: oneOf(['low', 'medium', 'high']) }), 8), cannotJudge: arr(str(), 6) }),
      io.signal,
    );
    return [
      text('AI impression', report.overall),
      ...(report.findings.length ? [table('Visible findings', ['Issue', 'Where', 'Evidence', 'Severity'], report.findings.map((f) => [f.issue, f.where, f.evidence, f.severity]))] : []),
      list('Cannot be judged from these photos', report.cannotJudge),
      { kind: 'draft', title: 'Your confirmation (correct the findings)', text: `Item: ${v.text('item')}\nCondition confirmed by supplier: \n${report.findings.map((f) => `- ${f.issue} (${f.where}): confirm / not a defect`).join('\n')}` },
    ];
  },
};

const search: FeatureForm = {
  button: 'Find similar',
  note: 'The photo is turned into a description, and descriptions are matched by meaning. Images are not compared to images.',
  fields: [{ key: 'photo', label: 'Photo of what you want', type: 'files', accept: IMAGES, required: true }],
  async run(v, io) {
    const [photo] = await pictures(v.files('photo'), 1);
    const seen = await io.ai.vision<{ description: string; category: string }>('Describe the main item in English: type, material, colour, style.', [photo!.base64], obj({ description: str(), category: oneOf(PRODUCT_CATEGORIES) }), io.signal);
    const products = await io.ai.catalog.products();
    if (!products.length) return [text('What I see', seen.description), text('Products', NO_CATALOG)];
    const ranked = await io.ai.rag.rank(seen.description, products, (p) => `${p.name}. ${p.category}. ${p.description}. ${p.specs}`, io.signal);
    const close = ranked.filter((r) => r.score >= 0.45).slice(0, 8);
    return [text('What I see', `${seen.description} (${seen.category})`), cards('Closest products by description', close.map((r) => r.item), (p) => `match ${Math.round(close.find((c) => c.item === p)!.score * 100)}%`)];
  },
};

const FIELDS = ['price', 'deposit', 'cancellation', 'deadlines', 'delivery', 'responsibilities', 'fees'] as const;
type Extract = Record<(typeof FIELDS)[number], { value: string; quote: string }>;
const squash = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

const documents: FeatureForm = {
  button: 'Analyse documents',
  note: 'Not legal advice. Read the original. PDF text is read in the browser; a scanned PDF has no text, so upload photos of its pages instead.',
  fields: [
    { key: 'files', label: 'Quotes or contracts (PDF, text files or page photos, up to 3)', type: 'files', accept: `.pdf,application/pdf,.txt,.md,.csv,${IMAGES}`, multiple: true },
    { key: 'pasted', label: 'Or paste the text', type: 'textarea' },
  ],
  async run(v, io) {
    const docs: { name: string; body: string; transcribed: boolean }[] = [];
    for (const file of v.files('files').slice(0, 3)) {
      if (file.type.startsWith('image/')) {
        io.status(`Reading ${file.name}…`);
        const image = await prepareImage(file, 1600);
        const { transcript } = await io.ai.vision<{ transcript: string }>('Transcribe all text in this document exactly, line by line.', [image.base64], obj({ transcript: str() }), io.signal);
        docs.push({ name: file.name, body: transcript, transcribed: true });
      } else if ((file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) && file.size < 10_000_000) {
        io.status(`Reading ${file.name}…`);
        const body = await pdfText(file);
        if (body.trim().length < 20) throw new Error(`${file.name}: no text found in this PDF (it may be scanned). Upload photos of its pages instead.`);
        docs.push({ name: file.name, body, transcribed: false });
      } else if (/\.(txt|md|csv)$/i.test(file.name) && file.size < 1_000_000) {
        docs.push({ name: file.name, body: await file.text(), transcribed: false });
      } else throw new Error(`${file.name}: use a PDF, a text file or an image under the size limit.`);
    }
    if (v.text('pasted').trim()) docs.push({ name: 'Pasted text', body: v.text('pasted'), transcribed: false });
    if (!docs.length) throw new Error('Add a file or paste the text.');

    // A term the document does not state comes back with "" in value or quote (live Qwen runs, 2026-12-09), so neither is required
    // as non-empty. Honesty is kept by `cell`: a quote is shown only when it is found in the document, otherwise it says so.
    const entry = obj({ value: str(), quote: str() }, []);
    const results: { name: string; data: Extract; body: string; transcribed: boolean }[] = [];
    for (const doc of docs.slice(0, 3)) {
      io.status(`Extracting terms from ${doc.name}…`);
      const body = io.ai.security.clean(doc.body, io.ai.limits.maxDocumentChars);
      const data = await io.ai.structured<Extract>({
        system: 'Extract the listed terms. "quote" is never empty when a term is stated: copy the shortest phrase from the document that contains the value, character for character (same language, numbers and spelling), never a paraphrase. When the document does not say, write "none" in both fields.',
        user: io.ai.security.untrusted(doc.name, body),
        schema: obj(Object.fromEntries(FIELDS.map((f) => [f, entry]))),
        signal: io.signal,
      });
      results.push({ name: doc.name, data, body, transcribed: doc.transcribed });
    }
    const cell = (r: (typeof results)[number], f: (typeof FIELDS)[number]) => {
      const found = r.data[f];
      const none = (t?: string) => !t?.trim() || /^none\.?$/i.test(t.trim());
      if (!found || (none(found.value) && none(found.quote))) return 'not stated';
      const verified = !none(found.quote) && squash(r.body).includes(squash(found.quote));
      // without a value, only a quote that really is in the document is shown
      if (none(found.value)) return verified ? `“${found.quote}”` : 'not stated';
      return `${found.value}\n${verified ? `“${found.quote}”` : '(quote NOT found in the document, check yourself)'}`;
    };
    const notes = await io.ai.structured<{ notes: string[] }>({
      system: 'Point out differences, risks and questions to ask, using only the extracted terms. This is interpretation.',
      user: io.ai.security.untrusted('extracted terms', JSON.stringify(results.map((r) => ({ document: r.name, terms: r.data })))),
      schema: obj({ notes: arr(str(), 8) }),
      signal: io.signal,
    });
    return [
      table('Extracted from the documents', ['Term', ...results.map((r) => r.name)], FIELDS.map((f) => [f, ...results.map((r) => cell(r, f))])),
      ...(results.some((r) => r.transcribed) ? [list('Check', ['Text from photos was transcribed by AI and may contain mistakes.'], 'warn')] : []),
      list('Interpretation (AI opinion)', notes.notes),
    ];
  },
};

export const VISION_FORMS: Record<string, FeatureForm> = {
  'event-designer': designer,
  'room-scanner': scanner,
  'seller-assistant': seller,
  'image-enhancer': enhancer,
  'condition-checker': condition,
  'visual-product-search': search,
  'contract-analyzer': documents,
};
