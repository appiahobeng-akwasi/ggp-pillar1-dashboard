// The file preview (decision 214): what kind of preview a file gets, the spreadsheet table and the
// Word text the server makes, the ZIP reader behind the Word text, and the headers a photo or a
// PDF is sent with. Each reader has a case that works and cases that must be refused.
import { deflateRawSync } from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { docx, docxWith, pdf, png, wordParagraph, xlsx, zip } from '../support/files';

const stored = new Map<string, Uint8Array>();
vi.mock('../../src/lib/platform/s3-storage', () => ({
  storage: {
    async start(key: string, count: number) {
      const bytes = stored.get(key) ?? new Uint8Array();
      return { size: bytes.length, bytes: bytes.subarray(0, count) };
    },
    async stream(key: string) {
      return new Blob([new Uint8Array(stored.get(key)!)]).stream();
    },
    async read(key: string, maxBytes: number) {
      const bytes = stored.get(key);
      if (!bytes) throw Object.assign(new Error('NotFound'), { $metadata: { httpStatusCode: 404 } });
      if (bytes.length > maxBytes) throw new RangeError('too large');
      return bytes;
    },
    async signedDownloadUrl(key: string, fileName: string) {
      return `https://files.example/${key}?response-content-disposition=${encodeURIComponent(`attachment; filename="${fileName}"`)}`;
    },
  },
}));

const { fileResponse, inlineHeaders, inlineResponse, loadPreview } = await import('../../src/lib/evidence/open');
const { DOCUMENT_LIMITS, SHEET_LIMITS, columnLetter, documentPreview, fileKind, sheetCut, sheetPreview } = await import('../../src/lib/evidence/preview');
const { unzipFile } = await import('../../src/lib/evidence/unzip');
const { FRAME_SAME_SITE, withSecurityHeaders } = await import('../../src/lib/security/headers');

function workbook(sheets: Record<string, unknown[][]>, options: { hidden?: string[]; bookVBA?: boolean } = {}): Uint8Array {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows, { cellDates: false }), name);
  if (options.hidden) book.Workbook = { Sheets: Object.keys(sheets).map((name) => ({ name, Hidden: options.hidden!.includes(name) ? 1 : 0 })) };
  return new Uint8Array(XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true }) as Buffer);
}

beforeEach(() => stored.clear());

describe('which preview a file gets', () => {
  it.each([
    ['evidence/2026/a.pdf', 'pdf'],
    ['evidence/2026/a.jpg', 'image'],
    ['evidence/2026/a.JPEG', 'image'],
    ['evidence/2026/a.png', 'image'],
    ['evidence/2026/a.xlsx', 'sheet'],
    ['evidence/2026/a.docx', 'document'],
  ])('%s is shown as %s', (path, kind) => expect(fileKind(path)).toBe(kind));

  it.each(['uploads/2026/a.csv', 'evidence/2026/a.svg', 'evidence/2026/a.html', 'evidence/2026/a.xlsm', 'evidence/2026/noextension', 'evidence.pdf/2026/a'])(
    '%s has no preview',
    (path) => expect(fileKind(path)).toBeNull(),
  );
});

