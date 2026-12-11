import { AI_CONFIG } from '../config/ai.config';
import { AiError } from '../models/ai.models';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export interface PreparedImage {
  base64: string;
  blob: Blob;
}

function canvasFor(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  return { canvas, ctx: canvas.getContext('2d')! };
}

const base64 = (canvas: HTMLCanvasElement): string => canvas.toDataURL('image/jpeg', 0.85).split(',')[1]!;

/** Checked, downscaled JPEG: faster for the vision model and without metadata such as location. */
export async function prepareImage(file: File, max = 1280): Promise<PreparedImage> {
  if (!file) throw new AiError('input', 'Choose an image first.');
  if (!IMAGE_TYPES.includes(file.type)) throw new AiError('input', 'Use a JPG, PNG or WEBP image.');
  if (file.size > AI_CONFIG.limits.maxUploadBytes) throw new AiError('input', 'The image is larger than 10 MB.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new AiError('input', 'This file is not a readable image.');
  });
  const { canvas, ctx } = canvasFor(bitmap.width, bitmap.height, max);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new AiError('input', 'Could not read the image.'))), 'image/jpeg', 0.9),
  );
  return { base64: base64(canvas), blob };
}

/** A few evenly spaced frames of a short video. */
export async function videoFrames(file: File, count = 4): Promise<PreparedImage[]> {
  if (file.size > AI_CONFIG.limits.maxVideoBytes) throw new AiError('input', 'The video is larger than 80 MB.');
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  const unreadable = () => new AiError('input', 'Could not read this video.');
  const once = (event: string) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(unreadable()), 15_000);
      video.addEventListener(event, () => (clearTimeout(timer), resolve()), { once: true });
      video.addEventListener('error', () => (clearTimeout(timer), reject(unreadable())), { once: true });
    });
  try {
    video.muted = true;
    video.preload = 'auto';
    const loaded = once('loadeddata');
    video.src = url;
    await loaded;
    if (!Number.isFinite(video.duration) || !video.videoWidth) throw unreadable();
    const frames: PreparedImage[] = [];
    for (let i = 0; i < count; i++) {
      const seeked = once('seeked');
      video.currentTime = (video.duration * (i + 0.5)) / count;
      await seeked;
      const { canvas, ctx } = canvasFor(video.videoWidth, video.videoHeight, 960);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const data = base64(canvas);
      frames.push({ base64: data, blob: await (await fetch(`data:image/jpeg;base64,${data}`)).blob() });
    }
    return frames;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const SIGNATURES: [string, number[]][] = [
  ['image/jpeg', [0xff, 0xd8, 0xff]],
  ['image/png', [0x89, 0x50, 0x4e, 0x47]],
  ['image/webp', [0x52, 0x49, 0x46, 0x46]],
];

/** The images a vision call receives: base64 of a real JPEG, PNG or WEBP, within the size limits. */
export function checkBase64Images(images: readonly string[]): void {
  if (!images.length) throw new AiError('input', 'Add at least one image.');
  if (images.length > AI_CONFIG.limits.maxImagesPerRequest) throw new AiError('input', `Use at most ${AI_CONFIG.limits.maxImagesPerRequest} images at a time.`);
  for (const image of images) {
    if (typeof image !== 'string' || !image || image.length > AI_CONFIG.limits.maxImageBase64Chars || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) {
      throw new AiError('input', 'One of the images is empty, too large or not valid image data.');
    }
    const head = atob(image.slice(0, 16));
    const bytes = [...head].map((c) => c.charCodeAt(0));
    if (!SIGNATURES.some(([, sig]) => sig.every((b, i) => bytes[i] === b))) throw new AiError('input', 'One of the files is not a JPG, PNG or WEBP image.');
  }
}

/** A Blob sent to the image workflows: a real image type and the upload size limit. */
export function checkImageBlob(blob: Blob): void {
  if (!IMAGE_TYPES.includes(blob.type)) throw new AiError('input', 'Use a JPG, PNG or WEBP image.');
  if (blob.size < 100 || blob.size > AI_CONFIG.limits.maxUploadBytes) throw new AiError('input', 'The image is empty or larger than 10 MB.');
}

// ---- PDF text (AIF-18) ----
// A small reader for text PDFs, with no library: it inflates the content streams (FlateDecode) with the browser's DecompressionStream,
// reads the text-showing operators (Tj, TJ, ' and ") and maps hex glyph codes through the fonts' ToUnicode tables. Scanned PDFs hold
// pictures, not text, so they come back empty; the caller asks for page photos instead. Layout is approximate (one line per text move).

const latin1 = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return out;
};

