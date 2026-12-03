// Reads a work plan in the programme's template (decision 202): the Calendrier sheet, found by its
// headings rather than by fixed cells, so a partner who moves a column or adds a row on top does
// not break it. Read as safely as an upload (bulk/read.ts): the ZIP is inspected first, a workbook
// with macros is not opened, and values are read, never formulas. The Gantt and Paramètres sheets
// and the Statut column are worked out by Excel, so they are left alone.
import * as XLSX from 'xlsx';
import { workbookZip } from '../bulk/zip';
import type { Workplan, WorkplanIssue, WorkplanRow } from './types';

const MAX_ROWS_READ = 2001;
const HEADING_ROWS = 20;

type Field = 'number' | 'axis' | 'activity' | 'deliverable' | 'responsible' | 'start' | 'end' | 'progress' | 'notes';

/** Plain lower-case text without accents, for comparing headings and names. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const HEADINGS: Record<string, Field> = {
  'n°': 'number',
  'no': 'number',
  'n': 'number',
  'numero': 'number',
  'axe': 'axis',
  'activite': 'activity',
  'livrable': 'deliverable',
  'responsable': 'responsible',
  'debut': 'start',
  'fin': 'end',
  'avancement': 'progress',
  'observations': 'notes',
  'observation': 'notes',
};

const fieldOf = (heading: string): Field | undefined => HEADINGS[fold(heading).replace(/[.:]$/, '')];

type Cell = XLSX.CellObject | undefined;

function text(cell: Cell): string | null {
  if (!cell || cell.t === 'z' || cell.t === 'e') return null;
  const trimmed = String(cell.v ?? '').replace(/\s+/g, ' ').trim();
  return trimmed === '' ? null : trimmed;
}

const isDateCell = (cell: XLSX.CellObject) => cell.t === 'n' && cell.z !== undefined && XLSX.SSF.is_date(cell.z);

/**
 * YYYY-MM-DD, or null for a day that does not exist or a year outside 1990 to 2100: in a work plan
 * that is a typo (0206 for 2026), and the upload file could not hold it as a date.
 */
