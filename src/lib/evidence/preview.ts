// What a reviewer sees of an attached file without leaving the dashboard (decision 214).
//
// A photo or a PDF is shown by the browser itself, from an address of this site that checks who
// may open it. A spreadsheet and a Word document have no viewer in a browser, so the server reads
// them here and the page shows what it read: a plain table, or the document's text. Nothing from
// the file is ever put in the page as markup: every value below is text, and the page escapes it.
// An uploaded file is not trusted: every reader has a limit on what it unpacks, reads and returns.
import * as XLSX from 'xlsx';
import { workbookZip } from '../bulk/zip';
import { unzipFile } from './unzip';

export type FileKind = 'image' | 'pdf' | 'sheet' | 'document';

const KIND_BY_EXTENSION: Record<string, FileKind> = { jpg: 'image', jpeg: 'image', png: 'image', pdf: 'pdf', xlsx: 'sheet', docx: 'document' };

export function fileExtension(path: string): string {
  const name = path.split('/').pop() ?? '';
  return name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : '';
}

/** How a stored file can be shown in the page, from its name; null when it can only be downloaded. */
export function fileKind(path: string): FileKind | null {
  return KIND_BY_EXTENSION[fileExtension(path)] ?? null;
}

// --- Spreadsheets -------------------------------------------------------------------------------

export const SHEET_LIMITS = { rows: 100, columns: 20, sheets: 20, cellChars: 200 } as const;

export type SheetPreview = {
  /** The names of the sheets, in the workbook's order (the first `SHEET_LIMITS.sheets` of them). */
  sheets: { name: string; hidden: boolean }[];
  /** How many sheets the workbook has, when that is more than the names listed. */
  totalSheets: number;
  /** Which sheet `rows` shows. */
  active: number;
  /** The cells as text: `rows[r][c]`, every row as long as `columns`. */
  rows: string[][];
  columns: number;
  /** The size of the whole sheet as the workbook states it, so the page can say what was left out (`sheetCut`). */
  totalRows: number;
  totalColumns: number;
};

export type Read<T> = { ok: true; value: T } | { ok: false; reason: 'unreadable' };