async function inflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null; // damaged or another filter: skipped
  }
}

/** Every stream of the file, inflated when it says FlateDecode, as latin1 text. */
async function pdfStreams(raw: Uint8Array): Promise<string[]> {
  const text = latin1(raw);
  const out: string[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length;
    const end = text.indexOf('endstream', start);
    if (end < 0) break;
    const dict = text.slice(Math.max(0, text.lastIndexOf('<<', m.index)), m.index);
    // A direct /Length is exact. Otherwise the end-of-line before "endstream" is dropped: inflating fails on trailing bytes.
    const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
    let stop = end;
    if (length && start + Number(length[1]) <= end) stop = start + Number(length[1]);
    else while (stop > start && (raw[stop - 1] === 0x0a || raw[stop - 1] === 0x0d)) stop--;
    const body = raw.subarray(start, stop);
    if (/\/FlateDecode/.test(dict)) {
      const inflated = await inflate(body);
      if (inflated) out.push(latin1(inflated));
    } else if (!/\/Filter/.test(dict)) out.push(latin1(body));
    re.lastIndex = end;
  }
  return out;
}

/** ToUnicode CMaps (bfchar and bfrange) merged into one table: glyph code (hex) -> text. */
function unicodeTable(streams: string[]): Map<string, string> {
  const table = new Map<string, string>();
  const utf16 = (hex: string) => {
    let s = '';
    for (let i = 0; i + 4 <= hex.length; i += 4) s += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
    return s;
  };
  for (const s of streams) {
    if (!s.includes('beginbfchar') && !s.includes('beginbfrange')) continue;
    for (const block of s.match(/beginbfchar([\s\S]*?)endbfchar/g) ?? [])
      for (const p of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) table.set(p[1]!.toUpperCase(), utf16(p[2]!));
    for (const block of s.match(/beginbfrange([\s\S]*?)endbfrange/g) ?? [])
      for (const p of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        const [lo, hi, dst] = [parseInt(p[1]!, 16), parseInt(p[2]!, 16), parseInt(p[3]!, 16)];
        for (let c = lo; c <= hi && c - lo < 2000; c++) table.set(c.toString(16).toUpperCase().padStart(p[1]!.length, '0'), String.fromCharCode(dst + c - lo));
      }
  }
  return table;
}

function literal(s: string): string {
  return s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, e: string) =>
    /^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8)) : ({ n: '\n', r: '\r', t: '\t', b: '', f: '', '(': '(', ')': ')', '\\': '\\' } as Record<string, string>)[e]!,
  );
}

function hexString(hex: string, table: Map<string, string>): string {
  const h = hex.replace(/\s+/g, '').toUpperCase();
  if (!table.size) {
    let s = '';
    for (let i = 0; i + 2 <= h.length; i += 2) s += String.fromCharCode(parseInt(h.slice(i, i + 2), 16));
    return s;
  }
  const width = [...table.keys()][0]!.length;
  let s = '';
  for (let i = 0; i + width <= h.length; i += width) s += table.get(h.slice(i, i + width)) ?? '';
  return s;
}

/** Text of a PDF file, best effort. Empty when the PDF has no text layer. */
export async function pdfText(file: Blob): Promise<string> {
  const raw = new Uint8Array(await file.arrayBuffer());
  if (latin1(raw.subarray(0, 5)) !== '%PDF-') throw new Error('This file is not a PDF.');
  const streams = await pdfStreams(raw);
  const table = unicodeTable(streams);
  const lines: string[] = [];
  for (const s of streams) {
    if (!/\bBT\b/.test(s)) continue;
    let line = '';
    const token = /\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]*>|(?:Tj|TJ|Td|TD|T\*|Tm|ET)(?=[\s[(<\/]|$)|'|"/g;
    let t: RegExpExecArray | null;
    while ((t = token.exec(s))) {
      const v = t[0];
      if (v.startsWith('(')) line += literal(v.slice(1, -1));
      else if (v.startsWith('<')) line += hexString(v.slice(1, -1), table);
      else if (['Td', 'TD', 'T*', 'Tm', 'ET', "'", '"'].includes(v)) {
        if (line.trim()) lines.push(line.trim());
        line = '';
      }
    }
    if (line.trim()) lines.push(line.trim());
  }
  return lines.join('\n').replace(/\u0000/g, '');
}