describe('reading one file out of a ZIP', () => {
  it('reads a stored entry and a compressed one', () => {
    expect(new TextDecoder().decode((unzipFile(zip({ 'a.txt': 'plain', 'b.txt': 'other' }), 'b.txt', 100) as { bytes: Uint8Array }).bytes)).toBe('other');
    const packed = unzipFile(zip({ 'word/document.xml': 'x'.repeat(5000) }, true), 'word/document.xml', 10_000);
    expect(packed.ok && packed.bytes.length).toBe(5000);
  });

  it('says when the file is not there, or the ZIP is not one', () => {
    expect(unzipFile(zip({ 'a.txt': 'plain' }), 'b.txt', 100)).toEqual({ ok: false, reason: 'missing' });
    expect(unzipFile(new TextEncoder().encode('not a zip at all, just words'), 'a.txt', 100)).toEqual({ ok: false, reason: 'missing' });
  });

  it('refuses a file that unpacks to more than the limit, whatever size it claims', () => {
    const bomb = zip({ 'word/document.xml': '0'.repeat(2_000_000) }, true);
    expect(bomb.length).toBeLessThan(10_000);
    expect(unzipFile(bomb, 'word/document.xml', 100_000)).toEqual({ ok: false, reason: 'too_large' });
    // The same ZIP with its declared size changed to 10 bytes: the limit still holds while unpacking.
    const lying = Buffer.from(bomb);
    const central = lying.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    lying.writeUInt32LE(10, central + 24);
    expect(unzipFile(lying, 'word/document.xml', 100_000)).toEqual({ ok: false, reason: 'too_large' });
  });

  it('refuses data that is not valid compressed data', () => {
    const broken = Buffer.from(zip({ 'a.txt': 'hello hello hello hello' }, true));
    broken.fill(0xff, 30 + 'a.txt'.length, 30 + 'a.txt'.length + deflateRawSync(Buffer.from('hello hello hello hello')).length);
    expect(unzipFile(broken, 'a.txt', 1000)).toEqual({ ok: false, reason: 'unreadable' });
  });
});