const iso = (y: number, m: number, d: number): string | null => {
  if (y < 1990 || y > 2100) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/** Days between Excel's two date systems: a workbook saved with the 1904 system counts from 1 Jan 1904. */
const DAYS_1900_TO_1904 = 1462;

/** A date cell as YYYY-MM-DD; text in the French order (15/03/2027) or as 2027-03-15 is read too. */
function date(cell: Cell, date1904: boolean): { value: string | null; raw: string | null } {
  if (!cell || cell.t === 'z') return { value: null, raw: null };
  if (cell.t === 'e') return { value: null, raw: cell.w ?? '#ERROR' };
  if (cell.t === 'n' && typeof cell.v === 'number') {
    // A date the template stores as a day number, counted as the 1900 system counts it. A bare
    // number in a date column is still a day number when it is in a sensible range (1990 to
    // 2100), as when the date format was lost.
    const serial = date1904 ? cell.v + DAYS_1900_TO_1904 : cell.v;
    if (isDateCell(cell) || (serial > 32_874 && serial < 73_051)) {
      const d = XLSX.SSF.parse_date_code(serial);
      return { value: d ? iso(d.y, d.m, d.d) : null, raw: String(cell.v) };
    }
    return { value: null, raw: String(cell.v) };
  }
  if (cell.t === 'd' && cell.v instanceof Date) return { value: cell.v.toISOString().slice(0, 10), raw: null };
  const raw = text(cell);
  if (raw === null) return { value: null, raw: null };
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(raw);
  if (m) return { value: iso(Number(m[3]), Number(m[2]), Number(m[1])), raw };
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (m) return { value: iso(Number(m[1]), Number(m[2]), Number(m[3])), raw };
  return { value: null, raw };
}

/** Avancement as a whole percentage: the template keeps 0 to 1 (0.5 shows as 50 %). */
function progress(cell: Cell): { value: number | null; raw: string | null } {
  if (!cell || cell.t === 'z') return { value: null, raw: null };
  if (cell.t === 'e') return { value: null, raw: cell.w ?? '#ERROR' };
  let n: number;
  let isFraction = true;
  // A number shown as a percentage holds a fraction whatever its size: 1.5 is 150 %.
  let percentFormat = false;
  if (cell.t === 'n' && typeof cell.v === 'number') {
    n = cell.v;
    percentFormat = String(cell.z ?? '').includes('%');
  } else {
    const raw = text(cell);
    if (raw === null) return { value: null, raw: null };
    const m = /^(\d+(?:[.,]\d+)?)\s*(%?)$/.exec(raw);
    if (!m) return { value: null, raw };
    n = Number(m[1]!.replace(',', '.'));
    if (m[2] === '%') isFraction = false;
  }
  const raw = String(cell.v);
  if (!Number.isFinite(n) || n < 0) return { value: null, raw };
  // 0 to 1 is the template's fraction; above 1 someone typed the percentage itself, unless the
  // cell is shown as a percentage.
  const pct = percentFormat || (isFraction && n <= 1) ? n * 100 : n;
  if (pct > 100) return { value: null, raw };
  // Whole percentages, but never 100 for an unfinished item: 99.5 % stays 99, not complete.
  const whole = Math.round(pct);
  return { value: whole === 100 && pct < 100 ? 99 : whole, raw: null };
}

export type ReadWorkplan = { ok: true; workplan: Workplan } | { ok: false; error: 'unreadable' | 'not_a_workplan' };

/** Finds the heading row: the first of the top rows with Activité, Début and Fin among its cells. */
function headingRow(grid: Cell[][]): { row: number; columns: Map<Field, number> } | null {
  for (let r = 0; r < Math.min(HEADING_ROWS, grid.length); r += 1) {
    const columns = new Map<Field, number>();
    (grid[r] ?? []).forEach((cell, c) => {
      const value = text(cell);
      const field = value === null ? undefined : fieldOf(value);
      if (field && !columns.has(field)) columns.set(field, c);
    });
    if (columns.has('activity') && columns.has('start') && columns.has('end')) return { row: r, columns };
  }
  return null;
}

export function readWorkplan(bytes: Uint8Array): ReadWorkplan {
  let book: XLSX.WorkBook;
  try {
    const zip = workbookZip(bytes);
    if (!zip || zip.hasMacros) return { ok: false, error: 'unreadable' };
    book = XLSX.read(bytes, { type: 'array', dense: true, cellFormula: false, cellNF: true, cellHTML: false, cellDates: false, sheetRows: MAX_ROWS_READ });
  } catch {
    return { ok: false, error: 'unreadable' };
  }

  const date1904 = Boolean(book.Workbook?.WBProps?.date1904);
  // The Calendrier sheet when there is one, even when its headings are broken: the Gantt sheet
  // carries the same headings over calculated rows. Only a workbook without a Calendrier sheet
  // is searched for the first sheet with the work plan headings.
  const calendrier = book.SheetNames.filter((n) => fold(n) === 'calendrier');
  const names = calendrier.length > 0 ? calendrier : book.SheetNames;
  for (const name of names) {
    const sheet = book.Sheets[name];
    const grid = (sheet?.['!data'] ?? []) as Cell[][];
    const found = headingRow(grid);
    if (!found) continue;
    const at = (cells: Cell[] | undefined, field: Field) => {
      const c = found.columns.get(field);
      return c === undefined ? undefined : cells?.[c];
    };
    const sampleNote = grid.slice(0, found.row).some((cells) =>
      (cells ?? []).some((cell) => {
        const value = text(cell);
        return value !== null && fold(value).includes('modele') && fold(value).includes('fictive');
      }),
    );
    const rows: WorkplanRow[] = [];
    grid.slice(found.row + 1).forEach((cells, i) => {
      const activity = text(at(cells, 'activity'));
      const deliverable = text(at(cells, 'deliverable'));
      const start = date(at(cells, 'start'), date1904);
      const end = date(at(cells, 'end'), date1904);
      // A row counts when it says what is done or when: the template's other columns (axis,
      // owner, status) are filled in ahead on empty rows.
      if (activity === null && deliverable === null && start.raw === null && start.value === null && end.raw === null && end.value === null) return;
      const issues: WorkplanIssue[] = [];
      if (start.value === null && start.raw !== null) issues.push({ code: 'bad_date', params: { column: 'Début', value: start.raw } });
      if (end.value === null && end.raw !== null) issues.push({ code: 'bad_date', params: { column: 'Fin', value: end.raw } });
      const done = progress(at(cells, 'progress'));
      if (done.value === null && done.raw !== null) issues.push({ code: 'bad_progress', params: { value: done.raw } });
      rows.push({
        row: found.row + 2 + i,
        number: text(at(cells, 'number')),
        axis: text(at(cells, 'axis')),
        activity,
        deliverable,
        responsible: text(at(cells, 'responsible')),
        start: start.value,
        end: end.value,
        progress: done.value,
        notes: text(at(cells, 'notes')),
        issues,
      });
    });
    // The reader stops at MAX_ROWS_READ rows. If the sheet goes on (its full range is longer), say
    // so rather than hand back what looks like the whole plan. The range can also be long because
    // empty rows are formatted, so this is a note to check, not a refusal.
    const full = sheet?.['!fullref'];
    const cutAfterRow = full && XLSX.utils.decode_range(full).e.r + 1 > MAX_ROWS_READ ? MAX_ROWS_READ : null;
    return { ok: true, workplan: { rows, sampleNote, cutAfterRow } };
  }
  return { ok: false, error: 'not_a_workplan' };
}
