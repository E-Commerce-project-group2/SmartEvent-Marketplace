/**
 * INV-05: a small QR code encoder, so equipment labels can be drawn without adding a package (package.json belongs to the Starter
 * owner). It follows ISO/IEC 18004: byte mode, error correction level M, versions 1 to 4 (up to 62 characters), the 8 masks with
 * the standard penalty rule. It returns the module matrix; `qrSvg` draws it. Nothing is written or sent anywhere.
 */
type Matrix = (boolean | null)[][]; // null = not yet set

interface VersionInfo { size: number; data: number; ecc: number; blocks: number; align: number[]; capacity: number }

/** Level M tables for versions 1 to 4. */
const VERSIONS: Record<number, VersionInfo> = {
  1: { size: 21, data: 16, ecc: 10, blocks: 1, align: [], capacity: 14 },
  2: { size: 25, data: 28, ecc: 16, blocks: 1, align: [6, 18], capacity: 26 },
  3: { size: 29, data: 44, ecc: 26, blocks: 1, align: [6, 22], capacity: 42 },
  4: { size: 33, data: 64, ecc: 18, blocks: 2, align: [6, 26], capacity: 62 },
};
export const MAX_QR_CHARACTERS = 62;

// ---- Reed-Solomon over GF(256), polynomial 0x11D ----
const EXP = new Array<number>(512);
const LOG = new Array<number>(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

const mul = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function generator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= mul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

export function reedSolomon(data: number[], eccCount: number): number[] {
  const gen = generator(eccCount);
  const rem = new Array<number>(eccCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.shift();
    rem.push(0);
    for (let i = 0; i < eccCount; i++) rem[i] ^= mul(gen[i + 1], factor);
  }
  return rem;
}

function utf8(text: string): number[] {
  return Array.from(new TextEncoder().encode(text));
}

/** The data codewords: mode, length, bytes, terminator and padding. */
function dataCodewords(bytes: number[], info: VersionInfo): number[] {
  const bits: number[] = [];
  const push = (value: number, count: number): void => { for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  push(0b0100, 4);
  push(bytes.length, 8);
  for (const byte of bytes) push(byte, 8);
  const total = info.data * 8;
  push(0, Math.min(4, total - bits.length));
  while (bits.length % 8) bits.push(0);
  const words: number[] = [];
  for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0; words.length < info.data; pad++) words.push(pad % 2 === 0 ? 0xec : 0x11);
  return words;
}

/** Splits into blocks, adds the error correction of each and interleaves, as the standard says. */
function finalCodewords(data: number[], info: VersionInfo): number[] {
  const per = info.data / info.blocks;
  const blocks = Array.from({ length: info.blocks }, (_, i) => data.slice(i * per, (i + 1) * per));
  const ecc = blocks.map((block) => reedSolomon(block, info.ecc));
  const out: number[] = [];
  for (let i = 0; i < per; i++) for (const block of blocks) out.push(block[i]);
  for (let i = 0; i < info.ecc; i++) for (const block of ecc) out.push(block[i]);
  return out;
}

function blank(size: number): { cells: Matrix; fixed: boolean[][] } {
  return { cells: Array.from({ length: size }, () => new Array<boolean | null>(size).fill(null)), fixed: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)) };
}

function drawFunctionPatterns(cells: Matrix, fixed: boolean[][], info: VersionInfo): void {
  const size = info.size;
  const set = (r: number, c: number, dark: boolean): void => { if (r >= 0 && r < size && c >= 0 && c < size) { cells[r][c] = dark; fixed[r][c] = true; } };
  const finder = (r0: number, c0: number): void => {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const dark = inside && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
      set(r0 + dr, c0 + dc, dark);
    }
  };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // timing
  for (const r of info.align) for (const c of info.align) {
    if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue; // finder corners
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }
  set(size - 8, 8, true); // the dark module
  for (let i = 0; i < 9; i++) { if (!fixed[8][i]) set(8, i, false); if (!fixed[i][8]) set(i, 8, false); } // reserve format areas
  for (let i = 0; i < 8; i++) { set(8, size - 1 - i, false); set(size - 1 - i, 8, false); }
  set(size - 8, 8, true);
}

