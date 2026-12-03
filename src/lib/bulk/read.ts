// Reads an uploaded workbook or CSV, safely (docs/04 security checklist):
//   - the ZIP is inspected before anything is unpacked: too many files or too much unpacked
//     data ("zip bomb") and the file is not opened;
//   - SheetJS reads values only; formulas are noted (rule F06) but never calculated;
//   - at most 2,001 data rows per sheet are read, enough to show rule F07's limit is passed.
// The result holds what the file rules need (WorkbookInfo) and each data row's cells by column.
import * as XLSX from 'xlsx';
import { BASELINE_SHEET, PREFILLED_MARK } from './personal-template';
import { expectedColumns, sheetWithHeadings, TEMPLATE_SHEETS } from '../gate/template';
import type { WorkbookInfo } from '../gate/types';
import { workbookZip } from './zip';

export type Cell = string | number | boolean | null;
/** One pre-filled row as it was downloaded: the item's version and the cells written for it. */
export type Baseline = { version: string; cells: Record<string, Cell> };
export type SourceRow = { row: number; cells: Record<string, Cell> };
export type ReadResult = {
  workbook: WorkbookInfo;
  sheets: Record<string, SourceRow[]>;
  /** A pre-filled template's rows as downloaded (decision 177), by `sheet:id`. */
  baseline?: Record<string, Baseline>;
};

// New_IDs is the pre-filled template's list of free IDs (decision 177), and Work_plan_check a
// converted work plan's notes (decision 202): neither is data.
const NOT_DATA = new Set(['README', 'Lists', 'New_IDs', 'Baseline', 'Work_plan_check']);
const MAX_ROWS_READ = 2001;
const MAX_TEMPLATE_COLUMNS = Math.max(...Object.values(TEMPLATE_SHEETS).map((columns) => columns.length));
const MAX_HEADING_LENGTH = Math.max(...Object.values(TEMPLATE_SHEETS).flat().map((column) => column.length));

function extension(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() ?? '';
}

