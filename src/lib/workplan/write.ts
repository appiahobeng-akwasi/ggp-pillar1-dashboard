// Writes a converted work plan into the bulk upload template (decision 202): the Activities and
// Milestones sheets filled from row 2, every other sheet left empty, and a Work_plan_check sheet,
// opened first, that says what happened to each row and what to fill in. The README is the
// template's own, so the file uploads like any other (it is not a pre-filled file). Pure.
import { t, type Lang, type MessageKey } from '../../i18n';
import { addSheet, excelDate, headings, numberCell, setCell, sheetPaths, textCell } from '../bulk/personal-template';
import { readZip, writeZip } from '../bulk/xlsx-zip';
import type { Converted, UploadRow } from './convert';
import type { WorkplanIssue } from './types';

/** The check sheet's name: the upload reader skips it (bulk/read.ts). */
export const CHECK_SHEET = 'Work_plan_check';

const DATE_COLUMNS = new Set(['start_date', 'due_date', 'forecast_date', 'actual_date', 'planned_date']);
// The template's bold heading style, as the pre-filled template's New_IDs sheet uses it.
const HEADING_STYLE = 3;

export type WriteInput = {
  template: Uint8Array;
  converted: Converted;
  lang: Lang;
  /** The work plan's file name, for the check sheet. */
  sourceName: string;
  /** YYYY-MM-DD */
  convertedOn: string;
};

/** The style a cell of the template already has, if any. */
const styleAt = (sheet: string, ref: string): number | null => {
  const found = new RegExp(`<c r="${ref}"[^>]*?\\ss="(\\d+)"`).exec(sheet);
  return found ? Number(found[1]) : null;
};

function fill(sheet: string, rows: UploadRow[]): string {
  const heads = headings(sheet);
  // A date style from the template's own date cells, for date cells it left unstyled.
  const anyDateStyle = heads
    .filter((h) => DATE_COLUMNS.has(h.name))
    .map((h) => styleAt(sheet, `${h.col}2`))
    .find((s) => s !== null);
  let xml = sheet;
  rows.forEach((values, i) => {
    const r = i + 2;
    for (const { col, name } of heads) {
      const value = values[name];
      if (value === null || value === undefined || value === '') continue;
      const ref = `${col}${r}`;
      const style = styleAt(xml, ref);
      if (DATE_COLUMNS.has(name) && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const dateStyle = style ?? anyDateStyle;
        xml = setCell(xml, ref, dateStyle == null ? textCell(ref, value, 0) : numberCell(ref, excelDate(value), dateStyle));
      } else if (typeof value === 'number') {
        xml = setCell(xml, ref, numberCell(ref, value, style ?? 0));
      } else {
        xml = setCell(xml, ref, textCell(ref, String(value), style ?? 0));
      }
    }
  });
  return xml;
}

const issueText = (lang: Lang, issue: WorkplanIssue) => t(lang, `workplan.report.issue.${issue.code}` as MessageKey, issue.params ?? {});

function checkSheet(input: WriteInput): string {
  const { lang, converted } = input;
  const rows: string[] = [];
  let r = 1;
  const line = (cells: (string | number | null)[], style = 0) => {
    const xml = cells
      .map((v, i) => {
        if (v === null || v === '') return '';
        const ref = `${'ABCDEF'[i]}${r}`;
        return typeof v === 'number' ? numberCell(ref, v, style) : textCell(ref, v, style);
      })
      .join('');
    rows.push(`<row r="${r}">${xml}</row>`);
    r += 1;
  };
  const gap = () => {
    r += 1;
  };

  line([t(lang, 'workplan.report.title')], HEADING_STYLE);
  line([t(lang, 'workplan.report.source', { file: input.sourceName, date: input.convertedOn })]);
  line([t(lang, 'workplan.report.summary', { ...converted.counts })]);
  line([t(lang, 'workplan.report.how')]);
  gap();

  const fileNotes = converted.notes.filter((n) => n.code !== 'not_in_plan');
  if (fileNotes.length > 0) {
    line([t(lang, 'workplan.report.file_notes')], HEADING_STYLE);
    for (const note of fileNotes) line([issueText(lang, note)]);
    gap();
  }

  line(
    [
      t(lang, 'workplan.report.col_row'),
      t(lang, 'workplan.report.col_name'),
      t(lang, 'workplan.report.col_outcome'),
      t(lang, 'workplan.report.col_id'),
      t(lang, 'workplan.report.col_deliverable'),
      t(lang, 'workplan.report.col_check'),
    ],
    HEADING_STYLE,
  );
  for (const l of converted.lines) {
    line([l.row, l.name, t(lang, `workplan.report.outcome.${l.outcome}`), l.id, l.deliverableId, l.issues.map((i) => issueText(lang, i)).join(' ')]);
  }

  const missing = converted.notes.filter((n) => n.code === 'not_in_plan');
  if (missing.length > 0) {
    gap();
    line([t(lang, 'workplan.report.not_in_plan_title')], HEADING_STYLE);
    for (const note of missing) line([issueText(lang, note)]);
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" tabSelected="1"/></sheetViews><cols><col min="1" max="1" width="14" customWidth="1"/><col min="2" max="2" width="48" customWidth="1"/><col min="3" max="3" width="30" customWidth="1"/><col min="4" max="5" width="14" customWidth="1"/><col min="6" max="6" width="90" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData></worksheet>`;
}

export function buildWorkplanUpload(input: WriteInput): Buffer {
  const files = readZip(input.template);
  const paths = sheetPaths(files);
  const text = (path: string) => files.get(path)!.toString('utf8');
  const put = (path: string, xml: string) => files.set(path, Buffer.from(xml, 'utf8'));

  for (const [name, rows] of [
    ['Activities', input.converted.activities],
    ['Milestones', input.converted.milestones],
  ] as const) {
    const path = paths.get(name);
    if (!path) throw new Error(`The template has no ${name} sheet`);
    put(path, fill(text(path), rows));
  }

  // The check sheet is the one the file opens on: no other sheet is selected.
  for (const path of paths.values()) put(path, text(path).replace(/\stabSelected="1"/g, ''));
  addSheet(files, CHECK_SHEET, checkSheet(input), 'rIdWorkPlanCheck', false);
  const workbook = text('xl/workbook.xml');
  const index = [...workbook.matchAll(/<sheet\b/g)].length - 1;
  put(
    'xl/workbook.xml',
    /<workbookView\b[^>]*\bactiveTab="/.test(workbook)
      ? workbook.replace(/(<workbookView\b[^>]*\bactiveTab=")\d+"/, `$1${index}"`)
      : workbook.replace(/<workbookView\b/, `<workbookView activeTab="${index}"`),
  );
  return writeZip(files);
}
