interface PdfSignature { signedName: string; signedAt: string; image?: string; label?: string }

const WIDTH = 595;
const HEIGHT = 842;
const SCALE = 2;
const MARGIN = 48;
const LINE_HEIGHT = 18;

async function agreementPdf(text: string, signatures: readonly PdfSignature[]): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * SCALE;
  canvas.height = HEIGHT * SCALE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not render the rental agreement.');
  const ctx = context;
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = 'top';

  const pages: Uint8Array[] = [];
  let y = MARGIN;
  function startPage(): void {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = '#182033';
    ctx.font = '13px Arial, sans-serif';
    y = MARGIN;
  }

  function savePage(): void {
    const data = canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
    if (!data) throw new Error('Could not generate the PDF page.');
    pages.push(Uint8Array.from(atob(data), char => char.charCodeAt(0)));
  }

  function reserve(height: number): void {
    if (y + height <= HEIGHT - MARGIN) return;
    savePage();
    startPage();
  }

  function paragraph(value: string, heading = false): void {
    ctx.font = heading ? 'bold 19px Arial, sans-serif' : '13px Arial, sans-serif';
    let line = '';
    const lineHeight = heading ? 26 : LINE_HEIGHT;

    function drawLine(): void {
      reserve(lineHeight);
      ctx.font = heading ? 'bold 19px Arial, sans-serif' : '13px Arial, sans-serif';
      ctx.fillText(line, MARGIN, y);
      y += lineHeight;
      line = '';
    }

    for (const word of value.split(/\s+/u)) {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width <= WIDTH - MARGIN * 2) {
        line = next;
        continue;
      }
      if (line) drawLine();
      for (const char of word) {
        if (line && ctx.measureText(line + char).width > WIDTH - MARGIN * 2) drawLine();
        line += char;
      }
    }
    drawLine();
    y += 4;
  }

  startPage();
  text.split(/\r?\n/).forEach((line, index) => paragraph(line, index === 0));

  for (const signature of signatures) {
    y += 12;
    reserve(LINE_HEIGHT * 2 + 12 + (signature.image ? 100 : 0));
    paragraph((signature.label ?? 'Signed by') + ': ' + signature.signedName);
    paragraph('Signed at: ' + signature.signedAt);
    if (signature.image?.startsWith('data:image/png;base64,')) {
      const image = new Image();
      image.src = signature.image;
      await image.decode();
      const ratio = Math.min(240 / image.naturalWidth, 100 / image.naturalHeight);
      ctx.drawImage(image, MARGIN, y, image.naturalWidth * ratio, image.naturalHeight * ratio);
      y += image.naturalHeight * ratio;
    }
  }
  savePage();
  return encodePdf(pages);
}

function encodePdf(pages: readonly Uint8Array[]): Blob {
  const encoder = new TextEncoder();
  const chunks: BlobPart[] = [];
  const offsets = [0];
  let length = 0;

  function append(data: string | Uint8Array): void {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  }

  function object(body: string, stream?: Uint8Array): void {
    offsets.push(length);
    append(`${offsets.length - 1} 0 obj\n${body}`);
    if (stream) {
      append('\nstream\n');
      append(stream);
      append('\nendstream');
    }
    append('\nendobj\n');
  }

  append('%PDF-1.4\n');
  object('<< /Type /Catalog /Pages 2 0 R >>');
  const children = pages.map((_, index) => `${3 + index * 3} 0 R`).join(' ');
  object(`<< /Type /Pages /Kids [${children}] /Count ${pages.length} >>`);
  pages.forEach((page, index) => {
    const imageId = 4 + index * 3;
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Resources << /XObject << /Sheet ${imageId} 0 R >> >> /Contents ${imageId + 1} 0 R >>`);
    object(`<< /Type /XObject /Subtype /Image /Width ${WIDTH * SCALE} /Height ${HEIGHT * SCALE} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.length} >>`, page);
    const content = encoder.encode(`q ${WIDTH} 0 0 ${HEIGHT} 0 0 cm /Sheet Do Q\n`);
    object(`<< /Length ${content.length} >>`, content);
  });

  const xref = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, '0')} 00000 n \n`);
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}

export async function downloadAgreementPdf(filename: string, text: string, signatures: readonly PdfSignature[]): Promise<void> {
  const pdf = await agreementPdf(text, signatures);
  const url = URL.createObjectURL(pdf);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.replace(/[^a-zA-Z0-9_-]/g, '-') + '.pdf';
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