function placeData(cells: Matrix, fixed: boolean[][], codewords: number[], size: number): void {
  const bits: boolean[] = [];
  for (const word of codewords) for (let i = 7; i >= 0; i--) bits.push(((word >>> i) & 1) === 1);
  let index = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--; // the vertical timing column is skipped
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let k = 0; k < 2; k++) {
        const c = col - k;
        if (fixed[row][c]) continue;
        cells[row][c] = index < bits.length ? bits[index] : false; // remainder bits are 0
        index++;
      }
    }
    upward = !upward;
  }
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** Format bits: error correction level M (00), the mask, BCH(15,5) and the fixed XOR pattern. */
export function formatBits(mask: number): number {
  const data = (0b00 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

function drawFormat(cells: boolean[][], size: number, mask: number): void {
  const bits = formatBits(mask);
  const bit = (i: number): boolean => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) cells[i][8] = bit(i);
  cells[7][8] = bit(6); cells[8][8] = bit(7); cells[8][7] = bit(8);
  for (let i = 9; i < 15; i++) cells[8][14 - i] = bit(i);
  for (let i = 0; i < 8; i++) cells[8][size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) cells[size - 15 + i][8] = bit(i);
  cells[size - 8][8] = true;
}

function penalty(cells: boolean[][], size: number): number {
  let score = 0;
  const lines = [...cells, ...Array.from({ length: size }, (_, c) => cells.map((row) => row[c]))];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else { if (run >= 5) score += run - 2; run = 1; }
    }
    const text = line.map((d) => (d ? '1' : '0')).join('');
    for (const pattern of ['10111010000', '00001011101']) { let at = text.indexOf(pattern); while (at !== -1) { score += 40; at = text.indexOf(pattern, at + 1); } }
  }
  for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) {
    if (cells[r][c] === cells[r][c + 1] && cells[r][c] === cells[r + 1][c] && cells[r][c] === cells[r + 1][c + 1]) score += 3;
  }
  const dark = cells.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
  score += Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
  return score;
}

/** The QR modules (true = dark) for the text, or null when it does not fit (more than 62 bytes). */
export function qrMatrix(text: string): boolean[][] | null {
  const bytes = utf8(text);
  const version = [1, 2, 3, 4].find((v) => bytes.length <= VERSIONS[v].capacity);
  if (!version || !bytes.length) return null;
  const info = VERSIONS[version];
  const codewords = finalCodewords(dataCodewords(bytes, info), info);
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const { cells, fixed } = blank(info.size);
    drawFunctionPatterns(cells, fixed, info);
    placeData(cells, fixed, codewords, info.size);
    for (let r = 0; r < info.size; r++) for (let c = 0; c < info.size; c++) if (!fixed[r][c] && MASKS[mask](r, c)) cells[r][c] = !cells[r][c];
    const done = cells.map((row) => row.map((v) => v === true));
    drawFormat(done, info.size, mask);
    const score = penalty(done, info.size);
    if (score < bestScore) { bestScore = score; best = done; }
  }
  return best;
}

/** An SVG image of the code with the 4-module quiet zone the standard asks for. Null when the text does not fit. */
export function qrSvg(text: string, pixels = 160): string | null {
  const matrix = qrMatrix(text);
  if (!matrix) return null;
  const quiet = 4;
  const total = matrix.length + quiet * 2;
  const rects: string[] = [];
  matrix.forEach((row, r) => row.forEach((dark, c) => { if (dark) rects.push(`M${c + quiet} ${r + quiet}h1v1h-1z`); }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixels}" height="${pixels}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${total}" height="${total}" fill="#fff"/><path d="${rects.join('')}" fill="#000"/></svg>`;
}

/** The code as one SVG path (for a template `<svg [attr.viewBox]><path [attr.d]>`), so no HTML needs to be injected. */
export function qrPath(text: string): { size: number; d: string } | null {
  const matrix = qrMatrix(text);
  if (!matrix) return null;
  const quiet = 4;
  const parts: string[] = [];
  matrix.forEach((row, r) => row.forEach((dark, c) => { if (dark) parts.push(`M${c + quiet} ${r + quiet}h1v1h-1z`); }));
  return { size: matrix.length + quiet * 2, d: parts.join('') };
}
