// Report strings are inline text, never formulas.
export type ReportCell = string | number;

function workbookRows(table: readonly (readonly ReportCell[])[], currencyColumns: readonly boolean[], wrap = false): string {
  return table.map((row, index) => {
    const cells = row.map((value, column) => typeof value === 'number'
      ? `<c${currencyColumns[column] ? ' s="1"' : ''}><v>${value}</v></c>`
      : `<c t="inlineStr"${wrap && column === 1 ? ' s="2"' : ''}><is><t xml:space="preserve">${xml(value)}</t></is></c>`);
    return `<row r="${index + 1}">${cells.join('')}</row>`;
  }).join('');
}

export function exportExcel(table: readonly (readonly ReportCell[])[], rtl: boolean, currencyColumns: readonly boolean[],
  analysis?: readonly (readonly string[])[],
  analysisFirst = false,
): Blob {
  const sheetType = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const model = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageNs = 'http://schemas.openxmlformats.org/package/2006';
  const sheets = analysis ? ['Report', 'AI Report'] : ['Report'];
  if (analysis && analysisFirst) sheets.reverse();
  const sheetList = sheets.map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="sheet${i + 1}"/>`).join('');
  const sheetTypes = sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${sheetType}.worksheet+xml"/>`).join('');
  const sheetLinks = sheets.map((_, i) => `<Relationship Id="sheet${i + 1}" Type="${model}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('');
  const worksheet = (cols: string, rows: string) => `<worksheet xmlns="${spreadsheet}"><sheetViews><sheetView workbookViewId="0" rightToLeft="${rtl ? 1 : 0}"/></sheetViews><cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`;
  return storeZip({
    '[Content_Types].xml': `<Types xmlns="${packageNs}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${sheetType}.sheet.main+xml"/>${sheetTypes}<Override PartName="/xl/styles.xml" ContentType="${sheetType}.styles+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageNs}/relationships"><Relationship Id="rId1" Type="${model}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${spreadsheet}" xmlns:r="${model}"><sheets>${sheetList}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageNs}/relationships">${sheetLinks}<Relationship Id="styles" Type="${model}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${spreadsheet}"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.000&quot; JOD&quot;"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    [`xl/worksheets/sheet${sheets.indexOf('Report') + 1}.xml`]: worksheet(`<col min="1" max="1" width="45" customWidth="1"/><col min="2" max="${table[0].length}" width="23" customWidth="1"/>`, workbookRows(table, currencyColumns)),
    ...(analysis ? { [`xl/worksheets/sheet${sheets.indexOf('AI Report') + 1}.xml`]: worksheet('<col min="1" max="1" width="26" customWidth="1"/><col min="2" max="2" width="100" customWidth="1"/>', workbookRows(analysis, [], true)) } : {}),
  }, `${sheetType}.sheet`);
}

function xml(value: string): string {
  return value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    // Excel interprets literal _xNNNN_ sequences as escapes.
    .replace(/_x[\da-f]{4}_/gi, (match) => `_x005F_${match.slice(1)}`);
}

function crc32(bytes: Uint8Array): number {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

// Workbook parts are small. ZIP storage avoids a compression library in the dashboard.
function storeZip(files: Record<string, string>, type: string): Blob {
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const filename = encoder.encode(name);
    const data = encoder.encode('<?xml version="1.0" encoding="UTF-8"?>' + content);
    const checksum = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true); // 1980-01-01 in the DOS date field.
    local.setUint32(14, checksum, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, filename.length, true);

    const central = new DataView(new ArrayBuffer(46 + filename.length));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(14, 33, true);
    central.setUint32(16, checksum, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, filename.length, true);
    central.setUint32(42, offset, true);
    const entry = new Uint8Array(central.buffer);
    entry.set(filename, 46);
    directory.push(entry);
    parts.push(local.buffer, filename, data);
    offset += local.byteLength + filename.length + data.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, directory.length, true);
  end.setUint16(10, directory.length, true);
  end.setUint32(12, directory.reduce((total, item) => total + item.length, 0), true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end.buffer], { type });
}