function isoDate(serial: number, date1904: boolean): string | null {
  const d = XLSX.SSF.parse_date_code(serial, { date1904 });
  if (!d) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${String(d.y).padStart(4, '0')}-${pad(d.m)}-${pad(d.d)}`;
  return d.H || d.M || d.S ? `${day} ${pad(d.H)}:${pad(d.M)}` : day;
}

/** A cell as the reviewer should read it. Dates are written year first, the same in both languages. */
function cellText(cell: XLSX.CellObject | undefined, date1904: boolean): string {
  if (!cell || cell.t === 'z' || cell.v === undefined || cell.v === null) return '';
  let text: string;
  if (cell.t === 'n' && typeof cell.v === 'number' && cell.z !== undefined && XLSX.SSF.is_date(String(cell.z))) {
    text = isoDate(cell.v, date1904) ?? String(cell.v);
  } else if (cell.v instanceof Date) {
    text = cell.v.toISOString().slice(0, 10);
  } else {
    text = cell.w ?? String(cell.v);
  }
  text = text.replace(/\r\n?/g, '\n').trim();
  return text.length > SHEET_LIMITS.cellChars ? `${text.slice(0, SHEET_LIMITS.cellChars)}…` : text;
}

/**
 * One sheet of a workbook as a table of text: the first rows and columns only. Formulas are not
 * run: a cell shows the value the file last saved for it.
 */
export function sheetPreview(bytes: Uint8Array, sheet = 0): Read<SheetPreview> {
  let book: XLSX.WorkBook;
  try {
    // The same check as a bulk upload gets: a real ZIP, of a size that is safe to unpack, no macros.
    const zip = workbookZip(bytes);
    if (!zip || zip.hasMacros) return { ok: false, reason: 'unreadable' };
    book = XLSX.read(bytes, { type: 'array', dense: true, cellFormula: false, cellHTML: false, cellNF: true, cellDates: false, sheetRows: SHEET_LIMITS.rows });
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  const names = book.SheetNames;
  if (names.length === 0) return { ok: false, reason: 'unreadable' };
  const active = Number.isInteger(sheet) && sheet >= 0 && sheet < Math.min(names.length, SHEET_LIMITS.sheets) ? sheet : 0;
  const sheets = names.slice(0, SHEET_LIMITS.sheets).map((name, i) => ({ name, hidden: Boolean(book.Workbook?.Sheets?.[i]?.Hidden) }));
  const date1904 = Boolean(book.Workbook?.WBProps?.date1904);

  const source = book.Sheets[names[active]!];
  const grid = (source?.['!data'] as ((XLSX.CellObject | undefined)[] | undefined)[] | undefined) ?? [];
  // A workbook stores nothing for a blank row, so the reader leaves a gap there, and a gap for a
  // cell never filled. Every row is made here, gap or not, so a blank row is an empty row.
  const rows = Array.from({ length: Math.min(grid.length, SHEET_LIMITS.rows) }, (_, r) => {
    const row = grid[r] ?? [];
    return Array.from({ length: Math.min(row.length, SHEET_LIMITS.columns) }, (_, c) => cellText(row[c], date1904));
  });
  // Empty rows at the end and empty columns on the right are formatting, not content.
  while (rows.length > 0 && rows[rows.length - 1]!.every((text) => text === '')) rows.pop();
  const columns = rows.reduce((widest, row) => Math.max(widest, row.findLastIndex((text) => text !== '') + 1), 0);
  for (const row of rows) {
    row.length = Math.min(row.length, columns);
    while (row.length < columns) row.push('');
  }
  // With sheetRows the reader keeps the sheet's full range beside the range it read.
  const full = (source as (XLSX.WorkSheet & { '!fullref'?: string }) | undefined)?.['!fullref'] ?? source?.['!ref'];
  let totalRows = rows.length;
  let totalColumns = columns;
  if (typeof full === 'string') {
    try {
      const range = XLSX.utils.decode_range(full);
      if (range.e.r + 1 > SHEET_LIMITS.rows) totalRows = Math.max(totalRows, range.e.r + 1);
      if (range.e.c + 1 > SHEET_LIMITS.columns) totalColumns = Math.max(totalColumns, range.e.c + 1);
    } catch {
      // A range that cannot be read changes only the note about what was left out.
    }
  }
  return { ok: true, value: { sheets, totalSheets: names.length, active, rows, columns, totalRows, totalColumns } };
}

export type Cut = { shown: number; total: number };

/**
 * What the preview leaves out of a workbook, for the line under the table: null where nothing is.
 * It goes by the size of the sheet, not by the size of the table shown: a sheet with one filled
 * cell in its first 20 columns and more in column U shows one column, and still left some out.
 */
export function sheetCut(sheet: SheetPreview): { rows: Cut | null; columns: Cut | null; sheets: Cut | null } {
  const past = (total: number, limit: number): Cut | null => (total > limit ? { shown: limit, total } : null);
  return {
    rows: past(sheet.totalRows, SHEET_LIMITS.rows),
    columns: past(sheet.totalColumns, SHEET_LIMITS.columns),
    sheets: past(sheet.totalSheets, SHEET_LIMITS.sheets),
  };
}

/** A, B, ... Z, AA, as a spreadsheet names its columns. */
export function columnLetter(index: number): string {
  return XLSX.utils.encode_col(index);
}

// --- Word documents -----------------------------------------------------------------------------

export const DOCUMENT_LIMITS = { xmlBytes: 20 * 1024 * 1024, blocks: 300, chars: 40_000 } as const;

export type DocumentBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; text: string; listItem: boolean }
  | { kind: 'table'; rows: string[][] };

export type DocumentPreview = {
  blocks: DocumentBlock[];
  /** True when the document is longer than what is shown. */
  cut: boolean;
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole;
    const point = code[1]!.toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
    return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
  });
}

/** Heading level from a paragraph style: Heading 1 (Titre 1 in French Word) and Title. */
function headingLevel(style: string | undefined): 1 | 2 | 3 | null {
  if (!style) return null;
  if (/^(title|titre)$/i.test(style)) return 1;
  const level = /^(?:heading|titre)\s?(\d)$/i.exec(style)?.[1];
  return level ? (Math.min(3, Math.max(1, Number(level))) as 1 | 2 | 3) : null;
}

/**
 * The text of a Word document, in order: headings, paragraphs, list items and tables. A reading
 * copy, not the page as Word lays it out: no pictures, fonts, colours, headers, footers,
 * footnotes or comments, and text marked as deleted is left out.
 */
export function documentPreview(bytes: Uint8Array): Read<DocumentPreview> {
  const file = unzipFile(bytes, 'word/document.xml', DOCUMENT_LIMITS.xmlBytes);
  if (!file.ok) return { ok: false, reason: 'unreadable' };
  let xml: string;
  try {
    xml = new TextDecoder('utf-8', { fatal: false }).decode(file.bytes);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  const body = /<w:body[\s>]/.exec(xml);
  if (!body) return { ok: false, reason: 'unreadable' };
  // A text box is stored twice, once for newer and once for older Word: keep the first.
  xml = xml.slice(body.index).replace(/<mc:Fallback[\s>][\s\S]*?<\/mc:Fallback>/g, '');

  const blocks: DocumentBlock[] = [];
  let chars = 0;
  let cut = false;
  // A table being read: its rows, and the text of the cell being filled. Tables inside a cell are
  // read as more text of that cell.
  let table: { rows: string[][]; cell: string[] | null } | null = null;
  let depth = 0;
  let paragraph: { text: string; style?: string; listItem: boolean } | null = null;

  const push = (block: DocumentBlock, size: number) => {
    if (blocks.length >= DOCUMENT_LIMITS.blocks || chars + size > DOCUMENT_LIMITS.chars) {
      cut = true;
      return;
    }
    blocks.push(block);
    chars += size;
  };

  const token = /<(\/?)w:(p|tbl|tr|tc|t|tab|br|cr|pStyle|numPr|noBreakHyphen)(?=[\s/>])([^>]*)>/g;
  let match: RegExpExecArray | null;
  while (!cut && (match = token.exec(xml))) {
    const closing = match[1] === '/';
    const name = match[2]!;
    const rest = match[3] ?? '';
    const selfClosing = rest.endsWith('/');
    if (name === 'tbl') {
      if (!closing) {
        depth += 1;
        if (depth === 1) table = { rows: [], cell: null };
      } else if (depth > 0) {
        depth -= 1;
        if (depth === 0 && table) {
          const rows = table.rows.filter((row) => row.some((text) => text !== ''));
          if (rows.length > 0) push({ kind: 'table', rows }, rows.reduce((n, row) => n + row.reduce((m, text) => m + text.length, 0), 0));
          table = null;
        }
      }
    } else if (name === 'tr' && depth === 1 && table) {
      if (!closing && !selfClosing) table.rows.push([]);
    } else if (name === 'tc' && depth === 1 && table) {
      if (!closing && !selfClosing) table.cell = [];
      else if (closing && table.cell) {
        table.rows[table.rows.length - 1]?.push(table.cell.join('\n').trim());
        table.cell = null;
      }
    } else if (name === 'p') {
      if (!closing && !selfClosing) paragraph = { text: '', listItem: false };
      else if (closing && paragraph) {
        const text = paragraph.text.replace(/[ \t]+\n/g, '\n').trim();
        if (table) {
          if (text && table.cell) table.cell.push(text);
        } else if (text) {
          const level = headingLevel(paragraph.style);
          push(level ? { kind: 'heading', level, text } : { kind: 'paragraph', text, listItem: paragraph.listItem }, text.length);
        }
        paragraph = null;
      }
    } else if (!paragraph || closing) {
      continue;
    } else if (name === 't' && !selfClosing) {
      const end = xml.indexOf('</w:t>', token.lastIndex);
      if (end < 0) break;
      paragraph.text += decodeXml(xml.slice(token.lastIndex, end));
      token.lastIndex = end;
    } else if (name === 'tab') paragraph.text += '\t';
    else if (name === 'br' || name === 'cr') paragraph.text += '\n';
    else if (name === 'noBreakHyphen') paragraph.text += '-';
    else if (name === 'pStyle') {
      const style = /w:val="([^"]*)"/.exec(rest)?.[1];
      if (style !== undefined) paragraph.style = style;
    } else if (name === 'numPr') paragraph.listItem = true;
  }
  return { ok: true, value: { blocks, cut } };
}
