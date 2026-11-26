// The pre-filled bulk upload template (decision 177): built from the real template file, it keeps
// what the upload checks need, locks the cells that say which item a row is, lists free IDs, and
// an upload of it sends only the rows someone changed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { buildPersonalTemplate, excelDate, LOCKED_COLUMNS, NEW_IDS_SHEET, PREFILLED_MARK, setCell } from '../../src/lib/bulk/personal-template';
import { idsFrom } from '../../src/lib/bulk/personal-template-data';
import { unchangedRow } from '../../src/lib/bulk/process';
import { readUpload } from '../../src/lib/bulk/read';
import { templateBytes } from '../../src/lib/bulk/template-download';
import { readZip } from '../../src/lib/bulk/xlsx-zip';

const ROOT = join(import.meta.dirname, '..', '..');
const template = new Uint8Array(readFileSync(join(ROOT, 'templates', 'Bulk_Upload_Template_v1.1.0.xlsx')));

const file = buildPersonalTemplate({
  template,
  preparedFor: 'lead@example.org',
  preparedOn: '2026-11-26',
  rows: {
    Workstreams: [{ workstream_id: 'WS-RA1-01', reform_id: 'RA1', name: 'Sample workstream', status: 'on_track', due_date: '2026-12-31', owner_email: 'lead@example.org' }],
    Milestones: [
      { milestone_id: 'MS-101', reform_id: 'RA1', deliverable_id: 'DL-RA1-001', name: 'Sample milestone <one> & "two"', planned_date: '2026-12-15', status: 'not_started', next_action: 'Send the draft' },
      { milestone_id: 'MS-102', reform_id: 'RA1', name: 'Second', planned_date: null, status: 'on_track' },
    ],
  },
  nextIds: [
    { sheet: 'Workstreams', reform: 'RA1', ids: ['WS-RA1-02', 'WS-RA1-03'] },
    { sheet: 'Milestones', reform: null, ids: ['MS-103'] },
  ],
});

describe('the pre-filled template', () => {
  it('is still a template the upload accepts: same version, same headings, marked as pre-filled', () => {
    const read = readUpload(new Uint8Array(file), 'mine.xlsx', 'x');
    expect(read.workbook.readable).toBe(true);
    expect(read.workbook.templateVersion).toBe('1.1.0');
    expect(read.workbook.prefilled).toBe(true);
    expect(read.workbook.sheets.map((s) => s.name)).not.toContain(NEW_IDS_SHEET);
    expect(read.workbook.sheets.find((s) => s.name === 'Milestones')!.dataRows).toBe(2);
    // The values come back as the upload reads them: text, and dates as dates.
    const ms = read.sheets['Milestones']![0]!.cells;
    expect(ms['milestone_id']).toBe('MS-101');
    expect(ms['name']).toBe('Sample milestone <one> & "two"');
    expect(ms['planned_date']).toBe('2026-12-15');
    expect(read.sheets['Workstreams']![0]!.cells['owner_email']).toBe('lead@example.org');
  });

  it('locks the ID, reform, parent and name of each listed item, and leaves the rest open', () => {
    const files = readZip(file);
    const styles = files.get('xl/styles.xml')!.toString('utf8');
    const xfs = [...styles.matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map((m) => m[0]).slice(-3);
    expect(xfs[0]).toContain('locked="0"');
    expect(xfs[2]).toContain('locked="1"');
    const workbook = XLSX.read(file, { type: 'buffer', cellStyles: true });
    const sheet = files.get('xl/worksheets/sheet6.xml')!.toString('utf8');
    expect(sheet).toContain('<sheetProtection sheet="1"');
    expect(sheet).toContain('insertRows="0"');
    const lockedStyle = /<cellXfs count="(\d+)"/.exec(styles)![1]!;
    const locked = String(Number(lockedStyle) - 1);
    for (const ref of ['A2', 'B2', 'C2', 'D2']) expect(sheet).toMatch(new RegExp(`<c r="${ref}" s="${locked}"`));
    expect(sheet).not.toMatch(new RegExp(`<c r="E2" s="${locked}"`));
    expect(LOCKED_COLUMNS.Milestones).toEqual(['milestone_id', 'reform_id', 'deliverable_id', 'name']);
    expect(workbook.SheetNames.at(-1)).toBe(NEW_IDS_SHEET);
  });

  it('says how IDs work, lists the free ones, and offers In progress and On hold for decisions', () => {
    const workbook = XLSX.read(file, { type: 'buffer' });
    const readme = workbook.Sheets['README']!;
    expect(readme['A4']?.v).toBe(PREFILLED_MARK);
    expect(String(readme['B4']?.v)).toContain('lead@example.org');
    expect(String(readme['A7']?.v)).toContain('New_IDs');
    expect(String(readme['A15']?.v)).toContain('New_IDs');
    const ids = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[NEW_IDS_SHEET]!, { header: 1 });
    expect(ids.flat()).toEqual(expect.arrayContaining(['WS-RA1-02, WS-RA1-03', 'MS-103']));
    const lists = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets['Lists']!, { header: 1 });
    const statuses = lists.map((r) => r[10]).filter(Boolean);
    expect(statuses).toEqual(expect.arrayContaining(['open', 'implemented', 'closed', 'cancelled', 'in_progress', 'on_hold']));
    expect(workbook.Workbook?.Names?.find((n) => n.Name === 'L_decision_status')?.Ref).toBe('Lists!$K$2:$K$7');
  });
});

describe('pieces of it', () => {
  it('builds from the very template file people are offered', () => {
    const offered = templateBytes();
    expect(offered.version).toBe('1.1.0');
    expect(Buffer.from(offered.bytes).equals(Buffer.from(template))).toBe(true);
  });

  it('counts Excel days from 30 December 1899', () => {
    expect(excelDate('2026-11-26')).toBe(46352);
  });

  it('puts a cell in its row, in column order, adding the row if needed', () => {
    const sheet = '<worksheet><sheetData><row r="1"><c r="A1"/><c r="C1"/></row><row r="3"><c r="A3"/></row></sheetData></worksheet>';
    expect(setCell(sheet, 'B1', '<c r="B1"/>')).toContain('<row r="1"><c r="A1"/><c r="B1"/><c r="C1"/></row>');
    expect(setCell(sheet, 'A2', '<c r="A2"/>')).toContain('</row><row r="2"><c r="A2"/></row><row r="3">');
  });

  it('lists the IDs after the next free one, keeping its width', () => {
    expect(idsFrom('WS-RA1-09', 3)).toEqual(['WS-RA1-09', 'WS-RA1-10', 'WS-RA1-11']);
    expect(idsFrom('AN-0099', 2)).toEqual(['AN-0099', 'AN-0100']);
  });

  it('leaves out a row that changes nothing, and keeps one that changes anything', () => {
    expect(unchangedRow({ entity: 'milestone', op: 'update', id: 'MS-1', fields: {} })).toBe(true);
    expect(unchangedRow({ entity: 'milestone', op: 'update', id: 'MS-1', fields: { status: 'complete' } })).toBe(false);
    expect(unchangedRow({ entity: 'milestone', op: 'update', id: 'MS-1', fields: {}, evidence_ids: ['EV-001'] })).toBe(false);
    expect(unchangedRow({ entity: 'milestone', op: 'create', id: 'MS-2', fields: {} })).toBe(false);
  });
});
