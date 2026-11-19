// Real Excel workbooks for tests, built with SheetJS like the official template:
// README (version in B2), Lists, and data sheets with the template's headings.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';

// Read as a file (not imported) so both Vitest and Playwright's runner can load it.
const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '../../templates/template_manifest.v1.json'), 'utf8')) as {
  version: string;
  accepted_versions: string[];
  sheets: Record<string, string[]>;
  columns_added: Record<string, Record<string, string[]>>;
};

export type TemplateVersion = '1.1.0' | '1.2.0';

/** The sheets and columns of one template version: the newest without the columns added after it. */
export function sheetColumns(template: TemplateVersion): Record<string, string[]> {
  const later = manifest.accepted_versions.slice(manifest.accepted_versions.indexOf(template) + 1);
  return Object.fromEntries(
    Object.entries(manifest.sheets).map(([sheet, columns]) => [sheet, columns.filter((column) => !later.some((version) => manifest.columns_added[version]?.[sheet]?.includes(column)))]),
  );
}

/**
 * The version a test file is in unless the test says otherwise: 1.1.0, the template people have
 * today, so every upload test written before template 1.2.0 still runs on a 1.1.0 file.
 */
export const DEFAULT_TEMPLATE: TemplateVersion = '1.1.0';
export const SHEET_COLUMNS = sheetColumns(DEFAULT_TEMPLATE);
type Value = string | number | boolean | Date | null | { formula: string };

export type BookSpec = {
  /** The template version of the file: its README version and its columns. 1.1.0 unless given. */
  template?: TemplateVersion;
  /** README!B2, when the test wants it to differ from the template the columns come from. */
  version?: string | null;
  sheets: Record<string, Record<string, Value>[]>;
  /** Replace a sheet's headings (to test F05). */
  headers?: Record<string, string[]>;
  macro?: boolean;
};

export function workbook(spec: BookSpec): Buffer {
  const book = XLSX.utils.book_new();
  const template = spec.template ?? DEFAULT_TEMPLATE;
  const templateSheets = sheetColumns(template);
  const readme = XLSX.utils.aoa_to_sheet([['GGP Pillar 1 Policy Reform Dashboard: bulk upload template'], ['Template version', spec.version === undefined ? template : spec.version]]);
  XLSX.utils.book_append_sheet(book, readme, 'README');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['delivery_status'], ['on_track']]), 'Lists');
  for (const [name, rows] of Object.entries(spec.sheets)) {
    const columns = spec.headers?.[name] ?? templateSheets[name] ?? [];
    const grid: unknown[][] = [columns, ...rows.map((row) => columns.map((c) => (row[c] !== undefined && row[c] !== null && typeof row[c] === 'object' && 'formula' in (row[c] as object) ? null : (row[c] ?? null))))];
    const sheet = XLSX.utils.aoa_to_sheet(grid, { dateNF: 'yyyy-mm-dd' });
    rows.forEach((row, r) => {
      columns.forEach((c, i) => {
        const value = row[c];
        if (value && typeof value === 'object' && 'formula' in value) sheet[XLSX.utils.encode_cell({ r: r + 1, c: i })] = { t: 'n', f: value.formula };
      });
    });
    XLSX.utils.book_append_sheet(book, sheet, name);
  }
  if (spec.macro) {
    (book as XLSX.WorkBook & { vbaraw?: Buffer }).vbaraw = Buffer.from('fake macro project');
    return XLSX.write(book, { type: 'buffer', bookType: 'xlsm', bookVBA: true }) as Buffer;
  }
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function csv(sheet: string, rows: Record<string, string>[], template: TemplateVersion = DEFAULT_TEMPLATE): Buffer {
  const columns = sheetColumns(template)[sheet] ?? [];
  const quote = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return Buffer.from([columns.join(','), ...rows.map((row) => columns.map((c) => quote(row[c] ?? '')).join(','))].join('\n'));
}
