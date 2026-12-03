// The pre-filled bulk upload template (decision 177): built from the real template file, it keeps
// what the upload checks need, locks the cells that say which item a row is, lists free IDs, and
// an upload of it sends only the rows someone changed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { BASELINE_SHEET, buildPersonalTemplate, esc, excelDate, LOCK_WORKBOOK, LOCKED_COLUMNS, LOCKED_FILL, NEW_IDS_SHEET, OPEN_FILL, PREFILLED_MARK, PROTECT, setCell } from '../../src/lib/bulk/personal-template';
import { idsFrom } from '../../src/lib/bulk/personal-template-data';
import { againstBaseline, unchangedRow } from '../../src/lib/bulk/process';
import type { GateRow } from '../../src/lib/gate/types';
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
      { milestone_id: 'MS-101', reform_id: 'RA1', deliverable_id: 'DL-RA1-001', name: 'Sample milestone <one> & "two"', planned_date: '2026-12-15', status: 'not_started', next_action: 'Send the draft', is_decision_gate: true, __version: '2026-11-20 08:00:00+00' },
      { milestone_id: 'MS-102', reform_id: 'RA1', name: 'Second', planned_date: null, status: 'on_track', __version: '2026-11-21 09:30:00+00' },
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
    expect(sheet).toContain(PROTECT);
    // Rows cannot be inserted among the listed items, and cells cannot be reformatted or unlocked.
    expect(PROTECT).not.toContain('insertRows');
    expect(PROTECT).not.toContain('formatCells');
    const lockedStyle = /<cellXfs count="(\d+)"/.exec(styles)![1]!;
    const locked = String(Number(lockedStyle) - 1);
    for (const ref of ['A2', 'B2', 'C2', 'D2']) expect(sheet).toMatch(new RegExp(`<c r="${ref}" s="${locked}"`));
    expect(sheet).not.toMatch(new RegExp(`<c r="E2" s="${locked}"`));
    expect(LOCKED_COLUMNS.Milestones).toEqual(['milestone_id', 'reform_id', 'deliverable_id', 'name']);
    expect(workbook.SheetNames.slice(-2)).toEqual([NEW_IDS_SHEET, BASELINE_SHEET]);
  });

  it('protects every sheet and the workbook with a password nobody holds', () => {
    const files = readZip(file);
    const sheets = [...files.keys()].filter((path) => /^xl\/worksheets\/sheet\d+\.xml$/.test(path));
    expect(sheets).toHaveLength(14);
    for (const path of sheets) {
      const xml = files.get(path)!.toString('utf8');
      expect(xml.match(/<sheetProtection\b/g), path).toHaveLength(1);
      expect(xml, path).toContain(PROTECT);
      // Straight after the cells, where Excel looks for it.
      expect(xml, path).toContain(`</sheetData>${PROTECT}`);
    }
    expect(PROTECT).toMatch(/algorithmName="SHA-512" hashValue="[A-Za-z0-9+/]{86}==" saltValue="[A-Za-z0-9+/]{22}==" spinCount="100000"/);
    const workbook = files.get('xl/workbook.xml')!.toString('utf8');
    expect(workbook.match(/<workbookProtection\b/g)).toHaveLength(1);
    expect(workbook).toContain(`<workbookPr/>${LOCK_WORKBOOK}<bookViews>`);
    expect(LOCK_WORKBOOK).toContain('lockStructure="1"');
    // The Baseline stays hidden: with the structure locked, it cannot be shown.
    expect(workbook).toMatch(new RegExp(`name="${BASELINE_SHEET}"[^>]*state="hidden"`));
  });

  it('colours what people fill in yellow and what is locked grey, on every data sheet', () => {
    const files = readZip(file);
    const styles = files.get('xl/styles.xml')!.toString('utf8');
    const fills = [...styles.matchAll(/<fill>[\s\S]*?<\/fill>/g)].map((m) => m[0]);
    const xfs = [...styles.matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map((m) => m[0]).slice(-3);
    const fillOf = (xf: string) => fills[Number(/fillId="(\d+)"/.exec(xf)![1])]!;
    expect(fillOf(xfs[0]!)).toContain(OPEN_FILL);
    expect(fillOf(xfs[1]!)).toContain(OPEN_FILL);
    expect(xfs[1]).toContain('numFmtId="164"');
    expect(fillOf(xfs[2]!)).toContain(LOCKED_FILL);
    const open = String(Number(/<cellXfs count="(\d+)"/.exec(styles)![1]) - 3);
    // Risks is not pre-filled: its columns are open and yellow too, and only up to its last heading.
    const risks = files.get('xl/worksheets/sheet8.xml')!.toString('utf8');
    const cols = [...risks.matchAll(/<col\b[^>]*\/>/g)].map((m) => m[0]);
    expect(cols.length).toBeGreaterThan(5);
    for (const col of cols) expect(col).toContain(`style="${open}"`);
  });

  it('links drop-downs to the person’s own lists, and explains every check in their language', () => {
    const files = readZip(file);
    const workbook = files.get('xl/workbook.xml')!.toString('utf8');
    const lists = files.get('xl/worksheets/sheet2.xml')!.toString('utf8');
    const name = (n: string) => new RegExp(`<definedName name="${n}">Lists!\\$([A-Z]+)\\$2:\\$[A-Z]+\\$(\\d+)</definedName>`).exec(workbook);
    const workstreams = name('L_my_workstream_id')!;
    expect(lists).toMatch(new RegExp(`<c r="${workstreams[1]}1"[^>]*><is><t xml:space="preserve">Your workstreams</t>`));
    // The sheet's used range takes in the new columns, or readers that trust it miss them.
    const dimension = /<dimension ref="A1:([A-Z]+)(\d+)"\/>/.exec(lists)!;
    const lastListCol = [...workbook.matchAll(/Lists!\$([A-Z]+)\$2/g)].map((m) => m[1]!).sort((x, y) => x.length - y.length || x.localeCompare(y)).pop()!;
    expect(dimension[1]!.length > lastListCol.length || (dimension[1]!.length === lastListCol.length && dimension[1]! >= lastListCol)).toBe(true);
    expect(lists).toMatch(new RegExp(`<c r="${workstreams[1]}2"[^>]*><is><t xml:space="preserve">WS-RA1-01</t>`));
    expect(workstreams[2]).toBe('2');
    expect(name('L_free_workstream_id')![2]).toBe('3');
    expect(name('L_free_milestone_id')).not.toBeNull();
    // No deliverables listed for this person, so no deliverable drop-down that would refuse every ID.
    expect(name('L_my_deliverable_id')).toBeNull();
    const checks = (path: string) => [...files.get(path)!.toString('utf8').matchAll(/<dataValidation\b[^>]*>[\s\S]*?<\/dataValidation>/g)].map((m) => m[0]);
    // Deliverables: the parent workstream is one of the person's; Workstreams: a new ID is a free one.
    // Both only warn: a parent may be added further up the same file.
    const parent = checks('xl/worksheets/sheet4.xml').find((c) => c.includes('L_my_workstream_id'))!;
    expect(parent).toContain('sqref="B2:B2001"');
    expect(parent).toContain('errorStyle="warning"');
    expect(parent).toContain('Choose one of the IDs on the Workstreams sheet.');
    const freeId = checks('xl/worksheets/sheet3.xml').find((c) => c.includes('L_free_workstream_id'))!;
    expect(freeId).toContain('errorStyle="warning"');
    expect(freeId).toContain('sqref="A2:A2001"');
    // Every check prompts and alerts, the template's own included.
    for (const path of ['xl/worksheets/sheet3.xml', 'xl/worksheets/sheet8.xml']) {
      const xml = files.get(path)!.toString('utf8');
      expect(Number(/<dataValidations count="(\d+)">/.exec(xml)![1])).toBe(checks(path).length);
      for (const check of checks(path)) expect(check).toMatch(/showInputMessage="1" showErrorMessage="1" promptTitle="[^"]+" prompt="[^"]+" errorTitle="[^"]+" error="[^"]+"/);
    }
    const whole = checks('xl/worksheets/sheet8.xml').find((c) => c.includes('type="whole"'))!;
    expect(whole).toContain('prompt="A whole number from 1 to 5."');
    // In French for a French speaker.
    const fr = readZip(buildPersonalTemplate({ template, preparedFor: 'x@example.org', preparedOn: '2026-11-26', rows: {}, nextIds: [], lang: 'fr' }));
    expect(fr.get('xl/worksheets/sheet3.xml')!.toString('utf8')).toContain('prompt="Une date du 1er janvier 2026 au 31 décembre 2031, par exemple 2026-11-14."');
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

  it('offers the seven pathway stages, without Institutionalised (decision 184)', () => {
    const workbook = XLSX.read(file, { type: 'buffer' });
    const lists = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets['Lists']!, { header: 1 });
    const stages = lists.slice(1).map((r) => r[2]).filter(Boolean);
    expect(stages).toEqual(['problem_identified', 'reform_agreed', 'technical_design', 'consultation', 'validation', 'approval', 'implementation']);
    expect(workbook.Workbook?.Names?.find((n) => n.Name === 'L_pathway_stage')?.Ref).toBe('Lists!$C$2:$C$8');
    // The other lists on the same rows are untouched.
    expect(lists[8]?.[6]).toBe('stakeholder');
  });
});