describe('a spreadsheet as a table', () => {
  it('shows the cells of the first sheet as text, and lists the sheets', () => {
    const read = sheetPreview(workbook({ Budget: [['Item', 'USD'], ['Seeds', 1200.5], ['Tools', 300]], Notes: [['Checked by MINAGRI']] }));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.sheets).toEqual([{ name: 'Budget', hidden: false }, { name: 'Notes', hidden: false }]);
    expect(read.value.active).toBe(0);
    expect(read.value.rows).toEqual([['Item', 'USD'], ['Seeds', '1200.5'], ['Tools', '300']]);
    expect(read.value).toMatchObject({ columns: 2, totalRows: 3, totalColumns: 2, totalSheets: 2 });
  });

  it('shows another sheet when asked, and the first for a sheet that does not exist', () => {
    const bytes = workbook({ Budget: [['Item']], Notes: [['Checked by MINAGRI']] });
    const second = sheetPreview(bytes, 1);
    expect(second.ok && second.value.rows).toEqual([['Checked by MINAGRI']]);
    for (const wrong of [7, -1, 1.5, Number.NaN]) {
      const read = sheetPreview(bytes, wrong);
      expect(read.ok && read.value.active, String(wrong)).toBe(0);
    }
  });

  it('writes a date year first, and marks a hidden sheet', () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['Signed on']]);
    sheet['A2'] = { t: 'n', v: 46357, z: 'dd/mm/yyyy' };
    sheet['!ref'] = 'A1:A2';
    XLSX.utils.book_append_sheet(book, sheet, 'Dates');
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['secret']]), 'Working');
    book.Workbook = { Sheets: [{ name: 'Dates', Hidden: 0 }, { name: 'Working', Hidden: 1 }] };
    const read = sheetPreview(new Uint8Array(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer));
    expect(read.ok && read.value.rows).toEqual([['Signed on'], ['2026-12-01']]);
    expect(read.ok && read.value.sheets).toEqual([{ name: 'Dates', hidden: false }, { name: 'Working', hidden: true }]);
  });

  it('shows the value a formula last saved, never the formula', () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([[1, 2]]);
    sheet['C1'] = { t: 'n', v: 3, f: 'A1+B1' };
    sheet['!ref'] = 'A1:C1';
    XLSX.utils.book_append_sheet(book, sheet, 'Sum');
    const read = sheetPreview(new Uint8Array(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer));
    expect(read.ok && read.value.rows).toEqual([['1', '2', '3']]);
  });

  it('shows the first rows and columns of a large sheet, and says how large it is', () => {
    const rows = Array.from({ length: 250 }, (_, r) => Array.from({ length: 30 }, (_, c) => `r${r + 1}c${c + 1}`));
    const read = sheetPreview(workbook({ Big: rows }));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.rows).toHaveLength(SHEET_LIMITS.rows);
    expect(read.value.rows[0]).toHaveLength(SHEET_LIMITS.columns);
    expect(read.value.rows.at(-1)!.at(-1)).toBe('r100c20');
    expect(read.value).toMatchObject({ columns: 20, totalRows: 250, totalColumns: 30 });
  });

  it('cuts a very long cell, drops empty rows and columns at the edges, and keeps markup as text', () => {
    const read = sheetPreview(workbook({ S: [['<script>alert(1)</script>', 'x'.repeat(500), null], [null, null, null], []] }));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.rows).toHaveLength(1);
    expect(read.value.columns).toBe(2);
    expect(read.value.rows[0]![0]).toBe('<script>alert(1)</script>');
    expect(read.value.rows[0]![1]).toBe(`${'x'.repeat(SHEET_LIMITS.cellChars)}…`);
  });

  it('keeps a blank row between filled rows as an empty row', () => {
    // A workbook stores nothing for a blank row, so the reader has no row there at all.
    const read = sheetPreview(workbook({ S: [['Title', 'x'], [], [], ['After the gap']] }));
    expect(read.ok && read.value.rows).toEqual([['Title', 'x'], ['', ''], ['', ''], ['After the gap', '']]);
    expect(read.ok && read.value).toMatchObject({ columns: 2, totalRows: 4, totalColumns: 2 });
    // The same when the first rows are the blank ones.
    const late = sheetPreview(workbook({ S: [[], [], ['Starts on row 3']] }));
    expect(late.ok && late.value.rows).toEqual([[''], [''], ['Starts on row 3']]);
  });

  it('says what was left out by the size of the sheet, not by the size of what is shown', () => {
    // Only column A has anything in the first 20 columns and the first 100 rows; column U and row 150 hold more.
    const rows: unknown[][] = Array.from({ length: 150 }, () => []);
    rows[0] = ['Only column A'];
    rows[0]![20] = 'In column U';
    rows[149] = ['Row 150'];
    const read = sheetPreview(workbook({ S: rows }));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.rows).toEqual([['Only column A']]);
    expect(read.value).toMatchObject({ columns: 1, totalRows: 150, totalColumns: 21 });
    expect(sheetCut(read.value)).toEqual({ rows: { shown: SHEET_LIMITS.rows, total: 150 }, columns: { shown: SHEET_LIMITS.columns, total: 21 }, sheets: null });
  });

  it('says nothing was left out of a sheet within the limits, and counts the sheets not listed', () => {
    const small = sheetPreview(workbook({ S: [['a', 'b'], ['c']] }));
    expect(small.ok && sheetCut(small.value)).toEqual({ rows: null, columns: null, sheets: null });
    const exact = sheetPreview(workbook({ S: Array.from({ length: SHEET_LIMITS.rows }, (_, r) => Array.from({ length: SHEET_LIMITS.columns }, (_, c) => `${r}.${c}`)) }));
    expect(exact.ok && sheetCut(exact.value)).toEqual({ rows: null, columns: null, sheets: null });
    const many = sheetPreview(workbook(Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`Sheet ${i + 1}`, [['x']]]))));
    expect(many.ok && sheetCut(many.value)).toEqual({ rows: null, columns: null, sheets: { shown: SHEET_LIMITS.sheets, total: 25 } });
  });

  it('an empty sheet is an empty table, not an error', () => {
    const read = sheetPreview(workbook({ Empty: [] }));
    expect(read.ok && read.value.rows).toEqual([]);
  });

  it('refuses a file that is not a workbook, one with macros, and a broken one', () => {
    expect(sheetPreview(new TextEncoder().encode('Item,USD\nSeeds,1200'))).toEqual({ ok: false, reason: 'unreadable' });
    expect(sheetPreview(xlsx(true))).toEqual({ ok: false, reason: 'unreadable' });
    expect(sheetPreview(docxWith(wordParagraph('A letter')))).toEqual({ ok: false, reason: 'unreadable' });
    const good = workbook({ S: [['a']] });
    expect(sheetPreview(good.subarray(0, good.length - 40))).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('names columns as a spreadsheet does', () => {
    expect([0, 1, 25, 26, 27].map(columnLetter)).toEqual(['A', 'B', 'Z', 'AA', 'AB']);
  });
});

