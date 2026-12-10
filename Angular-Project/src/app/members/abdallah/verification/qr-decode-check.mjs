// INV-05: decodes the QR codes made by core/services/qr-code.ts with an INDEPENDENT decoder: libquirc, through FFmpeg's `quirc` filter.
// Needs FFmpeg with libquirc on the PATH (for example the "full" build of Gyan.FFmpeg). Nothing is downloaded or written outside a temp folder.
// From Angular-Project:   node src/app/members/abdallah/verification/qr-decode-check.mjs
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

try { execFileSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' }).includes('quirc') || process.exit(2); } catch { console.error('FFmpeg with the quirc filter was not found.'); process.exit(2); }
const dir = mkdtempSync(join(tmpdir(), 'qr-check-'));
await build({ entryPoints: ['src/app/core/services/qr-code.ts'], bundle: true, format: 'esm', platform: 'node', outfile: join(dir, 'qr.mjs'), logLevel: 'error' });
const { qrMatrix } = await import(pathToFileURL(join(dir, 'qr.mjs')).href);

const texts = [
  'A', 'Hello', 'SE-1-12-CH-0007', 'x'.repeat(14), 'x'.repeat(15), 'y'.repeat(26), 'z'.repeat(27), 'w'.repeat(42), 'v'.repeat(43), 'u'.repeat(62), 'مرحبا', 'Banquet Chair #7',
  ...Array.from({ length: 60 }, (_, i) => `SE-${(i % 7) + 1}-${101 + i}-CH-${String(i + 1).padStart(4, '0')}`),
];
let good = 0;
const failed = [];
for (const scale of [4, 8]) {
  for (const text of texts) {
    const matrix = qrMatrix(text);
    const quiet = 4, side = (matrix.length + quiet * 2) * scale, pixels = Buffer.alloc(side * side, 255);
    matrix.forEach((row, r) => row.forEach((dark, c) => { if (dark) for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) pixels[((r + quiet) * scale + y) * side + (c + quiet) * scale + x] = 0; }));
    const file = join(dir, 'code.pgm');
    writeFileSync(file, Buffer.concat([Buffer.from(`P5\n${side} ${side}\n255\n`), pixels]));
    let output = '';
    try { output = execFileSync('ffmpeg', ['-hide_banner', '-i', file, '-vf', 'quirc,metadata=print:file=-', '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (error) { output = String(error.stdout ?? ''); }
    const decoded = /lavfi\.quirc\.0\.payload=(.*)/.exec(output)?.[1]?.trim();
    if (decoded === text) good++; else failed.push(`${scale}px ${JSON.stringify(text.slice(0, 30))} -> ${JSON.stringify(decoded)}`);
  }
}
rmSync(dir, { recursive: true, force: true });
console.log(`${good} of ${texts.length * 2} QR codes decoded exactly by libquirc.`);
failed.forEach((line) => console.log('FAILED', line));
process.exit(failed.length ? 1 : 0);