/** A cell as the gate should see it: dates as YYYY-MM-DD (time-zone safe), never a formula. */
function cellValue(cell: XLSX.CellObject | undefined): Cell {
  if (!cell || cell.t === 'z') return null;
  if (cell.t === 'b') return Boolean(cell.v);
  if (cell.t === 'n' && typeof cell.v === 'number') {
    if (cell.z !== undefined && XLSX.SSF.is_date(cell.z)) {
      const d = XLSX.SSF.parse_date_code(cell.v);
      return `${String(d.y).padStart(4, '0')}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
    }
    return cell.v;
  }
  if (cell.t === 'd' && cell.v instanceof Date) return cell.v.toISOString().slice(0, 10);
  if (cell.t === 'e') return cell.w ?? '#ERROR';
  const text = String(cell.v ?? '');
  return text.trim() === '' ? null : text;
}

export function readUpload(bytes: Uint8Array, fileName: string, sha256: string): ReadResult {
  const workbook: WorkbookInfo = { fileName, bytes: bytes.length, sha256, hasMacros: false, templateVersion: null, sheets: [], readable: true };
  const sheets: Record<string, SourceRow[]> = {};
  const ext = extension(fileName);
  const isCsv = ext === 'csv';

  let book: XLSX.WorkBook;
  try {
    if (isCsv) {
      if (bytes.includes(0)) throw new Error('binary data in a CSV');
      const text = new TextDecoder().decode(bytes);
      if (text.trimStart().startsWith('<')) throw new Error('markup in a CSV');
      book = XLSX.read(text, { type: 'string', raw: true, dense: true, sheetRows: MAX_ROWS_READ + 1 });
    } else {
      const zip = workbookZip(bytes);
      if (!zip) throw new Error('not a safe workbook');
      workbook.hasMacros = zip.hasMacros;
      if (zip.hasMacros) return { workbook, sheets };
      book = XLSX.read(bytes, { type: 'array', dense: true, cellFormula: true, cellNF: true, cellHTML: false, cellDates: false, sheetRows: MAX_ROWS_READ + 1 });
    }
  } catch {
    return { workbook: { ...workbook, readable: false }, sheets };
  }

  const readme = book.Sheets['README'];
  if (readme) {
    const version = cellValue(readme['!data']?.[1]?.[1]);
    workbook.templateVersion = version === null ? null : String(version).trim();
    if (cellValue(readme['!data']?.[3]?.[0]) === PREFILLED_MARK) workbook.prefilled = true;
  }
  const baseline = workbook.prefilled ? readBaseline(book.Sheets[BASELINE_SHEET]) : undefined;

  for (const sheetName of book.SheetNames) {
    if (NOT_DATA.has(sheetName)) continue;
    const grid = book.Sheets[sheetName]?.['!data'] ?? [];
    const headerRow = grid[0] ?? [];
    const headers = Array.from(headerRow.slice(0, MAX_TEMPLATE_COLUMNS + 1), (cell) =>
      String(cellValue(cell) ?? '').trim().slice(0, MAX_HEADING_LENGTH + 1),
    );
    while (headers.length > 0 && headers[headers.length - 1] === '') headers.pop();
    // Keep enough headings to report F05 without materializing rows for a malformed grid.
    if (headerRow.length > MAX_TEMPLATE_COLUMNS && headerRow.some((cell, c) => c >= MAX_TEMPLATE_COLUMNS && cellValue(cell) !== null)) {
      while (headers.length <= MAX_TEMPLATE_COLUMNS) headers.push('');
    }
    // A CSV has one unnamed sheet: name it after the template sheet whose headings it matches.
    const name = isCsv ? (sheetWithHeadings(headers) ?? sheetName) : sheetName;
    // The columns of the template version the file is in: a file in an earlier version simply
    // has no cells for the columns added since.
    const expected = expectedColumns(name, headers, isCsv ? null : workbook.templateVersion) ?? undefined;
    const validHeaders = expected !== undefined && expected.length === headers.length && expected.every((header, c) => header === headers[c]);
    const formulaCells: string[] = [];
    const rows: SourceRow[] = [];
    grid.forEach((cells, r) => {
      if (formulaCells.length === 0) {
        cells?.some((cell, c) => {
          if (!cell?.f) return false;
          formulaCells.push(XLSX.utils.encode_cell({ r, c }));
          return true;
        });
      }
      if (r === 0 || !validHeaders) return;
      const values: Record<string, Cell> = {};
      expected.forEach((header, c) => {
        values[header] = cellValue(cells?.[c]);
      });
      if (Object.values(values).some((v) => v !== null)) rows.push({ row: r + 1, cells: values });
    });
    workbook.sheets.push({ name, headers, dataRows: rows.length, formulaCells });
    if (validHeaders) sheets[name] = rows;
  }
  return { workbook, sheets, ...(baseline ? { baseline } : {}) };
}

/** The hidden Baseline sheet of a pre-filled template: sheet, ID, version and the cells as JSON. */
function readBaseline(sheet: XLSX.WorkSheet | undefined): Record<string, Baseline> | undefined {
  if (!sheet) return undefined;
  const out: Record<string, Baseline> = {};
  for (const row of (sheet['!data'] ?? []).slice(1)) {
    const [name, id, version, cells] = [0, 1, 2, 3].map((i) => cellValue(row?.[i]));
    if (typeof name !== 'string' || id === null || typeof cells !== 'string') continue;
    try {
      const parsed = JSON.parse(cells) as Record<string, Cell>;
      if (parsed && typeof parsed === 'object') out[`${name}:${String(id).trim()}`] = { version: version === null ? '' : String(version), cells: parsed };
    } catch {
      // A damaged row: that item is compared with the database, as in the blank template.
    }
  }
  return out;
}