describe('a Word document as text', () => {
  it('reads headings, paragraphs, list items and tables in order', () => {
    const body =
      wordParagraph('Arrêté ministériel', 'Title') +
      wordParagraph('Article 1', 'Heading1') +
      wordParagraph('Portée', 'Titre2') +
      wordParagraph('Le présent arrêté fixe les modalités.') +
      '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Premier point</w:t></w:r></w:p>' +
      '<w:tbl><w:tblPr/><w:tr><w:trPr/><w:tc><w:tcPr/><w:p><w:r><w:t>Institution</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Rôle</w:t></w:r></w:p></w:tc></w:tr>' +
      '<w:tr><w:tc><w:p><w:r><w:t>MINAGRI</w:t></w:r></w:p><w:p><w:r><w:t>Kinshasa</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr></w:tbl>' +
      wordParagraph('Fait à Kinshasa.');
    const read = documentPreview(docxWith(body));
    expect(read).toEqual({
      ok: true,
      value: {
        cut: false,
        blocks: [
          { kind: 'heading', level: 1, text: 'Arrêté ministériel' },
          { kind: 'heading', level: 1, text: 'Article 1' },
          { kind: 'heading', level: 2, text: 'Portée' },
          { kind: 'paragraph', text: 'Le présent arrêté fixe les modalités.', listItem: false },
          { kind: 'paragraph', text: 'Premier point', listItem: true },
          { kind: 'table', rows: [['Institution', 'Rôle'], ['MINAGRI\nKinshasa', '']] },
          { kind: 'paragraph', text: 'Fait à Kinshasa.', listItem: false },
        ],
      },
    });
  });

  it('joins the runs of a paragraph, keeps tabs and line breaks, and decodes what XML escaped', () => {
    const body = '<w:p><w:r><w:t xml:space="preserve">Coût : </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>5 &lt; 7 &amp; &#233;t&#xE9;</w:t><w:tab/><w:t>fin</w:t><w:br/><w:t>suite</w:t></w:r></w:p>';
    const read = documentPreview(docxWith(body));
    expect(read.ok && read.value.blocks).toEqual([{ kind: 'paragraph', text: 'Coût : 5 < 7 & été\tfin\nsuite', listItem: false }]);
  });

  it('leaves out deleted text, field codes and the older copy of a text box', () => {
    const body =
      '<w:p><w:r><w:t>Kept</w:t></w:r><w:del><w:r><w:delText>Removed</w:delText></w:r></w:del><w:r><w:instrText>PAGE</w:instrText></w:r></w:p>' +
      '<w:p><mc:AlternateContent><mc:Choice Requires="wps"><w:txbxContent><w:r><w:t>Box</w:t></w:r></w:txbxContent></mc:Choice><mc:Fallback><w:r><w:t>Box</w:t></w:r></mc:Fallback></mc:AlternateContent></w:p>';
    const read = documentPreview(docxWith(body));
    expect(read.ok && read.value.blocks.map((b) => (b.kind === 'table' ? '' : b.text))).toEqual(['Kept', 'Box']);
  });

  it('returns markup written in the document as plain text', () => {
    const read = documentPreview(docxWith(wordParagraph('<img src=x onerror=alert(1)><script>alert(2)</script>')));
    expect(read.ok && read.value.blocks).toEqual([{ kind: 'paragraph', text: '<img src=x onerror=alert(1)><script>alert(2)</script>', listItem: false }]);
  });

  it('shows the start of a long document and says it was cut', () => {
    const many = documentPreview(docxWith(Array.from({ length: DOCUMENT_LIMITS.blocks + 50 }, (_, i) => wordParagraph(`Paragraph ${i + 1}`)).join('')));
    expect(many.ok && many.value.cut).toBe(true);
    expect(many.ok && many.value.blocks).toHaveLength(DOCUMENT_LIMITS.blocks);
    const long = documentPreview(docxWith(Array.from({ length: 50 }, () => wordParagraph('x'.repeat(1000))).join('')));
    expect(long.ok && long.value.cut).toBe(true);
    expect(long.ok && long.value.blocks).toHaveLength(DOCUMENT_LIMITS.chars / 1000);
  });

  it('an empty document has no text, and is not an error', () => {
    expect(documentPreview(docxWith(''))).toEqual({ ok: true, value: { blocks: [], cut: false } });
  });

  it('refuses a file that is not a Word document, and one with no body', () => {
    expect(documentPreview(pdf())).toEqual({ ok: false, reason: 'unreadable' });
    expect(documentPreview(workbook({ S: [['a']] }))).toEqual({ ok: false, reason: 'unreadable' });
    expect(documentPreview(docx())).toEqual({ ok: false, reason: 'unreadable' });
  });
});

