interface PdfReport {
  title: string;
  scope: string;
  loadedAt: string;
  headers: string[];
  rows: string[][];
  rtl: boolean;
  analysisFirst?: boolean;
  analysis?: { title: string; headers: string[]; rows: string[][] };
}

const PAGE = { width: 842, height: 595, margin: 42, scale: 2 };
const FONT = 'Arial, sans-serif';
const LINE = 19;
const PAD = 10;
const INK = '#182033';
const MUTED = '#5b6270';
const HEADER = '#e7edf6';
const STRIPE = '#f7f8fa';

// Drawing text in the browser preserves Arabic shaping and mixed-direction labels.
export function exportPdf(report: PdfReport): Blob {
  const { width, height, margin, scale } = PAGE;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const canvasContext = canvas.getContext('2d');
  if (!canvasContext) throw new Error('Could not create the PDF canvas.');
  const context = canvasContext;

  context.scale(scale, scale);
  context.textBaseline = 'top';
  context.direction = report.rtl ? 'rtl' : 'ltr';
  context.textAlign = report.rtl ? 'right' : 'left';

  const tableWidth = width - margin * 2;
  let columnWidths: number[] = [];
  const pages: Uint8Array[] = [];
  let y = margin;
  let firstRowY = margin;

  function text(lines: readonly string[], x: number, top: number) {
    lines.forEach((line, index) => context.fillText(line, x, top + index * LINE));
  }

  function drawRow(cells: readonly string[][], rowHeight: number, background: string) {
    context.fillStyle = background;
    context.fillRect(margin, y, tableWidth, rowHeight);
    context.fillStyle = INK;
    let x = report.rtl ? width - margin : margin;
    cells.forEach((lines, index) => {
      text(lines, x + (report.rtl ? -PAD : PAD), y + PAD);
      x += (report.rtl ? -1 : 1) * columnWidths[index];
    });
    y += rowHeight;
  }

  function startPage(title: string, headers: string[]) {
    const x = report.rtl ? width - margin : margin;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.fillStyle = INK;
    context.font = `bold 24px ${FONT}`;
    context.fillText(title, x, margin, tableWidth);
    context.fillStyle = MUTED;
    context.font = `12px ${FONT}`;
    const scope = wrap(context, report.scope, tableWidth);
    const scopeLines = scope.length > 2 ? [scope[0], scope[1] + '…'] : scope;
    text(scopeLines, x, margin + 36);
    const dateY = margin + 36 + scopeLines.length * LINE;
    context.fillText(report.loadedAt, x, dateY, tableWidth);
    y = dateY + 24;
    context.font = `bold 13px ${FONT}`;
    const headings = headers.map((cell, index) => wrap(context, cell, columnWidths[index] - PAD * 2));
    drawRow(headings, heightOf(headings), HEADER);
    firstRowY = y;
    context.font = `13px ${FONT}`;
  }

  function endPage() {
    context.fillStyle = MUTED;
    context.font = `11px ${FONT}`;
    context.fillText(String(pages.length + 1), report.rtl ? width - margin : margin, height - margin + 12);
    const data = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
    if (!data) throw new Error('Could not render the PDF page.');
    pages.push(Uint8Array.from(atob(data), (char) => char.charCodeAt(0)));
  }

  function renderTable(title: string, headers: string[], rows: string[][], firstColumnShare: number): void {
    const first = tableWidth * firstColumnShare;
    columnWidths = headers.map((_, i) => i === 0 ? first : (tableWidth - first) / (headers.length - 1));
    startPage(title, headers);
    rows.forEach((row, index) => {
      const cells = row.map((cell, column) => wrap(context, cell, columnWidths[column] - PAD * 2));
      const lines = Math.max(...cells.map((cell) => cell.length));
      const background = index % 2 ? STRIPE : '#ffffff';
      if (y > firstRowY && y + heightOf(cells) > height - margin) {
        endPage();
        startPage(title, headers);
      }

      for (let firstLine = 0; firstLine < lines;) {
        const fits = Math.floor((height - margin - y - PAD * 2) / LINE);
        const count = Math.min(lines - firstLine, fits);
        drawRow(cells.map((cell) => cell.slice(firstLine, firstLine + count)), count * LINE + PAD * 2, background);
        firstLine += count;
        if (firstLine < lines) {
          endPage();
          startPage(title, headers);
        }
      }
    });
    endPage();
  }

  const sections = [{ title: report.title, headers: report.headers, rows: report.rows, firstColumnShare: report.headers.length > 4 ? 0.24 : 0.52 }];
  if (report.analysis) {
    sections.push({ ...report.analysis, firstColumnShare: 0.24 });
    if (report.analysisFirst) sections.reverse();
  }
  for (const section of sections) {
    renderTable(section.title, section.headers, section.rows, section.firstColumnShare);
  }
  return imagePdf(pages);
}

function heightOf(cells: readonly string[][]): number {
  return Math.max(...cells.map((cell) => cell.length)) * LINE + PAD * 2;
}

function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/u)) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width <= width) {
      line = next;
      continue;
    }

    if (line) lines.push(line);
    line = '';
    for (const char of word) {
      if (line && context.measureText(line + char).width > width) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

// Each page is a JPEG image XObject in a standard PDF with byte offsets in the cross-reference table.
function imagePdf(images: readonly Uint8Array[]): Blob {
  const { width, height, scale } = PAGE;
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const offsets = [0];
  let length = 0;

  function append(value: string | Uint8Array) {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    parts.push(bytes);
    length += bytes.length;
  }

  function writeObject(value: string, stream?: Uint8Array) {
    offsets.push(length);
    append(`${offsets.length - 1} 0 obj\n${value}`);
    if (stream) {
      append('\nstream\n');
      append(stream);
      append('\nendstream');
    }
    append('\nendobj\n');
  }

  append('%PDF-1.4\n%âãÏÓ\n');
  writeObject('<< /Type /Catalog /Pages 2 0 R >>');
  const children = images.map((_, index) => `${3 + index * 3} 0 R`).join(' ');
  writeObject(`<< /Type /Pages /Kids [${children}] /Count ${images.length} >>`);

  images.forEach((image, index) => {
    const resource = 4 + index * 3;
    writeObject(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Report ${resource} 0 R >> >> /Contents ${resource + 1} 0 R >>`);
    writeObject(`<< /Type /XObject /Subtype /Image /Width ${width * scale} /Height ${height * scale} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>`, image);
    const drawing = encoder.encode(`q ${width} 0 0 ${height} 0 0 cm /Report Do Q\n`);
    writeObject(`<< /Length ${drawing.length} >>`, drawing);
  });

  const xref = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, '0')} 00000 n \n`);
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