describe('an upload of it, against the rows as downloaded', () => {
  const read = readUpload(new Uint8Array(file), 'mine.xlsx', 'x');
  const milestone = (cells: Record<string, string | number | boolean | null>, fields: NonNullable<GateRow['fields']>): GateRow => ({
    entity: 'milestone', op: 'update', id: 'MS-101', ref: { sheet: 'Milestones', row: 2 }, source: cells, fields, base_updated_at: '2026-11-25 10:00:00+00',
  });

  it('keeps each row as downloaded, with its version, in a hidden sheet', () => {
    const workbook = XLSX.read(file, { type: 'buffer' });
    expect(workbook.Workbook?.Sheets?.find((s) => s.name === BASELINE_SHEET)?.Hidden).toBe(1);
    expect(read.workbook.sheets.map((s) => s.name)).not.toContain(BASELINE_SHEET);
    expect(read.baseline?.['Milestones:MS-101']?.version).toBe('2026-11-20 08:00:00+00');
    expect(read.baseline?.['Milestones:MS-102']?.cells['name']).toBe('Second');
  });

  it('reads every untouched row back exactly as it was downloaded', () => {
    for (const sheet of ['Workstreams', 'Milestones']) {
      for (const row of read.sheets[sheet]!) {
        const id = String(row.cells[sheet === 'Milestones' ? 'milestone_id' : 'workstream_id']);
        const base = read.baseline![`${sheet}:${id}`]!;
        const filled = Object.fromEntries(Object.entries(row.cells).filter(([, v]) => v !== null && v !== ''));
        expect(Object.fromEntries(Object.entries(filled).map(([k, v]) => [k, String(v)]))).toEqual(Object.fromEntries(Object.entries(base.cells).map(([k, v]) => [k, String(v)])));
      }
    }
    expect(read.sheets['Milestones']![0]!.cells['is_decision_gate']).toBe('yes');
  });

  it('sends nothing for an untouched row, even if the database has moved on since', () => {
    const cells = read.sheets['Milestones']![0]!.cells;
    // What the database says now differs from the file, so a plain comparison would send it back.
    const row = againstBaseline(milestone(cells, { name: 'Sample milestone <one> & "two"', status: 'not_started', next_action: 'Send the draft' }), read.baseline!['Milestones:MS-101']);
    expect(unchangedRow(row)).toBe(true);
  });

  it('sends only the edited cells, checked against the version downloaded', () => {
    const cells = { ...read.sheets['Milestones']![0]!.cells, status: 'complete', evidence_ids: 'EV-001' };
    const row = againstBaseline(
      { ...milestone(cells, { name: 'Sample milestone <one> & "two"', status: 'complete', next_action: 'Send the draft', is_decision_gate: true }), evidence_ids: ['EV-001'] },
      read.baseline!['Milestones:MS-101'],
    );
    expect(row.fields).toEqual({ status: 'complete' });
    expect(row.evidence_ids).toEqual(['EV-001']);
    expect(row.base_updated_at).toBe('2026-11-20 08:00:00+00');
  });

  it('leaves a new row, and a blank template, as they are', () => {
    const fresh: GateRow = { entity: 'milestone', op: 'create', id: 'MS-103', ref: { sheet: 'Milestones', row: 4 }, fields: { name: 'New' } };
    expect(againstBaseline(fresh, undefined)).toBe(fresh);
    const plain = milestone({ milestone_id: 'MS-101', status: 'complete' }, { status: 'complete' });
    expect(againstBaseline(plain, undefined)).toBe(plain);
  });
});

describe('pieces of it', () => {
  it('builds from the very template file people are offered', () => {
    const offered = templateBytes();
    expect(offered.version).toBe('1.1.0');
    expect(Buffer.from(offered.bytes).equals(Buffer.from(template))).toBe(true);
  });

  it('keeps only the characters XML 1.0 allows, by code point', () => {
    expect(esc('a\u0001b\uFFFEc\uFFFFd\uD800e')).toBe('abcde');
    expect(esc('tab\tline\nok \u00e9 \uD83C\uDF31 <&>"')).toBe('tab\tline\nok \u00e9 \uD83C\uDF31 &lt;&amp;&gt;&quot;');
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