describe('a photo or a PDF sent to the page', () => {
  it('a PDF may be framed by this site only; a photo may not be framed and may run nothing', () => {
    const forPdf = inlineHeaders('pdf', 'application/pdf', 'note.pdf', 120);
    expect(forPdf).toMatchObject({
      'content-type': 'application/pdf',
      'content-disposition': 'inline; filename="note.pdf"',
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
      'x-frame-options': 'SAMEORIGIN',
      'content-security-policy': "frame-ancestors 'self'",
    });
    const forPhoto = inlineHeaders('image', 'image/png', 'scan.png', 120);
    expect(forPhoto['x-frame-options']).toBeUndefined();
    expect(forPhoto['content-security-policy']).toContain("default-src 'none'");
    expect(forPhoto['content-security-policy']).toContain('sandbox');
  });

  it('every other response is never framed; only the exact same-site value is kept', () => {
    const options = { https: true, personal: true };
    expect(withSecurityHeaders(new Response('page'), options).headers.get('x-frame-options')).toBe('DENY');
    expect(withSecurityHeaders(new Response('x', { headers: { 'x-frame-options': 'ALLOWALL' } }), options).headers.get('x-frame-options')).toBe('DENY');
    expect(withSecurityHeaders(new Response('x', { headers: { 'x-frame-options': FRAME_SAME_SITE } }), options).headers.get('x-frame-options')).toBe('SAMEORIGIN');
  });

  it('sends a real PDF and a real photo under their own type', async () => {
    stored.set('evidence/2026/a.pdf', pdf('unit'));
    stored.set('evidence/2026/b.png', png(20, 20));
    const sentPdf = await inlineResponse('evidence/2026/a.pdf', 'Signed decree');
    expect(sentPdf?.status).toBe(200);
    expect(sentPdf?.headers.get('content-type')).toBe('application/pdf');
    expect(sentPdf?.headers.get('content-disposition')).toBe('inline; filename="Signed decree.pdf"');
    expect(Buffer.from(await sentPdf!.arrayBuffer()).equals(pdf('unit'))).toBe(true);
    const sentPhoto = await inlineResponse('evidence/2026/b.png', 'scan.png');
    expect(sentPhoto?.headers.get('content-type')).toBe('image/png');
    expect(sentPhoto?.headers.get('content-disposition')).toBe('inline; filename="scan.png"');
  });

  it('never sends a file in the page whose bytes are not what its name says', async () => {
    const page = new TextEncoder().encode('<!doctype html><script>alert(1)</script>');
    stored.set('evidence/2026/fake.pdf', page);
    stored.set('evidence/2026/fake.png', page);
    stored.set('evidence/2026/photo-named.pdf', png(20, 20));
    stored.set('evidence/2026/empty.pdf', new Uint8Array());
    for (const path of ['evidence/2026/fake.pdf', 'evidence/2026/fake.png', 'evidence/2026/photo-named.pdf', 'evidence/2026/empty.pdf']) {
      expect(await inlineResponse(path, 'x'), path).toBeNull();
    }
  });

  it('never sends a Word or Excel file in the page', async () => {
    stored.set('evidence/2026/a.docx', docxWith(wordParagraph('A letter')));
    stored.set('evidence/2026/a.xlsx', workbook({ S: [['a']] }));
    expect(await inlineResponse('evidence/2026/a.docx', 'x')).toBeNull();
    expect(await inlineResponse('evidence/2026/a.xlsx', 'x')).toBeNull();
  });

  it('a plain request, and a preview that cannot be given, download the file through a signed link', async () => {
    stored.set('evidence/2026/a.pdf', pdf('unit'));
    stored.set('evidence/2026/fake.pdf', new TextEncoder().encode('<html>'));
    for (const [path, inline] of [['evidence/2026/a.pdf', false], ['evidence/2026/fake.pdf', true]] as const) {
      const response = await fileResponse(path, 'Signed decree', inline);
      expect(response.status).toBe(302);
      expect(decodeURIComponent(response.headers.get('location')!)).toContain('attachment; filename="Signed decree.pdf"');
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    expect((await fileResponse('evidence/2026/a.pdf', 'Signed decree', true)).status).toBe(200);
  });
});

describe('what the page shows for a file', () => {
  it('a photo and a PDF are left to the browser; a workbook and a Word document are read', async () => {
    stored.set('evidence/2026/a.xlsx', workbook({ Budget: [['Item', 'USD']] }));
    stored.set('evidence/2026/a.docx', docxWith(wordParagraph('A letter')));
    expect(await loadPreview('evidence/2026/a.pdf')).toEqual({ kind: 'pdf' });
    expect(await loadPreview('evidence/2026/a.jpg')).toEqual({ kind: 'image' });
    expect(await loadPreview('evidence/2026/a.xlsx')).toMatchObject({ kind: 'sheet', sheet: { rows: [['Item', 'USD']] } });
    expect(await loadPreview('evidence/2026/a.docx')).toMatchObject({ kind: 'document', document: { blocks: [{ text: 'A letter' }] } });
  });

  it('a reader that fails on a valid file gives "no preview", never an error page', async () => {
    stored.set('evidence/2026/gap.xlsx', workbook({ S: [['Title'], [], ['After the gap']] }));
    expect(await loadPreview('evidence/2026/gap.xlsx')).toMatchObject({ kind: 'sheet' });
    // Whatever goes wrong inside a reader, the page still loads and offers the download.
    const broken = vi.spyOn(XLSX.SSF, 'is_date').mockImplementation(() => {
      throw new Error('reader failed');
    });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const sheet = XLSX.utils.aoa_to_sheet([['Signed on']]);
      sheet['A2'] = { t: 'n', v: 46357, z: 'dd/mm/yyyy' };
      sheet['!ref'] = 'A1:A2';
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, 'Dates');
      stored.set('evidence/2026/dates.xlsx', new Uint8Array(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer));
      expect(await loadPreview('evidence/2026/dates.xlsx')).toEqual({ kind: 'none', reason: 'unreadable' });
      // The failure is logged, with the file's address and nothing from inside it.
      expect(logged).toHaveBeenCalledOnce();
      expect(JSON.parse(String(logged.mock.calls[0]![0]))).toMatchObject({ level: 'error', source: 'preview', path: 'evidence/2026/dates.xlsx', message: 'reader failed' });
    } finally {
      broken.mockRestore();
      logged.mockRestore();
    }
  });

  it('says why there is no preview: the type, a file that cannot be read, a file that is gone', async () => {
    stored.set('evidence/2026/broken.xlsx', new TextEncoder().encode('not a workbook'));
    stored.set('evidence/2026/huge.docx', new Uint8Array(10 * 1024 * 1024 + 1));
    expect(await loadPreview('uploads/2026/a.csv')).toEqual({ kind: 'none', reason: 'type' });
    expect(await loadPreview('evidence/2026/broken.xlsx')).toEqual({ kind: 'none', reason: 'unreadable' });
    expect(await loadPreview('evidence/2026/huge.docx')).toEqual({ kind: 'none', reason: 'unreadable' });
    expect(await loadPreview('evidence/2026/gone.docx')).toEqual({ kind: 'none', reason: 'missing' });
  });
});
